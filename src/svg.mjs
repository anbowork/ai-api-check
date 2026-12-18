import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PKG_VERSION = require("../package.json").version;

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function pickBestPerUrl(probes) {
  const byUrl = new Map();
  for (const p of probes) {
    if (!byUrl.has(p.url)) byUrl.set(p.url, []);
    byUrl.get(p.url).push(p);
  }
  const picked = [];
  for (const list of byUrl.values()) {
    const okList = list.filter((p) => p.reachable);
    if (okList.length > 0) {
      okList.sort((a, b) => (a.totalMs ?? Infinity) - (b.totalMs ?? Infinity));
      picked.push(okList[0]);
    } else {
      picked.push(list[0]);
    }
  }
  return picked;
}

function computeGrade({ bestProbes, hasErrors }) {
  const hasUnreachable = bestProbes.some((p) => !p.reachable);
  if (hasErrors || hasUnreachable) {
    return { grade: "FAIL", color: "#F87171", bg: "#2C1418", border: "#DC2626" };
  }
  const latencies = bestProbes
    .map((p) => p.totalMs)
    .filter((v) => typeof v === "number" && Number.isFinite(v));
  const med = median(latencies);
  if (med === null) {
    return { grade: "OK", color: "#4ADE80", bg: "#0B291E", border: "#16A34A" };
  }
  if (med <= 200) return { grade: "A+", color: "#4ADE80", bg: "#0B291E", border: "#16A34A" };
  if (med <= 500) return { grade: "A", color: "#38BDF8", bg: "#0C2D48", border: "#0284C7" };
  if (med <= 1200) return { grade: "B", color: "#FACC15", bg: "#2B220B", border: "#CA8A04" };
  return { grade: "C", color: "#FB923C", bg: "#2E1A0E", border: "#EA580C" };
}

/**
 * Render a dark-slate shareable SVG diagnostic scorecard (zero external deps).
 */
