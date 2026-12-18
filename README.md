<div align="center">

# ai-api-check

**零依赖 Node.js 终端诊断 CLI — 一行命令排查 Claude Code、Codex 与 AI API 代理连通性**

<p>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/v/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/dm/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm downloads" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0581FA?style=flat-square&labelColor=0F172A" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-0581FA?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
</p>

<p>
  <strong>简体中文</strong> ·
  <a href="https://github.com/anbowork/ai-api-check/blob/main/README.en.md">English</a> ·
  <a href="https://www.anbowork.com/tools/ai-api-check">AnBoWork 专项页</a> ·
  <a href="https://www.anbowork.com/tools/claude-code-install-fix">安装报错诊断</a> ·
  <a href="https://www.anbolink.com/tools/ai-api-check">网页版检测</a>
</p>

<p>
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/demo.gif?v=2" alt="ai-api-check 终端诊断动态演示" width="900" />
</p>

</div>

---

## 为什么选择 `ai-api-check`（对比主流工具）

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/vs-mainstream.png?v=2" alt="ai-api-check 对比 curl、claude doctor 与 httpstat" width="900" />
</p>

- **不止测端口通不通，直接定位根本原因** — 自动扫描本机 Clash / Clash Verge / v2rayN / Surge / Hiddify 监听端口（`7890`、`7897`、`10808`、`10809` 等），未设终端代理变量时直接给出可复制的一行修复命令。
- **识别隐蔽网络陷阱（同类 CLI 普遍缺失）** — 自动标出 TUN 虚拟网卡 **Fake-IP（`198.18.0.0/15`）** 导致的假连通，以及 **Zscaler / Netskope / Charles / mitmproxy** 等企业 MITM 抓包中间人证书拦截。
- **直连 vs HTTP CONNECT vs 原生 SOCKS5 同屏对比** — 内置零依赖 RFC 1928 SOCKS5 客户端与 TLS 分段探针，一眼看清到底是 DNS、TCP、代理隧道、TLS 还是首包 TTFB 卡住。
- **零依赖、零密钥读取** — 不引入任何第三方 npm 包，运行时绝不触碰任何 API Key，所有代理账密自动替换为 `***`。

---

## 3 秒快速开始

默认直测 5 大海外旗舰 AI 实验室（Anthropic / OpenAI / Gemini / xAI (Grok) / Meta AI），无需克隆仓库或安装任何依赖：

```bash
npx @anbowork/ai-api-check
```

一次探测全部 **24 个主流海外 AI 与开发端点**（`--all`）：

```bash
npx @anbowork/ai-api-check --all
```

按名称、别名或分类精准探测（支持 `twitter`、`fb`、`grok`、`hf` 等别名）：

```bash
npx @anbowork/ai-api-check --provider twitter,fb
npx @anbowork/ai-api-check --provider foundation
npx @anbowork/ai-api-check --list-providers
```

<p align="center">
  <img src="https://raw.githubusercontent.com/anbowork/ai-api-check/main/assets/all-providers.png?v=2" alt="ai-api-check --all 多厂商 AI API 延迟实测" width="900" />
</p>

全局安装后随时调用：

```bash
npm install -g @anbowork/ai-api-check
ai-api-check
```

---

## Node.js 编程调用

除了终端命令，也可以直接作为零依赖 ESM 模块集成到自动化诊断脚本或桌面端预检中：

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

## 它解决什么问题

- **系统代理未同步终端** — 自动读取 Windows 注册表 / macOS `scutil` 代理设置与本机常见代理软件端口，对照终端环境变量生成当前 Shell 修复命令。
- **SOCKS5 协议不兼容** — `ALL_PROXY=socks5://` 不被 Node.js `fetch` 原生识别；工具内置 RFC 1928 探针与 HTTP `CONNECT` 同屏对比，快速验证代理端本身是否健康。
- **协议头与大小写冲突** — 精准标出 `HTTPS_PROXY=https://` 引发的 TLS 握手失败、`HTTP_PROXY` 与 `http_proxy` 不一致，以及 `NO_PROXY` 漏配 `localhost,127.0.0.1`。
- **本地 CLI 配置与证书异常** — 审计 `~/.claude/settings.json`、`~/.codex/config.toml`、`NODE_EXTRA_CA_CERTS` 与 `SSL_CERT_FILE`，并自动标出 Fake-IP TUN 与 MITM 抓包证书。

---

## 支持的海外主流 AI 厂商（24 个内置端点）

| 分类 | 厂商（ID / 常用别名） | 探测端点 |
|---|---|---|
| **基础大模型** (`foundation`) | `anthropic` (`claude`) · `openai` (`chatgpt`, `gpt`, `codex`) · `gemini` (`google`) · `xai` (`grok`, `twitter`, `x`) · `meta` (`fb`, `facebook`, `llama`) · `mistral` · `cohere` · `perplexity` (`pplx`) · `deepseek` | 官方 API Endpoint（默认包含前 5 家海外旗舰厂商） |
| **高速推理与路由** (`inference`) | `openrouter` (`or`) · `groq` · `together` · `fireworks` · `cerebras` · `deepinfra` · `huggingface` (`hf`) · `github-models` · `poe` | OpenAI 兼容 / 官方路由端点 |
| **多模态与音视频** (`multimodal`) | `replicate` · `elevenlabs` (`11labs`) · `stability` (`sd`) · `runway` | 官方 REST API 端点 |
| **云厂商与开发平台** (`cloud` / `dev`) | `bedrock` (`aws`) · `github` (`gh`) | AWS Bedrock / GitHub API |

> 运行 `npx @anbowork/ai-api-check --list-providers` 可查看完整端点 URL 与全部别名。

---

## 常用参数速查

