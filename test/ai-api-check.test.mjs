import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_TARGETS,
  EXTENDED_TARGETS,
  PROVIDERS,
  PROVIDER_CATEGORIES,
  auditCliConfigs,
  auditProxyEnv,
  detectShell,
  detectSuspiciousIssuer,
  formatMarkdownReport,
  formatProviderList,
  formatReport,
  generateFixCommands,
  isFakeIp,
  matchesNoProxy,
  parseCodexConfigToml,
  parseMacScutilProxy,
  parseWindowsRegProxy,
  probeEndpoint,
  redactUrl,
  resolveProviderTargets,
  scanLocalProxyPorts
} from "../src/index.mjs";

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

test("parseWindowsRegProxy and parseMacScutilProxy extract OS proxy states", () => {
  const winSingle = parseWindowsRegProxy(`
HKEY_CURRENT_USER\\Software\\Microsoft\\CurrentVersion\\Internet Settings
    ProxyEnable    REG_DWORD    0x1
    ProxyServer    REG_SZ    127.0.0.1:7890
    ProxyOverride    REG_SZ    localhost;127.*;<local>
`);
  assert.equal(winSingle.enabled, true);
  assert.equal(winSingle.httpProxy, "http://127.0.0.1:7890");
  assert.equal(winSingle.httpsProxy, "http://127.0.0.1:7890");

  const winMulti = parseWindowsRegProxy(`
    ProxyEnable    REG_DWORD    0x1
    ProxyServer    REG_SZ    http=127.0.0.1:7890;https=127.0.0.1:7890;socks=127.0.0.1:7891
`);
  assert.equal(winMulti.enabled, true);
  assert.equal(winMulti.socksProxy, "socks5://127.0.0.1:7891");

  const macOut = parseMacScutilProxy(`
<dictionary> {
  HTTPEnable : 1
  HTTPPort : 7890
  HTTPProxy : 127.0.0.1
  HTTPSEnable : 1
  HTTPSPort : 7890
  HTTPSProxy : 127.0.0.1
  SOCKSEnable : 1
  SOCKSPort : 7891
  SOCKSProxy : 127.0.0.1
}
`);
  assert.equal(macOut.enabled, true);
  assert.equal(macOut.httpsProxy, "http://127.0.0.1:7890");
  assert.equal(macOut.socksProxy, "socks5://127.0.0.1:7891");
});