export function formatSvgCard({
  version = PKG_VERSION,
  probes = [],
  envAudit = null,
  configAudit = null,
  localProxies = []
} = {}) {
  const bestProbes = pickBestPerUrl(probes);
  const allIssues = [...(envAudit?.issues || []), ...(configAudit?.issues || [])];
  const hasErrors = allIssues.some((i) => i.severity === "error");
  const { grade, color, bg, border } = computeGrade({ bestProbes, hasErrors });

  const maxRows = 12;
  const shown = bestProbes.slice(0, maxRows);
  const extraCount = Math.max(0, bestProbes.length - maxRows);
  const reachableCount = bestProbes.filter((p) => p.reachable).length;
  const fakeIpCount = bestProbes.filter((p) => p.fakeIpDetected).length;
  const mitmCount = bestProbes.filter((p) => p.suspiciousTlsIssuer).length;
  const maxMs = Math.max(
    100,
    ...shown.map((p) => (typeof p.totalMs === "number" ? p.totalMs : 0))
  );

  const width = 820;
  const rowH = 30;
  const headerH = 98;
  const tableStartY = 122;
  const extraH = extraCount > 0 ? 24 : 0;
  const footerH = 62;
  const height = tableStartY + Math.max(1, shown.length) * rowH + extraH + footerH;

  const lines = [];
  lines.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
  lines.push(`  <rect width="${width}" height="${height}" rx="16" fill="#0B1120"/>`);
  lines.push(`  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="15" fill="#0F172A" stroke="#1E293B" stroke-width="2"/>`);

  // Header
  lines.push(`  <text x="32" y="42" fill="#E2E8F0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="20" font-weight="700">ai-api-check v${escapeXml(version)}</text>`);
  const summaryParts = [`${reachableCount}/${bestProbes.length || 0} reachable`];
  if (allIssues.length > 0) summaryParts.push(`${allIssues.length} finding(s)`);
  if (fakeIpCount > 0) summaryParts.push(`Fake-IP: ${fakeIpCount}`);
  if (mitmCount > 0) summaryParts.push(`MITM: ${mitmCount}`);
  if (localProxies.length > 0) summaryParts.push(`Proxy ports: ${localProxies.length}`);
  lines.push(`  <text x="32" y="68" fill="#94A3B8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12.5">${escapeXml(summaryParts.join("  ·  "))}</text>`);

  // Grade pill
  lines.push(`  <rect x="${width - 118}" y="24" width="86" height="46" rx="10" fill="${bg}" stroke="${border}" stroke-width="1.5"/>`);
  lines.push(`  <text x="${width - 75}" y="54" text-anchor="middle" fill="${color}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="22" font-weight="700">${escapeXml(grade)}</text>`);

  lines.push(`  <line x1="32" y1="${headerH - 8}" x2="${width - 32}" y2="${headerH - 8}" stroke="#1E293B" stroke-width="1"/>`);

  // Table headers
  lines.push(`  <text x="36" y="${headerH + 14}" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">TARGET</text>`);
  lines.push(`  <text x="210" y="${headerH + 14}" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">STATUS</text>`);
  lines.push(`  <text x="322" y="${headerH + 14}" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">LATENCY</text>`);
  lines.push(`  <text x="${width - 36}" y="${headerH + 14}" text-anchor="end" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">TOTAL</text>`);

  if (shown.length === 0) {
    lines.push(`  <text x="36" y="${tableStartY + 20}" fill="#94A3B8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">Environment-only audit completed (${escapeXml(allIssues.length)} finding(s)).</text>`);
  } else {
    shown.forEach((item, idx) => {
      const y = tableStartY + idx * rowH;
      if (idx % 2 === 1) {
        lines.push(`  <rect x="24" y="${y}" width="${width - 48}" height="${rowH - 2}" rx="6" fill="#111C33"/>`);
      }
      const statusText = item.reachable ? `OK (${item.httpStatus})` : item.errorCode || "FAIL";
      const statusColor = item.reachable ? "#4ADE80" : "#F87171";
      const ms = typeof item.totalMs === "number" ? item.totalMs : null;
      const barMaxW = 340;
      const barW = ms !== null ? Math.max(8, Math.round((ms / maxMs) * barMaxW)) : 0;
      const barColor = !item.reachable ? "#DC2626" : ms <= 300 ? "#4ADE80" : ms <= 900 ? "#38BDF8" : "#FACC15";

      lines.push(`  <text x="36" y="${y + 19}" fill="#E2E8F0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13">${escapeXml(item.name)}</text>`);
      lines.push(`  <text x="210" y="${y + 19}" fill="${statusColor}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12.5" font-weight="600">${escapeXml(statusText)}</text>`);
      lines.push(`  <rect x="322" y="${y + 9}" width="${barMaxW}" height="10" rx="5" fill="#1E293B"/>`);
      if (barW > 0) {
        lines.push(`  <rect x="322" y="${y + 9}" width="${barW}" height="10" rx="5" fill="${barColor}"/>`);
      }
      lines.push(`  <text x="${width - 36}" y="${y + 19}" text-anchor="end" fill="#CBD5E1" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12.5">${escapeXml(ms !== null ? `${ms}ms` : "-")}</text>`);
    });
  }

  let footerY = tableStartY + Math.max(1, shown.length) * rowH;
  if (extraCount > 0) {
    lines.push(`  <text x="36" y="${footerY + 14}" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">+ ${extraCount} more endpoint(s) checked</text>`);
    footerY += extraH;
  }

  lines.push(`  <line x1="32" y1="${footerY + 10}" x2="${width - 32}" y2="${footerY + 10}" stroke="#1E293B" stroke-width="1"/>`);
  lines.push(`  <text x="36" y="${footerY + 38}" fill="#64748B" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">Generated by npx @anbowork/ai-api-check</text>`);
  lines.push(`  <text x="${width - 36}" y="${footerY + 38}" text-anchor="end" fill="#38BDF8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12">anbowork.com/tools/ai-api-check</text>`);
  lines.push(`</svg>\n`);
  return lines.join("\n");
}
