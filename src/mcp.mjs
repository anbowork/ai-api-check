import { createRequire } from "node:module";
import { check } from "./check.mjs";
import { generateExportScript, raceLocalProxies } from "./export.mjs";
import { detectShell } from "./fix.mjs";
import { PROVIDERS, PROVIDER_CATEGORIES } from "./providers.mjs";

const require = createRequire(import.meta.url);
const PKG_VERSION = require("../package.json").version;

const MCP_TOOLS = [
  {
    name: "diagnose_ai_connectivity",
    description:
      "Audit proxy env vars, OS system proxy, local proxy ports, 7 AI IDE/CLI configs (Claude Code, Codex, Gemini CLI, Cursor, Windsurf, Aider, Continue), and probe connectivity/latency (DNS, TCP, TLS, TTFB, Fake-IP, MITM, Edge POP, HTTP/2 ALPN) for up to 36 AI APIs & coding tools.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    },
    inputSchema: {
      type: "object",
      properties: {
        providers: {
          type: "string",
          description:
            "Comma-separated provider IDs, aliases, or categories (e.g. 'cursor,copilot', 'foundation', 'all')."
        },
        all: {
          type: "boolean",
          description: "Probe all 36 built-in AI & coding endpoints."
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
        streamCheck: {
          type: "boolean",
          description: "Probe TLS ALPN HTTP/2 readiness for streaming AI responses."
        },
        share: {
          type: "boolean",
          description: "Mask non-loopback IPv4 addresses and local user home paths in the output."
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
      "Offline read-only audit of proxy environment variables, OS system proxy, local proxy ports (Clash/v2rayN/Surge/Hiddify), and 7 AI IDE/CLI configs (Claude Code, Codex, Gemini CLI, Cursor, Windsurf, Aider, Continue) without reading any API keys.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: "object",
      properties: {
        share: {
          type: "boolean",
          description: "Mask non-loopback IPv4 addresses and local user home paths."
        }
      }
    }
  },
  {
    name: "list_ai_providers",
    description:
      "List all 36 built-in AI API & coding platform endpoints, aliases, and categories.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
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
  },
  {
    name: "race_local_proxies",
    description:
      "Concurrently benchmark discovered local proxy client ports and OS system proxy endpoints, ranking reachable HTTP CONNECT / SOCKS5 proxies by latency.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true
    },
    inputSchema: {
      type: "object",
      properties: {
        testUrl: {
          type: "string",
          description: "Optional target URL to benchmark against (default: https://api.openai.com/v1/models)."
        },
        timeoutMs: {
          type: "number",
          description: "Per-proxy timeout in milliseconds (default: 3000)."
        }
      }
    }
  },
  {
    name: "generate_proxy_fixes",
    description:
      "Generate shell-specific (bash, zsh, or powershell) fix commands and an eval-ready export script for detected proxy environment and AI IDE/CLI conflicts without exposing credentials.",
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    inputSchema: {
      type: "object",
      properties: {
        shell: {
          type: "string",
          enum: ["bash", "zsh", "powershell"],
          description: "Target shell syntax (auto-detected if omitted)."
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
          streamCheck: Boolean(args.streamCheck),
          share: Boolean(args.share),
          timeout: args.timeout
        });
        return jsonRpcResult(id, toolTextReply(res, false));
      }

      if (toolName === "audit_proxy_env") {
        const res = await check({ envOnly: true, share: Boolean(args.share) });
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

      if (toolName === "race_local_proxies") {
        const envRes = await check({ envOnly: true });
        const race = await raceLocalProxies({
          localProxies: envRes.localProxies,
          systemProxy: envRes.systemProxy,
          testUrl: args.testUrl || "https://api.openai.com/v1/models",
          timeoutMs: args.timeoutMs || 3000
        });
        return jsonRpcResult(
          id,
          toolTextReply(
            {
              best: race.best ? { safeUrl: race.best.safeUrl, label: race.best.label, totalMs: race.best.totalMs } : null,
              ranked: race.ranked.map((r) => ({
                safeUrl: r.safeUrl,
                label: r.label,
                isHttp: r.isHttp,
                reachable: r.reachable,
                httpStatus: r.httpStatus,
                totalMs: r.totalMs,
                errorCode: r.errorCode
              }))
            },
            false
          )
        );
      }

      if (toolName === "generate_proxy_fixes") {
        const envRes = await check({ envOnly: true });
        const shell = args.shell || detectShell(process.env, process.platform);
        const exportScript = generateExportScript({
          envAudit: envRes.envAudit,
          configAudit: envRes.configAudit,
          systemProxy: envRes.systemProxy,
          localProxies: envRes.localProxies,
          shell,
          env: process.env
        });
        return jsonRpcResult(
          id,
          toolTextReply(
            {
              shell,
              grade: envRes.grade,
              fixCommands: envRes.fixCommands,
              exportScript
            },
            false
          )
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
