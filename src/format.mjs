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

/**
 * Format audit, config, A/B probe, and shell fix results into readable terminal text.
 */
export function formatReport({
  version = "0.2.1",
  envAudit,
  configAudit = null,
  systemProxy = null,
  probes = [],
  fixCommands = [],
  envOnly = false
}) {
  const lines = [];
  lines.push(`ai-api-check v${version}`);
  lines.push("=".repeat(`ai-api-check v${version}`.length));
  lines.push("");

  lines.push("1. Proxy & AI Environment Audit");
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

  if (configAudit) {
    lines.push("");
    lines.push("2. Local CLI Config Inspection (No Keys Read)");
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
  }

  const allIssues = combineIssues(envAudit, configAudit);
  lines.push("");
  if (allIssues.length === 0) {
    lines.push("  OK: no proxy environment or CLI config conflicts detected.");
  } else {
    for (const issue of allIssues) {
      const tag = issue.severity.toUpperCase();
      lines.push(`  [${tag}] ${issue.code}: ${issue.message}`);
      lines.push(`         Hint: ${issue.hint}`);
    }
  }

  if (!envOnly) {
    lines.push("");
    lines.push("3. Endpoint Connectivity & Handshake Latency");
    if (probes.length === 0) {
      lines.push("  (no endpoints probed)");
    } else {
      const header =
        "  " +
        padRight("Mode", 8) +
        padRight("Target", 13) +
        padRight("Result", 12) +
        padRight("DNS", 9) +
        padRight("TCP", 9) +
        padRight("TLS", 9) +
        padRight("TTFB", 9) +
        "Total";
      lines.push(header);
      lines.push("  " + "-".repeat(header.length - 2));

      for (const item of probes) {
        const resultCol = item.reachable ? `OK (${item.httpStatus})` : item.errorCode || "FAIL";
        const row =
          "  " +
          padRight(item.mode || (item.viaProxy ? "proxy" : "direct"), 8) +
          padRight(item.name, 13) +
          padRight(resultCol, 12) +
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
        if (item.tlsIssuer) details.push(`issuer=${item.tlsIssuer}`);
        if (details.length > 0) {
          lines.push(`    ${details.join(" | ")}`);
        }
        if (!item.reachable && item.error) {
          lines.push(`    error: ${item.error}`);
        }
      }
    }
  }

  if (fixCommands.length > 0) {
    lines.push("");
    lines.push("4. Suggested Fix Commands");
    for (const item of fixCommands) {
      lines.push(`  # ${item.title}`);
      for (const cmd of item.commands) {
        lines.push(`  ${cmd}`);
      }
    }
  }

  lines.push("");
  return lines.join("\n");
}

/**
 * Format a redacted GitHub-Issue-ready Markdown report.
 */
export function formatMarkdownReport({
  version = "0.2.1",
  envAudit,
  configAudit = null,
  systemProxy = null,
  probes = [],
  fixCommands = [],
  envOnly = false
}) {
  const lines = [];
  lines.push(`### AI API Connectivity Diagnostic (\`ai-api-check\` v${version})`);
  lines.push("");
  lines.push(`- **Platform / Node**: \`${process.platform}\` / \`${process.version}\``);

  if (systemProxy) {
    const sysText = systemProxy.enabled
      ? `Enabled (${[systemProxy.httpProxy, systemProxy.httpsProxy, systemProxy.socksProxy].filter(Boolean).join(", ")})`
      : "Disabled / Not Detected";
    lines.push(`- **OS System Proxy**: ${sysText}`);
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
    lines.push("| Mode | Target | Result | DNS | TCP | TLS | TTFB | Total | Issuer |");
    lines.push("|---|---|---|---|---|---|---|---|---|");
    for (const item of probes) {
      const resultCol = item.reachable ? `OK (${item.httpStatus})` : `\`${item.errorCode || "FAIL"}\``;
      lines.push(
        `| ${item.mode || "direct"} | ${item.name} | ${resultCol} | ${formatMs(item.dnsMs)} | ${formatMs(item.tcpMs)} | ${formatMs(item.tlsMs)} | ${formatMs(item.ttfbMs)} | ${formatMs(item.totalMs)} | ${item.tlsIssuer || "-"} |`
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
