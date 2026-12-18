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
 * Read-only audit of ~/.claude/settings.json, ~/.codex/config.toml, ~/.gemini/settings.json,
 * CA cert paths, and OS proxy sync. Strictly ignores and never outputs any API keys or tokens.
 */
export function auditCliConfigs({ homeDir = os.homedir(), env = process.env, systemProxy = null } = {}) {
  const issues = [];
  const claudeSettingsPath = path.join(homeDir, ".claude", "settings.json");
  const codexConfigPath = path.join(homeDir, ".codex", "config.toml");
  const geminiSettingsPath = path.join(homeDir, ".gemini", "settings.json");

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
    issues
  };
}
