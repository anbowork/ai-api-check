const PROXY_PAIRS = [
  ["HTTP_PROXY", "http_proxy"],
  ["HTTPS_PROXY", "https_proxy"],
  ["ALL_PROXY", "all_proxy"],
  ["NO_PROXY", "no_proxy"]
];

const PROXY_URL_VARS = [
  "HTTP_PROXY",
  "http_proxy",
  "HTTPS_PROXY",
  "https_proxy",
  "ALL_PROXY",
  "all_proxy"
];

const CUSTOM_BASE_URL_VARS = [
  "ANTHROPIC_BASE_URL",
  "OPENAI_BASE_URL",
  "OPENAI_API_BASE",
  "AZURE_OPENAI_ENDPOINT",
  "GEMINI_API_BASE_URL",
  "GOOGLE_GEMINI_BASE_URL",
  "XAI_BASE_URL",
  "META_AI_BASE_URL",
  "MISTRAL_BASE_URL",
  "COHERE_BASE_URL",
  "PERPLEXITY_BASE_URL",
  "AI21_BASE_URL",
  "OPENROUTER_BASE_URL",
  "GROQ_BASE_URL",
  "TOGETHER_BASE_URL",
  "FIREWORKS_BASE_URL",
  "CEREBRAS_BASE_URL",
  "SAMBANOVA_BASE_URL",
  "DEEPINFRA_BASE_URL",
  "VOYAGE_BASE_URL",
  "HF_ENDPOINT",
  "REPLICATE_BASE_URL",
  "FAL_BASE_URL",
  "ELEVENLABS_BASE_URL",
  "DEEPGRAM_BASE_URL",
  "DEEPSEEK_BASE_URL"
];

const EXTRA_NODE_VARS = ["NODE_USE_ENV_PROXY", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE"];

const SOCKS_PROTOCOLS = new Set(["socks:", "socks4:", "socks4a:", "socks5:", "socks5h:"]);

/**
 * Redact username and password from a URL string without throwing on malformed input.
 */
export function redactUrl(raw) {
  if (typeof raw !== "string") return raw;
  const trimmed = raw.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) {
      const auth = parsed.password ? "***:***" : "***";
      const port = parsed.port ? `:${parsed.port}` : "";
      const path = parsed.pathname === "/" && !trimmed.endsWith("/") && !parsed.search && !parsed.hash
        ? ""
        : `${parsed.pathname}${parsed.search}${parsed.hash}`;
      return `${parsed.protocol}//${auth}@${parsed.hostname}${port}${path}`;
    }
    return trimmed;
  } catch {
    return trimmed.replace(/(\/\/)([^/@\s]+)@/g, "$1***@");
  }
}

function stripPort(entry) {
  if (entry.startsWith("[")) {
    const endBracket = entry.indexOf("]");
    if (endBracket !== -1) {
      return entry.slice(1, endBracket);
    }
  }
  const colonIdx = entry.lastIndexOf(":");
  if (colonIdx !== -1 && entry.indexOf(":") === colonIdx) {
    return entry.slice(0, colonIdx);
  }
  return entry;
}

/**
 * Evaluate whether a hostname matches a comma-separated NO_PROXY / no_proxy rule list.
 */
export function matchesNoProxy(hostname, noProxyValue) {
  const host = String(hostname || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (!host || typeof noProxyValue !== "string" || !noProxyValue.trim()) {
    return false;
  }

  const entries = noProxyValue
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  for (const rawEntry of entries) {
    if (rawEntry === "*") return true;
    const entry = stripPort(rawEntry);
    if (!entry) continue;

    if (entry.startsWith(".")) {
      const suffix = entry.slice(1);
      if (suffix && (host === suffix || host.endsWith(`.${suffix}`))) {
        return true;
      }
    } else if (host === entry || host.endsWith(`.${entry}`)) {
      return true;
    }
  }

  return false;
}

function tryParseUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return null;
  }
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

/**
 * Audit proxy and AI endpoint environment variables for common Node.js CLI pitfalls.
 */
