# ai-api-check

[English](./README.md)

零外部依赖的 Node.js 命令行诊断工具，用于排查代理环境变量冲突，并分段实测 **Anthropic**、**OpenAI** 与 **Google Gemini** API 端点的连通性与握手延迟。

专为定位常见报错场景设计：**终端里 `curl` 能通，但 Claude Code / Codex / Node.js CLI 却连不上或直接超时**。

## 为什么会出现「`curl` 通但 Node.js CLI 不通」

1. **`ALL_PROXY=socks5://...`**：`curl` 原生支持 SOCKS5，但 Node.js 原生 `fetch` / `undici` 默认不直接处理 `socks5://` 代理协议。
2. **`HTTPS_PROXY=https://127.0.0.1:7890`**：绝大多数本地代理端口接收明文 HTTP `CONNECT`，把协议头写成 `https://` 会在代理握手阶段直接失败。
3. **大小写变量不一致**：`HTTPS_PROXY` 与 `https_proxy` 同时存在且值不同时，不同工具读取优先级不同，容易走偏。
4. **`NO_PROXY` 漏掉本机地址**：配置全局代理却没放行 `localhost` 与 `127.0.0.1`，会打断本地 MCP Server 或浏览器 OAuth 回调。

`ai-api-check` 会在本地自动检查上述 4 类问题（自动将代理账密脱敏为 `***`），并分段测量 `DNS` → `TCP` → `TLS` → `TTFB` 耗时；全程不读取、不发送任何 API Key。

## 运行环境

- Node.js `>= 20.0.0`
- 无任何第三方运行时依赖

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
# 仅审计本机代理与 AI 环境变量（不发起网络请求）
npx @anbowork/ai-api-check --env-only

# 通过指定 HTTP CONNECT 代理测试端到端连通性（输出自动脱敏账密）
npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890

# 检测自定义 API 网关或中转地址
npx @anbowork/ai-api-check --url https://api.openai.com/v1/models --url https://api.anthropic.com/v1/messages

# 输出 JSON 结构化结果
npx @anbowork/ai-api-check --json
```

| 参数 | 说明 |
|---|---|
| `--env-only` | 仅审计代理与自定义 Base URL 环境变量 |
| `--url <url>` | 指定自定义探测地址（可多次传入，覆盖默认目标） |
| `--proxy <url>` | 显式通过指定 `http://` 代理发送 `CONNECT` 隧道探测 |
| `--timeout <ms>` | 单个目标超时毫秒数，默认 `8000` |
| `--json` | 输出 JSON 格式结果 |
| `-h`, `--help` | 查看帮助 |

## 示例输出（模拟）

```text
ai-api-check
============

1. Proxy & AI Environment Audit
  HTTPS_PROXY              https://***:***@127.0.0.1:7890
  ALL_PROXY                socks5://127.0.0.1:1080

  [WARN] HTTPS_PROXY_SCHEME: HTTPS_PROXY uses an https:// scheme, whereas most local proxy listeners expect http://.
         Hint: If your local proxy port speaks plain HTTP CONNECT, change the scheme from https:// to http://.
  [WARN] SOCKS_IN_NODE: ALL_PROXY uses socks5:, which curl supports but Node.js native fetch/undici does not handle natively.
         Hint: Use an http:// local proxy endpoint for Node.js CLIs, or route requests through a local HTTP CONNECT bridge.
  [WARN] NO_PROXY_MISSING_LOCALHOST: Proxy variables are active, but NO_PROXY does not bypass both localhost and 127.0.0.1.
         Hint: Set NO_PROXY=localhost,127.0.0.1,::1 so local MCP servers and browser OAuth callbacks stay direct.

2. Endpoint Connectivity & Handshake Latency
  Target        Result      DNS      TCP      TLS      TTFB     Total
  ---------------------------------------------------------------------
  Anthropic     OK (401)    12.4ms   38.1ms   54.6ms   62.0ms   167.8ms
  OpenAI        OK (401)    10.2ms   35.0ms   49.8ms   58.3ms   154.1ms
  Gemini        OK (403)    14.7ms   41.2ms   51.1ms   60.4ms   168.0ms
```

*(不带 API Key 收到 `401`、`403` 或 `404` 响应，说明 DNS 解析、TCP 建连、TLS 握手与 HTTP 链路均已打通。)*

## 安全与单测

- **绝不触碰 API 密钥**：不会读取 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 或 `GEMINI_API_KEY`。
- **代理账密自动脱敏**：终端文本与 JSON 输出均会把代理 URL 中的用户名和密码替换为 `***`。
- **本地单元测试**：运行 `npm test`（全部基于本机回环服务，不依赖外网）。

## 相关资源

本项目由 [AnBoWork](https://www.anbowork.com/zh) 维护。如果你希望免除本地环境变量与代理排查，直接使用集原厂订阅、API 中转与固定住宅 IP 出口于一体的桌面 AI 工作台，可了解：

- [AnBoWork 中文官网](https://www.anbowork.com/zh)
- [Claude Code 桌面图形界面方案](https://www.anbowork.com/zh/claude-code-gui)
- [Codex API 中转方案](https://www.anbowork.com/zh/codex-relay)
- [Claude 固定住宅 IP 出口方案](https://www.anbowork.com/zh/claude-fixed-ip)

## 开源协议

[MIT](./LICENSE)
