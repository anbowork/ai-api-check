#!/usr/bin/env node
import { createRequire } from "node:module";
import {
  auditCliConfigs,
  auditProxyEnv,
  DEFAULT_TARGETS,
  detectShell,
  detectSystemProxy,
  formatMarkdownReport,
  formatReport,
  generateFixCommands,
  probeEndpoint,
  resolveAutoProxy,
  shouldBypassProxy
} from "../src/index.mjs";

const require = createRequire(import.meta.url);
const pkg = require("../package.json");

function printHelp() {
  console.log(`ai-api-check v${pkg.version}

Zero-dependency diagnostic CLI for Claude Code, Codex, and AI API endpoints.
Audits proxy env vars, OS system proxy, CLI configs, and direct vs HTTP/SOCKS5 reachability.

Usage:
  ai-api-check [options]

Options:
  --env-only          Audit environment and configs without network probes
  --url <url>         Probe a custom URL (repeatable; replaces default targets)
  --proxy <url>       Force probing via a specific HTTP CONNECT or SOCKS5 proxy
  --direct-only       Only run direct probes (skip auto-detected proxy A/B check)
  --no-system-proxy   Skip OS system proxy detection (Windows registry / macOS scutil)
  --no-config         Skip ~/.claude/settings.json and ~/.codex/config.toml inspection
  --timeout <ms>      Per-target timeout in milliseconds (default: 8000)
  --markdown, --md    Print redacted GitHub-Issue-ready Markdown report
  --json              Print machine-readable JSON output
  -v, --version       Print version
  -h, --help          Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    envOnly: false,
    urls: [],
    proxy: null,
    directOnly: false,
    noSystemProxy: false,
    noConfig: false,
    timeoutMs: 8000,
    markdown: false,
    json: false,
    help: false,
    version: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--env-only") {
      opts.envOnly = true;
    } else if (arg === "--direct-only") {
      opts.directOnly = true;
    } else if (arg === "--no-system-proxy") {
      opts.noSystemProxy = true;
    } else if (arg === "--no-config") {
      opts.noConfig = true;
    } else if (arg === "--markdown" || arg === "--md") {
      opts.markdown = true;
    } else if (arg === "--json") {
      opts.json = true;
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
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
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

  const envAudit = auditProxyEnv(process.env);
  const systemProxy = opts.noSystemProxy ? null : await detectSystemProxy();
  const configAudit = opts.noConfig
    ? null
    : auditCliConfigs({ env: process.env, systemProxy });

  const shell = detectShell(process.env, process.platform);
  const fixCommands = generateFixCommands({
    envAudit,
    configAudit,
    systemProxy,
    shell,
    env: process.env
  });

  let probes = [];
  if (!opts.envOnly) {
    const targets = opts.urls.length > 0
      ? opts.urls.map((url) => {
          try {
            return { name: new URL(url).hostname, url };
          } catch {
            return { name: url, url };
          }
        })
      : DEFAULT_TARGETS;

    if (opts.proxy) {
      probes = await Promise.all(
        targets.map((target) =>
          probeEndpoint({
            name: target.name,
            url: target.url,
            proxy: opts.proxy,
            mode: "proxy",
            timeoutMs: opts.timeoutMs
          })
        )
      );
    } else {
      const autoProxy = opts.directOnly ? { proxyUrl: null, source: "none" } : resolveAutoProxy(process.env, systemProxy);
      const tasks = [];

      for (const target of targets) {
        tasks.push(
          probeEndpoint({
            name: target.name,
            url: target.url,
            proxy: null,
            mode: "direct",
            timeoutMs: opts.timeoutMs
          })
        );
      }

      if (autoProxy.proxyUrl) {
        for (const target of targets) {
          if (autoProxy.source === "env" && shouldBypassProxy(target.url, process.env)) {
            continue;
          }
          tasks.push(
            probeEndpoint({
              name: target.name,
              url: target.url,
              proxy: autoProxy.proxyUrl,
              mode: autoProxy.source,
              timeoutMs: opts.timeoutMs
            })
          );
        }
      }

      probes = await Promise.all(tasks);
    }
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          version: pkg.version,
          envOnly: opts.envOnly,
          systemProxy,
          envAudit,
          configAudit,
          probes,
          fixCommands
        },
        null,
        2
      )
    );
  } else if (opts.markdown) {
    process.stdout.write(
      formatMarkdownReport({
        version: pkg.version,
        envAudit,
        configAudit,
        systemProxy,
        probes,
        fixCommands,
        envOnly: opts.envOnly
      })
    );
  } else {
    process.stdout.write(
      formatReport({
        version: pkg.version,
        envAudit,
        configAudit,
        systemProxy,
        probes,
        fixCommands,
        envOnly: opts.envOnly
      })
    );
  }

  const allIssues = [...envAudit.issues, ...(configAudit?.issues || [])];
  const hasErrors = allIssues.some((item) => item.severity === "error");

  let hasConnectivityFailure = false;
  if (probes.length > 0) {
    const byUrl = new Map();
    for (const p of probes) {
      if (!byUrl.has(p.url)) byUrl.set(p.url, []);
      byUrl.get(p.url).push(p);
    }
    for (const list of byUrl.values()) {
      if (!list.some((p) => p.reachable)) {
        hasConnectivityFailure = true;
        break;
      }
    }
  }

  if (hasErrors || hasConnectivityFailure) {
    process.exitCode = 1;
  }
}

main();
