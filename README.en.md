<div align="center">

# ai-api-check

**Zero-dependency Node.js CLI to diagnose Claude Code, Codex & AI API proxy connectivity**

<p>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/v/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/dm/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm downloads" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0581FA?style=flat-square&labelColor=0F172A" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-0581FA?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
</p>

<p>
  <a href="https://github.com/anbowork/ai-api-check/blob/main/README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="https://www.anbowork.com/tools/ai-api-check">AnBoWork Official Page</a> ·
  <a href="https://www.anbowork.com/tools/claude-code-install-fix">Install Fix</a> ·
  <a href="https://www.anbolink.com/tools/ai-api-check">Web Companion</a>
</p>

<p>
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/demo.gif?v=2" alt="ai-api-check interactive terminal demo" width="900" />
</p>

</div>

---

## Why `ai-api-check` Outperforms Generic Tools

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/vs-mainstream.png?v=2" alt="ai-api-check vs curl, claude doctor, and httpstat" width="900" />
</p>

- **Pinpoints root causes instead of raw socket errors** — Automatically discovers local Clash, Clash Verge, v2rayN, Surge, and Hiddify ports (`7890`, `7897`, `10808`, `10809`, etc.) and prints ready-to-paste shell fix commands.
- **Detects hidden TUN & corporate MITM traps** — Flags `198.18.0.0/15` TUN **Fake-IP** routing and **Zscaler / Netskope / Charles / mitmproxy** TLS interception issuers automatically.
- **Side-by-side Direct vs HTTP CONNECT vs RFC 1928 SOCKS5** — Built-in zero-dependency SOCKS5 & TLS timing probes separate DNS, TCP, tunnel, TLS, and TTFB latency clearly.
- **Zero dependencies & zero secret access** — Never touches API keys; proxy credentials are always masked as `***` across terminal, Markdown, and JSON outputs.

---

## Quick Start

Run directly with zero setup to probe the 5 flagship overseas AI labs (Anthropic, OpenAI, Gemini, xAI (Grok), Meta AI):

```bash
npx @anbowork/ai-api-check
```

Probe all **24 mainstream overseas AI & developer endpoints** at once (`--all`):

```bash
npx @anbowork/ai-api-check --all
```

Filter by provider ID, alias (`twitter`, `fb`, `grok`, `hf`, etc.), or category:

```bash
npx @anbowork/ai-api-check --provider twitter,fb
npx @anbowork/ai-api-check --provider foundation
npx @anbowork/ai-api-check --list-providers
```

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/all-providers.png?v=2" alt="ai-api-check --all probing 7 AI API providers" width="900" />
</p>

Or install globally:

```bash
npm install -g @anbowork/ai-api-check
ai-api-check
```

---

## Programmatic API

Import `@anbowork/ai-api-check` as a zero-dependency ESM module for preflight checks in scripts or desktop apps:

```js
import {
  auditProxyEnv,
  scanLocalProxyPorts,
  probeEndpoint
} from "@anbowork/ai-api-check";

const envAudit = auditProxyEnv(process.env);
const ports = await scanLocalProxyPorts();
const probe = await probeEndpoint({
  name: "Anthropic",
  url: "https://api.anthropic.com/v1/messages",
  proxy: ports[0]?.suggestedUrl || null
});

console.log({
  issues: envAudit.issues.map((i) => i.code),
  ports,
  reachable: probe.reachable,
  totalMs: probe.totalMs
});
```

---

## What It Diagnoses

- **OS proxy & local port mismatch** — Reads Windows Registry / macOS `scutil` settings and scans active local proxy ports when shell env vars are missing.
- **SOCKS5 in Node.js** — `ALL_PROXY=socks5://` is ignored by native Node `fetch`; runs a built-in RFC 1928 probe side by side with HTTP `CONNECT`.
- **Scheme & case conflicts** — Flags `HTTPS_PROXY=https://` TLS failures, uppercase/lowercase variable drift, and missing `localhost,127.0.0.1` entries in `NO_PROXY`.
- **CLI configs, Fake-IP & custom CA certs** — Audits `~/.claude/settings.json`, `~/.codex/config.toml`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, Fake-IP DNS results, and MITM certificate issuers.

---

## Supported AI Providers (24 Built-in Endpoints)

| Category | Providers (ID / Common Aliases) | Endpoint Scope |
|---|---|---|
| **Foundation Labs** (`foundation`) | `anthropic` (`claude`) · `openai` (`chatgpt`, `gpt`, `codex`) · `gemini` (`google`) · `xai` (`grok`, `twitter`, `x`) · `meta` (`fb`, `facebook`, `llama`) · `mistral` · `cohere` · `perplexity` (`pplx`) · `deepseek` | Official API endpoints (first 5 included by default) |
| **Inference & Routers** (`inference`) | `openrouter` (`or`) · `groq` · `together` · `fireworks` · `cerebras` · `deepinfra` · `huggingface` (`hf`) · `github-models` · `poe` | OpenAI-compatible / official router endpoints |
| **Multimodal & Audio/Video** (`multimodal`) | `replicate` · `elevenlabs` (`11labs`) · `stability` (`sd`) · `runway` | Official REST API endpoints |
| **Cloud & Dev Platforms** (`cloud` / `dev`) | `bedrock` (`aws`) · `github` (`gh`) | AWS Bedrock / GitHub API |

> Run `npx @anbowork/ai-api-check --list-providers` to inspect every built-in endpoint URL and alias.

---

## Common Commands

