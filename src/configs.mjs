import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { redactUrl } from "./env.mjs";

const CLAUDE_SAFE_ENV_KEYS = [
  "HTTP_PROXY",
  "http_proxy",
  "HTTPS_PROXY",
  "https_proxy",
  "ALL_PROXY",
  "all_proxy",
  "NO_PROXY",
  "no_proxy",
  "ANTHROPIC_BASE_URL",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE"
];

const GEMINI_SAFE_ENV_KEYS = [
  "HTTP_PROXY",
  "http_proxy",
  "HTTPS_PROXY",
  "https_proxy",
  "ALL_PROXY",
  "all_proxy",
  "NO_PROXY",
  "no_proxy",
  "GEMINI_API_BASE_URL",
  "GOOGLE_GEMINI_BASE_URL",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE"
];

const URL_VALUE_KEYS = new Set([
  "HTTP_PROXY",
  "http_proxy",
  "HTTPS_PROXY",
  "https_proxy",
  "ALL_PROXY",
  "all_proxy",
  "ANTHROPIC_BASE_URL",
  "GEMINI_API_BASE_URL",
  "GOOGLE_GEMINI_BASE_URL"
]);

function stripTomlQuotes(raw) {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Lightweight zero-dependency reader for Codex config.toml (only model_provider & base_url).
 */
export function parseCodexConfigToml(content) {
  const lines = String(content || "").split(/\r?\n/);
  let modelProvider = null;
  let topBaseUrl = null;
  const providerBaseUrls = {};
  let currentSection = "";

  for (const rawLine of lines) {
    const withoutComment = rawLine.replace(/#.*$/, "").trim();
    if (!withoutComment) continue;

    const sectionMatch = /^\[([^\]]+)\]$/.exec(withoutComment);
    if (sectionMatch) {
      currentSection = sectionMatch[1].trim();
      continue;
    }

    const kvMatch = /^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/.exec(withoutComment);
    if (!kvMatch) continue;

    const key = kvMatch[1].trim();
    const val = stripTomlQuotes(kvMatch[2]);

    if (!currentSection) {
      if (key === "model_provider") modelProvider = val;
      else if (key === "base_url") topBaseUrl = val;
    } else if (currentSection.startsWith("model_providers.") && key === "base_url") {
      const providerName = currentSection.slice("model_providers.".length).trim();
      providerBaseUrls[providerName] = val;
    }
  }

  const effectiveBaseUrl =
    (modelProvider && providerBaseUrls[modelProvider]) || topBaseUrl || null;

  return {
    modelProvider,
    baseUrl: effectiveBaseUrl ? redactUrl(effectiveBaseUrl) : null
  };
}

/**
 * Lightweight zero-dependency reader for ~/.aider.conf.yml (only base URLs & verify-ssl).
 * Strictly ignores any API keys or secrets.
 */
export function parseAiderConfigYml(content) {
  const lines = String(content || "").split(/\r?\n/);
  let openaiApiBase = null;
  let anthropicApiBase = null;
  let verifySsl = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.+)$/.exec(trimmed);
    if (!match) continue;
    const key = match[1].trim().toLowerCase();
    const rawVal = match[2].replace(/\s+#.*$/, "").trim();
    const val = stripTomlQuotes(rawVal);

    if (key === "openai-api-base" && val) {
      openaiApiBase = redactUrl(val);
    } else if (key === "anthropic-api-base" && val) {
      anthropicApiBase = redactUrl(val);
    } else if (key === "verify-ssl") {
      if (/^false$/i.test(val)) verifySsl = false;
      else if (/^true$/i.test(val)) verifySsl = true;
    }
  }

  return { openaiApiBase, anthropicApiBase, verifySsl };
}

function resolveIdeAppDataDir({ homeDir, appDataDir, platform, env }) {
  if (appDataDir) return appDataDir;
  if (platform === "win32") {
    return env.APPDATA || path.join(homeDir, "AppData", "Roaming");
  }
  if (platform === "darwin") {
    return path.join(homeDir, "Library", "Application Support");
  }
  return env.XDG_CONFIG_HOME || path.join(homeDir, ".config");
}

