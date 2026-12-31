import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PKG_VERSION = require("../package.json").version;

function padRight(text, width) {
  const str = String(text ?? "");
  return str.length >= width ? `${str} ` : str + " ".repeat(width - str.length);
}

function formatMs(value) {
  return value === null || value === undefined ? "-" : `${value}ms`;
}

function combineIssues(envAudit, configAudit) {
  return [...(envAudit?.issues || []), ...(configAudit?.issues || [])];
}

function paint(enabled, code, text) {
  return enabled ? `\x1b[${code}m${text}\x1b[0m` : text;
}

function summarizeVerdict({ allIssues, probes, envOnly }) {
  const errorIssues = allIssues.filter((i) => i.severity === "error");
  const warnIssues = allIssues.filter((i) => i.severity === "warn");

  let unreachableTargets = 0;
  if (!envOnly && probes.length > 0) {
    const byUrl = new Map();
    for (const p of probes) {
      if (!byUrl.has(p.url)) byUrl.set(p.url, []);
      byUrl.get(p.url).push(p);
    }
    for (const list of byUrl.values()) {
      if (!list.some((p) => p.reachable)) unreachableTargets += 1;
    }
  }

  if (errorIssues.length > 0 || unreachableTargets > 0) {
    const parts = [];
    if (errorIssues.length > 0) parts.push(`${errorIssues.length} error(s)`);
    if (unreachableTargets > 0) parts.push(`${unreachableTargets} unreachable target(s)`);
    if (warnIssues.length > 0) parts.push(`${warnIssues.length} warning(s)`);
    return { ok: false, text: `ACTION REQUIRED (${parts.join(", ")})` };
  }
  if (warnIssues.length > 0) {
    return { ok: true, text: `HEALTHY WITH WARNINGS (${warnIssues.length} warning(s))` };
  }
  return { ok: true, text: "HEALTHY" };
}

/**
 * Format audit, config, A/B probe, and shell fix results into readable terminal text.
 */
