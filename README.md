<div align="center">

# ai-api-check

**One command to diagnose proxy, Fake-IP & TLS failures across 36 overseas AI APIs (Claude / OpenAI / Gemini / Grok / Meta Muse / Cursor / Copilot)**

<p>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/v/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/dm/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm downloads" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0581FA?style=flat-square&labelColor=0F172A" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-0581FA?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
  <a href="https://glama.ai/mcp/servers/anbowork/ai-api-check"><img src="https://glama.ai/mcp/servers/anbowork/ai-api-check/badges/score.svg" alt="Glama MCP Server" /></a>
</p>

<p>
  <strong>English</strong> ·
  <a href="https://github.com/anbowork/ai-api-check/blob/main/README.zh-CN.md">简体中文</a> ·
  <a href="https://www.anbowork.com/tools/ai-api-check">Web Tool</a> ·
  <a href="https://www.anbowork.com/tools/claude-code-install-fix">Install Fix</a>
</p>

```bash
npx @anbowork/ai-api-check
```

<p>
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/demo.gif?v=3" alt="ai-api-check interactive terminal demo" width="860" />
</p>

</div>

---

## 30-Second Quick Start

```bash
# 5 flagship AI labs + env & CLI config audit
npx @anbowork/ai-api-check

# Specific providers, aliases, or "all" (36)
npx @anbowork/ai-api-check cursor,copilot

# Race local proxies & export fastest HTTP proxy
eval "$(npx @anbowork/ai-api-check --export)"

# Monitor stream jitter & packet loss
npx @anbowork/ai-api-check --watch 3 cursor

# Save shareable SVG card + copy redacted report
npx @anbowork/ai-api-check --svg --copy
```

---

## Why `ai-api-check`

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/vs-mainstream.png?v=4" alt="ai-api-check vs curl, claude doctor, and httpstat" width="860" />
</p>

- **Pinpoints root causes** — Auto-scans Clash / v2rayN / Surge / Hiddify ports and flags `HTTPS_PROXY=https://`, SOCKS5-in-Node issues, and Claude / Codex / Gemini config conflicts.
- **Catches hidden traps** — Detects TUN **Fake-IP (`198.18.0.0/15`)** routing and **Zscaler / Charles / mitmproxy** MITM TLS interception certificates automatically.
- **Zero deps · Zero secret access** — No third-party packages, never reads API keys, and masks all proxy credentials as `***`.

---

## AI Agent (MCP) & Node.js API

