#!/usr/bin/env node
import { createRequire } from "node:module";
import {
  auditCliConfigs,
  auditProxyEnv,
  DEFAULT_TARGETS,
  EXTENDED_TARGETS,
  PROVIDERS,
  detectShell,
  detectSystemProxy,
  formatMarkdownReport,
  formatProviderList,
  formatReport,
  generateFixCommands,
  probeEndpoint,
  resolveAutoProxy,
  resolveProviderTargets,
  scanLocalProxyPorts,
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
  --all               Probe all 24 mainstream overseas AI & developer endpoints
  -p, --provider <id> Probe specific provider IDs, aliases (e.g. twitter,fb,grok), or categories (repeatable)
  --list-providers    List all built-in AI providers, aliases, and categories
  --url <url>         Probe a custom URL (repeatable; replaces default targets)
  --proxy <url>       Force probing via a specific HTTP CONNECT or SOCKS5 proxy
  --direct-only       Only run direct probes (skip auto-detected proxy A/B check)
  --no-system-proxy   Skip OS system proxy detection (Windows registry / macOS scutil)
  --no-port-scan      Skip local proxy port auto-discovery (7890, 7897, 10808, ...)
  --no-config         Skip ~/.claude/settings.json and ~/.codex/config.toml inspection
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

  let selectedProviders = [];
  if (opts.providers.length > 0) {
    try {
      selectedProviders = resolveProviderTargets(opts.providers);
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exitCode = 2;
      return;
    }
  }

  if (opts.listProviders) {
    if (opts.json) {
      console.log(JSON.stringify({ version: pkg.version, providers: PROVIDERS }, null, 2));
    } else {
      const useColor = Boolean(process.stdout.isTTY) && !opts.noColor && !("NO_COLOR" in process.env);
      process.stdout.write(formatProviderList({ version: pkg.version, providers: PROVIDERS, color: useColor }));
    }
    return;
  }

  const envAudit = auditProxyEnv(process.env);
  const [systemProxy, localProxies] = await Promise.all([
    opts.noSystemProxy ? Promise.resolve(null) : detectSystemProxy(),
    opts.noPortScan ? Promise.resolve([]) : scanLocalProxyPorts()
  ]);
  const configAudit = opts.noConfig
    ? null
    : auditCliConfigs({ env: process.env, systemProxy });

  const shell = detectShell(process.env, process.platform);
  const fixCommands = generateFixCommands({
    envAudit,
    configAudit,
    systemProxy,
    localProxies,
    shell,
    env: process.env
  });

  let probes = [];
  if (!opts.envOnly) {
    const customUrlTargets = opts.urls.map((url) => {
      try {
        return { name: new URL(url).hostname, url };
      } catch {
        return { name: url, url };
      }
    });

    let targets;
    if (selectedProviders.length > 0) {
      targets = [...selectedProviders, ...customUrlTargets];
    } else if (customUrlTargets.length > 0) {
      targets = customUrlTargets;
    } else if (opts.all) {
      targets = EXTENDED_TARGETS;
    } else {
      targets = DEFAULT_TARGETS;
    }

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
          localProxies,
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
        localProxies,
        probes,
        fixCommands,
        envOnly: opts.envOnly
      })
    );
  } else {
    const useColor = Boolean(process.stdout.isTTY) && !opts.noColor && !("NO_COLOR" in process.env);
    process.stdout.write(
      formatReport({
        version: pkg.version,
        envAudit,
        configAudit,
        systemProxy,
        localProxies,
        probes,
        fixCommands,
        envOnly: opts.envOnly,
        color: useColor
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