export function formatReport({
  version = PKG_VERSION,
  envAudit,
  configAudit = null,
  systemProxy = null,
  localProxies = [],
  probes = [],
  fixCommands = [],
  grade = null,
  envOnly = false,
  color = false
}) {
  const lines = [];
  const title = `ai-api-check v${version}`;
  lines.push(paint(color, "1;36", title));
  lines.push(paint(color, "90", "=".repeat(title.length)));
  lines.push("");

  lines.push(paint(color, "1;34", "1. Proxy & AI Environment Audit"));
  const varEntries = Object.entries(envAudit?.variables || {});
  if (varEntries.length === 0) {
    lines.push("  (no proxy or custom AI base URL variables set)");
  } else {
    for (const [key, val] of varEntries) {
      lines.push(`  ${padRight(key, 24)} ${val}`);
    }
  }

  if (systemProxy) {
    lines.push("");
    if (systemProxy.enabled) {
      const endpoints = [systemProxy.httpProxy, systemProxy.httpsProxy, systemProxy.socksProxy].filter(Boolean);
      lines.push(`  OS System Proxy (${systemProxy.source}): ENABLED -> ${[...new Set(endpoints)].join(", ")}`);
    } else if (systemProxy.source !== "none") {
      lines.push(`  OS System Proxy (${systemProxy.source}): disabled`);
    } else {
      lines.push("  OS System Proxy: not detected / unsupported");
    }
  }

  if (Array.isArray(localProxies) && localProxies.length > 0) {
    if (!systemProxy) lines.push("");
    const discovered = localProxies.map((p) => `${p.suggestedUrl} (${p.label})`).join(", ");
    lines.push(`  Local Proxy Ports: ${paint(color, "36", discovered)}`);
  }

  if (configAudit) {
    lines.push("");
    lines.push(paint(color, "1;34", "2. Local CLI Config Inspection (No Keys Read)"));
    if (configAudit.claude?.found) {
      const entries = Object.entries(configAudit.claude.env || {});
      lines.push(
        entries.length > 0
          ? `  Claude settings.json: ${entries.map(([k, v]) => `${k}=${v}`).join(" | ")}`
          : "  Claude settings.json: found (no proxy/base_url env overrides)"
      );
    } else {
      lines.push("  Claude settings.json: not found");
    }

    if (configAudit.codex?.found) {
      lines.push(
        configAudit.codex.baseUrl
          ? `  Codex config.toml: provider=${configAudit.codex.modelProvider || "default"}, base_url=${configAudit.codex.baseUrl}`
          : `  Codex config.toml: found (provider=${configAudit.codex.modelProvider || "default"}, official endpoint)`
      );
    } else {
      lines.push("  Codex config.toml: not found");
    }

    if (configAudit.gemini?.found) {
      const parts = [];
      if (configAudit.gemini.proxy) parts.push(`proxy=${configAudit.gemini.proxy}`);
      for (const [k, v] of Object.entries(configAudit.gemini.env || {})) {
        parts.push(`${k}=${v}`);
      }
      lines.push(
        parts.length > 0
          ? `  Gemini settings.json: ${parts.join(" | ")}`
          : "  Gemini settings.json: found (no proxy/base_url overrides)"
      );
    } else {
      lines.push("  Gemini settings.json: not found");
    }

    if (configAudit.cursor?.found) {
      const parts = [];
      if (configAudit.cursor.proxy) parts.push(`proxy=${configAudit.cursor.proxy}`);
      if (configAudit.cursor.disableHttp2 !== null) parts.push(`disableHttp2=${configAudit.cursor.disableHttp2}`);
      lines.push(
        parts.length > 0
          ? `  Cursor settings.json: ${parts.join(" | ")}`
          : "  Cursor settings.json: found (no proxy overrides)"
      );
    }

    if (configAudit.windsurf?.found) {
      lines.push(
        configAudit.windsurf.proxy
          ? `  Windsurf settings.json: proxy=${configAudit.windsurf.proxy}`
          : "  Windsurf settings.json: found (no proxy overrides)"
      );
    }

    if (configAudit.aider?.found) {
      const parts = [];
      if (configAudit.aider.openaiApiBase) parts.push(`openai-api-base=${configAudit.aider.openaiApiBase}`);
      if (configAudit.aider.anthropicApiBase) parts.push(`anthropic-api-base=${configAudit.aider.anthropicApiBase}`);
      if (configAudit.aider.verifySsl === false) parts.push("verify-ssl=false");
      lines.push(
        parts.length > 0
          ? `  Aider .aider.conf.yml: ${parts.join(" | ")}`
          : "  Aider .aider.conf.yml: found (defaults)"
      );
    }

    if (configAudit.continueDev?.found) {
      const parts = [];
      if (configAudit.continueDev.proxy) parts.push(`proxy=${configAudit.continueDev.proxy}`);
      if (configAudit.continueDev.verifySsl === false) parts.push("verifySsl=false");
      if (configAudit.continueDev.caBundlePath) parts.push(`caBundle=${configAudit.continueDev.caBundlePath}`);
      lines.push(
        parts.length > 0
          ? `  Continue config.json: ${parts.join(" | ")}`
          : "  Continue config.json: found (no proxy overrides)"
      );
    }
  }

  const allIssues = combineIssues(envAudit, configAudit);
  lines.push("");
  if (allIssues.length === 0) {
    lines.push(`  ${paint(color, "32", "OK")}: no proxy environment or CLI config conflicts detected.`);
  } else {
    for (const issue of allIssues) {
      const tag = issue.severity.toUpperCase();
      const tagColor = tag === "ERROR" ? "1;31" : tag === "WARN" ? "1;33" : "36";
      lines.push(`  ${paint(color, tagColor, `[${tag}]`)} ${issue.code}: ${issue.message}`);
      lines.push(paint(color, "90", `         Hint: ${issue.hint}`));
    }
  }

  if (!envOnly) {
    lines.push("");
    lines.push(paint(color, "1;34", "3. Endpoint Connectivity & Handshake Latency"));
    if (probes.length === 0) {
      lines.push("  (no endpoints probed)");
    } else {
      const targetColWidth = Math.max(
        15,
        Math.min(28, ...probes.map((p) => String(p.name || "").length + 2))
      );
      const header =
        "  " +
        padRight("Mode", 8) +
        padRight("Target", targetColWidth) +
        padRight("Result", 12) +
        padRight("DNS", 9) +
        padRight("TCP", 9) +
        padRight("TLS", 9) +
        padRight("TTFB", 9) +
        "Total";
      lines.push(paint(color, "1", header));
      lines.push(paint(color, "90", "  " + "-".repeat(header.length - 2)));

      for (const item of probes) {
        const rawResultCol = item.reachable ? `OK (${item.httpStatus})` : item.errorCode || "FAIL";
        const resultColPadded = padRight(rawResultCol, 12);
        const coloredResultCol = item.reachable
          ? paint(color, "32", resultColPadded)
          : paint(color, "31", resultColPadded);
        const row =
          "  " +
          padRight(item.mode || (item.viaProxy ? "proxy" : "direct"), 8) +
          padRight(item.name, targetColWidth) +
          coloredResultCol +
          padRight(formatMs(item.dnsMs), 9) +
          padRight(formatMs(item.tcpMs), 9) +
          padRight(formatMs(item.tlsMs), 9) +
          padRight(formatMs(item.ttfbMs), 9) +
          formatMs(item.totalMs);
        lines.push(row);

        const details = [];
        if (item.viaProxy) details.push(`proxy=${item.viaProxy}`);
        if (item.proxyConnectMs !== null && item.proxyConnectMs !== undefined) {
          details.push(`tunnel=${item.proxyConnectMs}ms`);
        }
        if (item.tlsProtocol) details.push(`tls=${item.tlsProtocol}`);
        if (item.cfPop) details.push(`pop=${item.cfPop}`);
        if (typeof item.h2Supported === "boolean") details.push(`h2=${item.h2Supported ? "yes" : "no"}`);
        if (item.proxyBuffered) details.push(paint(color, "33", "buffered=yes"));
        if (item.tlsIssuer) details.push(`issuer=${item.tlsIssuer}`);
        if (item.fakeIpDetected && item.resolvedIp) {
          details.push(paint(color, "33", `fake-ip=${item.resolvedIp} (TUN)`));
        }
        if (item.suspiciousTlsIssuer) {
          details.push(paint(color, "33", `mitm-cert=${item.suspiciousTlsIssuer}`));
        }
        if (details.length > 0) {
          lines.push(paint(color, "90", `    ${details.join(" | ")}`));
        }
        if (!item.reachable && item.error) {
          lines.push(paint(color, "31", `    error: ${item.error}`));
        }
      }
    }
  }

  if (fixCommands.length > 0) {
    lines.push("");
    lines.push(paint(color, "1;34", "4. Suggested Fix Commands"));
    for (const item of fixCommands) {
      lines.push(paint(color, "90", `  # ${item.title}`));
      for (const cmd of item.commands) {
        lines.push(paint(color, "36", `  ${cmd}`));
      }
    }
  }

  const verdict = summarizeVerdict({ allIssues, probes, envOnly });
  lines.push("");
  if (grade) {
    const gColor = grade.grade === "S" || grade.grade === "A" ? "1;32" : grade.grade === "B" ? "1;36" : "1;33";
    lines.push(`Grade:   ${paint(color, gColor, `${grade.grade} (${grade.score}/100)`)} - ${grade.summary}`);
  }
  lines.push(`Verdict: ${paint(color, verdict.ok ? "1;32" : "1;31", verdict.text)}`);
  lines.push("");
  return lines.join("\n");
}

