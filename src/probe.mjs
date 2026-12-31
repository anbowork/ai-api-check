import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { matchesNoProxy, redactUrl } from "./env.mjs";

const require = createRequire(import.meta.url);
const PKG_VERSION = require("../package.json").version;

export { DEFAULT_TARGETS, EXTENDED_TARGETS } from "./providers.mjs";

const SUSPICIOUS_ISSUER_PATTERNS = [
  "zscaler",
  "netskope",
  "charles",
  "mitmproxy",
  "fiddler",
  "proxyman",
  "burp",
  "clash"
];

/**
 * Detect RFC 2544 benchmarking IP space (198.18.0.0/15) commonly used by TUN Fake-IP modes.
 */
export function isFakeIp(ip) {
  const str = String(ip || "").trim();
  const match = str.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((n) => n < 0 || n > 255)) return false;
  return octets[0] === 198 && (octets[1] === 18 || octets[1] === 19);
}

/**
 * Flag common corporate MITM or local debugging proxy TLS certificate issuers.
 */
export function detectSuspiciousIssuer(issuer) {
  const text = String(issuer || "").trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  for (const pattern of SUSPICIOUS_ISSUER_PATTERNS) {
    if (lower.includes(pattern)) {
      return pattern;
    }
  }
  return null;
}

const SOCKS5_SCHEMES = new Set(["socks5:", "socks5h:", "socks:"]);

function roundMs(value) {
  return Math.max(0, Math.round(value * 10) / 10);
}

