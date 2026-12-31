import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import checkDefault, {
  check,
  compareGrades,
  computeHealthGrade,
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
  formatSvgCard,
  formatWatchSummary,
  generateExportScript,
  generateFixCommands,
  generateHtmlReport,
  generatePdfReport,
  handleMcpMessage,
  isFakeIp,
  matchesNoProxy,
  parseAiderConfigYml,
  parseCodexConfigToml,
  parseMacScutilProxy,
  parseWindowsRegProxy,
  probeEndpoint,
  raceLocalProxies,
  redactResultForShare,
  redactUrl,
  resolveProviderTargets,
  scanLocalProxyPorts,
  summarizeWatchStats,
  writeReportFile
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

test("auditCliConfigs inspects ~/.claude/settings.json, ~/.codex/config.toml, ~/.gemini/settings.json, and CA paths without reading secrets", () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ai-api-check-home-"));
  try {
    fs.mkdirSync(path.join(tmpHome, ".claude"), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, ".codex"), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, ".gemini"), { recursive: true });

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
      path.join(tmpHome, ".gemini", "settings.json"),
      JSON.stringify({
        proxy: "http://guser:gpass@127.0.0.1:7895",
        env: {
          GEMINI_API_KEY: "AIza-should-never-appear",
          HTTPS_PROXY: "http://127.0.0.1:7898",
          SSL_CERT_FILE: path.join(tmpHome, "missing-gemini-ca.pem")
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
    assert.equal(codes.has("GEMINI_SETTINGS_CONFLICT"), true);
    assert.equal(codes.has("CODEX_CONFIG_BASE_URL"), true);
    assert.equal(codes.has("CA_CERT_MISSING"), true);
    assert.equal(
      audit.issues.some((i) => i.code === "CA_CERT_MISSING" && i.variable === "SSL_CERT_FILE"),
      true
    );
    assert.equal(audit.gemini.found, true);
    assert.equal(audit.gemini.proxy, "http://***:***@127.0.0.1:7895");

    const serialized = JSON.stringify(audit);
    assert.equal(serialized.includes("sk-ant-should-never-appear"), false);
    assert.equal(serialized.includes("sk-codex-should-never-appear"), false);
    assert.equal(serialized.includes("AIza-should-never-appear"), false);
    assert.equal(serialized.includes("guser"), false);
    assert.equal(serialized.includes("gpass"), false);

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

test("DEFAULT_TARGETS and EXTENDED_TARGETS cover 5 flagship and 36 mainstream overseas AI providers", () => {
  assert.equal(DEFAULT_TARGETS.length, 5);
  assert.deepEqual(
    DEFAULT_TARGETS.map((p) => p.id),
    ["anthropic", "openai", "gemini", "xai", "meta"]
  );
  assert.equal(EXTENDED_TARGETS.length, 36);
  assert.equal(PROVIDERS.length, 36);

  const ids = new Set(PROVIDERS.map((p) => p.id));
  assert.equal(ids.size, 36);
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

  const grokMuse = resolveProviderTargets("grok,muse");
  assert.deepEqual(grokMuse.map((p) => p.id), ["xai", "meta"]);

  const added = resolveProviderTargets(
    "cursor,copilot,windsurf,gcp,cf,fal,flux,luma,sambanova,deepgram,voyage,ai21,claude-code,gemini-cli"
  );
  assert.deepEqual(added.map((p) => p.id), [
    "cursor",
    "copilot",
    "windsurf",
    "vertex",
    "cloudflare-ai",
    "fal",
    "bfl",
    "luma",
    "sambanova",
    "deepgram",
    "voyage",
    "ai21",
    "anthropic",
    "gemini"
  ]);

  const multimodal = resolveProviderTargets("multimodal");
  assert.deepEqual(
    multimodal.map((p) => p.id),
    ["replicate", "fal", "bfl", "elevenlabs", "deepgram", "stability", "runway", "luma"]
  );

  const foundation = resolveProviderTargets("foundation");
  assert.equal(foundation.length, 10);
  assert.equal(foundation.every((p) => p.category === "foundation"), true);

  assert.equal(resolveProviderTargets("all").length, 36);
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
    GOOGLE_GEMINI_BASE_URL: "https://gemini-proxy.example.com",
    AZURE_OPENAI_ENDPOINT: "https://my-resource.openai.azure.com",
    SAMBANOVA_BASE_URL: "https://sambanova-proxy.example.com/v1",
    FAL_BASE_URL: "https://fal-proxy.example.com/v1"
  });

  const infoVars = new Set(
    report.issues.filter((i) => i.code === "CUSTOM_BASE_URL_INFO").map((i) => i.variable)
  );
  assert.equal(infoVars.has("XAI_BASE_URL"), true);
  assert.equal(infoVars.has("META_AI_BASE_URL"), true);
  assert.equal(infoVars.has("HF_ENDPOINT"), true);
  assert.equal(infoVars.has("GOOGLE_GEMINI_BASE_URL"), true);
  assert.equal(infoVars.has("AZURE_OPENAI_ENDPOINT"), true);
  assert.equal(infoVars.has("SAMBANOVA_BASE_URL"), true);
  assert.equal(infoVars.has("FAL_BASE_URL"), true);
});

test("formatProviderList and CLI provider flags work accurately", () => {
  const listText = formatProviderList({ version: "0.5.0", providers: PROVIDERS, color: false });
  assert.equal(listText.includes("Supported AI Providers (36)"), true);
  assert.equal(listText.includes("xAI (Grok)"), true);
  assert.equal(listText.includes("Meta AI (Muse)"), true);
  assert.equal(listText.includes("Cursor"), true);
  assert.equal(listText.includes("GitHub Copilot"), true);
  assert.equal(listText.includes("twitter"), true);
  assert.equal(listText.includes("fb"), true);

  const versionRun = spawnSync(process.execPath, [CLI_PATH, "--version"], { encoding: "utf8" });
  assert.equal(versionRun.status, 0);
  assert.equal(versionRun.stdout.trim(), "0.5.0");

  const listRun = spawnSync(process.execPath, [CLI_PATH, "--list-providers"], { encoding: "utf8" });
  assert.equal(listRun.status, 0);
  assert.equal(listRun.stdout.includes("Supported AI Providers (36)"), true);

  const listJsonRun = spawnSync(process.execPath, [CLI_PATH, "--list-providers", "--json"], {
    encoding: "utf8"
  });
  assert.equal(listJsonRun.status, 0);
  const listParsed = JSON.parse(listJsonRun.stdout);
  assert.equal(listParsed.providers.length, 36);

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

test("check() high-level API supports zero-config, shorthand strings, default export, and CLI positional targets", async () => {
  assert.equal(checkDefault, check);

  const envOnlyRes = await check({
    envOnly: true,
    systemProxy: false,
    portScan: false,
    config: false,
    env: {
      HTTPS_PROXY: "https://alice:secret@127.0.0.1:7890"
    }
  });
  assert.equal(envOnlyRes.ok, true);
  assert.equal(envOnlyRes.version, "0.5.0");
  assert.equal(envOnlyRes.issues.some((i) => i.code === "HTTPS_PROXY_SCHEME"), true);
  assert.equal(envOnlyRes.fixCommands.length > 0, true);
  assert.equal(JSON.stringify(envOnlyRes).includes("secret"), false);

  const providerEnvRes = await check({
    providers: "cursor,copilot",
    envOnly: true,
    systemProxy: false,
    portScan: false,
    config: false,
    env: {}
  });
  assert.equal(providerEnvRes.ok, true);

  await assert.rejects(
    () => check("nonexistent-ai"),
    (err) => err.code === "UNKNOWN_PROVIDER"
  );

  const srv = http.createServer((req, res) => {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end('{"ok":true}');
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();

  try {
    const urlRes = await check({
      url: `http://127.0.0.1:${port}/v1/models`,
      systemProxy: false,
      portScan: false,
      config: false,
      env: {},
      timeout: 3000
    });
    assert.equal(urlRes.ok, true);
    assert.equal(urlRes.probes.length, 1);
    assert.equal(urlRes.probes[0].reachable, true);
    assert.equal(urlRes.probes[0].httpStatus, 401);

    const shorthandRes = await check(`http://127.0.0.1:${port}/v1/models`);
    assert.equal(shorthandRes.ok, true);
    assert.equal(shorthandRes.probes.some((p) => p.reachable && p.httpStatus === 401), true);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }

  const posRun = spawnSync(
    process.execPath,
    [CLI_PATH, "cursor,copilot", "--env-only", "--no-system-proxy", "--no-config", "--json"],
    { encoding: "utf8" }
  );
  assert.equal(posRun.status, 0);
  const posParsed = JSON.parse(posRun.stdout);
  assert.equal(posParsed.ok, true);

  const badPosRun = spawnSync(
    process.execPath,
    [CLI_PATH, "unknown-ai", "--env-only"],
    { encoding: "utf8" }
  );
  assert.equal(badPosRun.status, 2);
  assert.equal(badPosRun.stderr.includes("Unknown provider"), true);
});

test("handleMcpMessage serves initialize, ping, tools/list, tools/call, and rejects unknown methods", async () => {
  const initRes = await handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(initRes.result.serverInfo.name, "ai-api-check");
  assert.equal(initRes.result.serverInfo.version, "0.5.0");

  const notifRes = await handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(notifRes, null);

  const pingRes = await handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "ping" });
  assert.deepEqual(pingRes.result, {});

  const listRes = await handleMcpMessage({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  assert.equal(listRes.result.tools.length, 5);
  const names = new Set(listRes.result.tools.map((t) => t.name));
  assert.equal(names.has("diagnose_ai_connectivity"), true);
  assert.equal(names.has("audit_proxy_env"), true);
  assert.equal(names.has("list_ai_providers"), true);
  assert.equal(names.has("race_local_proxies"), true);
  assert.equal(names.has("generate_proxy_fixes"), true);
  for (const t of listRes.result.tools) {
    assert.equal(t.annotations?.readOnlyHint, true);
    assert.equal(t.annotations?.destructiveHint, false);
  }

  const callProviders = await handleMcpMessage({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "list_ai_providers", arguments: { category: "dev" } }
  });
  assert.equal(callProviders.result.isError, false);
  const parsedDev = JSON.parse(callProviders.result.content[0].text);
  assert.equal(parsedDev.count, 4);

  const callEnv = await handleMcpMessage({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "audit_proxy_env", arguments: {} }
  });
  assert.equal(callEnv.result.isError, false);
  const parsedEnv = JSON.parse(callEnv.result.content[0].text);
  assert.equal(parsedEnv.envOnly, true);

  const unknownMethod = await handleMcpMessage({ jsonrpc: "2.0", id: 6, method: "unknown/method" });
  assert.equal(unknownMethod.error.code, -32601);
});

test("raceLocalProxies and generateExportScript produce safe eval-ready commands without leaking secrets", async () => {
  const targetServer = http.createServer((req, res) => {
    res.writeHead(200);
    res.end("ok");
  });
  await new Promise((resolve) => targetServer.listen(0, "127.0.0.1", resolve));
  const targetAddr = targetServer.address();

  const proxyServer = http.createServer((req, res) => {
    const u = new URL(req.url);
    const up = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: req.method }, (r) => {
      res.writeHead(r.statusCode || 502, r.headers);
      r.pipe(res);
    });
    up.on("error", (err) => {
      res.writeHead(502);
      res.end(err.message);
    });
    req.pipe(up);
  });
  await new Promise((resolve) => proxyServer.listen(0, "127.0.0.1", resolve));
  const proxyAddr = proxyServer.address();

  try {
    const race = await raceLocalProxies({
      localProxies: [{ port: proxyAddr.port, label: "MockClash", suggestedUrl: `http://127.0.0.1:${proxyAddr.port}` }],
      testUrl: `http://127.0.0.1:${targetAddr.port}/ping`,
      timeoutMs: 2000
    });
    assert.equal(race.best?.reachable, true);
    assert.equal(race.best?.url, `http://127.0.0.1:${proxyAddr.port}`);

    const bashScript = generateExportScript({
      envAudit: auditProxyEnv({ ALL_PROXY: "socks5://127.0.0.1:1080" }),
      racedProxy: race.best,
      shell: "bash",
      env: { ALL_PROXY: "socks5://127.0.0.1:1080" }
    });
    assert.equal(bashScript.includes(`export HTTPS_PROXY="http://127.0.0.1:${proxyAddr.port}"`), true);
    assert.equal(bashScript.includes("unset ALL_PROXY"), true);

    const credScript = generateExportScript({
      envAudit: auditProxyEnv({ HTTPS_PROXY: "https://alice:topsecret@127.0.0.1:7897" }),
      shell: "powershell",
      env: { HTTPS_PROXY: "https://alice:topsecret@127.0.0.1:7897" }
    });
    assert.equal(credScript.includes("topsecret"), false);
    assert.equal(credScript.includes("***"), false);
    assert.equal(credScript.includes("# WARNING:"), true);
  } finally {
    await new Promise((resolve) => proxyServer.close(resolve));
    await new Promise((resolve) => targetServer.close(resolve));
  }
});

test("formatSvgCard, summarizeWatchStats, CLI --svg and --watch work end to end", async () => {
  const svg = formatSvgCard({
    version: "0.4.0",
    probes: [
      { name: "Anthropic <Main>", url: "https://api.anthropic.com", reachable: true, httpStatus: 405, totalMs: 120.5 },
      { name: "OpenAI", url: "https://api.openai.com", reachable: true, httpStatus: 401, totalMs: 180.2 }
    ],
    envAudit: auditProxyEnv({})
  });
  assert.equal(svg.includes("<svg "), true);
  assert.equal(svg.includes("A+"), true);
  assert.equal(svg.includes("&lt;Main&gt;"), true);
  assert.equal(svg.includes("npx @anbowork/ai-api-check"), true);

  const stats = summarizeWatchStats({
    "direct::https://a": [
      { name: "A", url: "https://a", mode: "direct", reachable: true, totalMs: 100 },
      { name: "A", url: "https://a", mode: "direct", reachable: false, totalMs: 5000 }
    ]
  });
  assert.equal(stats[0].lossPct, 50);
  assert.equal(stats[0].avgMs, 100);
  const summaryText = formatWatchSummary(stats, { color: false });
  assert.equal(summaryText.includes("50%"), true);

  const srv = http.createServer((req, res) => {
    res.writeHead(200);
    res.end("ok");
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-api-check-svg-"));
  const svgFile = path.join(tmpDir, "card.svg");

  try {
    const runAsync = (args) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, [CLI_PATH, ...args], { stdio: ["ignore", "pipe", "pipe"] });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => {
          stdout += d.toString("utf8");
        });
        child.stderr.on("data", (d) => {
          stderr += d.toString("utf8");
        });
        child.on("close", (status) => resolve({ status, stdout, stderr }));
      });

    const svgRun = await runAsync([
      `http://127.0.0.1:${port}/`,
      "--direct-only",
      "--no-system-proxy",
      "--no-port-scan",
      "--no-config",
      "--svg",
      svgFile
    ]);
    assert.equal(svgRun.status, 0);
    assert.equal(fs.existsSync(svgFile), true);
    assert.equal(fs.readFileSync(svgFile, "utf8").includes("<svg "), true);

    const watchRun = await runAsync([
      `http://127.0.0.1:${port}/`,
      "--direct-only",
      "--no-system-proxy",
      "--no-port-scan",
      "--no-config",
      "--watch",
      "0.05",
      "--count",
      "2",
      "--json"
    ]);
    assert.equal(watchRun.status, 0);
    const watchParsed = JSON.parse(watchRun.stdout);
    assert.equal(watchParsed.rounds, 2);
    assert.equal(watchParsed.stats[0].sent, 2);
    assert.equal(watchParsed.stats[0].lossPct, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await new Promise((resolve) => srv.close(resolve));
  }
});

test("keeps server.json aligned with package.json and Official MCP Registry constraints", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const server = JSON.parse(fs.readFileSync(new URL("../server.json", import.meta.url), "utf8"));
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.version, pkg.version);
  assert.equal(server.packages[0].identifier, pkg.name);
  assert.equal(server.packages[0].version, pkg.version);
  assert.equal(server.packages[0].transport.type, "stdio");
  assert.equal(server.description.length <= 100, true);
});