test("auditCliConfigs inspects ~/.claude/settings.json, ~/.codex/config.toml, and CA paths without reading secrets", () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ai-api-check-home-"));
  try {
    fs.mkdirSync(path.join(tmpHome, ".claude"), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, ".codex"), { recursive: true });

    fs.writeFileSync(
      path.join(tmpHome, ".claude", "settings.json"),
      JSON.stringify({
        env: {
          ANTHROPIC_API_KEY: "sk-ant-should-never-appear",
          HTTPS_PROXY: "http://127.0.0.1:7899"
        }
      })
    );

    fs.writeFileSync(
      path.join(tmpHome, ".codex", "config.toml"),
      [
        'model_provider = "custom"',
        'openai_api_key = "sk-codex-should-never-appear"',
        "",
        "[model_providers.custom]",
        'base_url = "https://relay.example.com/v1"'
      ].join("\n")
    );

    const parsedToml = parseCodexConfigToml(fs.readFileSync(path.join(tmpHome, ".codex", "config.toml"), "utf8"));
    assert.equal(parsedToml.modelProvider, "custom");
    assert.equal(parsedToml.baseUrl, "https://relay.example.com/v1");

    const audit = auditCliConfigs({
      homeDir: tmpHome,
      env: {
        HTTPS_PROXY: "http://127.0.0.1:7890",
        NODE_EXTRA_CA_CERTS: path.join(tmpHome, "missing-ca.pem")
      },
      systemProxy: {
        enabled: true,
        source: "windows-registry",
        httpProxy: "http://127.0.0.1:7890",
        httpsProxy: "http://127.0.0.1:7890",
        socksProxy: null
      }
    });

    const codes = new Set(audit.issues.map((i) => i.code));
    assert.equal(codes.has("CLAUDE_SETTINGS_CONFLICT"), true);
    assert.equal(codes.has("CODEX_CONFIG_BASE_URL"), true);
    assert.equal(codes.has("CA_CERT_MISSING"), true);

    const serialized = JSON.stringify(audit);
    assert.equal(serialized.includes("sk-ant-should-never-appear"), false);
    assert.equal(serialized.includes("sk-codex-should-never-appear"), false);

    const noShellProxy = auditCliConfigs({
      homeDir: tmpHome,
      env: {},
      systemProxy: {
        enabled: true,
        source: "windows-registry",
        httpProxy: "http://127.0.0.1:7890",
        httpsProxy: "http://127.0.0.1:7890",
        socksProxy: null
      }
    });
    assert.equal(noShellProxy.issues.some((i) => i.code === "SYSTEM_PROXY_NOT_IN_SHELL"), true);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("probeEndpoint succeeds against direct loopback, HTTP proxy, and RFC 1928 SOCKS5 proxy without leaking credentials", async () => {
  const targetServer = http.createServer((req, res) => {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end('{"error":"missing key"}');
  });
  await new Promise((resolve) => targetServer.listen(0, "127.0.0.1", resolve));
  const targetAddr = targetServer.address();

  const receivedAuth = [];
  const httpProxyServer = http.createServer((req, res) => {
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
  await new Promise((resolve) => httpProxyServer.listen(0, "127.0.0.1", resolve));
  const httpProxyAddr = httpProxyServer.address();

  let socksSawValidAuth = false;
  const socksServer = net.createServer((client) => {
    let step = "greeting";
    let buf = Buffer.alloc(0);
    let upstream = null;

    client.on("data", (chunk) => {
      if (upstream) {
        upstream.write(chunk);
        return;
      }
      buf = Buffer.concat([buf, chunk]);

      if (step === "greeting" && buf.length >= 2) {
        const nMethods = buf[1];
        if (buf.length < 2 + nMethods) return;
        const methods = buf.subarray(2, 2 + nMethods);
        buf = buf.subarray(2 + nMethods);
        if (methods.includes(0x02)) {
          step = "auth";
          client.write(Buffer.from([0x05, 0x02]));
        } else {
          step = "connect";
          client.write(Buffer.from([0x05, 0x00]));
        }
      }

      if (step === "auth" && buf.length >= 2) {
        const uLen = buf[1];
        if (buf.length < 2 + uLen + 1) return;
        const user = buf.subarray(2, 2 + uLen).toString("utf8");
        const pLen = buf[2 + uLen];
        if (buf.length < 3 + uLen + pLen) return;
        const pass = buf.subarray(3 + uLen, 3 + uLen + pLen).toString("utf8");
        buf = buf.subarray(3 + uLen + pLen);
        socksSawValidAuth = user === "suser" && pass === "spass99";
        client.write(Buffer.from([0x01, socksSawValidAuth ? 0x00 : 0x01]));
        step = "connect";
      }

      if (step === "connect" && buf.length >= 4) {
        const atyp = buf[3];
        let host = "";
        let portOffset = 0;
        if (atyp === 0x01 && buf.length >= 10) {
          host = `${buf[4]}.${buf[5]}.${buf[6]}.${buf[7]}`;
          portOffset = 8;
        } else if (atyp === 0x03 && buf.length >= 5) {
          const hLen = buf[4];
          if (buf.length < 5 + hLen + 2) return;
          host = buf.subarray(5, 5 + hLen).toString("utf8");
          portOffset = 5 + hLen;
        } else {
          return;
        }
        const port = buf.readUInt16BE(portOffset);
        const leftover = buf.subarray(portOffset + 2);
        buf = Buffer.alloc(0);
        step = "tunnel";

        upstream = net.createConnection({ host, port }, () => {
          client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0]));
          if (leftover.length > 0) upstream.write(leftover);
        });
        upstream.on("data", (d) => client.write(d));
        upstream.on("error", () => client.destroy());
        client.on("close", () => upstream?.destroy());
      }
    });
  });
  await new Promise((resolve) => socksServer.listen(0, "127.0.0.1", resolve));
  const socksAddr = socksServer.address();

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
      proxy: `http://proxyuser:proxypass99@127.0.0.1:${httpProxyAddr.port}`,
      timeoutMs: 3000
    });
    assert.equal(proxiedRes.reachable, true);
    assert.equal(proxiedRes.httpStatus, 401);
    assert.equal(receivedAuth[0].startsWith("Basic "), true);
    assert.equal(JSON.stringify(proxiedRes).includes("proxypass99"), false);

    const socksRes = await probeEndpoint({
      name: "SocksAPI",
      url: `http://127.0.0.1:${targetAddr.port}/v1/models`,
      proxy: `socks5://suser:spass99@127.0.0.1:${socksAddr.port}`,
      timeoutMs: 3000
    });
    assert.equal(socksRes.reachable, true);
    assert.equal(socksRes.httpStatus, 401);
    assert.equal(socksRes.proxyConnectMs >= 0, true);
    assert.equal(socksSawValidAuth, true);
    assert.equal(JSON.stringify(socksRes).includes("suser"), false);
    assert.equal(JSON.stringify(socksRes).includes("spass99"), false);
  } finally {
    await new Promise((resolve) => socksServer.close(resolve));
    await new Promise((resolve) => httpProxyServer.close(resolve));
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

  const ftpProbe = await probeEndpoint({
    name: "UnsupportedProxy",
    url: "https://api.openai.com/v1/models",
    proxy: "ftp://127.0.0.1:2121",
    timeoutMs: 2000
  });
  assert.equal(ftpProbe.reachable, false);
  assert.equal(ftpProbe.errorCode, "UNSUPPORTED_PROXY_SCHEME");
});

