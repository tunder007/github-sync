// Shared helpers (standalone so the skill is portable). Deterministic: no random, no clock in
// any value that ends up in a plan or rendered artifact.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const posix = (p) => p.split(path.sep).join("/");
export const readText = (abs) => { try { return fs.readFileSync(abs, "utf8"); } catch { return null; } };

// Run a read-only command, capturing stdout. Returns { ok, code, stdout, stderr }.
// Pure-ish: it shells out but never mutates. Used only by the CLI preflight, never by lib/run.mjs
// pure functions — so the testable core stays free of side effects.
export function tryExec(cmd, args, opts = {}) {
  try {
    const stdout = execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
    return { ok: true, code: 0, stdout: stdout.trim(), stderr: "" };
  } catch (e) {
    return {
      ok: false,
      code: typeof e.status === "number" ? e.status : 127,
      stdout: (e.stdout || "").toString().trim(),
      stderr: (e.stderr || e.message || "").toString().trim(),
    };
  }
}

export { fs, path };
