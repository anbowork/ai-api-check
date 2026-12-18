import { redactUrl } from "./env.mjs";
import { detectShell } from "./fix.mjs";
import { probeEndpoint } from "./probe.mjs";

function makeSetEnv(shell, name, value) {
  return shell === "powershell" ? `$env:${name} = "${value}"` : `export ${name}="${value}"`;
}

function makeUnsetEnv(shell, name) {
  return shell === "powershell"
    ? `Remove-Item Env:${name} -ErrorAction SilentlyContinue`
    : `unset ${name}`;
}

/**
 * Race discovered local proxy ports and OS system proxy endpoints in parallel.
 * Prefers reachable HTTP CONNECT proxies (native Node.js fetch compatible), then lowest totalMs.
 */
export async function raceLocalProxies({
  localProxies = [],
  systemProxy = null,
  testUrl = "https://api.openai.com/v1/models",
  timeoutMs = 3000
} = {}) {
  const candidates = [];
  const seen = new Set();

  const add = (url, label) => {
    const clean = typeof url === "string" ? url.trim() : "";
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    candidates.push({
      url: clean,
      label: label || clean,
      isHttp: /^http:\/\//i.test(clean)
    });
  };

  if (systemProxy?.enabled) {
    if (systemProxy.httpProxy) add(systemProxy.httpProxy, "OS System HTTP Proxy");
    if (systemProxy.httpsProxy) add(systemProxy.httpsProxy, "OS System HTTPS Proxy");
    if (systemProxy.socksProxy) add(systemProxy.socksProxy, "OS System SOCKS Proxy");
  }

  for (const p of localProxies) {
    if (p?.suggestedUrl) {
      add(p.suggestedUrl, p.label || `Port ${p.port}`);
    }
  }

  if (candidates.length === 0) {
    return { best: null, ranked: [] };
  }

  const probes = await Promise.all(
    candidates.map(async (c) => {
      const res = await probeEndpoint({
        name: c.label,
        url: testUrl,
        proxy: c.url,
        mode: "race",
        timeoutMs
      });
      return {
        url: c.url,
        safeUrl: redactUrl(c.url),
        label: c.label,
        isHttp: c.isHttp,
        reachable: res.reachable,
        httpStatus: res.httpStatus,
        totalMs: res.totalMs,
        errorCode: res.errorCode
      };
    })
  );

  const ranked = [...probes].sort((a, b) => {
    if (a.reachable !== b.reachable) return a.reachable ? -1 : 1;
    if (a.reachable && a.isHttp !== b.isHttp) return a.isHttp ? -1 : 1;
    return (a.totalMs ?? Infinity) - (b.totalMs ?? Infinity);
  });

  const best = ranked.find((item) => item.reachable) || null;
  return { best, ranked };
}

/**
 * Generate pure eval-ready shell export commands (Bash/Zsh or PowerShell) with zero raw credentials.
 */
export function generateExportScript({
  envAudit,
  configAudit = null,
  systemProxy = null,
  localProxies = [],
  racedProxy = null,
  shell = detectShell(),
  env = process.env
} = {}) {
  const allIssues = [...(envAudit?.issues || []), ...(configAudit?.issues || [])];
  const codes = new Set(allIssues.map((i) => i.code));
  const lines = [];
  const seen = new Set();

  const pushUnique = (line) => {
    if (!seen.has(line)) {
      seen.add(line);
      lines.push(line);
    }
  };

  let chosenProxy = null;
  let chosenNote = "";

  if (racedProxy?.reachable && racedProxy?.url && !/@/.test(racedProxy.url)) {
    chosenProxy = racedProxy.url;
    chosenNote = `fastest reachable proxy (${racedProxy.label}, ${racedProxy.totalMs}ms)`;
  } else {
    const hasShellHttpProxy = /^http:\/\//i.test(
      String(env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || "").trim()
    );
    if (!hasShellHttpProxy) {
      if (systemProxy?.enabled) {
        const candidate = systemProxy.httpProxy || systemProxy.httpsProxy || systemProxy.socksProxy;
        if (candidate && !/@/.test(candidate)) {
          chosenProxy = candidate;
          chosenNote = `OS system proxy (${systemProxy.source})`;
        }
      } else if (Array.isArray(localProxies) && localProxies.length > 0) {
        const preferred =
          localProxies.find((p) => /^http:\/\//i.test(String(p.suggestedUrl || ""))) ||
          localProxies[0];
        if (preferred?.suggestedUrl && !/@/.test(preferred.suggestedUrl)) {
          chosenProxy = preferred.suggestedUrl;
          chosenNote = `local proxy (${preferred.label})`;
        }
      }
    }
  }

  if (codes.has("HTTPS_PROXY_SCHEME")) {
    const rawCurrent = String(env.HTTPS_PROXY || env.https_proxy || "").trim();
    if (rawCurrent.includes("@")) {
      pushUnique(
        "# WARNING: HTTPS_PROXY uses https:// and contains credentials; manually change https:// to http:// to avoid exposing secrets."
      );
    } else if (rawCurrent) {
      const fixed = rawCurrent.replace(/^https:\/\//i, "http://");
      pushUnique("# Fix HTTPS_PROXY scheme from https:// to http://");
      pushUnique(makeSetEnv(shell, "HTTPS_PROXY", fixed));
    }
  }

  if (chosenProxy) {
    pushUnique(`# Export ${chosenNote}`);
    pushUnique(makeSetEnv(shell, "HTTP_PROXY", chosenProxy));
    pushUnique(makeSetEnv(shell, "HTTPS_PROXY", chosenProxy));
    pushUnique(makeSetEnv(shell, "NO_PROXY", "localhost,127.0.0.1,::1"));
  }

  if (codes.has("SOCKS_IN_NODE") && (chosenProxy?.startsWith("http://") || /^http:\/\//i.test(String(env.HTTPS_PROXY || "")))) {
    pushUnique("# Clear SOCKS5 ALL_PROXY so Node.js fetch uses HTTP CONNECT");
    pushUnique(makeUnsetEnv(shell, "ALL_PROXY"));
    pushUnique(makeUnsetEnv(shell, "all_proxy"));
  }

  if (codes.has("CASE_CONFLICT")) {
    pushUnique("# Remove conflicting lowercase proxy variables");
    pushUnique(makeUnsetEnv(shell, "http_proxy"));
    pushUnique(makeUnsetEnv(shell, "https_proxy"));
    pushUnique(makeUnsetEnv(shell, "all_proxy"));
  }

  if (codes.has("NO_PROXY_MISSING_LOCALHOST")) {
    pushUnique(makeSetEnv(shell, "NO_PROXY", "localhost,127.0.0.1,::1"));
  }

  const hasCommands = lines.some((l) => l && !l.startsWith("#"));
  if (!hasCommands && lines.length === 0) {
    return "# ai-api-check: terminal proxy environment already looks healthy.\n";
  }

  return `${lines.join("\n")}\n`;
}
