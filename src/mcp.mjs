import { createRequire } from "node:module";
import { check } from "./check.mjs";
import { PROVIDERS, PROVIDER_CATEGORIES } from "./providers.mjs";

const require = createRequire(import.meta.url);
const PKG_VERSION = require("../package.json").version;

const MCP_TOOLS = [
  {
    name: "diagnose_ai_connectivity",
    description:
      "Audit proxy env vars, OS system proxy, local proxy ports, Claude/Codex/Gemini CLI configs, and probe connectivity/latency (DNS, TCP, TLS, TTFB, Fake-IP, MITM) for up to 36 overseas AI APIs & coding tools.",
    inputSchema: {
      type: "object",
      properties: {
        providers: {
          type: "string",
          description:
            "Comma-separated provider IDs, aliases, or categories (e.g. 'cursor,copilot', 'twitter,fb', 'foundation', 'all')."
        },
        all: {
          type: "boolean",
          description: "Probe all 36 built-in overseas AI & coding endpoints."
        },
        url: {
          type: "string",
          description: "Custom HTTP/HTTPS endpoint URL to probe."
        },
        proxy: {
          type: "string",
          description: "Explicit HTTP CONNECT or SOCKS5 proxy URL (e.g. http://127.0.0.1:7897)."
        },
        directOnly: {
          type: "boolean",
          description: "Skip auto-detected proxy A/B check and run direct probes only."
        },
        timeout: {
          type: "number",
          description: "Per-target timeout in milliseconds (default: 8000)."
        }
      }
    }
  },
  {
    name: "audit_proxy_env",
    description:
      "Offline read-only audit of proxy environment variables, OS system proxy, local proxy ports (Clash/v2rayN/Surge/Hiddify), and ~/.claude, ~/.codex, ~/.gemini configs without reading any API keys.",
    inputSchema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "list_ai_providers",
    description:
      "List all 36 built-in overseas AI API & coding platform endpoints, aliases, and categories.",
    inputSchema: {
      type: "object",
      properties: {
        category: {
          type: "string",
          enum: PROVIDER_CATEGORIES,
          description: "Optional category filter."
        }
      }
    }
  }
];

function jsonRpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function jsonRpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function toolTextReply(payload, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    isError
  };
}

/**
 * Handle a single JSON-RPC 2.0 message for the zero-dependency MCP stdio server.
 * Returns null for notifications (messages without an id) that should not produce a reply.
 */
export async function handleMcpMessage(msg) {
  if (!msg || typeof msg !== "object") {
    return jsonRpcError(null, -32600, "Invalid Request");
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const id = hasId ? msg.id : null;
  const method = msg.method;
  const params = msg.params && typeof msg.params === "object" ? msg.params : {};

  if (typeof method !== "string") {
    return jsonRpcError(id, -32600, "Invalid Request: missing method");
  }

  if (method === "notifications/initialized" || (!hasId && method.startsWith("notifications/"))) {
    return null;
  }

  if (method === "initialize") {
    return jsonRpcResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: {
        name: "ai-api-check",
        version: PKG_VERSION
      }
    });
  }

  if (method === "ping") {
    return jsonRpcResult(id, {});
  }

  if (method === "tools/list") {
    return jsonRpcResult(id, { tools: MCP_TOOLS });
  }

  if (method === "tools/call") {
    const toolName = params.name;
    const args = params.arguments && typeof params.arguments === "object" ? params.arguments : {};

    try {
      if (toolName === "diagnose_ai_connectivity") {
        const res = await check({
          providers: args.providers,
          all: Boolean(args.all),
          url: args.url,
          proxy: args.proxy || null,
          directOnly: Boolean(args.directOnly),
          timeout: args.timeout
        });
        return jsonRpcResult(id, toolTextReply(res, false));
      }

      if (toolName === "audit_proxy_env") {
        const res = await check({ envOnly: true });
        return jsonRpcResult(id, toolTextReply(res, false));
      }

      if (toolName === "list_ai_providers") {
        const list = args.category
          ? PROVIDERS.filter((p) => p.category === args.category)
          : PROVIDERS;
        return jsonRpcResult(
          id,
          toolTextReply({ version: PKG_VERSION, count: list.length, providers: list }, false)
        );
      }

      return jsonRpcResult(id, toolTextReply({ error: `Unknown tool: ${toolName}` }, true));
    } catch (err) {
      return jsonRpcResult(
        id,
        toolTextReply({ error: err?.message || "Tool execution failed", code: err?.code || "ERROR" }, true)
      );
    }
  }

  if (!hasId) return null;
  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}

/**
 * Start a newline-delimited JSON-RPC 2.0 MCP server over stdio.
 * Never writes non-JSON output to stdout.
 */
export function runMcpServer({ input = process.stdin, output = process.stdout } = {}) {
  let buffer = "";
  let queue = Promise.resolve();

  const processLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    queue = queue.then(async () => {
      let msg;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        output.write(`${JSON.stringify(jsonRpcError(null, -32700, "Parse error"))}\n`);
        return;
      }

      const reply = await handleMcpMessage(msg);
      if (reply !== null) {
        output.write(`${JSON.stringify(reply)}\n`);
      }
    });
  };

  input.setEncoding("utf8");
  input.on("data", (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 1);
      processLine(line);
    }
  });

  input.on("end", () => {
    if (buffer.trim()) {
      processLine(buffer);
      buffer = "";
    }
  });

  return queue;
}
