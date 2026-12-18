# ai-api-check

[绠€浣撲腑鏂嘳(./README.zh.md)

Zero-dependency Node.js CLI to diagnose why **Claude Code**, **Codex**, or other Node.js AI CLIs fail even when your browser or `curl` works.

It audits proxy env conflicts, OS system proxy sync, `~/.claude/settings.json` / `~/.codex/config.toml` (without ever reading API keys), probes **Anthropic**, **OpenAI**, and **Google Gemini** via Direct + HTTP CONNECT + native RFC 1928 SOCKS5 A/B checks, and prints copy-paste shell fixes or a redacted GitHub-Issue-ready Markdown report.

## Why your browser or `curl` works while AI CLIs fail

1. **OS system proxy is not inherited by terminals**: Browsers read Windows Registry / macOS `scutil --proxy` automatically, whereas Node.js terminal CLIs stay direct unless `HTTP_PROXY` / `HTTPS_PROXY` are exported in your shell.
2. **`ALL_PROXY=socks5://...`**: `curl` speaks SOCKS5 natively, while Node.js `fetch` / `undici` expects an `http://` proxy endpoint. `ai-api-check` uses a built-in RFC 1928 SOCKS5 client so you can verify whether your SOCKS5 port works separately from Node `fetch`.
3. **`HTTPS_PROXY=https://127.0.0.1:7890`**: Most local proxy listeners expect plain HTTP `CONNECT`, not TLS-over-proxy.
4. **Config & case conflicts**: Differing `HTTPS_PROXY` vs `https_proxy`, conflicting `env` values inside `~/.claude/settings.json`, or missing `localhost,127.0.0.1` in `NO_PROXY` break local MCP servers and OAuth callbacks.
5. **Broken custom CA paths**: A missing `NODE_EXTRA_CA_CERTS` or `SSL_CERT_FILE` target breaks TLS verification.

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
# Audit proxy env vars, OS system proxy, and Claude/Codex configs without network probes
npx @anbowork/ai-api-check --env-only

# Generate a redacted, GitHub-Issue-ready Markdown diagnostic report
npx @anbowork/ai-api-check --markdown

# Force probing via an explicit HTTP CONNECT or SOCKS5 proxy
npx @anbowork/ai-api-check --proxy http://127.0.0.1:7890
npx @anbowork/ai-api-check --proxy socks5://127.0.0.1:1080

# Probe a custom relay or gateway URL
npx @anbowork/ai-api-check --url https://api.openai.com/v1/models --url https://api.anthropic.com/v1/messages

# Output structured JSON for scripts
npx @anbowork/ai-api-check --json
```

| Flag | Description |
|---|---|
| `--env-only` | Only audit env vars, OS system proxy, and CLI config files |
| `--url <url>` | Probe a custom URL (can be passed multiple times; replaces defaults) |
| `--proxy <url>` | Probe via an explicit `http://`, `https://`, or `socks5://` proxy |
| `--direct-only` | Skip auto-detected proxy A/B comparison and run direct probes only |
| `--no-system-proxy` | Skip Windows Registry / macOS `scutil` system proxy check |
| `--no-config` | Skip `~/.claude/settings.json` and `~/.codex/config.toml` audit |
| `--timeout <ms>` | Per-target timeout in milliseconds (default: `8000`) |
| `--markdown`, `--md` | Print a redacted Markdown report ready to paste into GitHub Issues |
| `--json` | Output structured JSON |
| `-h`, `--help` | Show CLI help |

## Example Output (Simulated)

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
  export HTTPS_PROXY="http://***:***@127.0.0.1:7890"
```

## Privacy & Security

- **Zero API keys read**: Never reads or prints `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, or tokens inside `~/.claude/settings.json` / `~/.codex/config.toml`.
- **Automatic credential redaction**: Usernames and passwords in proxy URLs are replaced with `***` across terminal, Markdown, and JSON outputs.
- **Local loopback unit tests**: Run `npm test` (uses local loopback HTTP, HTTP proxy, and RFC 1928 SOCKS5 servers only).

## Browser Companion Tools (Free, No Login)

After verifying your local terminal proxy with `ai-api-check`, you can inspect your exit IP and proxy health directly in the browser using [AnBo Network Tools](https://www.anbolink.com/tools):

- [AI Supported Regions Matrix](https://www.anbolink.com/tools/ai-supported-regions) 鈥?compare official supported regions for Claude, ChatGPT, Gemini, and Grok
- [Claude / GPT / Gemini IP Check](https://www.anbolink.com/tools/claude-ip-check) 鈥?check whether your exit IP passes regional eligibility and inspect ASN / IP type
- [Batch HTTP & SOCKS5 Proxy Checker](https://www.anbolink.com/tools/socks5-proxy-test) 鈥?test up to 20 proxies with latency metrics
- [DNS & WebRTC Leak Test](https://www.anbolink.com/tools/dns-leak) 鈥?verify your DNS resolvers and public IP alignment

## Related Resources

Maintained by [AnBoWork](https://www.anbowork.com) 鈥?a cross-platform desktop AI workspace unifying official AI subscriptions, API relay, independent sessions, and consistent residential IP exits without manual local proxy configuration:

- [AnBoWork Desktop Workspace](https://www.anbowork.com)
- [Claude Code Desktop GUI](https://www.anbowork.com/claude-code-gui)
- [Codex API Relay](https://www.anbowork.com/codex-relay)
- [Claude Dedicated Residential IP Exit](https://www.anbowork.com/claude-fixed-ip)

## License

[MIT](./LICENSE)
