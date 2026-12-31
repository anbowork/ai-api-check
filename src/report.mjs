import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PKG_VERSION = require("../package.json").version;

const PAGE_W = 595.28; // A4 width in pt
const PAGE_H = 841.89; // A4 height in pt
const MARGIN = 28;
const CONTENT_W = PAGE_W - MARGIN * 2;
const GRADE_ORDER = { D: 0, C: 1, B: 2, A: 3, S: 4 };

const COLORS = {
  brandDark: [0.059, 0.09, 0.165], // #0F172A
  brandBlue: [0.02, 0.506, 0.98], // #0581FA
  pageBg: [0.973, 0.98, 0.988], // #F8FAFC
  cardBg: [1, 1, 1],
  cardBorder: [0.886, 0.91, 0.941], // #E2E8F0
  rowAlt: [0.953, 0.965, 0.98], // #F3F6FA
  textDark: [0.059, 0.09, 0.165], // #0F172A
  textBody: [0.2, 0.255, 0.333], // #334155
  textMuted: [0.392, 0.455, 0.545], // #64748B
  white: [1, 1, 1],
  green: [0.063, 0.725, 0.506], // #10B981
  greenBg: [0.925, 0.992, 0.961], // #ECFDF5
  greenText: [0.024, 0.373, 0.275], // #065F46
  cyan: [0.024, 0.714, 0.831], // #06B6D4
  amber: [0.961, 0.62, 0.043], // #F59E0B
  amberBg: [1, 0.984, 0.922], // #FFFBEB
  amberText: [0.573, 0.251, 0.055], // #92400E
  red: [0.937, 0.267, 0.267], // #EF4444
  redBg: [0.996, 0.949, 0.949], // #FEF2F2
  redText: [0.6, 0.106, 0.106], // #991B1B
  slateBg: [0.945, 0.961, 0.976], // #F1F5F9
  slateText: [0.278, 0.333, 0.412] // #475569
};

export function compareGrades(actualGrade, minGrade) {
  const a = GRADE_ORDER[String(actualGrade || "").toUpperCase()] ?? -1;
  const b = GRADE_ORDER[String(minGrade || "").toUpperCase()] ?? -1;
  if (b < 0) return true;
  return a >= b;
}

