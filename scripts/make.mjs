#!/usr/bin/env node
/**
 * One command: assets (voice, photos, sfx) -> Remotion render -> out/<id>.mp4
 *
 *   npm run make -- episodes/demo.json
 *   npm run make -- --random 8 --title "Spécial street food"
 *   npm run make -- episodes/demo.json --cutout --force
 *   npm run make -- episodes/demo.json --no-render     (assets only, then `npm run studio`)
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const noRender = args.includes("--no-render");
const pyArgs = args.filter((a) => a !== "--no-render");

const win = process.platform === "win32";
const venvPy = win ? join(root, ".venv", "Scripts", "python.exe") : join(root, ".venv", "bin", "python");
const python = existsSync(venvPy) ? venvPy : win ? "python" : "python3";
const env = { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" };

const build = spawnSync(python, [join(root, "scripts", "build_episode.py"), ...pyArgs], {
  cwd: root,
  encoding: "utf8",
  env,
  stdio: ["inherit", "pipe", "inherit"],
});
process.stdout.write(build.stdout ?? "");
if (build.status !== 0) process.exit(build.status ?? 1);

const propsPath = (build.stdout.match(/^PROPS=(.+)$/m) || [])[1];
if (!propsPath) throw new Error("build_episode.py n'a pas renvoyé de props");
const episodeId = basename(dirname(propsPath));

if (noRender) {
  console.log(`\nAssets prêts. Aperçu : npm run studio  (props: {"episodeId":"${episodeId}"})`);
  process.exit(0);
}

mkdirSync(join(root, "out"), { recursive: true });
const out = join("out", `${episodeId}.mp4`);
// Remotion CLI through node itself (no npx / shell): identical on Windows, macOS and Linux
const cli = join(root, "node_modules", "@remotion", "cli", "remotion-cli.js");
const render = spawnSync(
  process.execPath,
  [cli, "render", "src/index.ts", "EatOrPass", out, `--props=${JSON.stringify({ episodeId })}`],
  { cwd: root, stdio: "inherit" },
);
if (render.status !== 0) process.exit(render.status ?? 1);
console.log(`\n🎬 Vidéo prête : ${out}`);