Ships with a stdio MCP server and [`SKILL.md`](https://github.com/anbowork/ai-api-check/blob/main/SKILL.md) so Claude Code, Cursor, Codex, and Antigravity can self-diagnose timeouts (`diagnose_ai_connectivity`, `audit_proxy_env`, `list_ai_providers`):

```json
{
  "mcpServers": {
    "ai-api-check": {
      "command": "npx",
      "args": ["-y", "@anbowork/ai-api-check", "--mcp"]
    }
  }
}
```

One-call zero-config Node.js API (low-level `auditProxyEnv`, `scanLocalProxyPorts`, and `probeEndpoint` remain exported):

```js
import { check } from "@anbowork/ai-api-check";

// Omit for Top 5, pass "all" for all 36
const res = await check("cursor,copilot");
console.log({ ok: res.ok, issues: res.issues, probes: res.probes });
```

---

## 36 Supported Overseas AI Endpoints

- **Foundation Labs** (`foundation`, 10) — Anthropic · OpenAI · Gemini · xAI (Grok) · Meta AI (Muse) · Mistral · Perplexity, etc.
- **Inference & Routers** (`inference`, 11) — OpenRouter · Groq · Together · Fireworks · Cerebras · SambaNova · HuggingFace, etc.
- **Multimodal** (`multimodal`, 8) — Replicate · fal.ai · FLUX (BFL) · ElevenLabs · Deepgram · Stability · Runway · Luma
- **Cloud AI** (`cloud`, 3) — AWS Bedrock · Google Vertex AI · Cloudflare AI
- **AI Coding & Dev** (`dev`, 4) — Cursor · GitHub Copilot · Windsurf · GitHub

<details>
<summary>All 36 built-in IDs, aliases & latency screenshot</summary>

- **foundation (10)**: `anthropic` (`claude`, `claude-code`) · `openai` (`chatgpt`, `gpt`, `codex`) · `gemini` (`google`, `gemini-cli`) · `xai` (`grok`, `twitter`, `x`) · `meta` (`muse`, `meta-muse`, `muse-spark`, `muse-wonder`, `fb`, `llama`) · `mistral` · `cohere` · `perplexity` (`pplx`) · `ai21` (`jamba`) · `deepseek`
- **inference (11)**: `openrouter` (`or`) · `groq` · `together` · `fireworks` · `cerebras` · `sambanova` · `deepinfra` · `voyage` · `huggingface` (`hf`) · `github-models` · `poe`
- **multimodal (8)**: `replicate` · `fal` · `bfl` (`flux`) · `elevenlabs` (`11labs`) · `deepgram` · `stability` (`sd`) · `runway` · `luma` (`dream-machine`)
- **cloud (3)**: `bedrock` (`aws`) · `vertex` (`gcp`, `vertex-ai`) · `cloudflare-ai` (`cf`, `workers-ai`)
- **dev (4)**: `cursor` · `copilot` (`github-copilot`) · `windsurf` (`codeium`) · `github` (`gh`)

> Run `npx @anbowork/ai-api-check --list-providers` to inspect every endpoint URL.

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/all-providers.png?v=3" alt="ai-api-check all 36 overseas AI endpoints latency check" width="860" />
</p>

</details>

<details>
<summary>Full CLI flags & sample output</summary>

- `--env-only` — Audit env vars, OS proxy, and CLI configs only
- `--all` / `all` — Probe all 36 built-in endpoints
- `-p, --provider <id>` — Filter by ID, alias, or category (works positionally)
- `--url <url>` — Probe custom URLs (works positionally)
- `--proxy <url>` — Force probing via `http://` or `socks5://` proxy
- `--export` — Race local proxies and print eval-ready export commands
- `--mcp` — Run zero-dependency stdio MCP server
- `--svg [path]` — Save SVG scorecard (default: `ai-api-check-report.svg`)
- `--copy` — Copy redacted Markdown / JSON report to clipboard
- `--watch [sec]` / `--count <n>` — Monitor jitter & loss (default: `5`s)
- `--markdown` / `--json` — Print Markdown report or JSON output
- `--direct-only` / `--no-system-proxy` / `--no-port-scan` / `--no-config` / `--timeout <ms>` / `--no-color`

```text
ai-api-check v0.4.3
===================
1. Proxy & AI Environment Audit
  HTTPS_PROXY              https://***:***@127.0.0.1:7897
  Local Proxy Ports: http://127.0.0.1:7897 (Clash Verge)
2. Local CLI Config Inspection (No Keys Read)
  Claude settings.json: found | Codex config.toml: found | Gemini settings.json: found
  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses https://; local listeners expect http://.
3. Endpoint Connectivity & Handshake Latency
  Mode    Target       Result      DNS      TCP      TLS      TTFB     Total
  direct  Anthropic    TIMEOUT     12.1ms   -        -        -        8001.2ms
  env     Anthropic    OK (405)    -        3.1ms    51.4ms   60.1ms   114.6ms
  env     OpenAI       OK (401)    -        2.8ms    46.5ms   55.2ms   104.5ms
  env     Gemini       OK (403)    -        2.9ms    42.3ms   48.9ms   94.1ms
  env     xAI (Grok)   OK (401)    -        3.1ms    48.6ms   59.4ms   111.1ms
  env     Meta AI (Muse) OK (401)  -        3.0ms    44.7ms   53.8ms   101.5ms
Verdict: ACTION REQUIRED (1 unreachable target(s), 1 warning(s))
```

</details>

---

## Related Tools

Maintained by **[AnBoWork](https://www.anbowork.com)**:
[Official Page](https://www.anbowork.com/tools/ai-api-check) ·
[Claude Code Install Fix](https://www.anbowork.com/tools/claude-code-install-fix) ·
[AnBoWork Desktop](https://www.anbowork.com) ·
[AnBoLink Residential IP & Regions](https://www.anbolink.com/tools/ai-supported-regions)

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
