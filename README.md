# ai-api-check

[English](./README.en.md)

零外部依赖的 Node.js 命令行诊断工具，专为排查常见疑问而设计：**为什么浏览器或 `curl` 能连上 OpenAI / Claude，但 Claude Code / Codex CLI 却连不上或直接超时**。

它会一次性审计代理环境变量冲突、操作系统代理与终端同步状态、`~/.claude/settings.json` 与 `~/.codex/config.toml` 配置（绝不读取任何 API Key），并通过 **直连 vs HTTP CONNECT vs 原生 RFC 1928 SOCKS5** 同屏对比测试 **Anthropic**、**OpenAI** 与 **Google Gemini** 端点的分段延迟，直接生成当前 Shell 可复制的修复命令和可贴进 GitHub Issue 的脱敏 Markdown 报告。

## 为什么浏览器或 `curl` 通但 AI CLI 不通

1. **系统代理未同步进终端**：浏览器会自动读取 Windows 注册表或 macOS `scutil --proxy` 系统代理，而终端里的 Node.js CLI 默认只看 `HTTP_PROXY` / `HTTPS_PROXY` 环境变量。
2. **`ALL_PROXY=socks5://...`**：`curl` 原生支持 SOCKS5，但 Node.js 原生 `fetch` / `undici` 默认需要 `http://` 代理。`ai-api-check` 内置了零依赖 RFC 1928 SOCKS5 客户端，可直接实测你的 SOCKS5 端口本身是否通畅。
3. **`HTTPS_PROXY=https://127.0.0.1:7890`**：绝大多数本地代理端口接收明文 HTTP `CONNECT`，把协议头写成 `https://` 会在握手阶段失败。
4. **大小写冲突、配置文件打架与 `NO_PROXY` 漏配**：`HTTPS_PROXY` 与 `https_proxy` 不一致、`~/.claude/settings.json` 覆盖了当前终端变量，或 `NO_PROXY` 漏掉 `localhost` 与 `127.0.0.1`，都会导致本地 MCP Server 与 OAuth 回调中断。
5. **自定义 CA 证书路径失效**：`NODE_EXTRA_CA_CERTS` 或 `SSL_CERT_FILE` 指向了不存在的文件，会直接导致 TLS 校验失败。

## 快速使用

无需克隆仓库或手动配置依赖，一行命令直接运行：

```bash
npx @anbowork/ai-api-check
```

也可以全局安装后使用：

```bash
npm install -g @anbowork/ai-api-check
ai-api-check
```

### 常用参数

```bash
# 仅审计代理环境变量、系统代理与 Claude/Codex 本地配置（不发起网络请求）
npx @anbowork/ai-api-check --env-only

# 一键生成脱敏的 GitHub Issue 排错 Markdown 报告
npx @anbowork/ai-api-check --markdown

# 显式通过 HTTP CONNECT 或 SOCKS5 代理实测连通性（账密自动脱敏）
npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890
npx @anbowork/ai-api-check --proxy socks5://127.0.0.1:1080

# 检测自定义 API 网关或中转地址
npx @anbowork/ai-api-check --url https://api.openai.com/v1/models --url https://api.anthropic.com/v1/messages

# 输出 JSON 结构化结果
npx @anbowork/ai-api-check --json
```

| 参数 | 说明 |
|---|---|
| `--env-only` | 仅审计环境变量、系统代理与本地 CLI 配置 |
| `--url <url>` | 指定自定义探测地址（可多次传入，覆盖默认目标） |
| `--proxy <url>` | 显式通过指定 `http://`、`https://` 或 `socks5://` 代理进行隧道实测 |
| `--direct-only` | 跳过自动代理 A/B 对比，仅测直连 |
| `--no-system-proxy` | 跳过 Windows 注册表 / macOS `scutil` 系统代理检测 |
| `--no-config` | 跳过 `~/.claude/settings.json` 与 `~/.codex/config.toml` 审计 |
| `--timeout <ms>` | 单个目标超时毫秒数，默认 `8000` |
| `--markdown`, `--md` | 输出可直接贴到 GitHub Issue 的脱敏 Markdown 报告 |
| `--json` | 输出 JSON 格式结果 |
| `-h`, `--help` | 查看帮助 |

