import { spawnSync } from "node:child_process";

/**
 * Copy text to the OS clipboard using native commands (zero dependencies).
 */
export function copyToClipboard(text, { platform = process.platform } = {}) {
  const candidates =
    platform === "darwin"
      ? [{ cmd: "pbcopy", args: [] }]
      : platform === "win32"
        ? [{ cmd: "clip", args: [] }]
        : [
            { cmd: "wl-copy", args: [] },
            { cmd: "xclip", args: ["-selection", "clipboard"] },
            { cmd: "xsel", args: ["--clipboard", "--input"] }
          ];

  for (const { cmd, args } of candidates) {
    try {
      const res = spawnSync(cmd, args, { input: String(text ?? ""), encoding: "utf8" });
      if (!res.error && res.status === 0) {
        return { ok: true, tool: cmd };
      }
    } catch {
      // Try next candidate
    }
  }

  return {
    ok: false,
    tool: null,
    error: "No clipboard utility found (pbcopy / clip / wl-copy / xclip / xsel)."
  };
}
