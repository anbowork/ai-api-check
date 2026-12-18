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
  <a href="https://www.anbowork.com">AnBoWork</a> ·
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

| Symptom | Root Cause | What `ai-api-check` Does |
|---|---|---|
| Browser works, AI CLI times out | OS system proxy is not inherited by terminal shells | Reads Windows Registry / macOS `scutil` and compares with shell env vars |
| `curl` works, Node.js `fetch` fails | `ALL_PROXY=socks5://` is unsupported by Node `undici` | Runs a built-in RFC 1928 SOCKS5 probe side by side with HTTP `CONNECT` |
| TLS handshake error via proxy | `HTTPS_PROXY` mistakenly uses `https://` scheme | Flags the scheme mismatch and prints ready-to-paste shell fix commands |
| Local MCP / OAuth callback fails | Missing `localhost,127.0.0.1` in `NO_PROXY` or case conflict | Audits `HTTPS_PROXY` vs `https_proxy` and `~/.claude/settings.json` / `~/.codex/config.toml` |
| Custom CA verification breaks | Invalid `NODE_EXTRA_CA_CERTS` or `SSL_CERT_FILE` path | Verifies whether custom CA target paths exist |

---

## Common Commands

```bash
npx @anbowork/ai-api-check --env-only                  # Audit env vars & configs only (no network requests)
npx @anbowork/ai-api-check --markdown                  # Generate redacted Markdown report for GitHub Issues
npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890   # Probe explicitly via HTTP CONNECT proxy
npx @anbowork/ai-api-check --proxy socks5://127.0.0.1:1080 # Probe explicitly via SOCKS5 proxy
npx @anbowork/ai-api-check --json                      # Emit structured JSON for automation
```

| Flag | Description | Default |
|---|---|---|
| `--env-only` | Only inspect env vars, OS proxy, and CLI config files | `false` |
| `--url <url>` | Probe a custom endpoint (repeatable; overrides defaults) | Anthropic / OpenAI / Gemini |
| `--proxy <url>` | Probe via explicit `http://`, `https://`, or `socks5://` proxy | Auto-detected env |
| `--direct-only` | Skip proxy A/B checks and run direct probes only | `false` |
| `--no-system-proxy` | Skip Windows Registry / macOS `scutil` system proxy check | `false` |
| `--no-config` | Skip `~/.claude/settings.json` and `~/.codex/config.toml` audit | `false` |
| `--timeout <ms>` | Per-target timeout in milliseconds | `8000` |
| `--markdown`, `--md` | Output redacted Markdown report | `false` |
| `--json` | Output structured JSON | `false` |

<details>
<summary>View example terminal output (simulated)</summary>

```text
ai-api-check v0.2.2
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

| Resource | Purpose | Link |
|---|---|---|
| **AnBoWork Desktop Workspace** | Unified desktop environment for Claude, Codex, and AI workflows | [anbowork.com](https://www.anbowork.com) |
| **Claude Code Desktop GUI** | Run Claude Code without manual shell proxy troubleshooting | [anbowork.com/claude-code-gui](https://www.anbowork.com/claude-code-gui) |
| **Codex API Relay** | Reliable API relay access for Codex and OpenAI workflows | [anbowork.com/codex-relay](https://www.anbowork.com/codex-relay) |
| **Claude Dedicated Residential IP** | Consistent ISP residential IP exit | [anbowork.com/claude-fixed-ip](https://www.anbowork.com/claude-fixed-ip) |
| **AI CLI Web Companion** | Browser exit IP, ASN & AI regional list self-check | [anbolink.com/tools/ai-api-check](https://www.anbolink.com/tools/ai-api-check) |
| **AI Supported Regions Matrix** | Country-by-country comparison for major AI services | [anbolink.com/tools/ai-supported-regions](https://www.anbolink.com/tools/ai-supported-regions) |

---

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
