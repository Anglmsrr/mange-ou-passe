#!/usr/bin/env node
/**
 * Adds "Mange ou Passe Studio" to the system's app launcher. Called by the installers.
 *   node app/setup.cjs            create or refresh the shortcut
 *   node app/setup.cjs --remove   take it away
 *   node app/setup.cjs --force    rebuild it even when nothing changed
 * macOS:   ~/Applications/Mange ou Passe Studio.app (a renamed copy of Electron.app that opens this folder)
 * Linux:   ~/.local/share/applications/mange-ou-passe-studio.desktop
 * Windows: Start menu and Desktop shortcuts
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const NAME = "Mange ou Passe Studio";
const APP = __dirname;
const ICONS = path.join(APP, "icons");
const remove = process.argv.includes("--remove");

function electronPath() {
  try { return require(path.join(APP, "node_modules", "electron")); } catch { return null; }
}
function readVersion(bundle) {
  try { return /<key>CFBundleVersion<\/key>\s*<string>([^<]+)/.exec(fs.readFileSync(path.join(bundle, "Contents", "Info.plist"), "utf8"))[1]; } catch { return "?"; }
}
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { stdio: "pipe", encoding: "utf8", ...opts });

function mac() {
  const dest = path.join(os.homedir(), "Applications", `${NAME}.app`);
  const exe = electronPath();
  const src = exe && path.resolve(exe, "..", "..", ".."); // .../Electron.app/Contents/MacOS/Electron -> .../Electron.app
  // same Electron, same folder, same icon: keep the copy (it may be running, during an update from the app)
  const mark = path.join(dest, "Contents", "Resources", "app", "mop-stamp.json");
  const want = !remove && exe && fs.existsSync(exe) && JSON.stringify({
    electron: readVersion(src), app: APP, icon: fs.statSync(path.join(ICONS, "icon.icns")).size,
  });
  if (want && !process.argv.includes("--force") && fs.existsSync(mark) && fs.readFileSync(mark, "utf8") === want) return dest;
  fs.rmSync(dest, { recursive: true, force: true });
  if (remove) return dest;
  if (!exe || !fs.existsSync(exe)) throw new Error("Electron absent : lance npm install dans app/");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  // -c clones on APFS: no extra disk space
  if (run("cp", ["-Rc", src, dest]).status !== 0 && run("cp", ["-R", src, dest]).status !== 0) throw new Error("copie de Electron.app impossible");
  const res = path.join(dest, "Contents", "Resources");
  const plist = path.join(dest, "Contents", "Info.plist");
  const pb = (cmd) => run("/usr/libexec/PlistBuddy", ["-c", cmd, plist]);
  for (const [k, v] of [["CFBundleName", NAME], ["CFBundleDisplayName", NAME], ["CFBundleIdentifier", "app.mangeoupasse.studio"], ["CFBundleIconFile", "studio.icns"]]) {
    if (pb(`Set :${k} ${v}`).status !== 0) pb(`Add :${k} string ${v}`);
  }
  fs.copyFileSync(path.join(ICONS, "icon.icns"), path.join(res, "studio.icns"));
  // Electron loads Resources/app before its default app: point it at this folder
  const stub = path.join(res, "app");
  fs.rmSync(path.join(res, "default_app.asar"), { force: true });
  fs.mkdirSync(stub, { recursive: true });
  fs.writeFileSync(path.join(stub, "package.json"), JSON.stringify({ name: "mange-ou-passe-studio", productName: NAME, main: "index.js" }, null, 2));
  fs.writeFileSync(path.join(stub, "index.js"), `require(${JSON.stringify(path.join(APP, "main.cjs"))});\n`);
  fs.writeFileSync(mark, want);
  // the copy changed, so sign it again (ad hoc) or macOS refuses to open it
  run("xattr", ["-cr", dest]);
  const sig = run("codesign", ["--force", "--deep", "--sign", "-", dest]);
  if (sig.status !== 0) console.warn("  (signature ad hoc impossible : " + (sig.stderr || "").trim().split("\n").pop() + ")");
  run("touch", [dest]);
  return dest;
}

function linux() {
  const dir = path.join(os.homedir(), ".local", "share", "applications");
  const dest = path.join(dir, "mange-ou-passe-studio.desktop");
  fs.rmSync(dest, { force: true });
  if (remove) return dest;
  const exe = electronPath();
  if (!exe) throw new Error("Electron absent : lance npm install dans app/");
  fs.mkdirSync(dir, { recursive: true });
  const q = (s) => `"${s.replace(/(["`$\\])/g, "\\$1")}"`;
  fs.writeFileSync(dest, [
    "[Desktop Entry]", "Type=Application", `Name=${NAME}`, "Comment=Créer des vidéos Mange ou Passe",
    `Exec=${q(exe)} ${q(APP)} --no-sandbox`, `Icon=${path.join(ICONS, "icon.png")}`,
    "Terminal=false", "Categories=AudioVideo;Video;", "StartupWMClass=Mange ou Passe Studio", "",
  ].join("\n"));
  fs.chmodSync(dest, 0o755);
  run("update-desktop-database", [dir]);
  return dest;
}

function windows() {
  const exe = electronPath();
  if (!exe && !remove) throw new Error("Electron absent : lance npm install dans app\\");
  // paths go through the environment so no quoting can break the script
  const ps = `
$ErrorActionPreference = 'Stop'
$s = New-Object -ComObject WScript.Shell
$places = @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))
foreach ($p in $places) {
  $f = Join-Path $p ($env:MOP_NAME + '.lnk')
  if (Test-Path $f) { Remove-Item $f -Force }
  if ($env:MOP_REMOVE -eq '1') { continue }
  $l = $s.CreateShortcut($f)
  $l.TargetPath = $env:MOP_EXE
  $l.Arguments = '"' + $env:MOP_APP + '"'
  $l.WorkingDirectory = $env:MOP_APP
  $l.IconLocation = $env:MOP_ICON
  $l.Description = 'Créer des vidéos Mange ou Passe'
  $l.Save()
}
Write-Output ([Environment]::GetFolderPath('Programs'))`;
  const r = run("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], {
    env: { ...process.env, MOP_NAME: NAME, MOP_EXE: exe || "", MOP_APP: APP, MOP_ICON: path.join(ICONS, "icon.ico"), MOP_REMOVE: remove ? "1" : "0" },
  });
  if (r.status !== 0) throw new Error((r.stderr || "PowerShell a échoué").trim());
  return path.join(r.stdout.trim(), `${NAME}.lnk`);
}

try {
  const where = process.platform === "darwin" ? mac() : process.platform === "win32" ? windows() : linux();
  console.log(remove ? `  raccourci retiré : ${where}` : `  ${NAME} : ${where}`);
} catch (e) {
  console.error(`  raccourci non créé : ${e.message}`);
  process.exit(1);
}
