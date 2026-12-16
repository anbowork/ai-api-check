import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import { performance } from "node:perf_hooks";
import { redactUrl } from "./env.mjs";

export const DEFAULT_TARGETS = [
  { name: "Anthropic", url: "https://api.anthropic.com/v1/messages" },
  { name: "OpenAI", url: "https://api.openai.com/v1/models" },
  { name: "Gemini", url: "https://generativelanguage.googleapis.com/v1beta/models" }
];

function roundMs(value) {
  return Math.max(0, Math.round(value * 10) / 10);
}

function classifyError(err) {
  if (!err) return "UNKNOWN";
  if (err.code === "PROXY_CONNECT_FAILED" || err.code === "UNSUPPORTED_PROXY_SCHEME") {
    return err.code;
  }
  const code = String(err.code || "");
  const msg = String(err.message || "");

  if (code === "TIMEOUT" || code === "ETIMEDOUT" || /timed out/i.test(msg)) {
    return "TIMEOUT";
  }
  if (code === "ECONNREFUSED") {
    return "TCP_REFUSED";
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA") {
    return "DNS_ERROR";
  }
  if (code === "ECONNRESET" || code === "EPIPE") {
    return "RESET";
  }
  if (
    code.startsWith("ERR_TLS_") ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "CERT_HAS_EXPIRED" ||
    /tls|ssl|certificate|handshake|alpn/i.test(msg)
  ) {
    return "TLS_ERROR";
  }
  return "UNKNOWN";
}

function remainingMs(deadline) {
  return Math.max(1, Math.ceil(deadline - performance.now()));
}

function connectTcp({ host, port, family, deadline }) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(family ? { host, port, family } : { host, port });
    const ms = remainingMs(deadline);

    const onTimeout = () => {
      const err = new Error(`TCP connection timed out after ${ms}ms`);
      err.code = "TIMEOUT";
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onError = (err) => {
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onConnect = () => {
      cleanup();
      resolve(socket);
    };

    function cleanup() {
      socket.setTimeout(0);
      socket.off("timeout", onTimeout);
      socket.off("error", onError);
      socket.off("connect", onConnect);
    }

    socket.setTimeout(ms);
    socket.once("timeout", onTimeout);
    socket.once("error", onError);
    socket.once("connect", onConnect);
  });
}

function upgradeTls({ socket, servername, deadline }) {
  return new Promise((resolve, reject) => {
    const ms = remainingMs(deadline);
    const tlsSocket = tls.connect({
      socket,
      servername,
      ALPNProtocols: ["http/1.1"]
    });

    const onTimeout = () => {
      const err = new Error(`TLS handshake timed out after ${ms}ms`);
      err.code = "TIMEOUT";
      cleanup();
      tlsSocket.destroy();
      reject(err);
    };

    const onError = (err) => {
      cleanup();
      tlsSocket.destroy();
      reject(err);
    };

    const onSecure = () => {
      cleanup();
      resolve(tlsSocket);
    };

    function cleanup() {
      tlsSocket.setTimeout(0);
      tlsSocket.off("timeout", onTimeout);
      tlsSocket.off("error", onError);
      tlsSocket.off("secureConnect", onSecure);
    }

    tlsSocket.setTimeout(ms);
    tlsSocket.once("timeout", onTimeout);
    tlsSocket.once("error", onError);
    tlsSocket.once("secureConnect", onSecure);
  });
}

