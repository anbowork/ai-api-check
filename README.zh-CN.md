<div align="center">

# ai-api-check

**一行命令生成 5 段式 AI 接口连通性诊断单：7 大 AI IDE/CLI 配置冲突审计、Fake-IP / MITM 证书识别、HTTP/2 ALPN 流式探针、36 个主流 AI 端点测速与零依赖矢量 PDF 导出**

<p>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/v/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/dm/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm downloads" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0581FA?style=flat-square&labelColor=0F172A" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-0581FA?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/license-MIT-0581FA?style=flat-square&labelColor=0F172A" alt="MIT License" />
  <a href="https://glama.ai/mcp/servers/anbowork/ai-api-check"><img src="https://glama.ai/mcp/servers/anbowork/ai-api-check/badges/score.svg" alt="Glama MCP Server" /></a>
</p>

<p>
  <a href="https://github.com/anbowork/ai-api-check/blob/main/README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="https://www.anbowork.com/tools/ai-api-check">官网在线版</a> ·
  <a href="https://www.anbowork.com/tools/claude-code-install-fix">安装报错诊断</a>
</p>

```bash
npx @anbowork/ai-api-check
```

<p>
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/demo.gif?v=5" alt="ai-api-check v0.5.0 终端诊断动态演示" width="860" />
</p>

</div>

> 零密钥读取：代理账密自动脱敏为 `***`，开启 `--share` 会进一步隐藏公网 IPv4 后两段（`a.b.*.*`）及本机用户名路径（`~`）。

---

## 30 秒上手

```bash
# 探测 5 家旗舰 AI 接口 + 环境变量与 7 大 AI IDE/CLI 配置审计 + S–D 评分
npx @anbowork/ai-api-check

# 检测 HTTP/2 ALPN 流式就绪与 Edge POP 机房码，并直出矢量 PDF 诊断单
npx @anbowork/ai-api-check --stream-check --pdf

# 测全 36 个主流 AI 端点，开启脱敏并导出零外链 HTML 报告
npx @anbowork/ai-api-check all --share --html ai-report.html

# CI 门禁模式：评分低于 A 或延迟超过 1200ms 时以退出码 3 拦截
npx @anbowork/ai-api-check cursor,copilot --min-grade A --max-latency 1200

# 自动赛马本机代理端口，注入最快的 HTTP 代理到当前终端
eval "$(npx @anbowork/ai-api-check --export)"

# 持续监测流式长连接抖动与丢包率
npx @anbowork/ai-api-check --watch 3 --count 10 cursor
```

---

## 为什么好用

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/vs-mainstream-zh.png?v=5" alt="ai-api-check 对比 curl、claude doctor 与 httpstat" width="860" />
</p>

- **7 大 AI CLI / IDE 配置全覆盖**：自动只读审计 **Claude Code**、**Codex CLI**、**Gemini CLI**、**Cursor IDE**（`http.proxy` / `disableHttp2`）、**Windsurf IDE**、**Aider**（`~/.aider.conf.yml`）与 **Continue**（`~/.continue/config.json`），联动扫描本机 Clash / v2rayN / Surge / Hiddify 端口。
- **抓出隐蔽断流与证书陷阱**：自动标出 TUN **Fake-IP（`198.18.0.0/15`）**、Zscaler / Charles / mitmproxy **MITM 证书拦截**、Cloudflare Edge POP 机房码、网关缓冲（`HTTP/1.0` / `x-accel-buffering`），支持 `--stream-check` 实测 **HTTP/2 ALPN**。
- **零依赖矢量 PDF / HTML 5 段报告 + CI 门禁**：内置 PDF 1.4 矢量引擎（36 个端点自动分页）、零外链 HTML 报告、`S–D` 健康评分条、`--share` 一键脱敏以及 `--min-grade` / `--max-latency` CI 质量门禁。

---

## AI Agent 接入（Skills & MCP Server）

```bash
npx skills add anbowork/ai-api-check
```

内置零依赖 stdio MCP Server（5 个带 `readOnlyHint` 注解的工具：`diagnose_ai_connectivity`、`audit_proxy_env`、`list_ai_providers`、`race_local_proxies`、`generate_proxy_fixes`）与 [`SKILL.md`](https://github.com/anbowork/ai-api-check/blob/main/SKILL.md)：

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

### Node.js API（ESM）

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

## 36 个内置主流 AI 端点

- **基础大模型（`foundation`, 10）**：Anthropic · OpenAI · Gemini · xAI (Grok) · Meta AI (Muse) · Mistral · Cohere · Perplexity · AI21 · DeepSeek
- **推理与路由（`inference`, 11）**：OpenRouter · Groq · Together · Fireworks · Cerebras · SambaNova · DeepInfra · Voyage · HuggingFace · GitHub Models · Poe
- **多模态（`multimodal`, 8）**：Replicate · fal.ai · FLUX (BFL) · ElevenLabs · Deepgram · Stability · Runway · Luma
- **云端 AI（`cloud`, 3）**：AWS Bedrock · Google Vertex AI · Cloudflare AI
- **AI 编程与开发（`dev`, 4）**：Cursor · GitHub Copilot · Windsurf · GitHub

> 运行 `npx @anbowork/ai-api-check --list-providers` 查看完整地址与别名。

---

## 相关工具

由 **[AnBoWork](https://www.anbowork.com)** 维护：
[官网在线工具页](https://www.anbowork.com/tools/ai-api-check) ·
[Claude Code 安装报错修复](https://www.anbowork.com/tools/claude-code-install-fix) ·
[AnBoWork 客户端](https://www.anbowork.com) ·
[AnBoLink 住宅 IP 与支持地区](https://www.anbolink.com/tools/ai-supported-regions)

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