test("v0.5.0 audits Cursor, Windsurf, Aider, and Continue configs without leaking API keys", () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ai-api-check-v05-home-"));
  const tmpApp = fs.mkdtempSync(path.join(os.tmpdir(), "ai-api-check-v05-app-"));
  try {
    fs.mkdirSync(path.join(tmpApp, "Cursor", "User"), { recursive: true });
    fs.mkdirSync(path.join(tmpApp, "Windsurf", "User"), { recursive: true });
    fs.mkdirSync(path.join(tmpHome, ".continue"), { recursive: true });

    fs.writeFileSync(
      path.join(tmpApp, "Cursor", "User", "settings.json"),
      '{\n  // JSONC comment\n  "http.proxy": "http://cuser:cpass@127.0.0.1:7891",\n  "cursor.general.disableHttp2": false,\n}'
    );
    fs.writeFileSync(
      path.join(tmpApp, "Windsurf", "User", "settings.json"),
      JSON.stringify({ "http.proxy": "http://127.0.0.1:7892", "http.proxyStrictSSL": true })
    );
    fs.writeFileSync(
      path.join(tmpHome, ".aider.conf.yml"),
      [
        "openai-api-key: sk-aider-secret-never-leak",
        "openai-api-base: https://relay.example.com/v1",
        "verify-ssl: false"
      ].join("\n")
    );
    fs.writeFileSync(
      path.join(tmpHome, ".continue", "config.json"),
      JSON.stringify({
        models: [{ apiKey: "sk-continue-never-leak" }],
        requestOptions: {
          proxy: "http://127.0.0.1:7893",
          caBundlePath: path.join(tmpHome, "missing-continue-ca.pem")
        }
      })
    );

    const parsedAider = parseAiderConfigYml(fs.readFileSync(path.join(tmpHome, ".aider.conf.yml"), "utf8"));
    assert.equal(parsedAider.verifySsl, false);
    assert.equal(parsedAider.openaiApiBase, "https://relay.example.com/v1");

    const audit = auditCliConfigs({
      homeDir: tmpHome,
      appDataDir: tmpApp,
      env: { HTTPS_PROXY: "http://127.0.0.1:7897" }
    });
    const codes = new Set(audit.issues.map((i) => i.code));
    assert.equal(codes.has("CURSOR_PROXY_CONFLICT"), true);
    assert.equal(codes.has("CURSOR_HTTP2_PROXY_HINT"), true);
    assert.equal(codes.has("WINDSURF_PROXY_CONFLICT"), true);
    assert.equal(codes.has("AIDER_SSL_DISABLED"), true);
    assert.equal(codes.has("AIDER_CUSTOM_BASE_URL"), true);
    assert.equal(codes.has("CONTINUE_PROXY_CONFLICT"), true);
    assert.equal(codes.has("CA_CERT_MISSING"), true);
    assert.equal(audit.cursor.proxy, "http://***:***@127.0.0.1:7891");

    const serialized = JSON.stringify(audit);
    assert.equal(serialized.includes("cuser"), false);
    assert.equal(serialized.includes("cpass"), false);
    assert.equal(serialized.includes("sk-aider-secret-never-leak"), false);
    assert.equal(serialized.includes("sk-continue-never-leak"), false);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
    fs.rmSync(tmpApp, { recursive: true, force: true });
  }
});