```bash
# Audit env vars, OS proxy, and CLI configs only (no network requests)
npx @anbowork/ai-api-check --env-only

# Probe xAI (Twitter/Grok) and Meta AI (Facebook) only
npx @anbowork/ai-api-check --provider twitter,fb

# Probe all 24 mainstream overseas AI & developer endpoints
npx @anbowork/ai-api-check --all

# List all built-in AI providers, aliases, and categories
npx @anbowork/ai-api-check --list-providers

# Generate a redacted Markdown report for GitHub Issues
npx @anbowork/ai-api-check --markdown

# Probe explicitly via HTTP CONNECT or SOCKS5 proxy
npx @anbowork/ai-api-check --proxy "http://127.0.0.1:7897"
npx @anbowork/ai-api-check --proxy "socks5://127.0.0.1:10808"
```

- `--env-only` — Only inspect env vars, OS proxy, and CLI config files (default: `false`)
- `--all` — Probe all 24 mainstream overseas AI & developer endpoints
- `-p, --provider <id>` — Filter targets by provider ID, alias (e.g. `twitter,fb`, `grok,mistral,groq`), or category (`foundation`, `inference`, `multimodal`, `cloud`, `dev`); repeatable
- `--list-providers` — List all built-in AI providers, aliases, and endpoint URLs (supports `--json`)
- `--url <url>` — Probe a custom endpoint, repeatable (overrides default targets)
- `--proxy <url>` — Probe via explicit `http://`, `https://`, or `socks5://` proxy
- `--direct-only` — Skip proxy A/B checks and run direct probes only (default: `false`)
- `--no-system-proxy` — Skip Windows Registry / macOS `scutil` system proxy check (default: `false`)
- `--no-port-scan` — Skip local proxy port auto-discovery (default: `false`)
- `--no-config` — Skip `~/.claude/settings.json` and `~/.codex/config.toml` audit (default: `false`)
- `--timeout <ms>` — Per-target timeout in milliseconds (default: `8000`)
- `--markdown` / `--md` — Output redacted Markdown report (default: `false`)
- `--json` — Output structured JSON including local port scan and per-hop timings
- `--no-color` — Disable ANSI color output (auto-disabled in pipes / `NO_COLOR`)

<details>
<summary>View example terminal output (v0.3.3)</summary>

```text
ai-api-check v0.3.3
===================

1. Proxy & AI Environment Audit
  HTTPS_PROXY              https://***:***@127.0.0.1:7897
  ALL_PROXY                socks5://127.0.0.1:10808
  OS System Proxy (windows-registry): ENABLED -> http://127.0.0.1:7897
  Local Proxy Ports: http://127.0.0.1:7897 (Clash Verge), socks5://127.0.0.1:10808 (v2rayN)

2. Local CLI Config Inspection (No Keys Read)
  Claude settings.json: found (no proxy/base_url env overrides)
  Codex config.toml: found (provider=default, official endpoint)

  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses https://; local listeners expect http://.
  [WARN] SOCKS_IN_NODE: ALL_PROXY uses socks5:, which Node.js fetch/undici does not handle natively.

3. Endpoint Connectivity & Handshake Latency
  Mode    Target       Result      DNS      TCP      TLS      TTFB     Total
  ----------------------------------------------------------------------------
  direct  Anthropic    TIMEOUT     12.1ms   -        -        -        8001.2ms
  env     Anthropic    OK (401)    -        3.1ms    51.4ms   60.1ms   119.5ms
    proxy=http://***:***@127.0.0.1:7897 | tls=TLSv1.3 | issuer=Google Trust Services

4. Suggested Fix Commands
  export HTTPS_PROXY="http://***:***@127.0.0.1:7897"

Verdict: ACTION REQUIRED (1 unreachable target(s), 2 warning(s))
```

</details>

---

## Privacy & Security

- **Zero API keys read** — Never reads or prints `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or tokens inside CLI config files.
- **Automatic credential redaction** — Usernames and passwords in proxy URLs are masked as `***` across terminal, Markdown, and JSON outputs.
- **Local loopback tests** — Running `npm test` uses local `127.0.0.1` loopback servers only.

---

## Related Resources

Maintained by **[AnBoWork](https://www.anbowork.com)** — a desktop AI workspace unifying official AI subscriptions, API relay, and consistent residential IP exits without manual terminal proxy debugging:

- **[AnBoWork `@anbowork/ai-api-check` Official Page](https://www.anbowork.com/tools/ai-api-check)** — Visual CLI/ESM command builder & local env var auditor
- **[Claude Code Install & Error Fix](https://www.anbowork.com/tools/claude-code-install-fix)** — Paste terminal error output for targeted causes and copy-paste fixes
- **[AnBoWork Desktop Workspace](https://www.anbowork.com)** — Unified desktop environment for Claude, Codex, and AI workflows
- **[Claude Code Desktop GUI](https://www.anbowork.com/claude-code-gui)** — Run Claude Code without manual shell proxy troubleshooting
- **[Codex API Relay](https://www.anbowork.com/codex-relay)** — Reliable API relay access for Codex and OpenAI workflows
- **[Claude Dedicated Residential IP](https://www.anbowork.com/claude-fixed-ip)** — Consistent ISP residential IP exit
- **[AnBoLink Dedicated ISP Residential IP](https://www.anbolink.com/residential-ip)** — Dedicated ISP residential IPs and proxies for heavy AI users on existing accounts
- **[AI CLI Web Companion](https://www.anbolink.com/tools/ai-api-check)** — Browser exit IP, ASN & AI regional list self-check
- **[AI Supported Regions Matrix](https://www.anbolink.com/tools/ai-supported-regions)** — Country-by-country comparison for major AI services

---

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