test("generateFixCommands and formatMarkdownReport produce shell-specific commands and clean Markdown", () => {
  assert.equal(detectShell({ SHELL: "/bin/zsh" }, "darwin"), "zsh");
  assert.equal(detectShell({ PSModulePath: "C:\\PS" }, "win32"), "powershell");

  const envAudit = auditProxyEnv({
    HTTPS_PROXY: "https://alice:secret@127.0.0.1:7890",
    ALL_PROXY: "socks5://127.0.0.1:1080"
  });
  const psFixes = generateFixCommands({ envAudit, shell: "powershell", env: { HTTPS_PROXY: "https://alice:secret@127.0.0.1:7890" } });
  const bashFixes = generateFixCommands({ envAudit, shell: "bash", env: { HTTPS_PROXY: "https://alice:secret@127.0.0.1:7890" } });

  assert.equal(psFixes.some((f) => f.commands.some((c) => c.includes("$env:HTTPS_PROXY"))), true);
  assert.equal(bashFixes.some((f) => f.commands.some((c) => c.includes("export HTTPS_PROXY="))), true);
  assert.equal(JSON.stringify(psFixes).includes("secret"), false);

  const md = formatMarkdownReport({
    version: "0.2.0",
    envAudit,
    fixCommands: bashFixes,
    envOnly: true
  });
  assert.equal(md.includes("@anbowork/ai-api-check"), true);
  assert.equal(md.includes("secret"), false);
});

test("CLI --env-only --json and --markdown report findings and exit codes accurately", () => {
  const warnRun = spawnSync(
    process.execPath,
    [CLI_PATH, "--env-only", "--no-system-proxy", "--no-config", "--json"],
    {
      env: {
        PATH: process.env.PATH || "",
        HTTPS_PROXY: "https://alice:verysecret@127.0.0.1:7890",
        ALL_PROXY: "socks5://127.0.0.1:1080"
      },
      encoding: "utf8"
    }
  );
  assert.equal(warnRun.status, 0);
  const parsed = JSON.parse(warnRun.stdout);
  const codes = new Set(parsed.envAudit.issues.map((i) => i.code));
  assert.equal(codes.has("HTTPS_PROXY_SCHEME"), true);
  assert.equal(codes.has("SOCKS_IN_NODE"), true);
  assert.equal(codes.has("NO_PROXY_MISSING_LOCALHOST"), true);
  assert.equal(warnRun.stdout.includes("alice"), false);
  assert.equal(warnRun.stdout.includes("verysecret"), false);

  const mdRun = spawnSync(
    process.execPath,
    [CLI_PATH, "--env-only", "--no-system-proxy", "--no-config", "--markdown"],
    {
      env: {
        PATH: process.env.PATH || "",
        HTTPS_PROXY: "https://alice:verysecret@127.0.0.1:7890"
      },
      encoding: "utf8"
    }
  );
  assert.equal(mdRun.status, 0);
  assert.equal(mdRun.stdout.includes("### AI API Connectivity Diagnostic"), true);
  assert.equal(mdRun.stdout.includes("verysecret"), false);

  const errRun = spawnSync(
    process.execPath,
    [CLI_PATH, "--env-only", "--no-system-proxy", "--no-config", "--json"],
    {
      env: {
        PATH: process.env.PATH || "",
        HTTPS_PROXY: "127.0.0.1:7890"
      },
      encoding: "utf8"
    }
  );
  assert.equal(errRun.status, 1);
  const errParsed = JSON.parse(errRun.stdout);
  assert.equal(errParsed.envAudit.issues.some((i) => i.code === "INVALID_PROXY_URL"), true);
});

