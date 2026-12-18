<div align="center">

# ai-api-check

**零依赖 Node.js 终端诊断 CLI — 排查 Claude Code、Codex 与 AI API 代理连通性**

<p>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/v/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/@anbowork/ai-api-check"><img src="https://img.shields.io/npm/dm/@anbowork/ai-api-check?style=flat-square&color=0581FA&labelColor=0F172A" alt="npm downloads" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D20-0581FA?style=flat-square&labelColor=0F172A" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/dependencies-0-0581FA?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
</p>

<p>
  <strong>简体中文</strong> ·
  <a href="https://github.com/anbowork/ai-api-check/blob/main/README.en.md">English</a> ·
  <a href="https://www.anbowork.com/tools/claude-code-install-fix">AnBoWork 诊断页</a> ·
  <a href="https://www.anbolink.com/tools/ai-api-check">网页版检测</a>
</p>

</div>

---

## 3 秒快速开始

无需克隆仓库或安装任何依赖，直接在终端运行：

```bash
npx @anbowork/ai-api-check
```

全局安装后随时调用：

```bash
npm install -g @anbowork/ai-api-check
ai-api-check
```

---

## 它解决什么问题

| 排查场景 | 根因定位与处理方式 |
|---|---|
| **系统代理未同步** | 读取 Windows 注册表 / macOS `scutil` 代理设置，对照终端环境变量 |
| **SOCKS5 兼容性** | `ALL_PROXY=socks5://` 不被 Node `fetch` 原生识别，内置 RFC 1928 探针与 HTTP `CONNECT` 同屏对比 |
| **协议头误配** | 标出 `HTTPS_PROXY=https://` 导致的 TLS 握手失败，直接生成当前 Shell 修复命令 |
| **本地配置冲突** | 审计 `NO_PROXY` 漏配 `localhost,127.0.0.1`、大小写变量冲突与 `~/.claude` / `~/.codex` 配置 |
| **自定义证书校验** | 检查 `NODE_EXTRA_CA_CERTS` / `SSL_CERT_FILE` 指向的证书文件是否存在 |

---

## 常用参数速查

```bash
# 仅查环境变量与本地配置（不发网络请求）
npx @anbowork/ai-api-check --env-only

# 生成已脱敏的 GitHub Issue 诊断报告
npx @anbowork/ai-api-check --markdown

# 显式指定 HTTP CONNECT 或 SOCKS5 代理端口实测
npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890
npx @anbowork/ai-api-check --proxy socks5://127.0.0.1:1080

# 输出结构化 JSON 结果
npx @anbowork/ai-api-check --json
```

| 参数 | 说明 |
|---|---|
| `--env-only` | 仅审计环境变量、系统代理与 Claude/Codex 配置（默认关闭） |
| `--url <url>` | 探测自定义 API 地址，可多次传入覆盖默认目标（默认 Anthropic / OpenAI / Gemini） |
| `--proxy <url>` | 通过指定 `http://`、`https://` 或 `socks5://` 代理实测（默认读取环境） |
| `--direct-only` | 跳过代理 A/B 对比，仅测直连（默认关闭） |
| `--no-system-proxy` | 跳过 Windows 注册表 / macOS `scutil` 系统代理检测（默认关闭） |
| `--no-config` | 跳过 `~/.claude/settings.json` 与 `~/.codex/config.toml` 审计（默认关闭） |
| `--timeout <ms>` | 单目标超时毫秒数（默认 `8000`） |
| `--markdown`, `--md` | 输出脱敏 Markdown 排错报告（默认关闭） |
| `--json` | 输出 JSON 结构化数据（默认关闭） |

<details>
<summary>点击查看终端输出示例（模拟数据）</summary>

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

  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses https://; local listeners usually expect http://.
  [WARN] SOCKS_IN_NODE: ALL_PROXY uses socks5:, which Node.js fetch/undici does not handle natively.

3. Endpoint Connectivity & Handshake Latency
  Mode    Target       Result      DNS      TCP      TLS      TTFB     Total
  ----------------------------------------------------------------------------
  direct  Anthropic    TIMEOUT     12.1ms   -        -        -        8001.2ms
  env     Anthropic    OK (401)    -        3.2ms    51.4ms   60.1ms   119.5ms

4. Suggested Fix Commands
  $env:HTTPS_PROXY = "http://***:***@127.0.0.1:7890"
```

</details>

---

## 隐私与安全边界

- **绝不触碰 API 密钥**：运行时不读取、不打印 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY` 及配置文件中的任何密钥字段。
- **代理账密自动脱敏**：终端表格、Markdown 与 JSON 输出均会将代理用户名与密码自动替换为 `***`。
- **纯本地回环单测**：运行 `npm test` 仅在 `127.0.0.1` 回环启动测试服务，不依赖外部网络。

---

## 配套产品与在线工具

本项目由 **[AnBoWork](https://www.anbowork.com/zh)** 开源维护。如果你希望免除繁琐的本地环境变量与代理维护，直接使用集成原厂 AI 订阅、API 中转与固定住宅 IP 出口的桌面工作台，或使用浏览器在线辅助诊断：

| 产品 / 工具 | 适用场景 |
|---|---|
| **[Claude Code 安装报错诊断](https://www.anbowork.com/tools/claude-code-install-fix)** | 粘贴终端报错原文，一键定位原因与修复步骤 |
| **[AnBoWork 桌面工作台](https://www.anbowork.com/zh)** | 统一管理 Claude、Codex 与 AI 订阅及独立会话环境 |
| **[Claude Code 桌面端](https://www.anbowork.com/zh/claude-code-gui)** | 图形化使用 Claude Code，免除命令行代理变量冲突 |
| **[Codex API 中转方案](https://www.anbowork.com/zh/codex-relay)** | 稳定接入 Codex / OpenAI API |
| **[Claude 固定住宅 IP 方案](https://www.anbowork.com/zh/claude-fixed-ip)** | 独立住宅 IP 出口与一致性对齐 |
| **[AnBoLink 独享住宅与家宽 IP](https://www.anbolink.com/zh/residential-ip)** | 面向自带订阅/API 账号的重度 AI 用户，提供独享 ISP 住宅 IP 与代理 |
| **[AI CLI 在线排查配套页](https://www.anbolink.com/tools/ai-api-check)** | 浏览器一键查当前出口 IP、ASN 与 AI 支持地区 |
| **[AI 服务支持地区总表](https://www.anbolink.com/tools/ai-supported-regions)** | 一屏对比 Claude、ChatGPT、Gemini、Grok 开放国家 |

---

<div align="center">
  <a href="https://github.com/anbowork/ai-api-check/blob/main/LICENSE">MIT License</a> · Maintained by <a href="https://www.anbowork.com">AnBoWork</a>
</div>
