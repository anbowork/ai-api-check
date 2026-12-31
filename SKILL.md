---
name: ai-api-check
description: Diagnose proxy environment conflicts, OS system proxy mismatches, local proxy ports (Clash/v2rayN/Surge/Hiddify), 7 AI IDE/CLI configs (Claude Code, Codex, Gemini CLI, Cursor, Windsurf, Aider, Continue), TUN Fake-IP, MITM TLS certs, HTTP/2 ALPN streaming readiness, and connectivity/latency for 36 AI APIs & coding platforms. Use whenever an AI CLI, IDE, or SDK times out, drops streaming replies, or fails TLS handshakes.
---

# ai-api-check

Zero-dependency Node.js diagnostic CLI and 5-tool MCP server (`@anbowork/ai-api-check`). Never reads API keys and always redacts proxy credentials as `***`.

## Quick Commands

```bash
# Default check (5 flagship AI labs + env/port/7-client audit + S-D grade)
npx -y @anbowork/ai-api-check --json

# Check streaming HTTP/2 ALPN readiness & export a 5-section vector PDF report
npx -y @anbowork/ai-api-check --stream-check --pdf

# Check specific providers, aliases, categories, or all 36 built-in endpoints
npx -y @anbowork/ai-api-check cursor,copilot --share --json
npx -y @anbowork/ai-api-check all --html ai-report.html

# CI policy gate (exit code 3 if below threshold)
npx -y @anbowork/ai-api-check --min-grade A --max-latency 1200

# Offline environment, OS proxy, local port & 7 AI IDE/CLI config audit
npx -y @anbowork/ai-api-check --env-only --json

# Race local proxies and print eval-ready shell exports (Bash/Zsh or PowerShell)
eval "$(npx -y @anbowork/ai-api-check --export)"
```

## MCP Server Configuration

Add to Claude Code, Cursor, Codex, Antigravity, or any MCP client:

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

### Exposed MCP Tools (5, All Read-Only)

- `diagnose_ai_connectivity` — Full env/7-client audit + Direct vs Proxy A/B latency, Fake-IP, MITM, Edge POP & optional HTTP/2 ALPN probe for up to 36 AI providers or a custom URL.
- `audit_proxy_env` — Offline read-only check of proxy env vars, OS system proxy, local proxy ports, and 7 AI IDE/CLI configs.
- `list_ai_providers` — Returns the built-in 36 provider IDs, aliases, categories, and endpoints.
- `race_local_proxies` — Benchmarks discovered local proxy ports and OS system proxy endpoints concurrently and ranks them by latency.
- `generate_proxy_fixes` — Generates shell-specific (`bash`/`zsh`/`powershell`) fix commands and an eval-ready export script.
