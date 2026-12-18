import net from "node:net";

export const KNOWN_LOCAL_PROXY_PORTS = [
  { port: 7890, label: "Clash / Mihomo", scheme: "http" },
  { port: 7897, label: "Clash Verge", scheme: "http" },
  { port: 10808, label: "v2rayN (SOCKS5)", scheme: "socks5" },
  { port: 10809, label: "v2rayN (HTTP)", scheme: "http" },
  { port: 1080, label: "Local SOCKS5", scheme: "socks5" },
  { port: 8080, label: "Local HTTP Proxy", scheme: "http" },
  { port: 20171, label: "v2rayA", scheme: "http" },
  { port: 6152, label: "Surge (HTTP)", scheme: "http" },
  { port: 12334, label: "Hiddify", scheme: "http" }
];

function probeLocalPort(host, entry, timeoutMs) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port: entry.port });
    let settled = false;

    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (!open) {
        resolve(null);
        return;
      }
      const scheme = entry.scheme || (entry.port === 10808 || entry.port === 1080 ? "socks5" : "http");
      resolve({
        port: entry.port,
        label: entry.label || "Local Proxy",
        suggestedUrl: `${scheme}://${host}:${entry.port}`
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

/**
 * Concurrently probe common local proxy client ports on loopback without failing on closed ports.
 */
export async function scanLocalProxyPorts({
  host = "127.0.0.1",
  ports = KNOWN_LOCAL_PROXY_PORTS,
  timeoutMs = 180
} = {}) {
  const list = Array.isArray(ports) ? ports : KNOWN_LOCAL_PROXY_PORTS;
  const results = await Promise.all(list.map((entry) => probeLocalPort(host, entry, timeoutMs)));
  return results.filter(Boolean);
}
