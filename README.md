# ai-api-check

[简体中文](./README.zh.md)

Zero-dependency Node.js CLI to audit proxy environment variables and check connectivity and handshake latency to **Anthropic**, **OpenAI**, and **Google Gemini** API endpoints.

Built to diagnose the classic **"curl works, but Claude Code / Codex / Node.js CLI fails"** problem.

## Why `curl` works while Node.js AI CLIs fail

Even when your terminal proxy works in `curl`, Node.js CLI tools often fail silently or reset connections because of four environment mismatches:

1. **`ALL_PROXY=socks5://...`**: `curl` speaks SOCKS5 natively, while Node.js `fetch` / `undici` does not handle `socks5://` proxy URLs out of the box.
2. **`HTTPS_PROXY=https://127.0.0.1:7890`**: Most local proxy listeners accept plain HTTP `CONNECT`, not TLS-over-proxy. Setting `https://` causes TLS handshake failures before traffic even leaves your machine.
3. **Uppercase vs lowercase conflict**: Having different values in `HTTPS_PROXY` and `https_proxy` causes `curl` and Node.js libraries to pick different paths.
4. **Missing `localhost` in `NO_PROXY`**: Routing `localhost` or `127.0.0.1` through a proxy breaks local MCP servers and browser OAuth callbacks.

`ai-api-check` inspects all of these locally (automatically redacting proxy credentials) and measures direct or HTTP `CONNECT` tunnel timing phase by phase (`DNS` → `TCP` → `TLS` → `TTFB`) without sending any API keys.

## Requirements

- Node.js `>= 20.0.0`
- Zero external npm dependencies

## Quick Start

Run directly in one line without installing or cloning:

```bash
npx @anbowork/ai-api-check
```

Or install globally:

```bash
npm install -g @anbowork/ai-api-check
ai-api-check
```

### Common Options

```bash
# Audit proxy & AI environment variables only (no network requests)
npx @anbowork/ai-api-check --env-only

# Probe endpoints through an explicit HTTP CONNECT proxy (credentials masked in output)
npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890

# Probe a custom API gateway or relay endpoint
npx @anbowork/ai-api-check --url https://api.openai.com/v1/models --url https://api.anthropic.com/v1/messages

# Output machine-readable JSON for scripts or bug reports
npx @anbowork/ai-api-check --json
```

| Flag | Description |
|---|---|
| `--env-only` | Only audit proxy and AI base URL environment variables |
| `--url <url>` | Probe a custom URL (can be passed multiple times; replaces defaults) |
| `--proxy <url>` | Test HTTPS endpoints through an explicit `http://` `CONNECT` proxy |
| `--timeout <ms>` | Per-target timeout in milliseconds (default: `8000`) |
| `--json` | Output structured JSON |
| `-h`, `--help` | Show CLI help |

## Example Output (Simulated)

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

*(Receiving HTTP `401`, `403`, or `404` without an API key confirms that DNS, TCP, TLS handshake, and HTTP routing to the provider endpoint succeeded.)*

## Privacy & Security

- **No API keys required or transmitted**: Requests never read `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY`.
- **Automatic credential redaction**: Usernames and passwords in proxy URLs are replaced with `***` in both terminal and JSON output.
- **Run unit tests locally**: `npm test` (uses local loopback servers only).

## Related Resources

Maintained by [AnBoWork](https://www.anbowork.com) — a cross-platform desktop AI workspace unifying official AI subscriptions, API relay, independent sessions, and consistent residential IP exits without manual local proxy configuration:

- [AnBoWork Desktop Workspace](https://www.anbowork.com)
- [Claude Code Desktop GUI](https://www.anbowork.com/claude-code-gui)
- [Codex API Relay](https://www.anbowork.com/codex-relay)
- [Claude Dedicated Residential IP Exit](https://www.anbowork.com/claude-fixed-ip)

## License

[MIT](./LICENSE)
