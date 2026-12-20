/**
 * Updates from GitHub: polls the repository's main branch, lists what changed, and runs the installer in update mode.
 * macOS / Linux: install.sh --update runs inside the app, its output shown live, then the app restarts.
 * Windows: the app's files are in use while it runs, so the app closes, install.ps1 -Update runs in its own window,
 * then reopens the app.
 * Settings (userData/update.json): mode "auto" (install by itself), "notify" (ask first) or "off"; every = hours.
 */
"use strict";
const { app, net, Notification, BrowserWindow } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");

const REPO = "Anglmsrr/mange-ou-passe";
const API = `https://api.github.com/repos/${REPO}`;
const HOUR = 3600e3;
const WIN = process.platform === "win32";
const EVERY = [1, 6, 24, 168];

module.exports = function updater({ root, send, busy, beforeUpdate }) {
  const file = path.join(app.getPath("userData"), "update.json");
  let cfg = { mode: "notify", every: 6, lastCheck: 0, notified: "" };
  try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch {}
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
  };

  // state: idle | checking | uptodate | available | updating | done | failed | error (check failed)
  const st = { state: "idle", local: null, kind: "none", remote: null, commits: [], ahead: 0, files: [], error: null, log: [] };
  const pub = () => ({ ...st, log: st.log.slice(-300), mode: cfg.mode, every: cfg.every, checkedAt: cfg.lastCheck, platform: process.platform });
  const emit = () => send("update:status", pub());

  // ---------------------------------------------------------------- versions
  function localVersion() {
    const git = path.join(root, ".git");
    try {
      const head = fs.readFileSync(path.join(git, "HEAD"), "utf8").trim();
      if (!head.startsWith("ref: ")) return { sha: head, kind: "git" };
      const ref = head.slice(5);
      try { return { sha: fs.readFileSync(path.join(git, ref), "utf8").trim(), kind: "git" }; } catch {}
      const line = fs.readFileSync(path.join(git, "packed-refs"), "utf8").split("\n").find((l) => l.endsWith(" " + ref));
      if (line) return { sha: line.split(" ")[0], kind: "git" };
    } catch {}
    try { return { sha: fs.readFileSync(path.join(root, ".mop-version"), "utf8").trim() || null, kind: "archive" }; } catch {}
    return { sha: null, kind: "none" };
  }
  Object.assign(st, (({ sha, kind }) => ({ local: sha, kind }))(localVersion()));

  async function gh(url) {
    const r = await net.fetch(url, { headers: { Accept: "application/vnd.github+json", "User-Agent": "mange-ou-passe-studio" } });
    if (r.status === 404 || r.status === 422) return null;
    if (r.status === 403 || r.status === 429) throw new Error("limite de requêtes GitHub atteinte : réessaie dans une heure");
    if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
    return r.json();
  }
  const commit = (c) => ({ sha: c.sha, message: c.commit.message.split("\n")[0], date: c.commit.committer.date });

  async function check() {
    if (st.state === "checking" || st.state === "updating") return pub();
    const before = st.state;
    st.state = "checking"; st.error = null; emit();
    try {
      const loc = localVersion();
      st.local = loc.sha; st.kind = loc.kind;
      const head = await gh(`${API}/commits/main`);
      if (!head) throw new Error("dépôt introuvable");
      st.remote = commit(head);
      st.commits = []; st.files = []; st.ahead = 0;
      if (loc.sha === head.sha) st.state = before === "done" ? "done" : "uptodate";
      else {
        // compare tells whether GitHub is ahead (update) or behind (local changes not pushed yet)
        const cmp = loc.sha ? await gh(`${API}/compare/${loc.sha}...${head.sha}`) : null;
        if (cmp && (cmp.status === "behind" || cmp.status === "identical")) st.state = "uptodate";
        else {
          st.state = "available";
          st.commits = cmp ? cmp.commits.map(commit).reverse().slice(0, 30) : [st.remote];
          st.ahead = cmp ? cmp.ahead_by : 1;
          st.files = cmp ? (cmp.files || []).map((f) => f.filename) : [];
        }
      }
      cfg.lastCheck = Date.now(); save();
    } catch (e) {
      st.state = "error"; st.error = e.message || String(e);
    }
    emit();
    if (st.state === "available") available();
    return pub();
  }

  function available() {
    const sha = st.remote.sha;
    if (cfg.mode === "auto" && !WIN && !busy()) { run(); return; }
    if (cfg.notified === sha || !Notification.isSupported()) return;
    cfg.notified = sha; save();
    const n = new Notification({
      title: "Mise à jour disponible",
      body: cfg.mode === "auto" ? "Elle sera installée à la fermeture de l'app." : `${st.commits[0] ? st.commits[0].message : ""} — ouvre l'app pour l'installer.`,
    });
    n.on("click", () => {
      const w = BrowserWindow.getAllWindows()[0];
      if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
      send("update:open", {});
    });
    n.show();
  }

  // ---------------------------------------------------------------- install
  // apps opened from the Dock or a menu get a minimal PATH: ask the login shell for the user's own
  let userPath = null;
  function shellPath() {
    if (userPath) return userPath;
    const parts = [path.join(root, ".tools", "node", "bin")];
    try {
      parts.push(execFileSync(process.env.SHELL || "/bin/zsh", ["-lc", 'printf "%s" "$PATH"'], { timeout: 5000, encoding: "utf8" }).trim());
    } catch {}
    parts.push("/opt/homebrew/bin", "/usr/local/bin", path.join(os.homedir(), ".volta", "bin"), process.env.PATH || "", "/usr/bin:/bin:/usr/sbin:/sbin");
    return (userPath = parts.filter(Boolean).join(":"));
  }

  function windowsScript(relaunch) {
    const f = path.join(app.getPath("userData"), relaunch ? "update-now.cmd" : "update-on-quit.cmd");
    fs.writeFileSync(f, [
      "@echo off", "title Mange ou Passe - mise a jour", "timeout /t 3 /nobreak >nul",
      `powershell -NoProfile -ExecutionPolicy Bypass -File "${path.join(root, "install.ps1")}" -Update -App${relaunch ? " -Relaunch" : ""}`,
      relaunch ? "if errorlevel 1 pause" : "", "",
    ].join("\r\n"));
    return f;
  }

  function run() {
    if (busy()) throw new Error("un rendu est en cours : attends qu'il soit fini");
    if (st.state === "updating") return pub();
    beforeUpdate();
    if (WIN) {
      spawn("cmd.exe", ["/c", "start", "", windowsScript(true)], { cwd: root, detached: true, stdio: "ignore" }).unref();
      setTimeout(() => app.quit(), 400);
      st.state = "updating"; st.log = ["La mise à jour continue dans une fenêtre à part, puis l'app se rouvre."]; emit();
      return pub();
    }
    const from = localVersion().sha;
    st.state = "updating"; st.error = null; st.log = []; emit();
    const child = spawn("bash", [path.join(root, "install.sh"), "--update", "--app"], {
      cwd: root, env: { ...process.env, PATH: shellPath(), TERM: "dumb", NO_COLOR: "1" },
    });
    let rest = "";
    const onData = (d) => {
      const lines = (rest + d.toString()).replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/);
      rest = lines.pop();
      for (const l of lines) if (l.trim()) { st.log.push(l); send("update:log", l); }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("close", (code) => {
      if (rest.trim()) st.log.push(rest);
      const loc = localVersion();
      st.local = loc.sha; st.kind = loc.kind;
      if (code === 0 && loc.sha === from) {
        st.state = "uptodate"; st.commits = []; st.files = [];  // nothing new was fetched: no restart needed
      } else if (code === 0) {
        st.state = "done"; st.commits = []; st.files = [];
        if (Notification.isSupported()) new Notification({ title: "Mise à jour installée", body: "Redémarre l'app pour l'utiliser." }).show();
      } else {
        st.state = "failed";
        st.error = st.log.filter((l) => /✘|erreur|error|impossible/i.test(l)).pop() || `l'installeur s'est arrêté (code ${code})`;
      }
      emit();
    });
    child.on("error", (e) => { st.state = "failed"; st.error = e.message; emit(); });
    return pub();
  }

  // ---------------------------------------------------------------- polling
  function tick() {
    if (cfg.mode === "off") return;
    if (st.state === "available" && cfg.mode === "auto" && !WIN && !busy()) { run(); return; }
    if (Date.now() - cfg.lastCheck >= cfg.every * HOUR) check();
  }
  setTimeout(tick, 8000);
  setInterval(tick, 10 * 60e3);

  return {
    handlers: {
      "update:status": () => pub(),
      "update:check": () => check(),
      "update:run": () => run(),
      "update:restart": () => { app.relaunch(); app.quit(); return true; },
      "update:settings": (_e, patch = {}) => {
        if (["auto", "notify", "off"].includes(patch.mode)) cfg.mode = patch.mode;
        if (EVERY.includes(Number(patch.every))) cfg.every = Number(patch.every);
        save(); emit(); tick();
        return pub();
      },
    },
    // Windows, automatic mode: the update waits for the app to close
    onQuit() {
      if (WIN && cfg.mode === "auto" && st.state === "available" && !busy()) {
        spawn("cmd.exe", ["/c", windowsScript(false)], { cwd: root, detached: true, stdio: "ignore", windowsHide: true }).unref();
      }
    },
  };
};
