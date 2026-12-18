#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import {
  check,
  copyToClipboard,
  detectShell,
  formatMarkdownReport,
  formatProviderList,
  formatReport,
  formatSvgCard,
  formatWatchSummary,
  generateExportScript,
  PROVIDERS,
  raceLocalProxies,
  resolveProviderTargets,
  runMcpServer,
  summarizeWatchStats
} from "../src/index.mjs";

const require = createRequire(import.meta.url);
const pkg = require("../package.json");

function printHelp() {
  console.log(`ai-api-check v${pkg.version}

Zero-dependency diagnostic CLI for all ${PROVIDERS.length} mainstream overseas AI APIs & coding CLIs
(Claude, OpenAI/Codex, Gemini, Grok, Meta AI, Cursor, Copilot, etc.).
Audits proxy env vars, OS system proxy, CLI configs, and direct vs HTTP/SOCKS5 reachability.

Usage:
  ai-api-check [targets...] [options]

Examples:
  ai-api-check                     Probe 5 flagship overseas AI labs
  ai-api-check all                 Probe all ${PROVIDERS.length} built-in endpoints
  ai-api-check cursor,copilot      Probe specific providers, aliases, or categories
  eval "$(npx @anbowork/ai-api-check --export)"
  npx @anbowork/ai-api-check --watch 3 --count 10
  npx @anbowork/ai-api-check --svg report.svg

Options:
  --env-only          Audit environment and configs without network probes
  --all               Probe all ${PROVIDERS.length} mainstream overseas AI & coding endpoints
  -p, --provider <id> Probe specific provider IDs, aliases (e.g. cursor,flux,twitter,fb), or categories (repeatable)
  --list-providers    List all built-in AI providers, aliases, and categories
  --url <url>         Probe a custom URL (repeatable; replaces default targets)
  --proxy <url>       Force probing via a specific HTTP CONNECT or SOCKS5 proxy
  --export            Race local proxies & print eval-ready shell export commands
  --mcp               Run zero-dependency stdio MCP server for AI coding agents
  --svg [path]        Save a shareable SVG scorecard (default: ai-api-check-report.svg)
  --copy              Copy redacted report (Markdown/JSON) to clipboard
  --watch [sec]       Continuously monitor jitter & packet loss (default: 5s)
  --count <n>         Stop --watch after N rounds
  --direct-only       Only run direct probes (skip auto-detected proxy A/B check)
  --no-system-proxy   Skip OS system proxy detection (Windows registry / macOS scutil)
  --no-port-scan      Skip local proxy port auto-discovery (7890, 7897, 10808, ...)
  --no-config         Skip ~/.claude/settings.json, ~/.codex/config.toml, and ~/.gemini/settings.json inspection
  --timeout <ms>      Per-target timeout in milliseconds (default: 8000)
  --markdown, --md    Print redacted GitHub-Issue-ready Markdown report
  --json              Print machine-readable JSON output
  --no-color          Disable ANSI color output
  -v, --version       Print version
  -h, --help          Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    envOnly: false,
    all: false,
    providers: [],
    listProviders: false,
    urls: [],
    proxy: null,
    exportMode: false,
    mcp: false,
    svgPath: null,
    copy: false,
    watchSec: null,
    count: null,
    directOnly: false,
    noSystemProxy: false,
    noPortScan: false,
    noConfig: false,
    timeoutMs: 8000,
    markdown: false,
    json: false,
    noColor: false,
    help: false,
    version: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--env-only") {
      opts.envOnly = true;
    } else if (arg === "--all") {
      opts.all = true;
    } else if (arg === "--list-providers") {
      opts.listProviders = true;
    } else if (arg === "--export") {
      opts.exportMode = true;
    } else if (arg === "--mcp") {
      opts.mcp = true;
    } else if (arg === "--copy") {
      opts.copy = true;
    } else if (arg === "--svg") {
      const next = argv[i + 1];
      if (next && !next.startsWith("-") && /\.svg$/i.test(next)) {
        opts.svgPath = next;
        i += 1;
      } else {
        opts.svgPath = "ai-api-check-report.svg";
      }
    } else if (arg === "--watch") {
      const next = argv[i + 1];
      if (next && /^\d+(?:\.\d+)?$/.test(next) && Number(next) > 0) {
        opts.watchSec = Number(next);
        i += 1;
      } else {
        opts.watchSec = 5;
      }
    } else if (arg === "--count") {
      const next = argv[++i];
      const parsed = Number(next);
      if (!next || !Number.isInteger(parsed) || parsed <= 0) {
        throw new Error(`Invalid --count value: ${next ?? ""}`);
      }
      opts.count = parsed;
    } else if (arg === "-p" || arg === "--provider" || arg === "--providers") {
      const next = argv[++i];
      if (!next) throw new Error(`Missing value for ${arg}`);
      opts.providers.push(next);
    } else if (arg === "--direct-only") {
      opts.directOnly = true;
    } else if (arg === "--no-system-proxy") {
      opts.noSystemProxy = true;
    } else if (arg === "--no-port-scan") {
      opts.noPortScan = true;
    } else if (arg === "--no-config") {
      opts.noConfig = true;
    } else if (arg === "--markdown" || arg === "--md") {
      opts.markdown = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--no-color") {
      opts.noColor = true;
    } else if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "-v" || arg === "--version") {
      opts.version = true;
    } else if (arg === "--url") {
      const next = argv[++i];
      if (!next) throw new Error("Missing value for --url");
      opts.urls.push(next);
    } else if (arg === "--proxy") {
      const next = argv[++i];
      if (!next) throw new Error("Missing value for --proxy");
      opts.proxy = next;
    } else if (arg === "--timeout") {
      const next = argv[++i];
      const parsed = Number(next);
      if (!next || !Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Invalid --timeout value: ${next ?? ""}`);
      }
      opts.timeoutMs = parsed;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else if (/^https?:\/\//i.test(arg)) {
      opts.urls.push(arg);
    } else {
      opts.providers.push(arg);
    }
  }

  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWatchMode(opts) {
  const useColor = Boolean(process.stdout.isTTY) && !opts.noColor && !("NO_COLOR" in process.env);
  const history = new Map();
  let stopping = false;

  const onSigint = () => {
    stopping = true;
  };
  process.once("SIGINT", onSigint);

  let round = 0;
  try {
    while (!stopping && (opts.count === null || round < opts.count)) {
      round += 1;
      const res = await check({
        providers: opts.providers,
        all: opts.all,
        urls: opts.urls,
        proxy: opts.proxy,
        directOnly: opts.directOnly,
        envOnly: false,
        timeout: opts.timeoutMs,
        systemProxy: !opts.noSystemProxy,
        portScan: round === 1 && !opts.noPortScan,
        config: false
      });

      const ts = new Date().toTimeString().slice(0, 8);
      if (!opts.json) {
        const items = res.probes.map((p) => {
          const status = p.reachable ? `OK(${p.httpStatus}) ${p.totalMs}ms` : `${p.errorCode || "FAIL"}`;
          return `${p.mode}:${p.name}=${status}`;
        });
        console.log(`[#${round} ${ts}] ${items.join(" | ")}`);
      }

      for (const p of res.probes) {
        const key = `${p.mode || "direct"}::${p.url}`;
        if (!history.has(key)) history.set(key, []);
        history.get(key).push(p);
      }

      if (!stopping && (opts.count === null || round < opts.count)) {
        await sleep(Math.round(opts.watchSec * 1000));
      }
    }
  } finally {
    process.off("SIGINT", onSigint);
  }

  const stats = summarizeWatchStats(history);
  if (opts.json) {
    console.log(JSON.stringify({ version: pkg.version, rounds: round, stats }, null, 2));
  } else {
    process.stdout.write(formatWatchSummary(stats, { color: useColor }));
  }

  if (stats.some((s) => s.lossPct === 100)) {
    process.exitCode = 1;
  }
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
    return;
  }

  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.version) {
    console.log(pkg.version);
    return;
  }

  if (opts.mcp) {
    runMcpServer();
    return;
  }

  if (opts.listProviders) {
    if (opts.providers.length > 0) {
      try {
        resolveProviderTargets(opts.providers);
      } catch (err) {
        console.error(`Error: ${err.message}`);
        process.exitCode = 2;
        return;
      }
    }
    if (opts.json) {
      console.log(JSON.stringify({ version: pkg.version, providers: PROVIDERS }, null, 2));
    } else {
      const useColor = Boolean(process.stdout.isTTY) && !opts.noColor && !("NO_COLOR" in process.env);
      process.stdout.write(formatProviderList({ version: pkg.version, providers: PROVIDERS, color: useColor }));
    }
    return;
  }

  if (opts.exportMode) {
    try {
      const envRes = await check({
        envOnly: true,
        systemProxy: !opts.noSystemProxy,
        portScan: !opts.noPortScan,
        config: !opts.noConfig
      });
      let racedProxy = null;
      if (!opts.envOnly && (envRes.systemProxy?.enabled || envRes.localProxies.length > 0)) {
        const race = await raceLocalProxies({
          localProxies: envRes.localProxies,
          systemProxy: envRes.systemProxy,
          timeoutMs: Math.min(opts.timeoutMs, 3000)
        });
        racedProxy = race.best;
      }
      const script = generateExportScript({
        envAudit: envRes.envAudit,
        configAudit: envRes.configAudit,
        systemProxy: envRes.systemProxy,
        localProxies: envRes.localProxies,
        racedProxy,
        shell: detectShell(process.env, process.platform),
        env: process.env
      });
      process.stdout.write(script);
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exitCode = 1;
    }
    return;
  }

  if (opts.watchSec !== null) {
    try {
      await runWatchMode(opts);
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exitCode = err.code === "UNKNOWN_PROVIDER" ? 2 : 1;
    }
    return;
  }

  let result;
  try {
    result = await check({
      providers: opts.providers,
      all: opts.all,
      urls: opts.urls,
      proxy: opts.proxy,
      directOnly: opts.directOnly,
      envOnly: opts.envOnly,
      timeout: opts.timeoutMs,
      systemProxy: !opts.noSystemProxy,
      portScan: !opts.noPortScan,
      config: !opts.noConfig
    });
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = err.code === "UNKNOWN_PROVIDER" ? 2 : 1;
    return;
  }

  const {
    ok,
    version,
    envOnly,
    systemProxy,
    localProxies,
    envAudit,
    configAudit,
    probes,
    fixCommands
  } = result;

  const jsonPayload = opts.json
    ? JSON.stringify(
        {
          ok,
          version,
          envOnly,
          systemProxy,
          localProxies,
          envAudit,
          configAudit,
          probes,
          fixCommands
        },
        null,
        2
      )
    : null;

  const markdownPayload =
    opts.markdown || opts.copy
      ? formatMarkdownReport({
          version,
          envAudit,
          configAudit,
          systemProxy,
          localProxies,
          probes,
          fixCommands,
          envOnly
        })
      : null;

  if (opts.json) {
    console.log(jsonPayload);
  } else if (opts.markdown) {
    process.stdout.write(markdownPayload);
  } else {
    const useColor = Boolean(process.stdout.isTTY) && !opts.noColor && !("NO_COLOR" in process.env);
    process.stdout.write(
      formatReport({
        version,
        envAudit,
        configAudit,
        systemProxy,
        localProxies,
        probes,
        fixCommands,
        envOnly,
        color: useColor
      })
    );
  }

  if (opts.svgPath) {
    const svg = formatSvgCard({ version, probes, envAudit, configAudit, localProxies });
    fs.writeFileSync(opts.svgPath, svg, "utf8");
    console.error(`Saved SVG scorecard to ${opts.svgPath}`);
  }

  if (opts.copy) {
    const toCopy = opts.json ? jsonPayload : markdownPayload;
    const copied = copyToClipboard(toCopy);
    if (copied.ok) {
      console.error(`Copied redacted ${opts.json ? "JSON" : "Markdown"} report to clipboard (${copied.tool}).`);
    } else {
      console.error(`Warning: failed to copy to clipboard — ${copied.error}`);
    }
  }

  if (!ok) {
    process.exitCode = 1;
  }
}

main();
