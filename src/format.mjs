function padRight(text, width) {
  const str = String(text ?? "");
  return str.length >= width ? `${str} ` : str + " ".repeat(width - str.length);
}

function formatMs(value) {
  return value === null || value === undefined ? "-" : `${value}ms`;
}

/**
 * Format audit and probe results into readable terminal text.
 */
export function formatReport({ envAudit, probes = [], envOnly = false }) {
  const lines = [];
  lines.push("ai-api-check");
  lines.push("============");
  lines.push("");

  lines.push("1. Proxy & AI Environment Audit");
  const varEntries = Object.entries(envAudit.variables);
  if (varEntries.length === 0) {
    lines.push("  (no proxy or custom AI base URL variables set)");
  } else {
    for (const [key, val] of varEntries) {
      lines.push(`  ${padRight(key, 24)} ${val}`);
    }
  }

  lines.push("");
  if (envAudit.issues.length === 0) {
    lines.push("  OK: no proxy environment conflicts detected.");
  } else {
    for (const issue of envAudit.issues) {
      const tag = issue.severity.toUpperCase();
      lines.push(`  [${tag}] ${issue.code}: ${issue.message}`);
      lines.push(`         Hint: ${issue.hint}`);
    }
  }

  if (!envOnly) {
    lines.push("");
    lines.push("2. Endpoint Connectivity & Handshake Latency");
    if (probes.length === 0) {
      lines.push("  (no endpoints probed)");
    } else {
      const header =
        "  " +
        padRight("Target", 14) +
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
          padRight(item.name, 14) +
          padRight(resultCol, 12) +
          padRight(formatMs(item.dnsMs), 9) +
          padRight(formatMs(item.tcpMs), 9) +
          padRight(formatMs(item.tlsMs), 9) +
          padRight(formatMs(item.ttfbMs), 9) +
          formatMs(item.totalMs);
        lines.push(row);

        if (item.viaProxy) {
          lines.push(`    via proxy: ${item.viaProxy}`);
        }
        if (item.tlsProtocol) {
          lines.push(`    tls: ${item.tlsProtocol} (alpn=${item.alpn || "http/1.1"})`);
        }
        if (!item.reachable && item.error) {
          lines.push(`    error: ${item.error}`);
        }
      }
    }
  }

  lines.push("");
  return lines.join("\n");
}
