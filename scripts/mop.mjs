#!/usr/bin/env node
/** Launcher used by mop.cmd on Windows (mop / ./mop on macOS and Linux do the same in sh). */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const py = win ? join(root, ".venv", "Scripts", "python.exe") : join(root, ".venv", "bin", "python");
const [cmd = "help", ...args] = process.argv.slice(2);
const node = (file, a) => [process.execPath, [join(root, file), ...a]];
const table = {
  make: node("scripts/make.mjs", args),
  studio: node("node_modules/@remotion/cli/remotion-cli.js", ["studio", ...args]),
  timeline: node("scripts/timeline.mjs", args),
  categories: [py, [join(root, "scripts", "build_episode.py"), "--list-categories"]],
  mcp: [py, [join(root, "mcp_server.py"), ...args]],
  // --no-app / --app / --test work on every system
  update: win
    ? ["powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(root, "install.ps1"), "-Update",
        ...args.map((x) => ({ "--no-app": "-NoApp", "--app": "-App", "--test": "-Test" })[x] || x)]]
    : ["bash", [join(root, "install.sh"), "--update", ...args]],
};
if (cmd === "app") {
  let exe;
  try { exe = createRequire(join(root, "app", "package.json"))("electron"); } catch { console.error("App absente : relance l'installeur."); process.exit(1); }
  const extra = process.platform === "linux" ? ["--no-sandbox"] : [];
  spawn(exe, [join(root, "app"), ...extra, ...args], { cwd: root, detached: true, stdio: "ignore" }).unref();
  process.exit(0);
}
if (!table[cmd]) {
  console.log("Usage: mop make episodes/demo.json | mop make --random 8 --category bizarre | mop studio |");
  console.log("       mop categories | mop timeline <id> | mop mcp [--http --port 8765] | mop app |");
  console.log("       mop update [--no-app]");
  process.exit(cmd === "help" ? 0 : 1);
}
const [exe, a] = table[cmd];
if (exe === py && !existsSync(py)) {
  console.error("Environnement Python absent : lance d'abord l'installeur.");
  process.exit(1);
}
const env = { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };
const r = spawnSync(exe, a, { cwd: root, stdio: "inherit", env });
process.exit(r.status ?? 1);
