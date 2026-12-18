<div align="center">

# ai-api-check

**一行命令排查 36 个海外 AI（Claude / OpenAI / Gemini / Grok / Cursor / Copilot）连不上、超时、Fake-IP 与证书拦截**

<p>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/v/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/dm/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm downloads" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0581FA?style=flat-square&labelColor=0F172A" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-0581FA?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
</p>

<p>
  <strong>简体中文</strong> ·
  <a href="https://github.com/anbowork/ai-api-check/blob/main/README.en.md">English</a> ·
  <a href="https://www.anbowork.com/tools/ai-api-check">官网在线版</a> ·
  <a href="https://www.anbowork.com/tools/claude-code-install-fix">安装报错诊断</a>
</p>

```bash
npx @anbowork/ai-api-check
```

<p>
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/demo.gif?v=3" alt="ai-api-check 终端诊断动态演示" width="860" />
</p>

</div>

---

## 30 秒上手

```bash
npx @anbowork/ai-api-check                       # 默认排查 5 家旗舰海外 AI + 环境与 CLI 配置
npx @anbowork/ai-api-check cursor,copilot        # 定向测指定厂商 / 别名 / 分类（all 测全 36 家）
eval "$(npx @anbowork/ai-api-check --export)"    # 自动赛马本机代理端口，注入最快的到当前终端
npx @anbowork/ai-api-check --watch 3 cursor      # 监测长对话抖动与丢包率
npx @anbowork/ai-api-check --svg --copy          # 导出可分享 SVG 评分卡 + 复制脱敏报告
```

---

## 为什么好用

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/vs-mainstream.png?v=3" alt="ai-api-check 对比 curl、claude doctor 与 httpstat" width="860" />
</p>

- **直击根因**：自动扫 Clash / v2rayN / Surge / Hiddify 端口，查 `HTTPS_PROXY=https://`、SOCKS5 不兼容与 Claude / Codex / Gemini 配置冲突。
- **揪出隐蔽陷阱**：自动标出 TUN **Fake-IP（`198.18.0.0/15`）** 与 Zscaler / Charles / mitmproxy **MITM 证书拦截**。
- **零依赖 · 零密钥读取**：0 第三方依赖，绝不触碰任何 API Key，代理账密自动脱敏为 `***`。

---

## AI Agent（MCP）& Node.js 调用

内置 stdio MCP Server 与 [`SKILL.md`](https://github.com/anbowork/ai-api-check/blob/main/SKILL.md)，让 Claude Code / Cursor / Codex / Antigravity 超时时自己调用自诊（暴露 `diagnose_ai_connectivity`、`audit_proxy_env`、`list_ai_providers`）：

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

Node.js 中一行零配置调用（底层函数 `auditProxyEnv` / `scanLocalProxyPorts` / `probeEndpoint` 仍保留导出）：

```js
import { check } from "@anbowork/ai-api-check";

const res = await check("cursor,copilot"); // 无参测 5 家旗舰，"all" 测全 36 家
console.log({ ok: res.ok, issues: res.issues, probes: res.probes });
```

---

## 支持的 36 个海外 AI 端点

| 分类 | 数量 | 代表厂商 |
|---|---|---|
| **基础大模型** (`foundation`) | 10 | Anthropic · OpenAI · Gemini · xAI (Grok) · Meta AI · Mistral · Perplexity |
| **推理与路由** (`inference`) | 11 | OpenRouter · Groq · Together · Fireworks · Cerebras · SambaNova · HuggingFace |
| **多模态** (`multimodal`) | 8 | Replicate · fal.ai · FLUX (BFL) · ElevenLabs · Deepgram · Stability · Runway · Luma |
| **云厂商 AI** (`cloud`) | 3 | AWS Bedrock · Google Vertex AI · Cloudflare AI |
| **AI 编程** (`dev`) | 4 | Cursor · GitHub Copilot · Windsurf · GitHub |

<details>
<summary>查看全部 36 个内置 ID / 别名与实测图</summary>

- **foundation (10)**: `anthropic` (`claude`, `claude-code`) · `openai` (`chatgpt`, `gpt`, `codex`) · `gemini` (`google`, `gemini-cli`) · `xai` (`grok`, `twitter`, `x`) · `meta` (`fb`, `facebook`, `llama`) · `mistral` · `cohere` · `perplexity` (`pplx`) · `ai21` (`jamba`) · `deepseek`
- **inference (11)**: `openrouter` (`or`) · `groq` · `together` · `fireworks` · `cerebras` · `sambanova` · `deepinfra` · `voyage` · `huggingface` (`hf`) · `github-models` · `poe`
- **multimodal (8)**: `replicate` · `fal` · `bfl` (`flux`) · `elevenlabs` (`11labs`) · `deepgram` · `stability` (`sd`) · `runway` · `luma` (`dream-machine`)
- **cloud (3)**: `bedrock` (`aws`) · `vertex` (`gcp`, `vertex-ai`) · `cloudflare-ai` (`cf`, `workers-ai`)
- **dev (4)**: `cursor` · `copilot` (`github-copilot`) · `windsurf` (`codeium`) · `github` (`gh`)

> 运行 `npx @anbowork/ai-api-check --list-providers` 查看完整端点 URL。

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/all-providers.png?v=3" alt="ai-api-check all 36 个主流海外 AI 延迟实测" width="860" />
</p>

</details>

<details>
<summary>完整 CLI 参数与终端输出示例</summary>

- `--env-only` — 仅审计环境变量、系统代理与 CLI 配置
- `--all` / `all` — 探测全部 36 个内置端点
- `-p, --provider <id>` — 筛选厂商、别名或分类（可直接作位置参数）
- `--url <url>` — 探测自定义 URL（可直接作位置参数）
- `--proxy <url>` — 强制走指定 `http://` / `socks5://` 代理
- `--export` — 赛马本机代理并输出可 `eval` 的导出命令
- `--mcp` — 启动零依赖 stdio MCP Server
- `--svg [path]` — 导出 SVG 评分卡（默认 `ai-api-check-report.svg`）
- `--copy` — 复制脱敏 Markdown / JSON 报告到剪贴板
- `--watch [sec]` / `--count <n>` — 持续监测抖动与丢包率（默认 `5`s）
- `--markdown` / `--json` — 输出 Markdown 报告或结构化 JSON
- `--direct-only` / `--no-system-proxy` / `--no-port-scan` / `--no-config` / `--timeout <ms>` / `--no-color`

```text
ai-api-check v0.4.0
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
  env     Meta AI      OK (401)    -        3.0ms    44.7ms   53.8ms   101.5ms
Verdict: ACTION REQUIRED (1 unreachable target(s), 1 warning(s))
```

</details>

---

## 延伸工具

由 **[AnBoWork](https://www.anbowork.com/zh)** 开源维护：
[AnBoWork 专项页](https://www.anbowork.com/tools/ai-api-check) ·
[Claude Code 安装报错诊断](https://www.anbowork.com/tools/claude-code-install-fix) ·
[AnBoWork 桌面工作台](https://www.anbowork.com/zh) ·
[AnBoLink 独享住宅 IP / 地区总表](https://www.anbolink.com/tools/ai-supported-regions)

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