function parseIdeSettingsJson(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  // Strip line/block comments cautiously outside quoted strings so VS Code-style JSONC works
  const cleaned = raw.replace(/("(?:\\.|[^"\\])*")|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || "");
  const withoutTrailingCommas = cleaned.replace(/,\s*([}\]])/g, "$1");
  return JSON.parse(withoutTrailingCommas);
}

/**
 * Read-only audit of Claude Code, Codex, Gemini CLI, Cursor, Windsurf, Aider, and Continue configs,
 * CA cert paths, and OS proxy sync. Strictly ignores and never outputs any API keys or tokens.
 */
export function auditCliConfigs({
  homeDir = os.homedir(),
  appDataDir = null,
  platform = process.platform,
  env = process.env,
  systemProxy = null
} = {}) {
  const issues = [];
  const claudeSettingsPath = path.join(homeDir, ".claude", "settings.json");
  const codexConfigPath = path.join(homeDir, ".codex", "config.toml");
  const geminiSettingsPath = path.join(homeDir, ".gemini", "settings.json");
  const ideBaseDir = resolveIdeAppDataDir({ homeDir, appDataDir, platform, env });
  const cursorSettingsPath = path.join(ideBaseDir, "Cursor", "User", "settings.json");
  const windsurfSettingsPath = path.join(ideBaseDir, "Windsurf", "User", "settings.json");
  const aiderConfigPath = path.join(homeDir, ".aider.conf.yml");
  const continueConfigPath = path.join(homeDir, ".continue", "config.json");

  const claudeEnv = {};
  let claudeFound = false;

  if (fs.existsSync(claudeSettingsPath)) {
    claudeFound = true;
    try {
      const rawJson = fs.readFileSync(claudeSettingsPath, "utf8");
      const parsed = JSON.parse(rawJson);
      const envObj = parsed && typeof parsed.env === "object" && parsed.env !== null ? parsed.env : {};

      for (const key of CLAUDE_SAFE_ENV_KEYS) {
        if (envObj[key] === undefined || String(envObj[key]).trim() === "") continue;
        const cfgRaw = String(envObj[key]).trim();
        const cfgRedacted = URL_VALUE_KEYS.has(key) ? redactUrl(cfgRaw) : cfgRaw;
        claudeEnv[key] = cfgRedacted;

        const shellRaw = env[key] !== undefined ? String(env[key]).trim() : "";
        if (shellRaw && shellRaw !== cfgRaw) {
          issues.push({
            severity: "warn",
            code: "CLAUDE_SETTINGS_CONFLICT",
            variable: key,
            message: `${key} in ~/.claude/settings.json differs from the current shell environment.`,
            hint: "Claude Code may override or merge settings.json env values; align both or remove the stale entry."
          });
        }
      }
    } catch {
      issues.push({
        severity: "warn",
        code: "CLAUDE_SETTINGS_INVALID_JSON",
        variable: claudeSettingsPath,
        message: "Could not parse ~/.claude/settings.json as valid JSON.",
        hint: "Check ~/.claude/settings.json for syntax errors."
      });
    }
  }

  let codexFound = false;
  let codexConfig = { modelProvider: null, baseUrl: null };

  if (fs.existsSync(codexConfigPath)) {
    codexFound = true;
    try {
      const rawToml = fs.readFileSync(codexConfigPath, "utf8");
      codexConfig = parseCodexConfigToml(rawToml);
      if (codexConfig.baseUrl) {
        issues.push({
          severity: "info",
          code: "CODEX_CONFIG_BASE_URL",
          variable: "base_url",
          message: `~/.codex/config.toml sets a custom base_url (${codexConfig.baseUrl})${codexConfig.modelProvider ? ` for provider "${codexConfig.modelProvider}"` : ""}.`,
          hint: "Confirm this custom Codex endpoint is reachable when troubleshooting connection failures."
        });
      }
    } catch {
      // Ignore unreadable file errors gracefully
    }
  }

  const geminiEnv = {};
  let geminiFound = false;
  let geminiProxy = null;

  if (fs.existsSync(geminiSettingsPath)) {
    geminiFound = true;
    try {
      const rawJson = fs.readFileSync(geminiSettingsPath, "utf8");
      const parsed = JSON.parse(rawJson);

      if (parsed && typeof parsed.proxy === "string" && parsed.proxy.trim()) {
        geminiProxy = redactUrl(parsed.proxy.trim());
      }

      const envObj = parsed && typeof parsed.env === "object" && parsed.env !== null ? parsed.env : {};
      for (const key of GEMINI_SAFE_ENV_KEYS) {
        if (envObj[key] === undefined || String(envObj[key]).trim() === "") continue;
        const cfgRaw = String(envObj[key]).trim();
        const cfgRedacted = URL_VALUE_KEYS.has(key) ? redactUrl(cfgRaw) : cfgRaw;
        geminiEnv[key] = cfgRedacted;

        const shellRaw = env[key] !== undefined ? String(env[key]).trim() : "";
        if (shellRaw && shellRaw !== cfgRaw) {
          issues.push({
            severity: "warn",
            code: "GEMINI_SETTINGS_CONFLICT",
            variable: key,
            message: `${key} in ~/.gemini/settings.json differs from the current shell environment.`,
            hint: "Gemini CLI may override or merge settings.json env values; align both or remove the stale entry."
          });
        }
      }
    } catch {
      issues.push({
        severity: "warn",
        code: "GEMINI_SETTINGS_INVALID_JSON",
        variable: geminiSettingsPath,
        message: "Could not parse ~/.gemini/settings.json as valid JSON.",
        hint: "Check ~/.gemini/settings.json for syntax errors."
      });
    }
  }

  const certVars = ["NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE"];
  const checkedCertPaths = new Set();
  for (const certKey of certVars) {
    const candidates = [env[certKey], claudeEnv[certKey], geminiEnv[certKey]]
      .map((v) => (typeof v === "string" ? v.trim() : ""))
      .filter(Boolean);

    for (const certPath of candidates) {
      if (checkedCertPaths.has(`${certKey}:${certPath}`)) continue;
      checkedCertPaths.add(`${certKey}:${certPath}`);
      if (!fs.existsSync(certPath)) {
        issues.push({
          severity: "error",
          code: "CA_CERT_MISSING",
          variable: certKey,
          message: `${certKey} points to a missing file: ${certPath}`,
          hint: `Create/restore the PEM bundle or unset ${certKey} so TLS verification can proceed.`
        });
      }
    }
  }

  const hasShellProxy = Boolean(
    String(env.HTTP_PROXY ?? env.http_proxy ?? "").trim() ||
    String(env.HTTPS_PROXY ?? env.https_proxy ?? "").trim() ||
    String(env.ALL_PROXY ?? env.all_proxy ?? "").trim()
  );
  const shellEffectiveProxy = String(
    env.HTTPS_PROXY ?? env.https_proxy ?? env.HTTP_PROXY ?? env.http_proxy ?? ""
  ).trim();

  // 4. Cursor IDE settings.json
  const cursor = { found: false, path: cursorSettingsPath, proxy: null, proxyStrictSSL: null, disableHttp2: null };
  if (fs.existsSync(cursorSettingsPath)) {
    cursor.found = true;
    try {
      const parsed = parseIdeSettingsJson(cursorSettingsPath);
      const rawProxy = typeof parsed?.["http.proxy"] === "string" ? parsed["http.proxy"].trim() : "";
      if (rawProxy) {
        cursor.proxy = redactUrl(rawProxy);
        if (shellEffectiveProxy && shellEffectiveProxy !== rawProxy) {
          issues.push({
            severity: "warn",
            code: "CURSOR_PROXY_CONFLICT",
            variable: "cursor.http.proxy",
            message: `Cursor http.proxy (${cursor.proxy}) differs from the current shell proxy.`,
            hint: "Align Cursor's http.proxy setting with HTTPS_PROXY or clear one of them to avoid inconsistent routing."
          });
        }
      }
      if (typeof parsed?.["http.proxyStrictSSL"] === "boolean") {
        cursor.proxyStrictSSL = parsed["http.proxyStrictSSL"];
      }
      if (typeof parsed?.["cursor.general.disableHttp2"] === "boolean") {
        cursor.disableHttp2 = parsed["cursor.general.disableHttp2"];
      }
      if ((hasShellProxy || Boolean(rawProxy)) && cursor.disableHttp2 !== true) {
        issues.push({
          severity: "info",
          code: "CURSOR_HTTP2_PROXY_HINT",
          variable: "cursor.general.disableHttp2",
          message: "Proxy detected while Cursor HTTP/2 is enabled (cursor.general.disableHttp2 is not true).",
          hint: "If Cursor streaming replies hang or drop through your proxy, try setting \"cursor.general.disableHttp2\": true."
        });
      }
    } catch {
      issues.push({
        severity: "warn",
        code: "CURSOR_SETTINGS_INVALID_JSON",
        variable: cursorSettingsPath,
        message: "Could not parse Cursor User/settings.json as valid JSON/JSONC.",
        hint: "Check Cursor's settings.json for syntax errors."
      });
    }
  }

  // 5. Windsurf IDE settings.json
  const windsurf = { found: false, path: windsurfSettingsPath, proxy: null, proxyStrictSSL: null };
  if (fs.existsSync(windsurfSettingsPath)) {
    windsurf.found = true;
    try {
      const parsed = parseIdeSettingsJson(windsurfSettingsPath);
      const rawProxy = typeof parsed?.["http.proxy"] === "string" ? parsed["http.proxy"].trim() : "";
      if (rawProxy) {
        windsurf.proxy = redactUrl(rawProxy);
        if (shellEffectiveProxy && shellEffectiveProxy !== rawProxy) {
          issues.push({
            severity: "warn",
            code: "WINDSURF_PROXY_CONFLICT",
            variable: "windsurf.http.proxy",
            message: `Windsurf http.proxy (${windsurf.proxy}) differs from the current shell proxy.`,
            hint: "Align Windsurf's http.proxy setting with HTTPS_PROXY to avoid inconsistent routing."
          });
        }
      }
      if (typeof parsed?.["http.proxyStrictSSL"] === "boolean") {
        windsurf.proxyStrictSSL = parsed["http.proxyStrictSSL"];
      }
    } catch {
      issues.push({
        severity: "warn",
        code: "WINDSURF_SETTINGS_INVALID_JSON",
        variable: windsurfSettingsPath,
        message: "Could not parse Windsurf User/settings.json as valid JSON/JSONC.",
        hint: "Check Windsurf's settings.json for syntax errors."
      });
    }
  }

  // 6. Aider ~/.aider.conf.yml
  const aider = { found: false, path: aiderConfigPath, openaiApiBase: null, anthropicApiBase: null, verifySsl: null };
  if (fs.existsSync(aiderConfigPath)) {
    aider.found = true;
    try {
      const parsed = parseAiderConfigYml(fs.readFileSync(aiderConfigPath, "utf8"));
      aider.openaiApiBase = parsed.openaiApiBase;
      aider.anthropicApiBase = parsed.anthropicApiBase;
      aider.verifySsl = parsed.verifySsl;
      if (aider.verifySsl === false) {
        issues.push({
          severity: "warn",
          code: "AIDER_SSL_DISABLED",
          variable: "aider.verify-ssl",
          message: "~/.aider.conf.yml sets verify-ssl: false, disabling TLS certificate verification.",
          hint: "Prefer NODE_EXTRA_CA_CERTS / SSL_CERT_FILE over disabling TLS verification."
        });
      }
      if (aider.openaiApiBase || aider.anthropicApiBase) {
        issues.push({
          severity: "info",
          code: "AIDER_CUSTOM_BASE_URL",
          variable: "aider.api-base",
          message: `~/.aider.conf.yml sets a custom API base (${[aider.openaiApiBase, aider.anthropicApiBase].filter(Boolean).join(", ")}).`,
          hint: "Verify the custom endpoint is reachable when troubleshooting Aider timeouts."
        });
      }
    } catch {
      // Ignore unreadable file errors gracefully
    }
  }

  // 7. Continue ~/.continue/config.json
  const continueDev = { found: false, path: continueConfigPath, proxy: null, caBundlePath: null, verifySsl: null };
  if (fs.existsSync(continueConfigPath)) {
    continueDev.found = true;
    try {
      const parsed = parseIdeSettingsJson(continueConfigPath);
      const reqOpts = parsed?.requestOptions && typeof parsed.requestOptions === "object" ? parsed.requestOptions : {};
      const rawProxy = typeof reqOpts.proxy === "string" ? reqOpts.proxy.trim() : "";
      if (rawProxy) {
        continueDev.proxy = redactUrl(rawProxy);
        if (shellEffectiveProxy && shellEffectiveProxy !== rawProxy) {
          issues.push({
            severity: "warn",
            code: "CONTINUE_PROXY_CONFLICT",
            variable: "continue.requestOptions.proxy",
            message: `Continue requestOptions.proxy (${continueDev.proxy}) differs from the current shell proxy.`,
            hint: "Align Continue's requestOptions.proxy with HTTPS_PROXY."
          });
        }
      }
      if (typeof reqOpts.verifySsl === "boolean") {
        continueDev.verifySsl = reqOpts.verifySsl;
      }
      if (typeof reqOpts.caBundlePath === "string" && reqOpts.caBundlePath.trim()) {
        const caPath = reqOpts.caBundlePath.trim();
        continueDev.caBundlePath = caPath;
        if (!fs.existsSync(caPath)) {
          issues.push({
            severity: "error",
            code: "CA_CERT_MISSING",
            variable: "continue.caBundlePath",
            message: `continue.caBundlePath points to a missing file: ${caPath}`,
            hint: "Restore the CA bundle PEM file or remove requestOptions.caBundlePath from ~/.continue/config.json."
          });
        }
      }
    } catch {
      issues.push({
        severity: "warn",
        code: "CONTINUE_CONFIG_INVALID_JSON",
        variable: continueConfigPath,
        message: "Could not parse ~/.continue/config.json as valid JSON.",
        hint: "Check ~/.continue/config.json for syntax errors."
      });
    }
  }

  if (systemProxy?.enabled && !hasShellProxy) {
    const detectedTarget = systemProxy.httpsProxy || systemProxy.httpProxy || systemProxy.socksProxy;
    issues.push({
      severity: "warn",
      code: "SYSTEM_PROXY_NOT_IN_SHELL",
      variable: "OS_SYSTEM_PROXY",
      message: `OS system proxy is enabled (${detectedTarget}), but HTTP_PROXY / HTTPS_PROXY are unset in this terminal.`,
      hint: "Browsers read the OS system proxy automatically, while Node.js CLIs in terminals require explicit proxy env vars."
    });
  }

  return {
    claude: {
      found: claudeFound,
      path: claudeSettingsPath,
      env: claudeEnv
    },
    codex: {
      found: codexFound,
      path: codexConfigPath,
      modelProvider: codexConfig.modelProvider,
      baseUrl: codexConfig.baseUrl
    },
    gemini: {
      found: geminiFound,
      path: geminiSettingsPath,
      proxy: geminiProxy,
      env: geminiEnv
    },
    cursor,
    windsurf,
    aider,
    continueDev,
    issues
  };
}