function classifyError(err) {
  if (!err) return "UNKNOWN";
  if (
    err.code === "PROXY_CONNECT_FAILED" ||
    err.code === "UNSUPPORTED_PROXY_SCHEME" ||
    err.code === "SOCKS5_FAILED"
  ) {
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

function extractTlsIssuer(tlsSocket) {
  try {
    const cert = tlsSocket.getPeerCertificate();
    if (!cert || !cert.issuer) return null;
    return cert.issuer.O || cert.issuer.CN || null;
  } catch {
    return null;
  }
}

function parseResponseHeaders(rawHeaderBlock) {
  const lines = String(rawHeaderBlock || "").split("\r\n");
  const statusLine = lines[0] || "";
  const statusMatch = /^HTTP\/(\d+(?:\.\d+)?)\s+(\d{3})/.exec(statusLine);
  const httpVersion = statusMatch ? statusMatch[1] : null;
  const status = statusMatch ? Number(statusMatch[2]) : null;
  const headers = {};
  for (let i = 1; i < lines.length; i += 1) {
    const colon = lines[i].indexOf(":");
    if (colon === -1) continue;
    const k = lines[i].slice(0, colon).trim().toLowerCase();
    const v = lines[i].slice(colon + 1).trim();
    if (k && !(k in headers)) headers[k] = v;
  }
  const serverHeader = headers.server || null;
  let cfPop = null;
  if (headers["cf-ray"]) {
    const popMatch = /-([A-Za-z]{3})\s*$/.exec(headers["cf-ray"]);
    if (popMatch) cfPop = popMatch[1].toUpperCase();
  }
  const accel = String(headers["x-accel-buffering"] || "").toLowerCase();
  const proxyBuffered = httpVersion === "1.0" || accel === "yes";
  return { status, httpVersion, serverHeader, cfPop, proxyBuffered };
}

function sendHttpProbe({ socket, requestText, deadline }) {
  return new Promise((resolve, reject) => {
    const ms = remainingMs(deadline);
    let buffer = "";
    let settled = false;
    const reqStart = performance.now();

    function finish(meta, ttfbMs) {
      if (settled) return;
      settled = true;
      cleanup();
      socket.destroy();
      resolve({
        status: meta.status,
        httpVersion: meta.httpVersion,
        serverHeader: meta.serverHeader,
        cfPop: meta.cfPop,
        proxyBuffered: meta.proxyBuffered,
        ttfbMs
      });
    }

    const onTimeout = () => {
      if (settled) return;
      const lineEnd = buffer.indexOf("\r\n");
      const firstLine = lineEnd === -1 ? buffer : buffer.slice(0, lineEnd);
      if (/^HTTP\/\d+(?:\.\d+)?\s+\d{3}/.test(firstLine)) {
        finish(parseResponseHeaders(buffer), roundMs(performance.now() - reqStart));
        return;
      }
      settled = true;
      const err = new Error(`HTTP response timed out after ${ms}ms`);
      err.code = "TIMEOUT";
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      socket.destroy();
      reject(err);
    };

    const onClose = () => {
      if (settled) return;
      const meta = parseResponseHeaders(buffer);
      if (meta.status !== null) {
        finish(meta, roundMs(performance.now() - reqStart));
        return;
      }
      settled = true;
      const err = new Error("Connection closed before HTTP status line was received");
      err.code = "RESET";
      cleanup();
      reject(err);
    };

    let firstTtfbMs = null;
    const onData = (chunk) => {
      if (settled) return;
      if (firstTtfbMs === null) firstTtfbMs = roundMs(performance.now() - reqStart);
      buffer += chunk.toString("latin1");
      const lineEnd = buffer.indexOf("\r\n");
      const firstLine = lineEnd === -1 ? buffer : buffer.slice(0, lineEnd);
      const match = /^HTTP\/\d+(?:\.\d+)?\s+(\d{3})/.exec(firstLine);
      if (lineEnd !== -1 && !match) {
        settled = true;
        const err = new Error(`Unexpected HTTP status line: ${firstLine.slice(0, 80)}`);
        cleanup();
        socket.destroy();
        reject(err);
        return;
      }
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (match && (headerEnd !== -1 || buffer.length >= 8192)) {
        const block = headerEnd !== -1 ? buffer.slice(0, headerEnd) : buffer.slice(0, 8192);
        finish(parseResponseHeaders(block), firstTtfbMs);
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

async function probeH2Alpn({ targetUrl, targetPort, proxy = null, resolvedIp = null, timeoutMs = 4000 }) {
  const deadline = performance.now() + timeoutMs;
  let sock = null;
  try {
    if (proxy) {
      const proxyUrl = new URL(proxy);
      const proxyProto = proxyUrl.protocol.toLowerCase();
      const isSocksProxy = SOCKS5_SCHEMES.has(proxyProto);
      const proxyPort = Number(proxyUrl.port) || (isSocksProxy ? 1080 : proxyProto === "https:" ? 443 : 80);
      sock = await connectTcp({
        host: proxyUrl.hostname.replace(/^\[|\]$/g, ""),
        port: proxyPort,
        deadline
      });
      if (isSocksProxy) {
        await negotiateSocks5Tunnel({ socket: sock, targetHost: targetUrl.hostname, targetPort, proxyUrl, deadline });
      } else {
        if (proxyProto === "https:") {
          sock = await upgradeTls({ socket: sock, servername: proxyUrl.hostname, deadline });
        }
        await negotiateConnectTunnel({ socket: sock, targetHost: targetUrl.hostname, targetPort, proxyUrl, deadline });
      }
    } else {
      const host = resolvedIp || (await dns.lookup(targetUrl.hostname)).address;
      sock = await connectTcp({ host, port: targetPort, deadline });
    }

    const tlsSocket = await new Promise((resolve, reject) => {
      const ms = remainingMs(deadline);
      const s = tls.connect({
        socket: sock,
        servername: targetUrl.hostname,
        ALPNProtocols: ["h2", "http/1.1"]
      });
      const onErr = (err) => {
        s.destroy();
        reject(err);
      };
      const onTimeout = () => {
        s.destroy();
        reject(new Error(`ALPN probe timed out after ${ms}ms`));
      };
      s.setTimeout(ms);
      s.once("error", onErr);
      s.once("timeout", onTimeout);
      s.once("secureConnect", () => {
        s.setTimeout(0);
        s.off("error", onErr);
        s.off("timeout", onTimeout);
        resolve(s);
      });
    });

    const negotiated = tlsSocket.alpnProtocol || "http/1.1";
    tlsSocket.destroy();
    return { h2Supported: negotiated === "h2", negotiatedAlpn: negotiated };
  } catch {
    if (sock && !sock.destroyed) sock.destroy();
    return { h2Supported: null, negotiatedAlpn: null };
  }
}

function negotiateConnectTunnel({ socket, targetHost, targetPort, proxyUrl, deadline }) {
  return new Promise((resolve, reject) => {
    const ms = remainingMs(deadline);
    let buffer = "";

    const headers = [
      `CONNECT ${targetHost}:${targetPort} HTTP/1.1`,
      `Host: ${targetHost}:${targetPort}`,
      `User-Agent: ai-api-check/${PKG_VERSION}`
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

function createSocketByteReader(socket, deadline) {
  let buf = Buffer.alloc(0);
  let closed = false;
  let failure = null;
  let waiter = null;

  function wake() {
    if (!waiter) return;
    const { need, resolve, reject } = waiter;
    if (failure) {
      waiter = null;
      reject(failure);
      return;
    }
    if (buf.length >= need) {
      const slice = buf.subarray(0, need);
      buf = buf.subarray(need);
      waiter = null;
      resolve(slice);
      return;
    }
    if (closed) {
      waiter = null;
      const err = new Error("SOCKS5 connection closed unexpectedly");
      err.code = "SOCKS5_FAILED";
      reject(err);
    }
  }

  const onData = (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    wake();
  };

  const onError = (err) => {
    failure = err;
    wake();
  };

  const onClose = () => {
    closed = true;
    wake();
  };

  const onTimeout = () => {
    const err = new Error(`SOCKS5 handshake timed out after ${remainingMs(deadline)}ms`);
    err.code = "TIMEOUT";
    failure = err;
    socket.destroy();
    wake();
  };

  socket.setTimeout(remainingMs(deadline));
  socket.on("data", onData);
  socket.once("error", onError);
  socket.once("close", onClose);
  socket.once("timeout", onTimeout);

  return {
    readExact(need) {
      if (failure) return Promise.reject(failure);
      if (buf.length >= need) {
        const slice = buf.subarray(0, need);
        buf = buf.subarray(need);
        return Promise.resolve(slice);
      }
      if (closed) {
        const err = new Error("SOCKS5 connection closed unexpectedly");
        err.code = "SOCKS5_FAILED";
        return Promise.reject(err);
      }
      return new Promise((resolve, reject) => {
        waiter = { need, resolve, reject };
      });
    },
    release() {
      socket.setTimeout(0);
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("close", onClose);
      socket.off("timeout", onTimeout);
      if (buf.length > 0) {
        socket.unshift(buf);
        buf = Buffer.alloc(0);
      }
    }
  };
}

/**
 * Zero-dependency RFC 1928 + RFC 1929 SOCKS5 tunnel negotiation.
 */
async function negotiateSocks5Tunnel({ socket, targetHost, targetPort, proxyUrl, deadline }) {
  const reader = createSocketByteReader(socket, deadline);
  try {
    const hasAuth = Boolean(proxyUrl.username || proxyUrl.password);
    const methods = hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]);
    socket.write(methods);

    const greetingReply = await reader.readExact(2);
    if (greetingReply[0] !== 0x05 || greetingReply[1] === 0xff) {
      const err = new Error("SOCKS5 server rejected authentication methods");
      err.code = "SOCKS5_FAILED";
      throw err;
    }

    if (greetingReply[1] === 0x02) {
      const rawUser = Buffer.from(decodeURIComponent(proxyUrl.username || ""), "utf8");
      const rawPass = Buffer.from(decodeURIComponent(proxyUrl.password || ""), "utf8");
      if (rawUser.length > 255 || rawPass.length > 255) {
        const err = new Error("SOCKS5 username or password exceeds 255 bytes");
        err.code = "SOCKS5_FAILED";
        throw err;
      }
      const authReq = Buffer.concat([
        Buffer.from([0x01, rawUser.length]),
        rawUser,
        Buffer.from([rawPass.length]),
        rawPass
      ]);
      socket.write(authReq);

      const authReply = await reader.readExact(2);
      if (authReply[1] !== 0x00) {
        const err = new Error("SOCKS5 username/password authentication failed");
        err.code = "SOCKS5_FAILED";
        throw err;
      }
    } else if (greetingReply[1] !== 0x00) {
      const err = new Error(`Unsupported SOCKS5 auth method selected: ${greetingReply[1]}`);
      err.code = "SOCKS5_FAILED";
      throw err;
    }

    const cleanHost = targetHost.replace(/^\[|\]$/g, "");
    let addrPart;
    if (net.isIPv4(cleanHost)) {
      addrPart = Buffer.from([0x01, ...cleanHost.split(".").map(Number)]);
    } else {
      const hostBuf = Buffer.from(cleanHost, "utf8");
      addrPart = Buffer.concat([Buffer.from([0x03, hostBuf.length]), hostBuf]);
    }

    const portBuf = Buffer.allocUnsafe(2);
    portBuf.writeUInt16BE(targetPort, 0);
    const connectReq = Buffer.concat([
      Buffer.from([0x05, 0x01, 0x00]),
      addrPart,
      portBuf
    ]);
    socket.write(connectReq);

    const head = await reader.readExact(4);
    if (head[0] !== 0x05 || head[1] !== 0x00) {
      const err = new Error(`SOCKS5 CONNECT failed with reply code 0x${head[1].toString(16)}`);
      err.code = "SOCKS5_FAILED";
      throw err;
    }

    const atyp = head[3];
    if (atyp === 0x01) {
      await reader.readExact(6);
    } else if (atyp === 0x03) {
      const lenBuf = await reader.readExact(1);
      await reader.readExact(lenBuf[0] + 2);
    } else if (atyp === 0x04) {
      await reader.readExact(18);
    }
  } finally {
    reader.release();
  }
}

/**
 * Determine active proxy URL from shell env or OS system proxy.
 */
export function resolveAutoProxy(env = process.env, systemProxy = null) {
  const candidates = [
    env.HTTPS_PROXY,
    env.https_proxy,
    env.ALL_PROXY,
    env.all_proxy,
    env.HTTP_PROXY,
    env.http_proxy
  ];
  for (const val of candidates) {
    if (typeof val === "string" && val.trim()) {
      return { proxyUrl: val.trim(), source: "env" };
    }
  }
  if (systemProxy?.enabled) {
    const sys = systemProxy.httpsProxy || systemProxy.httpProxy || systemProxy.socksProxy;
    if (sys) {
      return { proxyUrl: sys, source: "system" };
    }
  }
  return { proxyUrl: null, source: "none" };
}

/**
 * Check whether a target URL should bypass the effective env proxy via NO_PROXY.
 */
export function shouldBypassProxy(url, env = process.env) {
  try {
    const u = new URL(url);
    const noProxy = String(env.NO_PROXY ?? env.no_proxy ?? "").trim();
    return matchesNoProxy(u.hostname, noProxy);
  } catch {
    return false;
  }
}

/**
 * Probe a single AI API endpoint directly or via an HTTP CONNECT / SOCKS5 proxy.
 * Never sends API keys; any valid HTTP response confirms network + TLS reachability.
 */
export async function probeEndpoint({
  name,
  url,
  proxy = null,
  mode = null,
  timeoutMs = 8000,
  streamCheck = false
}) {
  const startTotal = performance.now();
  const deadline = startTotal + timeoutMs;
  const resolvedMode = mode || (proxy ? "proxy" : "direct");

  let targetUrl;
  try {
    targetUrl = new URL(url);
  } catch {
    return {
      name: name || url,
      url,
      mode: resolvedMode,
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
      mode: resolvedMode,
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
    mode: resolvedMode,
    viaProxy: proxy ? redactUrl(proxy) : null,
    reachable: false,
    resolvedIp: null,
    fakeIpDetected: false,
    httpStatus: null,
    httpVersion: null,
    serverHeader: null,
    cfPop: null,
    proxyBuffered: false,
    h2Supported: null,
    negotiatedAlpn: null,
    dnsMs: null,
    tcpMs: null,
    proxyConnectMs: null,
    tlsMs: null,
    tlsProtocol: null,
    alpn: null,
    tlsIssuer: null,
    suspiciousTlsIssuer: null,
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
      const isHttpProxy = proxyProto === "http:" || proxyProto === "https:";
      const isSocksProxy = SOCKS5_SCHEMES.has(proxyProto);

      if (!isHttpProxy && !isSocksProxy) {
        const err = new Error(`Unsupported proxy scheme: ${proxyProto}`);
        err.code = "UNSUPPORTED_PROXY_SCHEME";
        throw err;
      }

      const proxyPort = Number(proxyUrl.port) || (isSocksProxy ? 1080 : proxyProto === "https:" ? 443 : 80);
      const t0 = performance.now();
      const rawSocket = await connectTcp({
        host: proxyUrl.hostname.replace(/^\[|\]$/g, ""),
        port: proxyPort,
        deadline
      });
      result.tcpMs = roundMs(performance.now() - t0);
      activeSocket = rawSocket;

      if (isSocksProxy) {
        const connectStart = performance.now();
        await negotiateSocks5Tunnel({
          socket: activeSocket,
          targetHost: targetUrl.hostname,
          targetPort,
          proxyUrl,
          deadline
        });
        result.proxyConnectMs = roundMs(performance.now() - connectStart);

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
          result.tlsIssuer = extractTlsIssuer(tlsSocket);
          result.suspiciousTlsIssuer = detectSuspiciousIssuer(result.tlsIssuer);
          activeSocket = tlsSocket;
        }

        const req = [
          `GET ${pathWithQuery} HTTP/1.1`,
          `Host: ${targetUrl.host}`,
          `User-Agent: ai-api-check/${PKG_VERSION}`,
          "Accept: application/json",
          "Connection: close",
          "",
          ""
        ].join("\r\n");

        const httpRes = await sendHttpProbe({ socket: activeSocket, requestText: req, deadline });
        result.httpStatus = httpRes.status;
        result.httpVersion = httpRes.httpVersion;
        result.serverHeader = httpRes.serverHeader;
        result.cfPop = httpRes.cfPop;
        result.proxyBuffered = httpRes.proxyBuffered;
        result.ttfbMs = httpRes.ttfbMs;
      } else {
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
          result.tlsIssuer = extractTlsIssuer(tlsSocket);
          result.suspiciousTlsIssuer = detectSuspiciousIssuer(result.tlsIssuer);
          activeSocket = tlsSocket;

          const req = [
            `GET ${pathWithQuery} HTTP/1.1`,
            `Host: ${targetUrl.host}`,
            `User-Agent: ai-api-check/${PKG_VERSION}`,
            "Accept: application/json",
            "Connection: close",
            "",
            ""
          ].join("\r\n");

          const httpRes = await sendHttpProbe({ socket: activeSocket, requestText: req, deadline });
          result.httpStatus = httpRes.status;
          result.httpVersion = httpRes.httpVersion;
          result.serverHeader = httpRes.serverHeader;
          result.cfPop = httpRes.cfPop;
          result.proxyBuffered = httpRes.proxyBuffered;
          result.ttfbMs = httpRes.ttfbMs;
        } else {
          const proxyHeaders = [
            `GET ${targetUrl.href} HTTP/1.1`,
            `Host: ${targetUrl.host}`,
            `User-Agent: ai-api-check/${PKG_VERSION}`,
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
          result.httpVersion = httpRes.httpVersion;
          result.serverHeader = httpRes.serverHeader;
          result.cfPop = httpRes.cfPop;
          result.proxyBuffered = httpRes.proxyBuffered;
          result.ttfbMs = httpRes.ttfbMs;
        }
      }
    } else {
      const dnsStart = performance.now();
      const lookupRes = await dns.lookup(targetUrl.hostname);
      result.dnsMs = roundMs(performance.now() - dnsStart);
      result.resolvedIp = lookupRes.address || null;
      result.fakeIpDetected = isFakeIp(result.resolvedIp);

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
        result.tlsIssuer = extractTlsIssuer(tlsSocket);
        result.suspiciousTlsIssuer = detectSuspiciousIssuer(result.tlsIssuer);
        activeSocket = tlsSocket;
      }

      const req = [
        `GET ${pathWithQuery} HTTP/1.1`,
        `Host: ${targetUrl.host}`,
        `User-Agent: ai-api-check/${PKG_VERSION}`,
        "Accept: application/json",
        "Connection: close",
        "",
        ""
      ].join("\r\n");

      const httpRes = await sendHttpProbe({ socket: activeSocket, requestText: req, deadline });
      result.httpStatus = httpRes.status;
      result.httpVersion = httpRes.httpVersion;
      result.serverHeader = httpRes.serverHeader;
      result.cfPop = httpRes.cfPop;
      result.proxyBuffered = httpRes.proxyBuffered;
      result.ttfbMs = httpRes.ttfbMs;
    }

    if (streamCheck && isHttpsTarget) {
      const alpnRes = await probeH2Alpn({
        targetUrl,
        targetPort,
        proxy,
        resolvedIp: result.resolvedIp,
        timeoutMs: Math.min(4000, Math.max(1500, remainingMs(deadline)))
      });
      result.h2Supported = alpnRes.h2Supported;
      result.negotiatedAlpn = alpnRes.negotiatedAlpn;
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