test("v0.5.0 probeEndpoint extracts Cloudflare Edge POP and buffering flags", async () => {
  const srv = http.createServer((req, res) => {
    res.writeHead(401, {
      "Content-Type": "application/json",
      Server: "cloudflare",
      "CF-Ray": "8f1234567890abcd-SJC",
      "X-Accel-Buffering": "yes"
    });
    res.end('{"error":"auth"}');
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const { port } = srv.address();
  try {
    const res = await probeEndpoint({
      name: "EdgeMock",
      url: `http://127.0.0.1:${port}/v1/models`,
      timeoutMs: 3000
    });
    assert.equal(res.reachable, true);
    assert.equal(res.httpStatus, 401);
    assert.equal(res.serverHeader, "cloudflare");
    assert.equal(res.cfPop, "SJC");
    assert.equal(res.proxyBuffered, true);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test("v0.5.0 computeHealthGrade, redactResultForShare, vector PDF pagination, HTML report, and CLI gates work", async () => {
  assert.equal(compareGrades("S", "A"), true);
  assert.equal(compareGrades("B", "A"), false);

  const syntheticProbes = Array.from({ length: 36 }, (_, idx) => ({
    name: `AI Provider ${idx + 1}`,
    url: `https://api${idx + 1}.example.com`,
    mode: "direct",
    reachable: true,
    httpStatus: 401,
    dnsMs: 12.5,
    tcpMs: 22.1,
    tlsMs: 41.0,
    ttfbMs: 55.4,
    totalMs: 131.0,
    resolvedIp: "203.0.113.42",
    cfPop: "SJC",
    h2Supported: true
  }));

  const envAudit = auditProxyEnv({ HTTPS_PROXY: "http://203.0.113.10:7897" });
  const grade = computeHealthGrade({ envAudit, probes: syntheticProbes });
  assert.equal(grade.grade, "S");
  assert.equal(grade.signals.length, 6);

  const shared = redactResultForShare({
    ok: true,
    version: "0.5.0",
    envAudit,
    configAudit: {
      claude: { found: true, path: "C:\\Users\\alice\\.claude\\settings.json", env: {} },
      issues: []
    },
    probes: syntheticProbes,
    grade,
    fixCommands: []
  });
  assert.equal(shared.shared, true);
  const sharedStr = JSON.stringify(shared);
  assert.equal(sharedStr.includes("203.0.113.42"), false);
  assert.equal(sharedStr.includes("203.0.*.*"), true);
  assert.equal(sharedStr.includes("alice"), false);

  const pdfBuf = generatePdfReport(shared, { share: true });
  const pdfText = pdfBuf.toString("latin1");
  assert.equal(pdfText.startsWith("%PDF-1.4"), true);
  assert.equal(pdfText.includes("%%EOF"), true);
  assert.equal(pdfText.includes("/Count 2"), true);
  assert.equal(pdfText.includes("CONTINUED"), true);

  const html = generateHtmlReport(shared, { share: true });
  assert.equal(html.includes("<!doctype html>"), true);
  assert.equal(html.includes("AI-API-CHECK DIAGNOSTIC REPORT"), true);
  assert.equal(html.includes("203.0.113.42"), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-api-check-v05-rep-"));
  const pdfFile = path.join(tmpDir, "out.pdf");
  const htmlFile = path.join(tmpDir, "out.html");
  try {
    const writtenPdf = await writeReportFile(pdfFile, shared);
    assert.equal(writtenPdf.format, "pdf");
    assert.equal(fs.existsSync(pdfFile), true);
    const writtenHtml = await writeReportFile(htmlFile, shared);
    assert.equal(writtenHtml.format, "html");
    assert.equal(fs.existsSync(htmlFile), true);

    const cliPdf = spawnSync(
      process.execPath,
      [CLI_PATH, "--env-only", "--no-system-proxy", "--no-config", "--share", "--pdf", pdfFile],
      { env: { PATH: process.env.PATH || "" }, encoding: "utf8" }
    );
    assert.equal(cliPdf.status, 0);
    assert.equal(fs.readFileSync(pdfFile).subarray(0, 8).toString("latin1"), "%PDF-1.4");

    const cliGateFail = spawnSync(
      process.execPath,
      [CLI_PATH, "--env-only", "--no-system-proxy", "--no-config", "--min-grade", "S"],
      {
        env: {
          PATH: process.env.PATH || "",
          HTTPS_PROXY: "https://127.0.0.1:7890",
          ALL_PROXY: "socks5://127.0.0.1:1080"
        },
        encoding: "utf8"
      }
    );
    assert.equal(cliGateFail.status, 3);
    assert.equal(cliGateFail.stderr.includes("Gate failed"), true);

    const cliMcp = spawnSync(
      process.execPath,
      [CLI_PATH, "mcp"],
      { input: '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n', encoding: "utf8" }
    );
    assert.equal(cliMcp.status, 0);
    const mcpReply = JSON.parse(cliMcp.stdout.trim());
    assert.equal(mcpReply.result.serverInfo.version, "0.5.0");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
