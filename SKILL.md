---
name: ai-api-check
description: Diagnose proxy environment conflicts, OS system proxy mismatches, local proxy ports (Clash/v2rayN/Surge/Hiddify), Claude/Codex/Gemini CLI configs, TUN Fake-IP, MITM TLS certs, and connectivity/latency for 36 mainstream overseas AI APIs & coding platforms (Anthropic, OpenAI, Gemini, xAI/Grok, Meta AI, Cursor, Copilot, Windsurf, etc.). Use whenever an AI CLI, SDK, or coding tool times out, fails TLS handshakes, or hangs in the terminal.
---

# ai-api-check

Zero-dependency Node.js diagnostic CLI and MCP server (`@anbowork/ai-api-check`). Never reads API keys and always redacts proxy credentials as `***`.

## Quick Commands

```bash
# Default check (5 flagship overseas AI labs + env/port/CLI config audit)
npx -y @anbowork/ai-api-check --json

# Check specific providers, aliases, categories, or all 36 built-in endpoints
npx -y @anbowork/ai-api-check cursor,copilot --json
npx -y @anbowork/ai-api-check all --json

# Offline environment, OS proxy, local port & Claude/Codex/Gemini config audit
npx -y @anbowork/ai-api-check --env-only --json

# Race local proxies and print eval-ready shell exports (Bash/Zsh or PowerShell)
eval "$(npx -y @anbowork/ai-api-check --export)"

# Monitor jitter & packet loss across 5 rounds (2s interval)
npx -y @anbowork/ai-api-check --watch 2 --count 5 cursor,copilot

# Save a shareable SVG latency scorecard or copy redacted Markdown report
npx -y @anbowork/ai-api-check --svg report.svg --copy
```

## MCP Server Configuration

Add to Claude Code, Cursor, Codex, Antigravity, or any MCP client:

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

### Exposed MCP Tools

- `diagnose_ai_connectivity` — Full env/config audit + Direct vs Proxy A/B latency probe for any of the 36 built-in providers or custom URL.
- `audit_proxy_env` — Offline read-only check of proxy env vars, OS system proxy, local proxy ports, and `~/.claude`, `~/.codex`, `~/.gemini` configs.
- `list_ai_providers` — Returns the built-in 36 provider IDs, aliases, categories, and endpoints.
