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
  <a href="https://www.anbowork.com/tools/claude-code-install-fix">AnBoWork Install Fix</a> ·
  <a href="https://www.anbolink.com/tools/ai-api-check">Web Companion</a>
</p>

</div>

---

## Quick Start

Run directly with zero setup or repository cloning:

```bash
npx @anbowork/ai-api-check
```

Or install globally:

```bash
npm install -g @anbowork/ai-api-check
ai-api-check
```

---

## What It Diagnoses

| Scenario | Root Cause & How `ai-api-check` Helps |
|---|---|
| **OS proxy sync** | Reads Windows Registry / macOS `scutil` settings and compares with shell env vars |
| **SOCKS5 in Node.js** | `ALL_PROXY=socks5://` is unsupported by Node `fetch`; runs a built-in RFC 1928 probe side by side with HTTP `CONNECT` |
| **Scheme mismatch** | Flags `HTTPS_PROXY=https://` TLS failures and prints shell-ready fix commands |
| **Local config conflicts** | Audits `NO_PROXY` (`localhost,127.0.0.1`), case mismatches, and `~/.claude` / `~/.codex` files |
| **Custom CA paths** | Verifies whether `NODE_EXTRA_CA_CERTS` and `SSL_CERT_FILE` target files exist |

---

## Common Commands

```bash
# Audit env vars, OS proxy, and CLI configs only (no network requests)
npx @anbowork/ai-api-check --env-only

# Generate a redacted Markdown report for GitHub Issues
npx @anbowork/ai-api-check --markdown

# Probe explicitly via HTTP CONNECT or SOCKS5 proxy
npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890
npx @anbowork/ai-api-check --proxy socks5://127.0.0.1:1080

# Emit structured JSON for scripts and CI
npx @anbowork/ai-api-check --json
```

| Flag | Description |
|---|---|
| `--env-only` | Only inspect env vars, OS proxy, and CLI config files (default: `false`) |
| `--url <url>` | Probe a custom endpoint, repeatable (default: Anthropic / OpenAI / Gemini) |
| `--proxy <url>` | Probe via explicit `http://`, `https://`, or `socks5://` proxy (default: auto-detected env) |
| `--direct-only` | Skip proxy A/B checks and run direct probes only (default: `false`) |
| `--no-system-proxy` | Skip Windows Registry / macOS `scutil` system proxy check (default: `false`) |
| `--no-config` | Skip `~/.claude/settings.json` and `~/.codex/config.toml` audit (default: `false`) |
| `--timeout <ms>` | Per-target timeout in milliseconds (default: `8000`) |
| `--markdown`, `--md` | Output redacted Markdown report (default: `false`) |
| `--json` | Output structured JSON (default: `false`) |

<details>
<summary>View example terminal output (simulated)</summary>

```text
ai-api-check v0.2.3
===================

1. Proxy & AI Environment Audit
  HTTPS_PROXY              https://***:***@127.0.0.1:7890
  ALL_PROXY                socks5://127.0.0.1:1080
  OS System Proxy (windows-registry): ENABLED -> http://127.0.0.1:7890

2. Local CLI Config Inspection (No Keys Read)
  Claude settings.json: found (no proxy/base_url env overrides)
  Codex config.toml: found (provider=default, official endpoint)

  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses https://; local listeners expect http://.
  [WARN] SOCKS_IN_NODE: ALL_PROXY uses socks5:, which Node.js fetch/undici does not handle natively.

3. Endpoint Connectivity & Handshake Latency
  Mode    Target       Result      DNS      TCP      TLS      TTFB     Total
  ----------------------------------------------------------------------------
  direct  Anthropic    TIMEOUT     12.1ms   -        -        -        8001.2ms
  env     Anthropic    OK (401)    -        3.2ms    51.4ms   60.1ms   119.5ms

4. Suggested Fix Commands
  export HTTPS_PROXY="http://***:***@127.0.0.1:7890"
```

</details>

---

## Privacy & Security

- **Zero API keys read**: Never reads or prints `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or tokens inside CLI config files.
- **Automatic credential redaction**: Usernames and passwords in proxy URLs are masked as `***` across terminal, Markdown, and JSON outputs.
- **Local loopback tests**: Running `npm test` uses local `127.0.0.1` loopback servers only.

---

## Related Resources

Maintained by **[AnBoWork](https://www.anbowork.com)** — a desktop AI workspace unifying official AI subscriptions, API relay, and consistent residential IP exits without manual terminal proxy debugging:

| Resource | Purpose |
|---|---|
| **[Claude Code Install & Error Fix](https://www.anbowork.com/tools/claude-code-install-fix)** | Paste terminal error output for targeted causes and copy-paste fixes |
| **[AnBoWork Desktop Workspace](https://www.anbowork.com)** | Unified desktop environment for Claude, Codex, and AI workflows |
| **[Claude Code Desktop GUI](https://www.anbowork.com/claude-code-gui)** | Run Claude Code without manual shell proxy troubleshooting |
| **[Codex API Relay](https://www.anbowork.com/codex-relay)** | Reliable API relay access for Codex and OpenAI workflows |
| **[Claude Dedicated Residential IP](https://www.anbowork.com/claude-fixed-ip)** | Consistent ISP residential IP exit |
| **[AnBoLink Dedicated ISP Residential IP](https://www.anbolink.com/residential-ip)** | Dedicated ISP residential IPs and proxies for heavy AI users on existing accounts |
| **[AI CLI Web Companion](https://www.anbolink.com/tools/ai-api-check)** | Browser exit IP, ASN & AI regional list self-check |
| **[AI Supported Regions Matrix](https://www.anbolink.com/tools/ai-supported-regions)** | Country-by-country comparison for major AI services |

---

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
