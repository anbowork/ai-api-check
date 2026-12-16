import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { auditProxyEnv, matchesNoProxy, probeEndpoint, redactUrl } from "../src/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "../bin/ai-api-check.mjs");

test("redactUrl masks username and password from proxy URLs", () => {
  const masked = redactUrl("http://alice:s3cr3t@127.0.0.1:7890");
  assert.equal(masked, "http://***:***@127.0.0.1:7890");
  assert.equal(masked.includes("alice"), false);
  assert.equal(masked.includes("s3cr3t"), false);

  const malformed = redactUrl("http://bob:pw123@not a valid host");
  assert.equal(malformed.includes("bob"), false);
  assert.equal(malformed.includes("pw123"), false);
});

test("matchesNoProxy handles domains, wildcards, localhost, and ports", () => {
  assert.equal(matchesNoProxy("api.internal.local", ".internal.local,localhost"), true);
  assert.equal(matchesNoProxy("internal.local", ".internal.local"), true);
  assert.equal(matchesNoProxy("localhost", "127.0.0.1:8080,localhost"), true);
  assert.equal(matchesNoProxy("127.0.0.1", "127.0.0.1:8080"), true);
  assert.equal(matchesNoProxy("::1", "[::1]:8080"), true);
  assert.equal(matchesNoProxy("api.openai.com", "*"), true);
  assert.equal(matchesNoProxy("api.openai.com", "localhost,127.0.0.1"), false);
});

test("auditProxyEnv flags common Node.js CLI pitfalls and hides credentials", () => {
  const report = auditProxyEnv({
    HTTPS_PROXY: "https://alice:topsecret@127.0.0.1:7890",
    https_proxy: "http://127.0.0.1:7891",
    ALL_PROXY: "socks5://127.0.0.1:1080",
    NO_PROXY: "example.com",
    ANTHROPIC_BASE_URL: "https://relay.example.com"
  });

  const codes = new Set(report.issues.map((item) => item.code));
  assert.equal(codes.has("CASE_CONFLICT"), true);
  assert.equal(codes.has("HTTPS_PROXY_SCHEME"), true);
  assert.equal(codes.has("SOCKS_IN_NODE"), true);
  assert.equal(codes.has("NO_PROXY_MISSING_LOCALHOST"), true);
  assert.equal(codes.has("CUSTOM_BASE_URL_INFO"), true);

  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes("alice"), false);
  assert.equal(serialized.includes("topsecret"), false);
});

test("probeEndpoint succeeds against direct loopback server and proxy server without leaking credentials", async () => {
  const targetServer = http.createServer((req, res) => {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end('{"error":"missing key"}');
  });

  await new Promise((resolve) => targetServer.listen(0, "127.0.0.1", resolve));
  const targetAddr = targetServer.address();

  const receivedAuth = [];
  const proxyServer = http.createServer((req, res) => {
    receivedAuth.push(req.headers["proxy-authorization"] || "");
    const targetUrl = new URL(req.url);
    const upstream = http.request(
      {
        host: targetUrl.hostname,
        port: targetUrl.port,
        path: targetUrl.pathname + targetUrl.search,
        method: req.method
      },
      (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
      }
    );
    upstream.on("error", (err) => {
      res.writeHead(502);
      res.end(err.message);
    });
    req.pipe(upstream);
  });

  await new Promise((resolve) => proxyServer.listen(0, "127.0.0.1", resolve));
  const proxyAddr = proxyServer.address();

  try {
    const directRes = await probeEndpoint({
      name: "LoopbackAPI",
      url: `http://127.0.0.1:${targetAddr.port}/v1/models`,
      timeoutMs: 3000
    });
    assert.equal(directRes.reachable, true);
    assert.equal(directRes.httpStatus, 401);
    assert.equal(directRes.tcpMs >= 0, true);

    const proxiedRes = await probeEndpoint({
      name: "ProxiedAPI",
      url: `http://127.0.0.1:${targetAddr.port}/v1/models`,
      proxy: `http://proxyuser:proxypass99@127.0.0.1:${proxyAddr.port}`,
      timeoutMs: 3000
    });
    assert.equal(proxiedRes.reachable, true);
    assert.equal(proxiedRes.httpStatus, 401);
    assert.equal(receivedAuth[0].startsWith("Basic "), true);

    const serialized = JSON.stringify(proxiedRes);
    assert.equal(serialized.includes("proxyuser"), false);
    assert.equal(serialized.includes("proxypass99"), false);
  } finally {
    await new Promise((resolve) => proxyServer.close(resolve));
    await new Promise((resolve) => targetServer.close(resolve));
  }
});

test("probeEndpoint classifies refused ports and unsupported proxy schemes", async () => {
  const closedServer = http.createServer();
  await new Promise((resolve) => closedServer.listen(0, "127.0.0.1", resolve));
  const closedPort = closedServer.address().port;
  await new Promise((resolve) => closedServer.close(resolve));

  const refused = await probeEndpoint({
    name: "ClosedPort",
    url: `http://127.0.0.1:${closedPort}/`,
    timeoutMs: 2000
  });
  assert.equal(refused.reachable, false);
  assert.equal(refused.errorCode, "TCP_REFUSED");

  const socksProbe = await probeEndpoint({
    name: "SocksProxy",
    url: "https://api.openai.com/v1/models",
    proxy: "socks5://127.0.0.1:1080",
    timeoutMs: 2000
  });
  assert.equal(socksProbe.reachable, false);
  assert.equal(socksProbe.errorCode, "UNSUPPORTED_PROXY_SCHEME");
});

test("CLI --env-only --json reports findings and exit codes accurately", () => {
  const warnRun = spawnSync(process.execPath, [CLI_PATH, "--env-only", "--json"], {
    env: {
      PATH: process.env.PATH || "",
      HTTPS_PROXY: "https://alice:verysecret@127.0.0.1:7890",
      ALL_PROXY: "socks5://127.0.0.1:1080"
    },
    encoding: "utf8"
  });
  assert.equal(warnRun.status, 0);
  const parsed = JSON.parse(warnRun.stdout);
  const codes = new Set(parsed.envAudit.issues.map((i) => i.code));
  assert.equal(codes.has("HTTPS_PROXY_SCHEME"), true);
  assert.equal(codes.has("SOCKS_IN_NODE"), true);
  assert.equal(codes.has("NO_PROXY_MISSING_LOCALHOST"), true);
  assert.equal(warnRun.stdout.includes("alice"), false);
  assert.equal(warnRun.stdout.includes("verysecret"), false);

  const errRun = spawnSync(process.execPath, [CLI_PATH, "--env-only", "--json"], {
    env: {
      PATH: process.env.PATH || "",
      HTTPS_PROXY: "127.0.0.1:7890"
    },
    encoding: "utf8"
  });
  assert.equal(errRun.status, 1);
  const errParsed = JSON.parse(errRun.stdout);
  assert.equal(errParsed.envAudit.issues.some((i) => i.code === "INVALID_PROXY_URL"), true);
});