function sendHttpProbe({ socket, requestText, deadline }) {
  return new Promise((resolve, reject) => {
    const ms = remainingMs(deadline);
    let buffer = "";
    const reqStart = performance.now();

    const onTimeout = () => {
      const err = new Error(`HTTP response timed out after ${ms}ms`);
      err.code = "TIMEOUT";
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onError = (err) => {
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onClose = () => {
      if (!buffer) {
        const err = new Error("Connection closed before HTTP status line was received");
        err.code = "RESET";
        cleanup();
        reject(err);
      }
    };

    const onData = (chunk) => {
      buffer += chunk.toString("latin1");
      const lineEnd = buffer.indexOf("\r\n");
      const firstLine = lineEnd === -1 ? buffer : buffer.slice(0, lineEnd);
      const match = /^HTTP\/\d+(?:\.\d+)?\s+(\d{3})/.exec(firstLine);
      if (match) {
        const ttfbMs = roundMs(performance.now() - reqStart);
        cleanup();
        socket.destroy();
        resolve({ status: Number(match[1]), ttfbMs });
      } else if (lineEnd !== -1) {
        const err = new Error(`Unexpected HTTP status line: ${firstLine.slice(0, 80)}`);
        cleanup();
        socket.destroy();
        reject(err);
      }
    };

    function cleanup() {
      socket.setTimeout(0);
      socket.off("timeout", onTimeout);
      socket.off("error", onError);
      socket.off("close", onClose);
      socket.off("data", onData);
    }

    socket.setTimeout(ms);
    socket.once("timeout", onTimeout);
    socket.once("error", onError);
    socket.once("close", onClose);
    socket.on("data", onData);
    socket.write(requestText);
  });
}

function negotiateConnectTunnel({ socket, targetHost, targetPort, proxyUrl, deadline }) {
  return new Promise((resolve, reject) => {
    const ms = remainingMs(deadline);
    let buffer = "";

    const headers = [
      `CONNECT ${targetHost}:${targetPort} HTTP/1.1`,
      `Host: ${targetHost}:${targetPort}`,
      "User-Agent: ai-api-check/0.1.0"
    ];
    if (proxyUrl.username || proxyUrl.password) {
      const rawUser = decodeURIComponent(proxyUrl.username);
      const rawPass = decodeURIComponent(proxyUrl.password);
      const token = Buffer.from(`${rawUser}:${rawPass}`).toString("base64");
      headers.push(`Proxy-Authorization: Basic ${token}`);
    }

    const onTimeout = () => {
      const err = new Error(`Proxy CONNECT timed out after ${ms}ms`);
      err.code = "TIMEOUT";
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onError = (err) => {
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onData = (chunk) => {
      buffer += chunk.toString("latin1");
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;

      const statusLine = buffer.slice(0, buffer.indexOf("\r\n"));
      const match = /^HTTP\/\d+(?:\.\d+)?\s+(\d{3})/.exec(statusLine);
      cleanup();

      if (!match || Number(match[1]) !== 200) {
        const err = new Error(`Proxy rejected CONNECT tunnel (${statusLine || "empty response"})`);
        err.code = "PROXY_CONNECT_FAILED";
        socket.destroy();
        reject(err);
        return;
      }

      const leftover = buffer.slice(headerEnd + 4);
      if (leftover.length > 0) {
        socket.unshift(Buffer.from(leftover, "latin1"));
      }
      resolve();
    };

    function cleanup() {
      socket.setTimeout(0);
      socket.off("timeout", onTimeout);
      socket.off("error", onError);
      socket.off("data", onData);
    }

    socket.setTimeout(ms);
    socket.once("timeout", onTimeout);
    socket.once("error", onError);
    socket.on("data", onData);
    socket.write(`${headers.join("\r\n")}\r\n\r\n`);
  });
}

/**
 * Probe a single AI API endpoint directly or via an explicit HTTP CONNECT proxy.
 * Never sends API keys; any valid HTTP response confirms network + TLS reachability.
 */
export async function probeEndpoint({ name, url, proxy = null, timeoutMs = 8000 }) {
  const startTotal = performance.now();
  const deadline = startTotal + timeoutMs;

  let targetUrl;
  try {
    targetUrl = new URL(url);
  } catch {
    return {
      name: name || url,
      url,
      viaProxy: proxy ? redactUrl(proxy) : null,
      reachable: false,
      errorCode: "INVALID_URL",
      error: `Invalid target URL: ${url}`,
      totalMs: roundMs(performance.now() - startTotal)
    };
  }

  if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
    return {
      name: name || targetUrl.host,
      url: targetUrl.href,
      viaProxy: proxy ? redactUrl(proxy) : null,
      reachable: false,
      errorCode: "INVALID_URL",
      error: `Unsupported target protocol: ${targetUrl.protocol}`,
      totalMs: roundMs(performance.now() - startTotal)
    };
  }

  const targetPort = Number(targetUrl.port) || (targetUrl.protocol === "https:" ? 443 : 80);
  const pathWithQuery = `${targetUrl.pathname || "/"}${targetUrl.search || ""}`;
  const isHttpsTarget = targetUrl.protocol === "https:";
  const result = {
    name: name || targetUrl.hostname,
    url: targetUrl.href,
    viaProxy: proxy ? redactUrl(proxy) : null,
    reachable: false,
    httpStatus: null,
    dnsMs: null,
    tcpMs: null,
    proxyConnectMs: null,
    tlsMs: null,
    tlsProtocol: null,
    alpn: null,
    ttfbMs: null,
    totalMs: null,
    errorCode: null,
    error: null
  };

  let activeSocket = null;
  try {
    if (proxy) {
      let proxyUrl;
      try {
        proxyUrl = new URL(proxy);
      } catch {
        const err = new Error(`Invalid proxy URL: ${redactUrl(proxy)}`);
        err.code = "PROXY_CONNECT_FAILED";
        throw err;
      }

      const proxyProto = proxyUrl.protocol.toLowerCase();
      if (proxyProto !== "http:" && proxyProto !== "https:") {
        const err = new Error(
          `Direct socket probe only supports http:// or https:// proxies (got ${proxyProto}).`
        );
        err.code = "UNSUPPORTED_PROXY_SCHEME";
        throw err;
      }

      const proxyPort = Number(proxyUrl.port) || (proxyProto === "https:" ? 443 : 80);
      const t0 = performance.now();
      const rawSocket = await connectTcp({ host: proxyUrl.hostname, port: proxyPort, deadline });
      result.tcpMs = roundMs(performance.now() - t0);
      activeSocket = rawSocket;

      if (proxyProto === "https:") {
        activeSocket = await upgradeTls({ socket: rawSocket, servername: proxyUrl.hostname, deadline });
      }

      if (isHttpsTarget) {
        const connectStart = performance.now();
        await negotiateConnectTunnel({
          socket: activeSocket,
          targetHost: targetUrl.hostname,
          targetPort,
          proxyUrl,
          deadline
        });
        result.proxyConnectMs = roundMs(performance.now() - connectStart);

        const tlsStart = performance.now();
        const tlsSocket = await upgradeTls({
          socket: activeSocket,
          servername: targetUrl.hostname,
          deadline
        });
        result.tlsMs = roundMs(performance.now() - tlsStart);
        result.tlsProtocol = tlsSocket.getProtocol() || null;
        result.alpn = tlsSocket.alpnProtocol || "http/1.1";
        activeSocket = tlsSocket;

        const req = [
          `GET ${pathWithQuery} HTTP/1.1`,
          `Host: ${targetUrl.host}`,
          "User-Agent: ai-api-check/0.1.0",
          "Accept: application/json",
          "Connection: close",
          "",
          ""
        ].join("\r\n");

        const httpRes = await sendHttpProbe({ socket: activeSocket, requestText: req, deadline });
        result.httpStatus = httpRes.status;
        result.ttfbMs = httpRes.ttfbMs;
      } else {
        const proxyHeaders = [
          `GET ${targetUrl.href} HTTP/1.1`,
          `Host: ${targetUrl.host}`,
          "User-Agent: ai-api-check/0.1.0",
          "Accept: application/json",
          "Proxy-Connection: close",
          "Connection: close"
        ];
        if (proxyUrl.username || proxyUrl.password) {
          const rawUser = decodeURIComponent(proxyUrl.username);
          const rawPass = decodeURIComponent(proxyUrl.password);
          const token = Buffer.from(`${rawUser}:${rawPass}`).toString("base64");
          proxyHeaders.push(`Proxy-Authorization: Basic ${token}`);
        }
        proxyHeaders.push("", "");

        const httpRes = await sendHttpProbe({
          socket: activeSocket,
          requestText: proxyHeaders.join("\r\n"),
          deadline
        });
        result.httpStatus = httpRes.status;
        result.ttfbMs = httpRes.ttfbMs;
      }
    } else {
      const dnsStart = performance.now();
      const lookupRes = await dns.lookup(targetUrl.hostname);
      result.dnsMs = roundMs(performance.now() - dnsStart);

      const tcpStart = performance.now();
      const rawSocket = await connectTcp({
        host: lookupRes.address,
        port: targetPort,
        family: lookupRes.family,
        deadline
      });
      result.tcpMs = roundMs(performance.now() - tcpStart);
      activeSocket = rawSocket;

      if (isHttpsTarget) {
        const tlsStart = performance.now();
        const tlsSocket = await upgradeTls({
          socket: activeSocket,
          servername: targetUrl.hostname,
          deadline
        });
        result.tlsMs = roundMs(performance.now() - tlsStart);
        result.tlsProtocol = tlsSocket.getProtocol() || null;
        result.alpn = tlsSocket.alpnProtocol || "http/1.1";
        activeSocket = tlsSocket;
      }

      const req = [
        `GET ${pathWithQuery} HTTP/1.1`,
        `Host: ${targetUrl.host}`,
        "User-Agent: ai-api-check/0.1.0",
        "Accept: application/json",
        "Connection: close",
        "",
        ""
      ].join("\r\n");

      const httpRes = await sendHttpProbe({ socket: activeSocket, requestText: req, deadline });
      result.httpStatus = httpRes.status;
      result.ttfbMs = httpRes.ttfbMs;
    }

    result.reachable = true;
    result.totalMs = roundMs(performance.now() - startTotal);
    return result;
  } catch (err) {
    if (activeSocket && !activeSocket.destroyed) {
      activeSocket.destroy();
    }
    result.reachable = false;
    result.errorCode = classifyError(err);
    result.error = err?.message || "Probe failed";
    result.totalMs = roundMs(performance.now() - startTotal);
    return result;
  }
}
