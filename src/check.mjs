import { createRequire } from "node:module";
import { auditCliConfigs } from "./configs.mjs";
import { auditProxyEnv } from "./env.mjs";
import { detectShell, generateFixCommands } from "./fix.mjs";
import { scanLocalProxyPorts } from "./local-ports.mjs";
import { probeEndpoint, resolveAutoProxy, shouldBypassProxy } from "./probe.mjs";
import { DEFAULT_TARGETS, EXTENDED_TARGETS, resolveProviderTargets } from "./providers.mjs";
import { computeHealthGrade, redactResultForShare } from "./report.mjs";
import { detectSystemProxy } from "./system-proxy.mjs";

const require = createRequire(import.meta.url);
const PKG_VERSION = require("../package.json").version;

function normalizeInput(input) {
  if (typeof input === "string" || Array.isArray(input)) {
    const tokens = Array.isArray(input) ? input : [input];
    const providers = [];
    const urls = [];
    for (const item of tokens) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (/^https?:\/\//i.test(trimmed)) urls.push(trimmed);
      else providers.push(trimmed);
    }
    return { providers, urls };
  }
  return input && typeof input === "object" ? input : {};
}

function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function buildUrlTarget(url) {
  try {
    return { name: new URL(url).hostname, url };
  } catch {
    return { name: url, url };
  }
}

/**
 * One-call diagnostic entrypoint.
 *
 * Accepts zero args, a provider/URL shorthand string (e.g. "cursor,copilot", "all",
 * or "https://example.com"), an array of shorthands, or an options object.
 */
export async function check(input = {}) {
  const opts = normalizeInput(input);
  const env = opts.env ?? process.env;
  const platform = opts.platform ?? process.platform;
  const envOnly = Boolean(opts.envOnly);
  const directOnly = Boolean(opts.directOnly);
  const all = Boolean(opts.all);
  const streamCheck = Boolean(opts.streamCheck);
  const share = Boolean(opts.share);
  const proxy = opts.proxy ?? null;
  const timeoutMs = opts.timeout ?? opts.timeoutMs ?? 8000;
  const checkSystemProxy = opts.systemProxy !== false;
  const checkPortScan = opts.portScan !== false;
  const checkConfig = opts.config !== false;

  const providerSpecs = [...toArray(opts.providers), ...toArray(opts.provider)];
  const rawUrls = [...toArray(opts.urls), ...toArray(opts.url)];

  const selectedProviders =
    providerSpecs.length > 0 ? resolveProviderTargets(providerSpecs) : [];

  const envAudit = auditProxyEnv(env);
  const [systemProxy, localProxies] = await Promise.all([
    checkSystemProxy ? detectSystemProxy() : Promise.resolve(null),
    checkPortScan ? scanLocalProxyPorts() : Promise.resolve([])
  ]);

  const configAudit = checkConfig
    ? auditCliConfigs({
        ...(opts.homeDir !== undefined ? { homeDir: opts.homeDir } : {}),
        ...(opts.appDataDir !== undefined ? { appDataDir: opts.appDataDir } : {}),
        platform,
        env,
        systemProxy
      })
    : null;

  const shell = detectShell(env, platform);
  const fixCommands = generateFixCommands({
    envAudit,
    configAudit,
    systemProxy,
    localProxies,
    shell,
    env
  });

  let probes = [];
  if (!envOnly) {
    const customUrlTargets = rawUrls.map(buildUrlTarget);
    let targets;
    if (selectedProviders.length > 0) {
      targets = [...selectedProviders, ...customUrlTargets];
    } else if (customUrlTargets.length > 0) {
      targets = customUrlTargets;
    } else if (all) {
      targets = EXTENDED_TARGETS;
    } else {
      targets = DEFAULT_TARGETS;
    }

    if (proxy) {
      probes = await Promise.all(
        targets.map((target) =>
          probeEndpoint({
            name: target.name,
            url: target.url,
            proxy,
            mode: "proxy",
            timeoutMs,
            streamCheck
          })
        )
      );
    } else {
      const autoProxy = directOnly
        ? { proxyUrl: null, source: "none" }
        : resolveAutoProxy(env, systemProxy);
      const tasks = [];

      for (const target of targets) {
        tasks.push(
          probeEndpoint({
            name: target.name,
            url: target.url,
            proxy: null,
            mode: "direct",
            timeoutMs,
            streamCheck
          })
        );
      }

      if (autoProxy.proxyUrl) {
        for (const target of targets) {
          if (autoProxy.source === "env" && shouldBypassProxy(target.url, env)) {
            continue;
          }
          tasks.push(
            probeEndpoint({
              name: target.name,
              url: target.url,
              proxy: autoProxy.proxyUrl,
              mode: autoProxy.source,
              timeoutMs,
              streamCheck
            })
          );
        }
      }

      probes = await Promise.all(tasks);
    }
  }

  const issues = [...envAudit.issues, ...(configAudit?.issues || [])];
  const hasErrors = issues.some((item) => item.severity === "error");

  let hasConnectivityFailure = false;
  if (probes.length > 0) {
    const byUrl = new Map();
    for (const p of probes) {
      if (!byUrl.has(p.url)) byUrl.set(p.url, []);
      byUrl.get(p.url).push(p);
    }
    for (const list of byUrl.values()) {
      if (!list.some((p) => p.reachable)) {
        hasConnectivityFailure = true;
        break;
      }
    }
  }

  const grade = computeHealthGrade({
    envAudit,
    configAudit,
    localProxies,
    probes,
    envOnly
  });

  const payload = {
    ok: !hasErrors && !hasConnectivityFailure,
    version: PKG_VERSION,
    envOnly,
    grade,
    issues,
    probes,
    fixCommands,
    systemProxy,
    localProxies,
    envAudit,
    configAudit
  };

  return share ? redactResultForShare(payload) : payload;
}

export default check;