function median(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function groupProbesByUrl(probes = []) {
  const byUrl = new Map();
  for (const p of probes) {
    if (!byUrl.has(p.url)) byUrl.set(p.url, []);
    byUrl.get(p.url).push(p);
  }
  return byUrl;
}

/**
 * Compute an overall S-D connectivity health score, deductions, and 6 status signals.
 */
export function computeHealthGrade({
  envAudit,
  configAudit = null,
  localProxies = [],
  probes = [],
  envOnly = false
} = {}) {
  const allIssues = [...(envAudit?.issues || []), ...(configAudit?.issues || [])];
  const errorIssues = allIssues.filter((i) => i.severity === "error");
  const warnIssues = allIssues.filter((i) => i.severity === "warn");

  let score = 100;
  const deductions = [];

  if (errorIssues.length > 0) {
    const pen = errorIssues.length * 20;
    score -= pen;
    deductions.push(`-${pen} (${errorIssues.length} config/env error${errorIssues.length > 1 ? "s" : ""})`);
  }
  if (warnIssues.length > 0) {
    const pen = warnIssues.length * 8;
    score -= pen;
    deductions.push(`-${pen} (${warnIssues.length} warning${warnIssues.length > 1 ? "s" : ""})`);
  }

  let unreachableTargets = 0;
  let totalTargets = 0;
  let hasFakeIp = false;
  let hasMitm = false;
  let medianLatencyMs = null;
  let h2Checked = false;
  let h2AnySupported = false;

  if (!envOnly && Array.isArray(probes) && probes.length > 0) {
    const byUrl = groupProbesByUrl(probes);
    totalTargets = byUrl.size;
    for (const list of byUrl.values()) {
      if (!list.some((p) => p.reachable)) {
        unreachableTargets += 1;
      }
    }

    if (unreachableTargets > 0 && totalTargets > 0) {
      const pen = Math.min(60, Math.round((unreachableTargets / totalTargets) * 60));
      score -= pen;
      deductions.push(`-${pen} (${unreachableTargets}/${totalTargets} unreachable)`);
    }

    const reachableProbes = probes.filter((p) => p.reachable);
    hasFakeIp = reachableProbes.some((p) => p.fakeIpDetected);
    hasMitm = reachableProbes.some((p) => Boolean(p.suspiciousTlsIssuer));

    if (hasFakeIp) {
      score -= 10;
      deductions.push("-10 (TUN Fake-IP detected)");
    }
    if (hasMitm) {
      score -= 15;
      deductions.push("-15 (MITM TLS issuer detected)");
    }

    const latencies = reachableProbes
      .map((p) => p.totalMs)
      .filter((v) => typeof v === "number" && Number.isFinite(v));
    medianLatencyMs = median(latencies);
    if (medianLatencyMs !== null) {
      if (medianLatencyMs > 1500) {
        score -= 16;
        deductions.push(`-16 (high median latency ${Math.round(medianLatencyMs)}ms)`);
      } else if (medianLatencyMs > 800) {
        score -= 8;
        deductions.push(`-8 (elevated median latency ${Math.round(medianLatencyMs)}ms)`);
      }
    }

    const streamProbes = reachableProbes.filter((p) => typeof p.h2Supported === "boolean");
    if (streamProbes.length > 0) {
      h2Checked = true;
      h2AnySupported = streamProbes.some((p) => p.h2Supported);
      if (!h2AnySupported) {
        score -= 5;
        deductions.push("-5 (no HTTP/2 ALPN support)");
      }
    }

    if (unreachableTargets === totalTargets && totalTargets > 0) {
      score = Math.min(score, 35);
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  let grade;
  if (score >= 92 && errorIssues.length === 0 && unreachableTargets === 0) {
    grade = "S";
  } else if (score >= 80) {
    grade = "A";
  } else if (score >= 65) {
    grade = "B";
  } else if (score >= 45) {
    grade = "C";
  } else {
    grade = "D";
  }

  const envHasError = (envAudit?.issues || []).some((i) => i.severity === "error");
  const envHasWarn = (envAudit?.issues || []).some((i) => i.severity === "warn");
  const cfgHasError = (configAudit?.issues || []).some((i) => i.severity === "error");
  const cfgHasWarn = (configAudit?.issues || []).some((i) => i.severity === "warn");
  const hasProxyVar = Object.keys(envAudit?.variables || {}).some((k) => /proxy/i.test(k));
  const proxyPortCount = Array.isArray(localProxies) ? localProxies.length : 0;

  const signals = [
    {
      label: envHasError ? "Env Error" : envHasWarn ? "Env Warn" : "Env Clean",
      status: envHasError ? "err" : envHasWarn ? "warn" : "ok"
    },
    {
      label: cfgHasError ? "IDE/CLI Err" : cfgHasWarn ? "IDE/CLI Warn" : "CLI Synced",
      status: cfgHasError ? "err" : cfgHasWarn ? "warn" : "ok"
    },
    {
      label: proxyPortCount > 0 ? `${proxyPortCount} Port${proxyPortCount > 1 ? "s" : ""}` : hasProxyVar ? "Proxy Set" : "Direct",
      status: "ok"
    },
    {
      label: hasFakeIp ? "Fake-IP" : "No Fake-IP",
      status: hasFakeIp ? "warn" : "ok"
    },
    {
      label: hasMitm ? "MITM Cert" : "Clean TLS",
      status: hasMitm ? "err" : "ok"
    },
    {
      label: envOnly
        ? "Env Only"
        : unreachableTargets > 0
          ? `${totalTargets - unreachableTargets}/${totalTargets} Up`
          : h2Checked && !h2AnySupported
            ? "No H2"
            : `${totalTargets}/${totalTargets} Up`,
      status: envOnly ? "ok" : unreachableTargets > 0 ? "err" : h2Checked && !h2AnySupported ? "warn" : "ok"
    }
  ];

  let summary;
  if (grade === "S") summary = "Optimal connectivity & clean configs";
  else if (grade === "A") summary = "Healthy with minor notes";
  else if (grade === "B") summary = "Usable, check warnings or latency";
  else if (grade === "C") summary = "Degraded, action recommended";
  else summary = "Critical connectivity or config errors";

  return { grade, score, summary, deductions, signals };
}

function maskIpv4InText(str) {
  return String(str).replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g, (match, a, b, c, d) => {
    const nums = [Number(a), Number(b), Number(c), Number(d)];
    if (nums.some((n) => n < 0 || n > 255)) return match;
    if (nums[0] === 127) return match; // keep loopback 127.0.0.1 readable
    return `${a}.${b}.*.*`;
  });
}

function maskUserPathInText(str) {
  return String(str)
    .replace(/[A-Za-z]:\\Users\\[^\\/"'\s)]+/gi, "~")
    .replace(/\/Users\/[^/"'\s)]+/g, "~")
    .replace(/\/home\/[^/"'\s)]+/g, "~");
}

function sanitizeShareValue(val) {
  if (typeof val === "string") {
    return maskIpv4InText(maskUserPathInText(val));
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeShareValue);
  }
  if (val && typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = sanitizeShareValue(v);
    }
    return out;
  }
  return val;
}

/**
 * Redact non-loopback IPv4 addresses (a.b.*.*) and local user home paths (~) for safe sharing.
 */
export function redactResultForShare(result) {
  const sanitized = sanitizeShareValue(result);
  sanitized.shared = true;
  return sanitized;
}

function rgbStr(rgb) {
  return rgb.map((v) => v.toFixed(3)).join(" ");
}

function pdfSafeText(raw, maxLen = 0) {
  let str = String(raw ?? "")
    .replaceAll("·", " - ")
    .replaceAll("—", " - ")
    .replaceAll("–", "-")
    .replaceAll("✓", "OK")
    .replaceAll("✗", "X")
    .replaceAll("⚠", "!")
    .replaceAll("≠", "!=")
    .replaceAll("→", "->")
    .replaceAll("…", "...");
  str = str.replace(/[^\x20-\x7E]/g, " ");
  str = str.replace(/\s+/g, " ").trim();
  if (maxLen > 0 && str.length > maxLen) {
    str = `${str.slice(0, Math.max(0, maxLen - 3))}...`;
  }
  return str.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function fmtMs(val) {
  return val === null || val === undefined ? "-" : `${val}ms`;
}

function fmtDate(d) {
  const dt = d instanceof Date ? d : new Date(d || Date.now());
  return dt.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function gradePalette(grade) {
  if (grade === "S" || grade === "A") return { bar: COLORS.green, bg: COLORS.greenBg, text: COLORS.greenText };
  if (grade === "B") return { bar: COLORS.cyan, bg: COLORS.slateBg, text: COLORS.brandBlue };
  if (grade === "C") return { bar: COLORS.amber, bg: COLORS.amberBg, text: COLORS.amberText };
  return { bar: COLORS.red, bg: COLORS.redBg, text: COLORS.redText };
}

class PdfPageBuilder {
  constructor() {
    this.ops = [];
  }

  y(topY) {
    return PAGE_H - topY;
  }

  fillRect(x, topY, w, h, rgb) {
    this.ops.push(`${rgbStr(rgb)} rg ${x.toFixed(2)} ${this.y(topY + h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  strokeRect(x, topY, w, h, rgb, lineWidth = 0.6) {
    this.ops.push(
      `${lineWidth.toFixed(2)} w ${rgbStr(rgb)} RG ${x.toFixed(2)} ${this.y(topY + h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`
    );
  }

  fillAndStrokeRect(x, topY, w, h, fillRgb, strokeRgb, lineWidth = 0.6) {
    this.ops.push(
      `${lineWidth.toFixed(2)} w ${rgbStr(fillRgb)} rg ${rgbStr(strokeRgb)} RG ${x.toFixed(2)} ${this.y(topY + h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B`
    );
  }

  text(x, topY, str, { font = "F1", size = 9, color = COLORS.textDark, maxLen = 0 } = {}) {
    const safe = pdfSafeText(str, maxLen);
    this.ops.push(
      `BT /${font} ${size.toFixed(1)} Tf ${rgbStr(color)} rg ${x.toFixed(2)} ${this.y(topY).toFixed(2)} Td (${safe}) Tj ET`
    );
  }

  textRight(rightX, topY, str, { font = "F1", size = 9, color = COLORS.textDark, maxLen = 0 } = {}) {
    const safe = pdfSafeText(str, maxLen);
    const unescaped = safe.replaceAll("\\(", "(").replaceAll("\\)", ")").replaceAll("\\\\", "\\");
    const widthFactor = font === "F3" ? 0.6 : font === "F2" ? 0.56 : 0.51;
    const estW = unescaped.length * size * widthFactor;
    this.text(Math.max(MARGIN, rightX - estW), topY, unescaped, { font, size, color });
  }

  sectionHeader(x, topY, w, title, badgeText = null) {
    this.fillRect(x, topY, 3, 12, COLORS.brandBlue);
    this.text(x + 8, topY + 9.5, title, { font: "F2", size: 8.5, color: COLORS.textDark });
    if (badgeText) {
      this.textRight(x + w, topY + 9.5, badgeText, { font: "F2", size: 7.5, color: COLORS.brandBlue });
    }
  }

  toStream() {
    return this.ops.join("\n");
  }
}

function summarizeCliRows(configAudit) {
  if (!configAudit) return [["Status", "Skipped (--no-config)"]];
  const rows = [];
  if (configAudit.claude?.found) {
    const n = Object.keys(configAudit.claude.env || {}).length;
    rows.push(["Claude Code", n > 0 ? `${n} env override(s)` : "Found (default)"]);
  } else {
    rows.push(["Claude Code", "Not found"]);
  }
  if (configAudit.codex?.found) {
    rows.push([
      "Codex CLI",
      configAudit.codex.baseUrl ? `Custom: ${configAudit.codex.baseUrl}` : `Provider: ${configAudit.codex.modelProvider || "default"}`
    ]);
  } else {
    rows.push(["Codex CLI", "Not found"]);
  }
  if (configAudit.gemini?.found) {
    rows.push(["Gemini CLI", configAudit.gemini.proxy ? `Proxy: ${configAudit.gemini.proxy}` : "Found (default)"]);
  } else {
    rows.push(["Gemini CLI", "Not found"]);
  }
  if (configAudit.cursor?.found) {
    const parts = [];
    if (configAudit.cursor.proxy) parts.push(`proxy=${configAudit.cursor.proxy}`);
    if (configAudit.cursor.disableHttp2 === true) parts.push("h2=off");
    rows.push(["Cursor IDE", parts.length > 0 ? parts.join(", ") : "Found (default)"]);
  } else {
    rows.push(["Cursor IDE", "Not found"]);
  }
  if (configAudit.windsurf?.found) {
    rows.push(["Windsurf IDE", configAudit.windsurf.proxy ? `Proxy: ${configAudit.windsurf.proxy}` : "Found (default)"]);
  } else {
    rows.push(["Windsurf IDE", "Not found"]);
  }
  if (configAudit.aider?.found) {
    const parts = [];
    if (configAudit.aider.openaiApiBase || configAudit.aider.anthropicApiBase) parts.push("custom base");
    if (configAudit.aider.verifySsl === false) parts.push("ssl=off");
    rows.push(["Aider", parts.length > 0 ? parts.join(", ") : "Found (default)"]);
  } else {
    rows.push(["Aider", "Not found"]);
  }
  if (configAudit.continueDev?.found) {
    const parts = [];
    if (configAudit.continueDev.proxy) parts.push(`proxy=${configAudit.continueDev.proxy}`);
    if (configAudit.continueDev.verifySsl === false) parts.push("ssl=off");
    rows.push(["Continue", parts.length > 0 ? parts.join(", ") : "Found (default)"]);
  } else {
    rows.push(["Continue", "Not found"]);
  }
  return rows;
}

function drawProbeTableChunk(pb, x, topY, w, rows, title = "04  AI ENDPOINT LATENCY & EDGE MATRIX", badge = null) {
  const rowH = 16;
  const headerH = 16;
  const boxH = 30 + headerH + Math.max(rows.length, 1) * rowH + 8;
  pb.fillAndStrokeRect(x, topY, w, boxH, COLORS.cardBg, COLORS.cardBorder, 0.6);
  pb.sectionHeader(x + 10, topY + 10, w - 20, title, badge);

  const tblX = x + 10;
  const tblW = w - 20;
  let curY = topY + 28;
  pb.fillRect(tblX, curY, tblW, headerH, COLORS.slateBg);

  const cols = {
    mode: tblX + 5,
    target: tblX + 46,
    status: tblX + 150,
    edge: tblX + 218,
    dns: tblX + 294,
    tcp: tblX + 340,
    tls: tblX + 386,
    ttfb: tblX + 432,
    total: tblX + tblW - 6
  };
  pb.text(cols.mode, curY + 11, "MODE", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.text(cols.target, curY + 11, "TARGET", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.text(cols.status, curY + 11, "STATUS", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.text(cols.edge, curY + 11, "POP / H2", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.text(cols.dns, curY + 11, "DNS", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.text(cols.tcp, curY + 11, "TCP", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.text(cols.tls, curY + 11, "TLS", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.text(cols.ttfb, curY + 11, "TTFB", { font: "F2", size: 6.7, color: COLORS.textMuted });
  pb.textRight(cols.total, curY + 11, "TOTAL", { font: "F2", size: 6.7, color: COLORS.textMuted });
  curY += headerH;

  if (rows.length === 0) {
    pb.text(cols.mode, curY + 11, "No network probes executed (--env-only).", {
      font: "F1",
      size: 7.4,
      color: COLORS.textMuted
    });
    curY += rowH;
  } else {
    for (let i = 0; i < rows.length; i += 1) {
      const p = rows[i];
      if (i % 2 === 1) pb.fillRect(tblX, curY, tblW, rowH, COLORS.rowAlt);

      pb.text(cols.mode, curY + 11, p.mode || (p.viaProxy ? "proxy" : "direct"), {
        font: "F3",
        size: 6.7,
        color: COLORS.textMuted,
        maxLen: 8
      });
      pb.text(cols.target, curY + 11, p.name || p.url, {
        font: "F2",
        size: 7.1,
        color: COLORS.textDark,
        maxLen: 20
      });

      const statusTxt = p.reachable ? `OK ${p.httpStatus}` : p.errorCode || "FAIL";
      const pillBg = p.reachable ? COLORS.greenBg : COLORS.redBg;
      const pillFg = p.reachable ? COLORS.greenText : COLORS.redText;
      const pillW = Math.min(62, Math.max(36, statusTxt.length * 4.4 + 8));
      pb.fillRect(cols.status, curY + 2.5, pillW, 11, pillBg);
      pb.text(cols.status + 4, curY + 10.5, statusTxt, { font: "F2", size: 6.4, color: pillFg, maxLen: 12 });

      const edgeParts = [];
      if (p.cfPop) edgeParts.push(p.cfPop);
      if (p.h2Supported === true) edgeParts.push("H2");
      else if (p.h2Supported === false) edgeParts.push("H1");
      if (p.fakeIpDetected) edgeParts.push("FAKE");
      if (p.suspiciousTlsIssuer) edgeParts.push("MITM");
      pb.text(cols.edge, curY + 11, edgeParts.join(" ") || "-", {
        font: "F3",
        size: 6.5,
        color: p.suspiciousTlsIssuer ? COLORS.redText : p.fakeIpDetected ? COLORS.amberText : COLORS.textBody,
        maxLen: 12
      });

      pb.text(cols.dns, curY + 11, fmtMs(p.dnsMs), { font: "F3", size: 6.6, color: COLORS.textBody });
      pb.text(cols.tcp, curY + 11, fmtMs(p.tcpMs), { font: "F3", size: 6.6, color: COLORS.textBody });
      pb.text(cols.tls, curY + 11, fmtMs(p.tlsMs), { font: "F3", size: 6.6, color: COLORS.textBody });
      pb.text(cols.ttfb, curY + 11, fmtMs(p.ttfbMs), { font: "F3", size: 6.6, color: COLORS.textBody });
      pb.textRight(cols.total, curY + 11, fmtMs(p.totalMs), { font: "F3", size: 6.6, color: COLORS.textDark });
      curY += rowH;
    }
  }

  pb.strokeRect(tblX, topY + 28, tblW, curY - (topY + 28), COLORS.cardBorder, 0.5);
  return boxH;
}

function drawFooter(pb, pageNum, totalPages) {
  pb.text(MARGIN, PAGE_H - 16, `Generated by @anbowork/ai-api-check v${PKG_VERSION} (Zero-dependency local diagnostics)`, {
    font: "F1",
    size: 7,
    color: COLORS.textMuted
  });
  const rightText =
    totalPages > 1
      ? `Page ${pageNum}/${totalPages}  |  https://www.anbowork.com/tools/ai-api-check`
      : "https://www.anbowork.com/tools/ai-api-check";
  pb.textRight(PAGE_W - MARGIN, PAGE_H - 16, rightText, { font: "F1", size: 7, color: COLORS.brandBlue });
}

/**
 * Generate a zero-dependency vector PDF 1.4 5-section diagnostic report buffer.
 * Automatically paginates probe tables when more than 14 probe rows are present.
 */
export function generatePdfReport(result, options = {}) {
  const data = options.share ? redactResultForShare(result) : result || {};
  const generatedAt = fmtDate(options.generatedAt || new Date());
  const grade =
    data.grade ||
    computeHealthGrade({
      envAudit: data.envAudit,
      configAudit: data.configAudit,
      localProxies: data.localProxies,
      probes: data.probes,
      envOnly: data.envOnly
    });
  const probes = Array.isArray(data.probes) ? data.probes : [];
  const firstChunk = probes.slice(0, 14);
  const restChunks = [];
  for (let i = 14; i < probes.length; i += 34) {
    restChunks.push(probes.slice(i, i + 34));
  }
  const totalPages = 1 + restChunks.length;
  const pageStreams = [];

  // Page 1
  const pb = new PdfPageBuilder();
  pb.fillRect(0, 0, PAGE_W, PAGE_H, COLORS.pageBg);

  // Header Banner
  pb.fillRect(0, 0, PAGE_W, 82, COLORS.brandDark);
  pb.fillRect(0, 79, PAGE_W, 3, COLORS.brandBlue);
  pb.text(MARGIN, 29, "AI-API-CHECK DIAGNOSTIC REPORT", { font: "F2", size: 15.5, color: COLORS.white });
  pb.text(
    MARGIN,
    47,
    `Version v${data.version || PKG_VERSION}  |  Platform: ${process.platform} (${process.version})`,
    { font: "F1", size: 8.5, color: [0.796, 0.835, 0.882] }
  );
  pb.text(
    MARGIN,
    62,
    `Generated: ${generatedAt}${data.shared ? "  |  Privacy Mode: IP & Paths Masked" : ""}`,
    { font: "F1", size: 7.5, color: [0.58, 0.639, 0.722] }
  );

  // Grade Box
  const gp = gradePalette(grade.grade);
  const gBoxX = PAGE_W - MARGIN - 134;
  pb.fillAndStrokeRect(gBoxX, 14, 134, 52, [0.118, 0.161, 0.231], gp.bar, 1.2);
  pb.text(gBoxX + 12, 50, grade.grade, { font: "F2", size: 30, color: gp.bar });
  pb.text(gBoxX + 44, 33, `${grade.score}/100`, { font: "F2", size: 12, color: COLORS.white });
  pb.text(gBoxX + 44, 48, grade.summary, { font: "F1", size: 6.5, color: [0.796, 0.835, 0.882], maxLen: 22 });

  // Row 1: Card 01 & Card 02
  let curY = 96;
  const gap = 12;
  const halfW = (CONTENT_W - gap) / 2;
  const card1H = 148;

  // Card 01: Proxy & Env Audit
  pb.fillAndStrokeRect(MARGIN, curY, halfW, card1H, COLORS.cardBg, COLORS.cardBorder, 0.6);
  pb.sectionHeader(MARGIN + 10, curY + 10, halfW - 20, "01  PROXY & ENVIRONMENT AUDIT");
  const envEntries = Object.entries(data.envAudit?.variables || {}).slice(0, 4);
  const envRows = [];
  if (envEntries.length === 0) {
    envRows.push(["Env Vars", "None set (direct shell)"]);
  } else {
    for (const [k, v] of envEntries) envRows.push([k, String(v)]);
  }
  const sysProxy = data.systemProxy;
  envRows.push([
    "OS Proxy",
    sysProxy?.enabled
      ? `ON (${sysProxy.httpsProxy || sysProxy.httpProxy || sysProxy.socksProxy || sysProxy.source})`
      : "Disabled / not detected"
  ]);
  const ports = Array.isArray(data.localProxies) ? data.localProxies : [];
  envRows.push([
    "Local Ports",
    ports.length > 0 ? ports.map((p) => `${p.port} (${p.label})`).join(", ") : "None detected"
  ]);
  let eY = curY + 34;
  for (const [k, v] of envRows.slice(0, 7)) {
    pb.text(MARGIN + 12, eY, k, { font: "F2", size: 7.0, color: COLORS.textMuted, maxLen: 15 });
    pb.text(MARGIN + 78, eY, v, { font: "F3", size: 6.9, color: COLORS.textDark, maxLen: 34 });
    eY += 15.5;
  }

  // Card 02: 7 AI CLI & IDE Config Inspection
  const c2X = MARGIN + halfW + gap;
  pb.fillAndStrokeRect(c2X, curY, halfW, card1H, COLORS.cardBg, COLORS.cardBorder, 0.6);
  pb.sectionHeader(c2X + 10, curY + 10, halfW - 20, "02  AI CLI & IDE CONFIGS (NO KEYS)");
  const cliRows = summarizeCliRows(data.configAudit);
  let cY = curY + 34;
  for (const [k, v] of cliRows.slice(0, 7)) {
    pb.text(c2X + 12, cY, k, { font: "F2", size: 7.1, color: COLORS.textMuted });
    pb.text(c2X + 76, cY, v, { font: "F1", size: 7.2, color: COLORS.textDark, maxLen: 34 });
    cY += 15.5;
  }

  // Row 2: Card 03 Health & Signal Bar
  curY += card1H + 12;
  const card3H = grade.deductions.length > 0 ? 96 : 82;
  pb.fillAndStrokeRect(MARGIN, curY, CONTENT_W, card3H, COLORS.cardBg, COLORS.cardBorder, 0.6);
  pb.sectionHeader(
    MARGIN + 10,
    curY + 10,
    CONTENT_W - 20,
    "03  CONNECTIVITY HEALTH & SIGNAL BAR",
    `Score ${grade.score}/100 (${grade.grade})`
  );

  const barX = MARGIN + 12;
  const barY = curY + 32;
  const barW = CONTENT_W - 150;
  pb.fillRect(barX, barY, barW, 11, COLORS.slateBg);
  pb.fillRect(barX, barY, Math.max(2, (barW * grade.score) / 100), 11, gp.bar);
  pb.text(barX + barW + 10, barY + 8.5, `${grade.score}%  (${grade.grade})`, {
    font: "F2",
    size: 8.5,
    color: COLORS.textDark
  });

  const sigY = curY + 52;
  const sigGap = 6;
  const sigW = (CONTENT_W - 24 - sigGap * 5) / 6;
  for (let i = 0; i < grade.signals.length; i += 1) {
    const s = grade.signals[i];
    const sx = MARGIN + 12 + i * (sigW + sigGap);
    const bg = s.status === "ok" ? COLORS.greenBg : s.status === "warn" ? COLORS.amberBg : COLORS.redBg;
    const fg = s.status === "ok" ? COLORS.greenText : s.status === "warn" ? COLORS.amberText : COLORS.redText;
    const prefix = s.status === "ok" ? "OK " : "! ";
    pb.fillRect(sx, sigY, sigW, 17, bg);
    pb.text(sx + 5, sigY + 11.5, `${prefix}${s.label}`, { font: "F2", size: 6.5, color: fg, maxLen: 15 });
  }
  if (grade.deductions.length > 0) {
    pb.text(MARGIN + 12, curY + 84, `Deductions: ${grade.deductions.join(" | ")}`, {
      font: "F1",
      size: 7.0,
      color: COLORS.textMuted,
      maxLen: 112
    });
  }

  // Row 3: Card 04 Endpoint Matrix (first 14 rows)
  curY += card3H + 12;
  const okCount = firstChunk.filter((p) => p.reachable).length;
  const tableBadge =
    probes.length > 14
      ? `Showing 1-14 of ${probes.length} rows`
      : probes.length > 0
        ? `${okCount}/${probes.length} reachable`
        : "env-only";
  const card4H = drawProbeTableChunk(pb, MARGIN, curY, CONTENT_W, firstChunk, "04  AI ENDPOINT LATENCY & EDGE MATRIX", tableBadge);
  curY += card4H + 12;

  // Row 4: Card 05 Verdict & Suggested Fixes
  const fixes = Array.isArray(data.fixCommands) ? data.fixCommands : [];
  const allIssues = [...(data.envAudit?.issues || []), ...(data.configAudit?.issues || [])];
  const availH = Math.max(92, PAGE_H - 32 - curY);
  const card5H = Math.min(availH, 134);
  pb.fillAndStrokeRect(MARGIN, curY, CONTENT_W, card5H, COLORS.brandDark, COLORS.brandBlue, 0.8);
  pb.fillRect(MARGIN + 10, curY + 10, 3, 12, COLORS.brandBlue);
  pb.text(MARGIN + 18, curY + 19.5, "05  DIAGNOSTIC VERDICT & SUGGESTED FIXES", {
    font: "F2",
    size: 8.5,
    color: COLORS.white
  });

  const verdictLine = data.ok
    ? `HEALTHY (${grade.grade}, ${grade.score}/100) - ${grade.summary}`
    : `ACTION REQUIRED (${grade.grade}, ${grade.score}/100) - ${allIssues.length} finding(s) recorded`;
  pb.text(MARGIN + 12, curY + 37, verdictLine, {
    font: "F2",
    size: 8.4,
    color: data.ok ? [0.655, 0.953, 0.816] : [0.992, 0.878, 0.278],
    maxLen: 100
  });

  let vY = curY + 53;
  if (fixes.length > 0) {
    for (const fix of fixes.slice(0, 2)) {
      if (vY > curY + card5H - 22) break;
      pb.text(MARGIN + 12, vY, `# ${fix.title}`, { font: "F1", size: 6.9, color: [0.58, 0.639, 0.722], maxLen: 105 });
      vY += 11;
      for (const cmd of (fix.commands || []).slice(0, 2)) {
        if (vY > curY + card5H - 10) break;
        pb.text(MARGIN + 18, vY, cmd, { font: "F3", size: 6.8, color: [0.22, 0.741, 0.973], maxLen: 95 });
        vY += 10.5;
      }
      vY += 2;
    }
  } else if (allIssues.length > 0) {
    for (const issue of allIssues.slice(0, 3)) {
      if (vY > curY + card5H - 12) break;
      pb.text(MARGIN + 12, vY, `[${issue.severity.toUpperCase()}] ${issue.code}: ${issue.message}`, {
        font: "F1",
        size: 6.9,
        color: [0.886, 0.91, 0.941],
        maxLen: 108
      });
      vY += 12;
    }
  } else {
    pb.text(MARGIN + 12, vY, "No proxy environment or AI IDE/CLI configuration conflicts detected.", {
      font: "F1",
      size: 7.5,
      color: [0.796, 0.835, 0.882]
    });
  }

  drawFooter(pb, 1, totalPages);
  pageStreams.push(pb.toStream());

  // Continuation pages for --all (36 endpoints)
  let offset = 14;
  for (let i = 0; i < restChunks.length; i += 1) {
    const chunk = restChunks[i];
    const contPb = new PdfPageBuilder();
    contPb.fillRect(0, 0, PAGE_W, PAGE_H, COLORS.pageBg);
    contPb.fillRect(0, 0, PAGE_W, 46, COLORS.brandDark);
    contPb.fillRect(0, 43, PAGE_W, 3, COLORS.brandBlue);
    contPb.text(MARGIN, 28, "AI-API-CHECK DIAGNOSTIC REPORT  (CONTINUED)", {
      font: "F2",
      size: 12,
      color: COLORS.white
    });
    drawProbeTableChunk(
      contPb,
      MARGIN,
      62,
      CONTENT_W,
      chunk,
      "04  AI ENDPOINT LATENCY & EDGE MATRIX (CONTINUED)",
      `Rows ${offset + 1}-${offset + chunk.length} of ${probes.length}`
    );
    drawFooter(contPb, i + 2, totalPages);
    pageStreams.push(contPb.toStream());
    offset += chunk.length;
  }

  const objects = [];
  const addObj = (content) => {
    objects.push(content);
    return objects.length;
  };

  const catalogId = addObj("");
  const pagesId = addObj("");
  const f1Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const f3Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");

  const pageIds = [];
  for (const stream of pageStreams) {
    const streamLen = Buffer.byteLength(stream, "latin1");
    const contentId = addObj(`<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R /F3 ${f3Id} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const chunks = [];
  const offsets = [0];
  let byteOffset = 0;
  const pushStr = (s) => {
    const buf = Buffer.from(s, "latin1");
    chunks.push(buf);
    byteOffset += buf.length;
  };

  pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteOffset);
    pushStr(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefOffset = byteOffset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let i = 1; i <= objects.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.concat(chunks);
}

function escapeHtml(raw) {
  return String(raw ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Generate a self-contained zero-CDN print-ready 5-section HTML diagnostic report.
 */
export function generateHtmlReport(result, options = {}) {
  const data = options.share ? redactResultForShare(result) : result || {};
  const generatedAt = fmtDate(options.generatedAt || new Date());
  const grade =
    data.grade ||
    computeHealthGrade({
      envAudit: data.envAudit,
      configAudit: data.configAudit,
      localProxies: data.localProxies,
      probes: data.probes,
      envOnly: data.envOnly
    });
  const probes = Array.isArray(data.probes) ? data.probes : [];
  const allIssues = [...(data.envAudit?.issues || []), ...(data.configAudit?.issues || [])];
  const envEntries = Object.entries(data.envAudit?.variables || {});
  const cliRows = summarizeCliRows(data.configAudit);
  const fixes = Array.isArray(data.fixCommands) ? data.fixCommands : [];
  const gradeCls = grade.grade === "S" || grade.grade === "A" ? "grade-good" : grade.grade === "B" ? "grade-mid" : "grade-bad";

  const envHtml =
    envEntries.length > 0
      ? envEntries.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd class="mono">${escapeHtml(v)}</dd>`).join("")
      : `<dt>Env Vars</dt><dd class="muted">None set</dd>`;

  const portsText =
    Array.isArray(data.localProxies) && data.localProxies.length > 0
      ? data.localProxies.map((p) => `${p.suggestedUrl} (${p.label})`).join(", ")
      : "None detected";

  const cliHtml = cliRows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join("");

  const pillsHtml = grade.signals
    .map((s) => `<span class="pill pill-${s.status}">${s.status === "ok" ? "✓" : "!"} ${escapeHtml(s.label)}</span>`)
    .join("");

  const probeRowsHtml =
    probes.length === 0
      ? `<tr><td colspan="9" class="muted">No probes executed (--env-only)</td></tr>`
      : probes
          .map((p) => {
            const edgeParts = [];
            if (p.cfPop) edgeParts.push(p.cfPop);
            if (p.h2Supported === true) edgeParts.push("H2");
            else if (p.h2Supported === false) edgeParts.push("H1");
            if (p.fakeIpDetected) edgeParts.push("Fake-IP");
            if (p.suspiciousTlsIssuer) edgeParts.push("MITM");
            return `<tr>
              <td class="mono">${escapeHtml(p.mode || (p.viaProxy ? "proxy" : "direct"))}</td>
              <td><strong>${escapeHtml(p.name || p.url)}</strong></td>
              <td><span class="badge ${p.reachable ? "badge-ok" : "badge-err"}">${escapeHtml(p.reachable ? `OK ${p.httpStatus}` : p.errorCode || "FAIL")}</span></td>
              <td class="mono">${escapeHtml(edgeParts.join(" · ") || "-")}</td>
              <td class="mono">${escapeHtml(fmtMs(p.dnsMs))}</td>
              <td class="mono">${escapeHtml(fmtMs(p.tcpMs))}</td>
              <td class="mono">${escapeHtml(fmtMs(p.tlsMs))}</td>
              <td class="mono">${escapeHtml(fmtMs(p.ttfbMs))}</td>
              <td class="mono"><strong>${escapeHtml(fmtMs(p.totalMs))}</strong></td>
            </tr>`;
          })
          .join("");

  const fixesHtml =
    fixes.length > 0
      ? fixes
          .map(
            (f) => `<div class="fix-block"><div class="fix-title"># ${escapeHtml(f.title)}</div><pre>${escapeHtml((f.commands || []).join("\n"))}</pre></div>`
          )
          .join("")
      : allIssues.length > 0
        ? `<ul class="notices">${allIssues.map((i) => `<li><strong>[${escapeHtml(i.severity.toUpperCase())}] ${escapeHtml(i.code)}</strong>: ${escapeHtml(i.message)}</li>`).join("")}</ul>`
        : `<p class="headline">No proxy environment or AI IDE/CLI configuration conflicts detected.</p>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>ai-api-check Diagnostic Report</title>
<style>
  :root { --bg:#0b1120; --panel:#111827; --card:#1e293b; --line:#334155; --text:#f8fafc; --muted:#94a3b8; --blue:#0581fa; --green:#10b981; --amber:#f59e0b; --red:#ef4444; }
  * { box-sizing:border-box; }
  body { margin:0; padding:24px; background:var(--bg); color:var(--text); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:13px; }
  .report-page { max-width:980px; margin:0 auto; background:var(--panel); border:1px solid var(--line); border-radius:12px; overflow:hidden; }
  .banner { display:flex; justify-content:space-between; align-items:center; gap:16px; padding:20px 24px; background:#0f172a; border-bottom:3px solid var(--blue); }
  .banner h1 { margin:0 0 4px; font-size:20px; letter-spacing:0.03em; }
  .banner .sub { margin:0 0 4px; color:#cbd5e1; font-size:13px; }
  .banner .meta { margin:0; color:var(--muted); font-size:11px; }
  .grade-box { display:flex; align-items:center; gap:12px; padding:10px 16px; border-radius:10px; background:#1e293b; border:1px solid var(--green); }
  .grade-mid { border-color:var(--blue); }
  .grade-bad { border-color:var(--red); }
  .grade-letter { font-size:32px; font-weight:800; color:var(--green); }
  .grade-mid .grade-letter { color:#38bdf8; }
  .grade-bad .grade-letter { color:var(--red); }
  .grade-score { font-weight:700; font-size:14px; }
  .grade-sum { color:#cbd5e1; font-size:11px; }
  .grid-2 { display:grid; grid-template-columns:1fr 1fr; gap:14px; margin:14px 20px; }
  .card { margin:14px 20px; padding:14px 16px; background:var(--card); border:1px solid var(--line); border-radius:8px; }
  .grid-2 > .card { margin:0; }
  .card h2 { margin:0 0 10px; font-size:12px; text-transform:uppercase; letter-spacing:0.05em; color:#e2e8f0; border-left:3px solid var(--blue); padding-left:8px; }
  .card-head { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; }
  .card-head h2 { margin:0; }
  .score-tag { font-weight:700; color:#38bdf8; font-size:12px; }
  .kv { display:grid; grid-template-columns:108px 1fr; gap:6px 10px; margin:0; }
  .kv dt { color:var(--muted); font-weight:600; font-size:12px; }
  .kv dd { margin:0; color:#f1f5f9; word-break:break-word; }
  .mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; }
  .bar-wrap { display:flex; align-items:center; gap:12px; margin-bottom:12px; }
  .bar-track { flex:1; height:12px; background:#0f172a; border-radius:999px; overflow:hidden; }
  .bar-fill { height:100%; background:linear-gradient(90deg,var(--blue),var(--green)); }
  .pill-row { display:flex; flex-wrap:wrap; gap:8px; }
  .pill { padding:4px 10px; border-radius:999px; font-size:11px; font-weight:600; }
  .pill-ok { background:rgba(16,185,129,0.16); color:#6ee7b7; }
  .pill-warn { background:rgba(245,158,11,0.18); color:#fcd34d; }
  .pill-err { background:rgba(239,68,68,0.18); color:#fca5a5; }
  .deduct { margin:10px 0 0; font-size:11px; color:var(--muted); }
  table { width:100%; border-collapse:collapse; font-size:12px; }
  th { text-align:left; color:var(--muted); font-size:11px; padding:6px; border-bottom:1px solid var(--line); }
  td { padding:6px; border-bottom:1px solid rgba(51,65,85,0.5); }
  .badge { display:inline-block; padding:2px 7px; border-radius:4px; font-size:10px; font-weight:700; }
  .badge-ok { background:rgba(16,185,129,0.18); color:#6ee7b7; }
  .badge-err { background:rgba(239,68,68,0.2); color:#fca5a5; }
  .verdict-card { margin:14px 20px 20px; padding:16px; background:#0f172a; border:1px solid var(--blue); border-radius:8px; }
  .verdict-card h2 { margin:0 0 10px; font-size:12px; text-transform:uppercase; color:#e2e8f0; border-left:3px solid var(--blue); padding-left:8px; }
  .headline { margin:0; font-weight:600; color:#a7f3d0; }
  .notices { margin:8px 0 0; padding-left:18px; color:#cbd5e1; }
  .fix-block { margin-top:8px; }
  .fix-title { color:var(--muted); font-size:11px; margin-bottom:4px; }
  pre { margin:0; padding:8px 10px; background:#1e293b; border-radius:6px; color:#38bdf8; overflow:auto; font-size:12px; }
  .muted { color:var(--muted); }
  .footer { display:flex; justify-content:space-between; padding:10px 20px 16px; font-size:11px; color:var(--muted); }
  .footer a { color:#38bdf8; text-decoration:none; }
  @media print { body { background:#fff; color:#0f172a; padding:0; } .report-page { border:none; } }
</style>
</head>
<body>
<section class="report-page">
  <header class="banner">
    <div>
      <h1>AI-API-CHECK DIAGNOSTIC REPORT</h1>
      <p class="sub">Version v${escapeHtml(data.version || PKG_VERSION)} · ${escapeHtml(process.platform)} (${escapeHtml(process.version)})</p>
      <p class="meta">Generated: ${escapeHtml(generatedAt)}${data.shared ? " · Privacy Mode: IP &amp; Paths Masked" : ""}</p>
    </div>
    <div class="grade-box ${gradeCls}">
      <span class="grade-letter">${escapeHtml(grade.grade)}</span>
      <div>
        <div class="grade-score">${escapeHtml(grade.score)}/100</div>
        <div class="grade-sum">${escapeHtml(grade.summary)}</div>
      </div>
    </div>
  </header>

  <div class="grid-2">
    <div class="card">
      <h2>01 · Proxy &amp; Environment Audit</h2>
      <dl class="kv">
        ${envHtml}
        <dt>OS Proxy</dt><dd>${escapeHtml(data.systemProxy?.enabled ? `Enabled (${data.systemProxy.httpsProxy || data.systemProxy.httpProxy || data.systemProxy.socksProxy || data.systemProxy.source})` : "Disabled / not detected")}</dd>
        <dt>Local Ports</dt><dd class="mono">${escapeHtml(portsText)}</dd>
      </dl>
    </div>
    <div class="card">
      <h2>02 · AI CLI &amp; IDE Configs (No Keys)</h2>
      <dl class="kv">${cliHtml}</dl>
    </div>
  </div>

  <div class="card">
    <div class="card-head">
      <h2>03 · Connectivity Health &amp; Signal Bar</h2>
      <span class="score-tag">${escapeHtml(grade.score)}/100 (${escapeHtml(grade.grade)})</span>
    </div>
    <div class="bar-wrap">
      <div class="bar-track"><div class="bar-fill" style="width:${grade.score}%"></div></div>
      <strong>${grade.score}%</strong>
    </div>
    <div class="pill-row">${pillsHtml}</div>
    ${grade.deductions.length > 0 ? `<p class="deduct">Deductions: ${escapeHtml(grade.deductions.join(" · "))}</p>` : ""}
  </div>

  <div class="card">
    <h2>04 · AI Endpoint Latency &amp; Edge Matrix</h2>
    <table>
      <thead><tr><th>Mode</th><th>Target</th><th>Status</th><th>POP / H2</th><th>DNS</th><th>TCP</th><th>TLS</th><th>TTFB</th><th>Total</th></tr></thead>
      <tbody>${probeRowsHtml}</tbody>
    </table>
  </div>

  <div class="verdict-card">
    <h2>05 · Diagnostic Verdict &amp; Suggested Fixes</h2>
    ${fixesHtml}
  </div>

  <footer class="footer">
    <span>Generated by @anbowork/ai-api-check v${escapeHtml(PKG_VERSION)}</span>
    <a href="https://www.anbowork.com/tools/ai-api-check">https://www.anbowork.com/tools/ai-api-check</a>
  </footer>
</section>
</body>
</html>
`;
}

/**
 * Write a diagnostic report file as PDF (default) or HTML (when extension is .html/.htm).
 */
export async function writeReportFile(filePath, result, options = {}) {
  const ext = path.extname(String(filePath || "")).toLowerCase();
  if (ext === ".html" || ext === ".htm") {
    const html = generateHtmlReport(result, options);
    await fs.writeFile(filePath, html, "utf8");
    return { format: "html", bytes: Buffer.byteLength(html, "utf8") };
  }
  const pdf = generatePdfReport(result, options);
  await fs.writeFile(filePath, pdf);
  return { format: "pdf", bytes: pdf.length };
}