test("scanLocalProxyPorts discovers listening loopback ports and generates LOCAL_PROXY_DISCOVERED fix", async () => {
  const srv = net.createServer((sock) => sock.destroy());
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const openPort = srv.address().port;

  const closed = net.createServer();
  await new Promise((resolve) => closed.listen(0, "127.0.0.1", resolve));
  const closedPort = closed.address().port;
  await new Promise((resolve) => closed.close(resolve));

  try {
    const discovered = await scanLocalProxyPorts({
      ports: [
        { port: closedPort, label: "Closed", scheme: "http" },
        { port: openPort, label: "MockClash", scheme: "http" }
      ],
      timeoutMs: 300
    });
    assert.equal(discovered.length, 1);
    assert.equal(discovered[0].port, openPort);
    assert.equal(discovered[0].suggestedUrl, `http://127.0.0.1:${openPort}`);

    const emptyEnvAudit = auditProxyEnv({});
    const fixes = generateFixCommands({
      envAudit: emptyEnvAudit,
      localProxies: discovered,
      shell: "bash",
      env: {}
    });
    assert.equal(fixes.some((f) => f.code === "LOCAL_PROXY_DISCOVERED"), true);
    assert.equal(fixes[0].commands.some((c) => c.includes(`http://127.0.0.1:${openPort}`)), true);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test("isFakeIp and detectSuspiciousIssuer identify TUN Fake-IPs and MITM proxy certificates", () => {
  assert.equal(isFakeIp("198.18.0.1"), true);
  assert.equal(isFakeIp("198.19.255.254"), true);
  assert.equal(isFakeIp("198.51.100.1"), false);
  assert.equal(isFakeIp("8.8.8.8"), false);
  assert.equal(isFakeIp("not-an-ip"), false);

  assert.equal(detectSuspiciousIssuer("CN=Zscaler Intermediate Root CA"), "zscaler");
  assert.equal(detectSuspiciousIssuer("mitmproxy"), "mitmproxy");
  assert.equal(detectSuspiciousIssuer("DigiCert Global G2 TLS RSA SHA256 2020 CA1"), null);
});

test("DEFAULT_TARGETS and EXTENDED_TARGETS cover 5 flagship and 24 mainstream overseas AI providers", () => {
  assert.equal(DEFAULT_TARGETS.length, 5);
  assert.deepEqual(
    DEFAULT_TARGETS.map((p) => p.id),
    ["anthropic", "openai", "gemini", "xai", "meta"]
  );
  assert.equal(EXTENDED_TARGETS.length, 24);
  assert.equal(PROVIDERS.length, 24);

  const ids = new Set(PROVIDERS.map((p) => p.id));
  assert.equal(ids.size, 24);
  for (const p of PROVIDERS) {
    assert.equal(p.url.startsWith("https://"), true);
    assert.equal(PROVIDER_CATEGORIES.includes(p.category), true);
  }

  const envAudit = auditProxyEnv({});
  const colored = formatReport({
    envAudit,
    localProxies: [{ port: 7897, label: "Clash Verge", suggestedUrl: "http://127.0.0.1:7897" }],
    probes: [
      {
        name: "Anthropic",
        url: "https://api.anthropic.com/v1/messages",
        mode: "direct",
        reachable: true,
        httpStatus: 401,
        dnsMs: 12.1,
        tcpMs: 22.0,
        tlsMs: 41.5,
        ttfbMs: 55.2,
        totalMs: 130.8,
        resolvedIp: "198.18.0.2",
        fakeIpDetected: true,
        suspiciousTlsIssuer: "charles"
      }
    ],
    envOnly: false,
    color: true
  });

  const stripped = colored.replace(/\x1b\[[0-9;]*m/g, "");
  assert.equal(colored.includes("\x1b["), true);
  assert.equal(stripped.includes("fake-ip=198.18.0.2"), true);
  assert.equal(stripped.includes("mitm-cert=charles"), true);
  assert.equal(stripped.includes("Verdict: HEALTHY"), true);
});

test("resolveProviderTargets resolves IDs, aliases, display names, categories, and rejects unknown tokens", () => {
  const twitterFb = resolveProviderTargets("twitter,fb");
  assert.deepEqual(twitterFb.map((p) => p.id), ["xai", "meta"]);

  const aliased = resolveProviderTargets(["grok,hf,11labs", "xAI (Grok)"]);
  assert.deepEqual(aliased.map((p) => p.id), ["xai", "huggingface", "elevenlabs"]);

  const multimodal = resolveProviderTargets("multimodal");
  assert.deepEqual(multimodal.map((p) => p.id), ["replicate", "elevenlabs", "stability", "runway"]);

  const foundation = resolveProviderTargets("foundation");
  assert.equal(foundation.length >= 8, true);
  assert.equal(foundation.every((p) => p.category === "foundation"), true);

  assert.equal(resolveProviderTargets("all").length, 24);
  assert.equal(resolveProviderTargets("default").length, 5);

  assert.throws(
    () => resolveProviderTargets("xai,nonexistent-ai"),
    (err) => err.code === "UNKNOWN_PROVIDER" && err.message.includes("nonexistent-ai")
  );
});

test("auditProxyEnv detects expanded overseas AI custom base URL environment variables", () => {
  const report = auditProxyEnv({
    XAI_BASE_URL: "https://xai-proxy.example.com/v1",
    META_AI_BASE_URL: "https://meta-proxy.example.com/v1",
    HF_ENDPOINT: "https://hf-mirror.example.com",
    GOOGLE_GEMINI_BASE_URL: "https://gemini-proxy.example.com"
  });

  const infoVars = new Set(
    report.issues.filter((i) => i.code === "CUSTOM_BASE_URL_INFO").map((i) => i.variable)
  );
  assert.equal(infoVars.has("XAI_BASE_URL"), true);
  assert.equal(infoVars.has("META_AI_BASE_URL"), true);
  assert.equal(infoVars.has("HF_ENDPOINT"), true);
  assert.equal(infoVars.has("GOOGLE_GEMINI_BASE_URL"), true);
});

test("formatProviderList and CLI provider flags work accurately", () => {
  const listText = formatProviderList({ version: "0.3.3", providers: PROVIDERS, color: false });
  assert.equal(listText.includes("Supported AI Providers (24)"), true);
  assert.equal(listText.includes("xAI (Grok)"), true);
  assert.equal(listText.includes("Meta AI"), true);
  assert.equal(listText.includes("twitter"), true);
  assert.equal(listText.includes("fb"), true);

  const listRun = spawnSync(process.execPath, [CLI_PATH, "--list-providers"], { encoding: "utf8" });
  assert.equal(listRun.status, 0);
  assert.equal(listRun.stdout.includes("Supported AI Providers (24)"), true);

  const listJsonRun = spawnSync(process.execPath, [CLI_PATH, "--list-providers", "--json"], {
    encoding: "utf8"
  });
  assert.equal(listJsonRun.status, 0);
  const listParsed = JSON.parse(listJsonRun.stdout);
  assert.equal(listParsed.providers.length, 24);

  const providerEnvOnlyRun = spawnSync(
    process.execPath,
    [CLI_PATH, "--provider", "twitter,fb", "--env-only", "--no-system-proxy", "--no-config", "--json"],
    { encoding: "utf8" }
  );
  assert.equal(providerEnvOnlyRun.status, 0);

  const badProviderRun = spawnSync(
    process.execPath,
    [CLI_PATH, "--provider", "unknown-ai", "--env-only"],
    { encoding: "utf8" }
  );
  assert.equal(badProviderRun.status, 2);
  assert.equal(badProviderRun.stderr.includes("Unknown provider"), true);
});
