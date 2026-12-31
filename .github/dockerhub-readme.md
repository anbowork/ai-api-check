# AnBoWork AI API & Proxy Diagnostics CLI & MCP Server

Zero-dependency Node.js CLI and stdio **Model Context Protocol (MCP)** server delivering a **5-section AI API connectivity report** — proxy env & **7 AI IDE/CLI configs** (Claude Code, Codex, Gemini CLI, Cursor, Windsurf, Aider, Continue), TUN Fake-IP & MITM cert detection, **HTTP/2 ALPN** streaming checks, **36 AI API endpoints**, and zero-dependency vector **PDF / HTML** report export.

- **Official Tool Page**: [anbowork.com/tools/ai-api-check](https://www.anbowork.com/tools/ai-api-check)
- **GitHub Repository**: [github.com/anbowork/ai-api-check](https://github.com/anbowork/ai-api-check)
- **npm Package**: [@anbowork/ai-api-check](https://www.npmjs.com/package/@anbowork/ai-api-check)
- **Glama MCP Directory**: [glama.ai/mcp/servers/anbowork/ai-api-check](https://glama.ai/mcp/servers/anbowork/ai-api-check)

## Quick Start (Docker CLI)

```bash
# Default check (5 flagship AI labs + S-D grade)
docker run --rm anbohq/ai-api-check

# Verify HTTP/2 ALPN streaming readiness and export vector PDF report
docker run --rm -v "$PWD:/out" anbohq/ai-api-check --stream-check --pdf /out/ai-report.pdf

# Check all 36 AI endpoints with privacy redaction
docker run --rm anbohq/ai-api-check all --share
```

## Run as an MCP Server (Claude Desktop / Cursor / Windsurf)

```json
{
  "mcpServers": {
    "ai-api-check": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "anbohq/ai-api-check", "mcp"]
    }
  }
}
```

## License

MIT — Maintained by [AnBoWork](https://www.anbowork.com)