/**
 * Format a redacted GitHub-Issue-ready Markdown report.
 */
export function formatMarkdownReport({
  version = PKG_VERSION,
  envAudit,
  configAudit = null,
  systemProxy = null,
  localProxies = [],
  probes = [],
  fixCommands = [],
  grade = null,
  envOnly = false
}) {
  const lines = [];
  lines.push(`### AI API Connectivity Diagnostic (\`ai-api-check\` v${version})`);
  lines.push("");
  lines.push(`- **Platform / Node**: \`${process.platform}\` / \`${process.version}\``);
  if (grade) {
    lines.push(`- **Health Grade**: **${grade.grade}** (${grade.score}/100) — ${grade.summary}`);
  }

  if (systemProxy) {
    const sysText = systemProxy.enabled
      ? `Enabled (${[systemProxy.httpProxy, systemProxy.httpsProxy, systemProxy.socksProxy].filter(Boolean).join(", ")})`
      : "Disabled / Not Detected";
    lines.push(`- **OS System Proxy**: ${sysText}`);
  }

  if (Array.isArray(localProxies) && localProxies.length > 0) {
    lines.push(
      `- **Local Proxy Ports**: ${localProxies.map((p) => `\`${p.suggestedUrl}\` (${p.label})`).join(", ")}`
    );
  }

  const varEntries = Object.entries(envAudit?.variables || {});
  if (varEntries.length > 0) {
    lines.push(`- **Active Env Vars (Redacted)**: ${varEntries.map(([k, v]) => `\`${k}=${v}\``).join(", ")}`);
  } else {
    lines.push("- **Active Env Vars (Redacted)**: none");
  }

  const allIssues = combineIssues(envAudit, configAudit);
  lines.push("");
  lines.push("#### Findings");
  if (allIssues.length === 0) {
    lines.push("- OK: No proxy environment or local CLI config conflicts detected.");
  } else {
    for (const issue of allIssues) {
      lines.push(`- **[${issue.severity.toUpperCase()}] \`${issue.code}\`**: ${issue.message}`);
    }
  }

  if (!envOnly && probes.length > 0) {
    lines.push("");
    lines.push("#### Connectivity Matrix");
    lines.push("");
    lines.push("| Mode | Target | Result | POP / H2 | DNS | TCP | TLS | TTFB | Total | Issuer |");
    lines.push("|---|---|---|---|---|---|---|---|---|---|");
    for (const item of probes) {
      const resultCol = item.reachable ? `OK (${item.httpStatus})` : `\`${item.errorCode || "FAIL"}\``;
      const edge = [
        item.cfPop || null,
        typeof item.h2Supported === "boolean" ? (item.h2Supported ? "H2" : "H1") : null
      ].filter(Boolean).join(" ") || "-";
      lines.push(
        `| ${item.mode || "direct"} | ${item.name} | ${resultCol} | ${edge} | ${formatMs(item.dnsMs)} | ${formatMs(item.tcpMs)} | ${formatMs(item.tlsMs)} | ${formatMs(item.ttfbMs)} | ${formatMs(item.totalMs)} | ${item.tlsIssuer || "-"} |`
      );
    }
  }

  if (fixCommands.length > 0) {
    lines.push("");
    lines.push("#### Suggested Fix Commands");
    lines.push("```text");
    for (const item of fixCommands) {
      lines.push(`# ${item.title}`);
      for (const cmd of item.commands) lines.push(cmd);
    }
    lines.push("```");
  }

  lines.push("");
  lines.push("<sub>Report generated by [@anbowork/ai-api-check](https://github.com/anbowork/ai-api-check)</sub>");
  lines.push("");
  return lines.join("\n");
}

