import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { redactUrl } from "./env.mjs";

const execFileAsync = promisify(execFile);

function normalizeProxyAddress(rawHostPort, defaultScheme = "http") {
  const trimmed = String(rawHostPort || "").trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return redactUrl(trimmed);
  }
  return redactUrl(`${defaultScheme}://${trimmed}`);
}

/**
 * Parse `reg query "...\Internet Settings"` output from Windows.
 */
export function parseWindowsRegProxy(stdout) {
  const text = String(stdout || "");
  if (!text.trim()) {
    return { enabled: false, source: "windows-registry", httpProxy: null, httpsProxy: null, socksProxy: null, bypassList: null };
  }

  const enableMatch = /ProxyEnable\s+REG_DWORD\s+(0x[0-9a-fA-F]+|\d+)/i.exec(text);
  const enabled = enableMatch
    ? (enableMatch[1].startsWith("0x") ? parseInt(enableMatch[1], 16) : Number(enableMatch[1])) === 1
    : false;

  const serverMatch = /ProxyServer\s+REG_SZ\s+(.+)/i.exec(text);
  const overrideMatch = /ProxyOverride\s+REG_SZ\s+(.+)/i.exec(text);

  let httpProxy = null;
  let httpsProxy = null;
  let socksProxy = null;

  if (serverMatch) {
    const rawServer = serverMatch[1].trim();
    if (rawServer.includes("=")) {
      const segments = rawServer.split(";").map((s) => s.trim()).filter(Boolean);
      for (const seg of segments) {
        const eqIdx = seg.indexOf("=");
        if (eqIdx === -1) continue;
        const proto = seg.slice(0, eqIdx).trim().toLowerCase();
        const addr = seg.slice(eqIdx + 1).trim();
        if (proto === "http") httpProxy = normalizeProxyAddress(addr, "http");
        else if (proto === "https") httpsProxy = normalizeProxyAddress(addr, "http");
        else if (proto === "socks") socksProxy = normalizeProxyAddress(addr, "socks5");
      }
    } else {
      const normalized = normalizeProxyAddress(rawServer, "http");
      httpProxy = normalized;
      httpsProxy = normalized;
    }
  }

  const bypassList = overrideMatch ? overrideMatch[1].trim() : null;

  return {
    enabled: Boolean(enabled && (httpProxy || httpsProxy || socksProxy)),
    source: "windows-registry",
    httpProxy,
    httpsProxy,
    socksProxy,
    bypassList
  };
}

/**
 * Parse `scutil --proxy` output from macOS.
 */
export function parseMacScutilProxy(stdout) {
  const text = String(stdout || "");
  const getVal = (key) => {
    const re = new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, "m");
    const m = re.exec(text);
    return m ? m[1].trim() : "";
  };

  const httpEnabled = getVal("HTTPEnable") === "1";
  const httpHost = getVal("HTTPProxy");
  const httpPort = getVal("HTTPPort");
  const httpProxy = httpEnabled && httpHost ? redactUrl(`http://${httpHost}${httpPort ? `:${httpPort}` : ""}`) : null;

  const httpsEnabled = getVal("HTTPSEnable") === "1";
  const httpsHost = getVal("HTTPSProxy");
  const httpsPort = getVal("HTTPSPort");
  const httpsProxy = httpsEnabled && httpsHost ? redactUrl(`http://${httpsHost}${httpsPort ? `:${httpsPort}` : ""}`) : null;

  const socksEnabled = getVal("SOCKSEnable") === "1";
  const socksHost = getVal("SOCKSProxy");
  const socksPort = getVal("SOCKSPort");
  const socksProxy = socksEnabled && socksHost ? redactUrl(`socks5://${socksHost}${socksPort ? `:${socksPort}` : ""}`) : null;

  return {
    enabled: Boolean(httpProxy || httpsProxy || socksProxy),
    source: "macos-scutil",
    httpProxy,
    httpsProxy,
    socksProxy,
    bypassList: null
  };
}

/**
 * Safely inspect OS-level proxy settings on Windows or macOS without throwing on failure.
 */
export async function detectSystemProxy({ platform = process.platform, timeoutMs = 1500 } = {}) {
  try {
    if (platform === "win32") {
      const { stdout } = await execFileAsync(
        "reg",
        ["query", "HKCU\\Software\\Microsoft\\CurrentVersion\\Internet Settings"],
        { timeout: timeoutMs, windowsHide: true }
      );
      return parseWindowsRegProxy(stdout);
    }

    if (platform === "darwin") {
      const { stdout } = await execFileAsync("scutil", ["--proxy"], { timeout: timeoutMs });
      return parseMacScutilProxy(stdout);
    }

    return {
      enabled: false,
      source: "none",
      httpProxy: null,
      httpsProxy: null,
      socksProxy: null,
      bypassList: null
    };
  } catch {
    return {
      enabled: false,
      source: "none",
      httpProxy: null,
      httpsProxy: null,
      socksProxy: null,
      bypassList: null
    };
  }
}