```bash
# 仅审计环境变量与本地配置（不发网络请求）
npx @anbowork/ai-api-check --env-only

# 仅探测推特 xAI (Grok) 与 Meta AI (Facebook)
npx @anbowork/ai-api-check --provider twitter,fb

# 一键实测全部 24 个主流海外 AI 与开发端点
npx @anbowork/ai-api-check --all

# 查看所有内置支持的 AI 厂商、别名与分类
npx @anbowork/ai-api-check --list-providers

# 生成已脱敏的 GitHub Issue Markdown 诊断报告
npx @anbowork/ai-api-check --markdown

# 显式指定 HTTP CONNECT 或 SOCKS5 代理端口实测
npx @anbowork/ai-api-check --proxy "http://127.0.0.1:7897"
npx @anbowork/ai-api-check --proxy "socks5://127.0.0.1:10808"
```

- `--env-only` — 仅审计环境变量、系统代理与 Claude/Codex 配置（默认关闭）
- `--all` — 探测全部 24 个主流海外 AI 与开发端点
- `-p, --provider <id>` — 按厂商 ID、别名（如 `twitter,fb`、`grok,mistral,groq`）或分类（`foundation`、`inference`、`multimodal`、`cloud`、`dev`）筛选探测，可重复传入
- `--list-providers` — 列出所有内置 AI 厂商、别名与端点 URL（支持 `--json`）
- `--url <url>` — 探测自定义 API 地址，可多次传入覆盖默认目标
- `--proxy <url>` — 通过指定 `http://`、`https://` 或 `socks5://` 代理实测（默认自动对比直连与环境/系统代理）
- `--direct-only` — 跳过代理 A/B 对比，仅测直连（默认关闭）
- `--no-system-proxy` — 跳过 Windows 注册表 / macOS `scutil` 系统代理检测（默认关闭）
- `--no-port-scan` — 跳过本机常见代理端口自动发现（默认关闭）
- `--no-config` — 跳过 `~/.claude/settings.json` 与 `~/.codex/config.toml` 审计（默认关闭）
- `--timeout <ms>` — 单目标超时毫秒数（默认 `8000`）
- `--markdown` / `--md` — 输出脱敏 Markdown 排错报告（默认关闭）
- `--json` — 输出 JSON 结构化数据，包含环境审计、端口发现与分段延迟
- `--no-color` — 关闭终端 ANSI 彩色高亮（管道/CI 下自动关闭）

<details>
<summary>点击查看终端输出示例（v0.3.3）</summary>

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

  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses https://; local listeners usually expect http://.
  [WARN] SOCKS_IN_NODE: ALL_PROXY uses socks5:, which Node.js fetch/undici does not handle natively.

3. Endpoint Connectivity & Handshake Latency
  Mode    Target       Result      DNS      TCP      TLS      TTFB     Total
  ----------------------------------------------------------------------------
  direct  Anthropic    TIMEOUT     12.1ms   -        -        -        8001.2ms
  env     Anthropic    OK (401)    -        3.1ms    51.4ms   60.1ms   119.5ms
    proxy=http://***:***@127.0.0.1:7897 | tls=TLSv1.3 | issuer=Google Trust Services

4. Suggested Fix Commands
  $env:HTTPS_PROXY = "http://***:***@127.0.0.1:7897"

Verdict: ACTION REQUIRED (1 unreachable target(s), 2 warning(s))
```

</details>

---

## 隐私与安全边界

- **绝不触碰 API 密钥** — 运行时不读取、不打印 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY` 及配置文件中的任何密钥字段。
- **代理账密自动脱敏** — 终端输出、Markdown 与 JSON 报告均会将代理用户名与密码自动替换为 `***`。
- **纯本地回环单测** — 运行 `npm test` 仅在 `127.0.0.1` 回环启动测试服务，不依赖外部网络。

---

## 配套产品与在线工具

本项目由 **[AnBoWork](https://www.anbowork.com/zh)** 开源维护。如果你希望免除繁琐的本地环境变量与代理维护，直接使用集成原厂 AI 订阅、API 中转与固定住宅 IP 出口的桌面工作台，或使用浏览器在线辅助诊断：

- **[AnBoWork `@anbowork/ai-api-check` 专项页](https://www.anbowork.com/tools/ai-api-check)** — 图形化命令生成器 + 纯本地环境变量审计器
- **[Claude Code 安装报错诊断](https://www.anbowork.com/tools/claude-code-install-fix)** — 粘贴终端报错原文，一键定位原因与修复步骤
- **[AnBoWork 桌面工作台](https://www.anbowork.com/zh)** — 统一管理 Claude、Codex 与 AI 订阅及独立会话环境
- **[Claude Code 桌面端](https://www.anbowork.com/zh/claude-code-gui)** — 图形化使用 Claude Code，免除命令行代理变量冲突
- **[Codex API 中转方案](https://www.anbowork.com/zh/codex-relay)** — 稳定接入 Codex / OpenAI API
- **[Claude 固定住宅 IP 方案](https://www.anbowork.com/zh/claude-fixed-ip)** — 独立住宅 IP 出口与一致性对齐
- **[AnBoLink 独享住宅与家宽 IP](https://www.anbolink.com/zh/residential-ip)** — 面向自带订阅/API 账号的重度 AI 用户，提供独享 ISP 住宅 IP 与代理
- **[AI CLI 在线排查配套页](https://www.anbolink.com/tools/ai-api-check)** — 浏览器一键查当前出口 IP、ASN 与 AI 支持地区
- **[AI 服务支持地区总表](https://www.anbolink.com/tools/ai-supported-regions)** — 一屏对比 Claude、ChatGPT、Gemini、Grok 开放国家

---

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
