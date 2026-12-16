#!/usr/bin/env node
import { createRequire } from "node:module";
import { auditProxyEnv, DEFAULT_TARGETS, formatReport, probeEndpoint } from "../src/index.mjs";

const require = createRequire(import.meta.url);
const pkg = require("../package.json");

function printHelp() {
  console.log(`ai-api-check v${pkg.version}

Audit proxy environment variables and check connectivity + handshake latency
to OpenAI, Anthropic, and Google Gemini API endpoints.

Usage:
  ai-api-check [options]

Options:
  --env-only        Audit proxy environment variables without network probes
  --url <url>       Probe a custom URL (repeatable; replaces default targets)
  --proxy <url>     Probe endpoints via an explicit HTTP CONNECT proxy
  --timeout <ms>    Per-target timeout in milliseconds (default: 8000)
  --json            Print machine-readable JSON output
  -v, --version     Print version
  -h, --help        Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    envOnly: false,
    urls: [],
    proxy: null,
    timeoutMs: 8000,
    json: false,
    help: false,
    version: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--env-only") {
      opts.envOnly = true;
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

    probes = await Promise.all(
      targets.map((target) =>
        probeEndpoint({
          name: target.name,
          url: target.url,
          proxy: opts.proxy,
          timeoutMs: opts.timeoutMs
        })
      )
    );
  }

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          version: pkg.version,
          envOnly: opts.envOnly,
          envAudit,
          probes
        },
        null,
        2
      )
    );
  } else {
    process.stdout.write(formatReport({ envAudit, probes, envOnly: opts.envOnly }));
  }

  const hasEnvErrors = envAudit.summary.errorCount > 0;
  const hasProbeFailures = probes.some((item) => !item.reachable);
  if (hasEnvErrors || hasProbeFailures) {
    process.exitCode = 1;
  }
}

main();