## 示例输出（模拟）

```text
ai-api-check v0.2.1
===================

1. Proxy & AI Environment Audit
  HTTPS_PROXY              https://***:***@127.0.0.1:7890
  ALL_PROXY                socks5://127.0.0.1:1080

  OS System Proxy (windows-registry): ENABLED -> http://127.0.0.1:7890

2. Local CLI Config Inspection (No Keys Read)
  Claude settings.json: found (no proxy/base_url env overrides)
  Codex config.toml: found (provider=default, official endpoint)

  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses an https:// scheme, whereas most local proxy listeners expect http://.
         Hint: If your local proxy port speaks plain HTTP CONNECT, change the scheme from https:// to http://.
  [WARN] SOCKS_IN_NODE: ALL_PROXY uses socks5:, which curl supports but Node.js native fetch/undici does not handle natively.
         Hint: Use an http:// local proxy endpoint for Node.js CLIs, or route requests through a local HTTP CONNECT bridge.

3. Endpoint Connectivity & Handshake Latency
  Mode    Target       Result      DNS      TCP      TLS      TTFB     Total
  ----------------------------------------------------------------------------
  direct  Anthropic    TIMEOUT     12.1ms   -        -        -        8001.2ms
  env     Anthropic    OK (401)    -        3.2ms    51.4ms   60.1ms   119.5ms
    proxy=http://127.0.0.1:7890 | tunnel=4.8ms | tls=TLSv1.3 | issuer=Google Trust Services

4. Suggested Fix Commands
  # Change HTTPS_PROXY scheme from https:// to http:// (if proxy listener expects HTTP CONNECT)
  $env:HTTPS_PROXY = "http://***:***@127.0.0.1:7890"
```

## 安全与单测

- **绝不触碰 API 密钥**：不会读取或输出 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`、`GEMINI_API_KEY`，以及 `~/.claude/settings.json` / `~/.codex/config.toml` 中的任何密钥字段。
- **代理账密自动脱敏**：终端文本、Markdown 报告与 JSON 输出均会把代理 URL 中的用户名和密码替换为 `***`。
- **本地单元测试**：运行 `npm test`（全部基于本机回环 HTTP、HTTP 代理与 RFC 1928 SOCKS5 服务端，不依赖外网）。

## 配套免费网页版诊断工具（免登录）

用 `ai-api-check` 排完本地终端代理后，如果需要继续检查出口 IP 是否在 AI 支持地区、是否存在 DNS/WebRTC 泄漏，或批量测试代理连通性，可以直接使用 [AnBo 免费网络工具箱](https://www.anbolink.com/zh/tools)：

- [主流 AI 服务支持地区对照表](https://www.anbolink.com/zh/tools/ai-supported-regions) — 一屏对比 Claude、ChatGPT、Gemini、Grok 的官方支持国家与地区
- [AI 出口 IP 与 ASN 检测](https://www.anbolink.com/zh/tools/claude-ip-check) — 检测当前出口 IP 类型、ASN 与地区合规性
- [SOCKS5 / HTTP 代理批量检测](https://www.anbolink.com/zh/tools/socks5-proxy-test) — 一次批量测 20 条代理连通性与延迟
- [DNS 与 WebRTC 泄漏检测](https://www.anbolink.com/zh/tools/dns-leak) — 核对当前解析 DNS 与真实出口是否一致

## 相关资源

本项目由 [AnBoWork](https://www.anbowork.com/zh) 维护。如果你希望免除本地环境变量与代理排查，直接使用集原厂订阅、API 中转与固定住宅 IP 出口于一体的桌面 AI 工作台，可了解：

- [AnBoWork 中文官网](https://www.anbowork.com/zh)
- [Claude Code 桌面图形界面方案](https://www.anbowork.com/zh/claude-code-gui)
- [Codex API 中转方案](https://www.anbowork.com/zh/codex-relay)
- [Claude 固定住宅 IP 出口方案](https://www.anbowork.com/zh/claude-fixed-ip)

## 开源协议

[MIT](./LICENSE)