const CATEGORY_LABELS = {
  foundation: "Foundation Labs",
  inference: "Inference & Routers",
  multimodal: "Multimodal & Audio/Video",
  cloud: "Cloud AI",
  dev: "AI Coding & Dev Platforms"
};

/**
 * Format the built-in provider registry grouped by category for --list-providers.
 */
export function formatProviderList({ version = PKG_VERSION, providers = [], color = false } = {}) {
  const lines = [];
  const title = `ai-api-check v${version} — Supported AI Providers (${providers.length})`;
  lines.push(paint(color, "1;36", title));
  lines.push(paint(color, "90", "=".repeat(title.length)));
  lines.push("");

  const grouped = new Map();
  for (const p of providers) {
    const cat = p.category || "other";
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(p);
  }

  for (const [category, list] of grouped.entries()) {
    const label = CATEGORY_LABELS[category] || category;
    lines.push(paint(color, "1;34", `[${category}] ${label}`));

    const idW = Math.max(15, ...list.map((p) => p.id.length + 2));
    const nameW = Math.max(15, ...list.map((p) => p.name.length + 2));
    const aliasW = Math.max(
      18,
      ...list.map((p) => (Array.isArray(p.aliases) && p.aliases.length > 0 ? p.aliases.join(", ").length : 1) + 2)
    );

    const header =
      "  " +
      padRight("Def", 5) +
      padRight("ID", idW) +
      padRight("Name", nameW) +
      padRight("Aliases", aliasW) +
      "Endpoint";
    lines.push(paint(color, "1", header));
    lines.push(paint(color, "90", "  " + "-".repeat(header.length - 2)));

    for (const p of list) {
      const defMark = p.isDefault ? paint(color, "32", padRight("*", 5)) : padRight("-", 5);
      const aliasesText = Array.isArray(p.aliases) && p.aliases.length > 0 ? p.aliases.join(", ") : "-";
      const row =
        "  " +
        defMark +
        padRight(p.id, idW) +
        padRight(p.name, nameW) +
        padRight(aliasesText, aliasW) +
        p.url;
      lines.push(row);
    }
    lines.push("");
  }

  lines.push(paint(color, "90", "Examples:"));
  lines.push(paint(color, "36", "  ai-api-check --provider cursor,copilot"));
  lines.push(paint(color, "36", "  ai-api-check --provider twitter,fb"));
  lines.push(paint(color, "36", "  ai-api-check --provider foundation"));
  lines.push(paint(color, "36", "  ai-api-check --all"));
  lines.push("");
  return lines.join("\n");
}

