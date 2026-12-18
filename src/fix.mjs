import { redactUrl } from "./env.mjs";

/**
 * Detect the active shell flavor so fix snippets match PowerShell vs Bash/Zsh.
 */
export function detectShell(env = process.env, platform = process.platform) {
  const shellEnv = String(env.SHELL || "").toLowerCase();
  if (shellEnv.includes("zsh")) return "zsh";
  if (shellEnv.includes("bash") || shellEnv.includes("sh")) return "bash";
  if (env.PSModulePath || platform === "win32") return "powershell";
  return "bash";
}

function makeSetEnvCmd(shell, name, value) {
  if (shell === "powershell") {
    return `$env:${name} = "${value}"`;
  }
  return `export ${name}="${value}"`;
}

function makeUnsetEnvCmd(shell, name) {
  if (shell === "powershell") {
    return `Remove-Item Env:${name} -ErrorAction SilentlyContinue`;
  }
  return `unset ${name}`;
}

/**
 * Generate copy-pasteable shell fix commands for detected proxy & config issues.
 * Never outputs raw credentials.
 */
export function generateFixCommands({
  envAudit,
  configAudit,
  systemProxy = null,
  localProxies = [],
  shell = detectShell(),
  env = process.env
}) {
  const allIssues = [
    ...(envAudit?.issues || []),
    ...(configAudit?.issues || [])
  ];
  const codes = new Set(allIssues.map((i) => i.code));
  const suggestions = [];

  if (codes.has("SYSTEM_PROXY_NOT_IN_SHELL") && systemProxy?.enabled) {
    const proxyEndpoint =
      systemProxy.httpProxy ||
      systemProxy.httpsProxy ||
      systemProxy.socksProxy ||
      "http://127.0.0.1:7890";
    const lines = [
      makeSetEnvCmd(shell, "HTTP_PROXY", proxyEndpoint),
      makeSetEnvCmd(shell, "HTTPS_PROXY", proxyEndpoint),
      makeSetEnvCmd(shell, "NO_PROXY", "localhost,127.0.0.1,::1")
    ];
    suggestions.push({
      code: "SYSTEM_PROXY_NOT_IN_SHELL",
      title: "Export your OS system proxy into the current terminal session",
      commands: lines
    });
  } else if (!codes.has("SYSTEM_PROXY_NOT_IN_SHELL") && Array.isArray(localProxies) && localProxies.length > 0) {
    const hasShellProxy = Object.keys(envAudit?.variables || {}).some((k) => /proxy/i.test(k));
    if (!hasShellProxy) {
      const preferred =
        localProxies.find((p) => String(p.suggestedUrl || "").startsWith("http://")) || localProxies[0];
      if (preferred?.suggestedUrl) {
        suggestions.push({
          code: "LOCAL_PROXY_DISCOVERED",
          title: `Export discovered local proxy (${preferred.label}) into your terminal`,
          commands: [
            makeSetEnvCmd(shell, "HTTP_PROXY", preferred.suggestedUrl),
            makeSetEnvCmd(shell, "HTTPS_PROXY", preferred.suggestedUrl),
            makeSetEnvCmd(shell, "NO_PROXY", "localhost,127.0.0.1,::1")
          ]
        });
      }
    }
  }

  if (codes.has("HTTPS_PROXY_SCHEME")) {
    const rawCurrent = env.HTTPS_PROXY || env.https_proxy || "https://127.0.0.1:7890";
    const redacted = redactUrl(rawCurrent);
    const fixed = redacted.replace(/^https:\/\//i, "http://");
    suggestions.push({
      code: "HTTPS_PROXY_SCHEME",
      title: "Change HTTPS_PROXY scheme from https:// to http:// (if proxy listener expects HTTP CONNECT)",
      commands: [makeSetEnvCmd(shell, "HTTPS_PROXY", fixed)]
    });
  }

  if (codes.has("SOCKS_IN_NODE")) {
    const lines = [
      makeUnsetEnvCmd(shell, "ALL_PROXY"),
      makeUnsetEnvCmd(shell, "all_proxy"),
      makeSetEnvCmd(shell, "HTTPS_PROXY", "http://127.0.0.1:7890")
    ];
    suggestions.push({
      code: "SOCKS_IN_NODE",
      title: "Replace socks5:// with a local http:// CONNECT proxy endpoint for Node.js CLIs",
      commands: lines
    });
  }

  if (codes.has("CASE_CONFLICT")) {
    suggestions.push({
      code: "CASE_CONFLICT",
      title: "Remove duplicate lowercase proxy variables so curl and Node.js match",
      commands: [
        makeUnsetEnvCmd(shell, "http_proxy"),
        makeUnsetEnvCmd(shell, "https_proxy"),
        makeUnsetEnvCmd(shell, "all_proxy")
      ]
    });
  }

  if (codes.has("NO_PROXY_MISSING_LOCALHOST")) {
    suggestions.push({
      code: "NO_PROXY_MISSING_LOCALHOST",
      title: "Bypass local MCP servers and browser OAuth callbacks from proxy routing",
      commands: [makeSetEnvCmd(shell, "NO_PROXY", "localhost,127.0.0.1,::1")]
    });
  }

  if (codes.has("CA_CERT_MISSING")) {
    suggestions.push({
      code: "CA_CERT_MISSING",
      title: "Clear broken custom CA certificate paths if no corporate proxy cert is needed",
      commands: [
        makeUnsetEnvCmd(shell, "NODE_EXTRA_CA_CERTS"),
        makeUnsetEnvCmd(shell, "SSL_CERT_FILE")
      ]
    });
  }

  return suggestions;
}