export function auditProxyEnv(env = process.env) {
  const variables = {};
  const issues = [];

  for (const [upper, lower] of PROXY_PAIRS) {
    if (env[upper] !== undefined && String(env[upper]).trim() !== "") {
      variables[upper] = upper === "NO_PROXY" ? String(env[upper]).trim() : redactUrl(env[upper]);
    }
    if (env[lower] !== undefined && String(env[lower]).trim() !== "") {
      variables[lower] = lower === "no_proxy" ? String(env[lower]).trim() : redactUrl(env[lower]);
    }

    const upperRaw = typeof env[upper] === "string" ? env[upper].trim() : "";
    const lowerRaw = typeof env[lower] === "string" ? env[lower].trim() : "";
    if (upperRaw && lowerRaw && upperRaw !== lowerRaw) {
      issues.push({
        severity: "warn",
        code: "CASE_CONFLICT",
        variable: `${upper} / ${lower}`,
        message: `${upper} and ${lower} are both set with different values.`,
        hint: "Different tools prefer uppercase vs lowercase; align both or remove the duplicate."
      });
    }
  }

  for (const key of EXTRA_NODE_VARS) {
    if (env[key] !== undefined && String(env[key]).trim() !== "") {
      variables[key] = String(env[key]).trim();
    }
  }

  let hasAnyProxy = false;

  for (const key of PROXY_URL_VARS) {
    const raw = typeof env[key] === "string" ? env[key].trim() : "";
    if (!raw) continue;
    hasAnyProxy = true;

    const parsed = tryParseUrl(raw);
    if (!parsed) {
      issues.push({
        severity: "error",
        code: "INVALID_PROXY_URL",
        variable: key,
        message: `${key} is not a valid URL with an explicit scheme (got "${redactUrl(raw)}").`,
        hint: `Include the protocol scheme, for example http://127.0.0.1:7890.`
      });
      continue;
    }

    const proto = parsed.protocol.toLowerCase();
    if ((key === "HTTPS_PROXY" || key === "https_proxy") && proto === "https:") {
      issues.push({
        severity: "warn",
        code: "HTTPS_PROXY_SCHEME",
        variable: key,
        message: `${key} uses an https:// scheme, whereas most local proxy listeners expect http://.`,
        hint: "If your local proxy port speaks plain HTTP CONNECT, change the scheme from https:// to http://."
      });
    }

    if (SOCKS_PROTOCOLS.has(proto)) {
      issues.push({
        severity: "warn",
        code: "SOCKS_IN_NODE",
        variable: key,
        message: `${key} uses ${proto}, which curl supports but Node.js native fetch/undici does not handle natively.`,
        hint: "Use an http:// local proxy endpoint for Node.js CLIs, or route requests through a local HTTP CONNECT bridge."
      });
    }
  }

  const effectiveNoProxy = String(env.NO_PROXY ?? env.no_proxy ?? "").trim();
  if (hasAnyProxy) {
    const bypassLocalhost =
      matchesNoProxy("localhost", effectiveNoProxy) &&
      matchesNoProxy("127.0.0.1", effectiveNoProxy);
    if (!bypassLocalhost) {
      issues.push({
        severity: "warn",
        code: "NO_PROXY_MISSING_LOCALHOST",
        variable: "NO_PROXY",
        message: "Proxy variables are active, but NO_PROXY does not bypass both localhost and 127.0.0.1.",
        hint: "Set NO_PROXY=localhost,127.0.0.1,::1 so local MCP servers and browser OAuth callbacks stay direct."
      });
    }
  }

  if (hasAnyProxy && String(env.NODE_USE_ENV_PROXY ?? "").trim() === "0") {
    issues.push({
      severity: "info",
      code: "NODE_ENV_PROXY_DISABLED",
      variable: "NODE_USE_ENV_PROXY",
      message: "NODE_USE_ENV_PROXY=0 disables Node.js built-in proxy environment loading.",
      hint: "Remove NODE_USE_ENV_PROXY=0 if you want Node.js to honor HTTP_PROXY / HTTPS_PROXY."
    });
  }

  for (const key of CUSTOM_BASE_URL_VARS) {
    const raw = typeof env[key] === "string" ? env[key].trim() : "";
    if (!raw) continue;
    variables[key] = redactUrl(raw);

    const parsed = tryParseUrl(raw);
    if (!parsed) {
      issues.push({
        severity: "error",
        code: "INVALID_BASE_URL",
        variable: key,
        message: `${key} is not a valid HTTP/HTTPS URL.`,
        hint: "Verify the full base URL including https://."
      });
      continue;
    }

    const bypassed = matchesNoProxy(parsed.hostname, effectiveNoProxy);
    issues.push({
      severity: "info",
      code: "CUSTOM_BASE_URL_INFO",
      variable: key,
      message: `${key} overrides the official API host (${parsed.host})${hasAnyProxy ? (bypassed ? ", bypassed by NO_PROXY" : ", routed via proxy if respected") : ""}.`,
      hint: "Confirm this custom endpoint is intentional when troubleshooting direct provider connectivity."
    });
  }

  const errorCount = issues.filter((item) => item.severity === "error").length;
  const warnCount = issues.filter((item) => item.severity === "warn").length;

  return {
    variables,
    issues,
    summary: {
      hasAnyProxy,
      errorCount,
      warnCount,
      issueCount: issues.length
    }
  };
}