function roundStat(value) {
  return Math.max(0, Math.round(value * 10) / 10);
}

/**
 * Compute per-target packet-loss and min/avg/p95/max latency statistics from watch history.
 */
export function summarizeWatchStats(historyByKey) {
  const entries = historyByKey instanceof Map ? [...historyByKey.entries()] : Object.entries(historyByKey || {});
  const stats = [];

  for (const [key, samples] of entries) {
    if (!Array.isArray(samples) || samples.length === 0) continue;
    const first = samples[0];
    const okSamples = samples.filter((s) => s.reachable && typeof s.totalMs === "number");
    const times = okSamples.map((s) => s.totalMs).sort((a, b) => a - b);
    const sent = samples.length;
    const ok = okSamples.length;
    const lossPct = roundStat(((sent - ok) / sent) * 100);

    let minMs = null;
    let avgMs = null;
    let p95Ms = null;
    let maxMs = null;
    if (times.length > 0) {
      minMs = roundStat(times[0]);
      maxMs = roundStat(times[times.length - 1]);
      avgMs = roundStat(times.reduce((sum, v) => sum + v, 0) / times.length);
      const p95Idx = Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1);
      p95Ms = roundStat(times[p95Idx]);
    }

    stats.push({
      key,
      name: first.name,
      url: first.url,
      mode: first.mode || "direct",
      sent,
      ok,
      lossPct,
      minMs,
      avgMs,
      p95Ms,
      maxMs
    });
  }

  return stats;
}

/**
 * Format watch mode jitter & packet-loss summary table.
 */
export function formatWatchSummary(stats = [], { color = false } = {}) {
  const lines = [];
  lines.push("");
  lines.push(paint(color, "1;34", "Watch Summary (Latency & Loss)"));
  if (stats.length === 0) {
    lines.push("  (no samples collected)");
    lines.push("");
    return lines.join("\n");
  }

  const targetW = Math.max(15, Math.min(28, ...stats.map((s) => String(s.name || "").length + 2)));
  const header =
    "  " +
    padRight("Mode", 8) +
    padRight("Target", targetW) +
    padRight("OK/Sent", 10) +
    padRight("Loss", 8) +
    padRight("Min", 9) +
    padRight("Avg", 9) +
    padRight("P95", 9) +
    "Max";
  lines.push(paint(color, "1", header));
  lines.push(paint(color, "90", "  " + "-".repeat(header.length - 2)));

  for (const s of stats) {
    const lossStr = `${s.lossPct}%`;
    const coloredLoss =
      s.lossPct > 0 ? paint(color, "31", padRight(lossStr, 8)) : paint(color, "32", padRight(lossStr, 8));
    lines.push(
      "  " +
        padRight(s.mode, 8) +
        padRight(s.name, targetW) +
        padRight(`${s.ok}/${s.sent}`, 10) +
        coloredLoss +
        padRight(formatMs(s.minMs), 9) +
        padRight(formatMs(s.avgMs), 9) +
        padRight(formatMs(s.p95Ms), 9) +
        formatMs(s.maxMs)
    );
  }

  lines.push("");
  return lines.join("\n");
}
