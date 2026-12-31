<div align="center">

# ai-api-check

**One command for a 5-section AI API connectivity report — 7 AI IDE/CLI config audits, Fake-IP & MITM cert detection, HTTP/2 ALPN stream checks, 36 AI endpoints, and zero-dep vector PDF export.**

<p>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/v/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/dm/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm downloads" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0581FA?style=flat-square&labelColor=0F172A" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-0581FA?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/license-MIT-0581FA?style=flat-square&labelColor=0F172A" alt="MIT License" />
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
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/demo.gif?v=5" alt="ai-api-check v0.5.0 interactive terminal diagnostic demo" width="860" />
</p>

</div>

> Zero secrets read. Proxy credentials are always masked as `***` and `--share` masks non-loopback IPv4 addresses (`a.b.*.*`) and local home paths (`~`).

---

## 30-Second Quick Start

```bash
# 5 flagship AI labs + proxy env & 7 AI IDE/CLI config audit + S–D grade
npx @anbowork/ai-api-check

# Probe TLS ALPN HTTP/2 streaming readiness & Edge POP + export vector PDF report
npx @anbowork/ai-api-check --stream-check --pdf

# Probe all 36 built-in AI APIs & coding tools with privacy redaction
npx @anbowork/ai-api-check all --share --html ai-report.html

# CI policy gate: exit code 3 if grade < A or latency > 1200ms
npx @anbowork/ai-api-check cursor,copilot --min-grade A --max-latency 1200

# Race local proxies & export fastest HTTP CONNECT proxy to current shell
eval "$(npx @anbowork/ai-api-check --export)"

# Monitor streaming jitter & packet loss
npx @anbowork/ai-api-check --watch 3 --count 10 cursor
```

---

## Why `ai-api-check`

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/vs-mainstream.png?v=5" alt="ai-api-check vs curl, claude doctor, and httpstat" width="860" />
</p>

- **Audits 7 AI CLI & IDE configs without reading keys** — Scans **Claude Code**, **Codex CLI**, **Gemini CLI**, **Cursor IDE** (`http.proxy` & `disableHttp2`), **Windsurf IDE**, **Aider** (`~/.aider.conf.yml`), and **Continue** (`~/.continue/config.json`) alongside Clash / v2rayN / Surge / Hiddify local ports.
- **Catches hidden streaming & TLS traps** — Detects TUN **Fake-IP (`198.18.0.0/15`)**, **Zscaler / Charles / mitmproxy** MITM TLS interception certificates, Cloudflare Edge POP codes (`SJC`, `LAX`, `NRT`), proxy buffering (`HTTP/1.0` / `x-accel-buffering`), and verifies **HTTP/2 ALPN** via `--stream-check`.
- **Zero-dep vector PDF / HTML reports & CI gates** — Generates a 5-section A4 **PDF 1.4** (`--pdf`) or zero-CDN **HTML** (`--html`) diagnostic report with automatic pagination for `--all`, an `S–D` health grade, `--share` redaction, and `--min-grade` / `--max-latency` CI gates (exit code `3`).

---

## AI Agent Setup (Skills & MCP Server)

```bash
npx skills add anbowork/ai-api-check
```

Ships with a zero-dependency stdio MCP server exposing **5 read-only annotated tools** (`diagnose_ai_connectivity`, `audit_proxy_env`, `list_ai_providers`, `race_local_proxies`, `generate_proxy_fixes`) and [`SKILL.md`](https://github.com/anbowork/ai-api-check/blob/main/SKILL.md):

```json
{
  "mcpServers": {
    "ai-api-check": {
      "command": "npx",
      "args": ["-y", "@anbowork/ai-api-check", "mcp"]
    }
  }
}
```

Or run via Docker (no local Node.js required):

```json
{
  "mcpServers": {
    "ai-api-check": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "anbohq/ai-api-check", "mcp"]
    }
  }
}
```

Browse tool schemas and scores on [Glama](https://glama.ai/mcp/servers/anbowork/ai-api-check).

### One-Call Node.js API (ESM)

```js
import { check, writeReportFile } from "@anbowork/ai-api-check";

const res = await check({
  providers: "cursor,copilot",
  streamCheck: true,
  share: true
});
console.log({ ok: res.ok, grade: res.grade, issues: res.issues });
await writeReportFile("ai-report.pdf", res, { share: true });
```

---

## 36 Supported AI APIs & Coding Endpoints

- **Foundation Labs** (`foundation`, 10) — Anthropic · OpenAI · Gemini · xAI (Grok) · Meta AI (Muse) · Mistral · Cohere · Perplexity · AI21 · DeepSeek
- **Inference & Routers** (`inference`, 11) — OpenRouter · Groq · Together · Fireworks · Cerebras · SambaNova · DeepInfra · Voyage · HuggingFace · GitHub Models · Poe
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
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/all-providers.png?v=3" alt="ai-api-check all 36 AI endpoints latency check" width="860" />
</p>

</details>

<details>
<summary>Full CLI flags & cheat-sheet</summary>

- `mcp` (or `--mcp`) — Run zero-dependency stdio MCP server (5 tools)
- `--env-only` — Audit env vars, OS proxy, and 7 AI IDE/CLI configs without network probes
- `--all` / `all` — Probe all 36 built-in endpoints
- `-p, --provider <id>` — Filter by ID, alias, or category (works positionally)
- `--url <url>` — Probe custom URLs (works positionally)
- `--proxy <url>` — Force probing via `http://` or `socks5://` proxy
- `--stream-check` — Probe TLS ALPN HTTP/2 readiness for streaming responses
- `--share` / `--mask-ip` — Mask non-loopback IPv4 (`a.b.*.*`) and local home paths (`~`)
- `--pdf [path]` — Export zero-dependency vector PDF 5-section report
- `--html [path]` — Export standalone zero-CDN HTML 5-section report
- `--report <path>` — Export report by extension (`.pdf` or `.html`)
- `--min-grade <S|A|B|C|D>` / `--max-latency <ms>` — CI policy gates (exit code `3`)
- `--export` — Race local proxies and print eval-ready export commands
- `--svg [path]` — Save SVG scorecard
- `--copy` — Copy redacted Markdown / JSON report to clipboard
- `--watch [sec]` / `--count <n>` — Monitor jitter & loss
- `--markdown` / `--json` — Print Markdown report or JSON output
- `--direct-only` / `--no-system-proxy` / `--no-port-scan` / `--no-config` / `--timeout <ms>` / `--no-color`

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
