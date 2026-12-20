// Mange ou Passe Studio: Electron main process.
// The app drives the engine that sits one folder up (episodes/, scripts/, mcp_server.py, out/).
const { app, BrowserWindow, ipcMain, shell, dialog, clipboard, nativeImage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawn, spawnSync, execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const WIN = process.platform === "win32";
const MAC = process.platform === "darwin";
const P = (...a) => path.join(ROOT, ...a);
const EPISODES = P("episodes");
const OUT = P("out");
const UPLOADS = P("uploads");
const CACHE = P("cache", "images");
const ACTIVITY = P("out", "agent-activity.jsonl");
const MCP_PORT = 8765;
const PYTHON = WIN ? P(".venv", "Scripts", "python.exe") : P(".venv", "bin", "python");
const ENV = { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1", FORCE_COLOR: "0" };

app.setName("Mange ou Passe Studio");
if (WIN) app.setAppUserModelId("com.mangeoupasse.studio");

// ------------------------------------------------------------------ node used for Remotion
// Prefer the Node installed by the installer, then a system Node, then Electron itself run as Node.
function findNode() {
  const local = WIN ? P(".tools", "node", "node.exe") : P(".tools", "node", "bin", "node");
  if (fs.existsSync(local)) return { cmd: local, env: {} };
  const extra = WIN ? [] : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", path.join(os.homedir(), ".volta/bin")];
  const dirs = [...(process.env.PATH || "").split(path.delimiter), ...extra];
  for (const d of dirs) {
    const f = path.join(d, WIN ? "node.exe" : "node");
    if (d && fs.existsSync(f)) return { cmd: f, env: {} };
  }
  return { cmd: process.execPath, env: { ELECTRON_RUN_AS_NODE: "1" } };
}
const NODE = findNode();

// ------------------------------------------------------------------ helpers
const fileUrl = (p) => pathToFileURL(p).href;
const readJson = (p, fallback) => {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return fallback; }
};
const writeJson = (p, data) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n", "utf8");
};
// same rule as build_episode.slugify
const slugify = (t) =>
  String(t).normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";
const safeId = (id) => {
  if (!/^[\w.-]+$/.test(id || "")) throw new Error("identifiant d'épisode invalide");
  return id;
};
const dirSize = (dir) => {
  let n = 0, bytes = 0;
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const s = fs.statSync(path.join(dir, f));
    if (s.isFile()) { n++; bytes += s.size; }
  }
  return { count: n, bytes };
};
const send = (ch, data) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(ch, data); };

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (WIN) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
  else try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
}

// ------------------------------------------------------------------ dataset
const CATEGORY_TITLES = {
  "fast-food": "Fast-food", france: "France", asie: "Asie", italie: "Italie", "mexique-latam": "Amérique latine",
  "moyen-orient-afrique": "Orient et Afrique", "fruits-de-mer": "Fruits de mer", viandes: "Viandes",
  fromages: "Fromages", desserts: "Desserts", "petit-dej": "Petit-déj", "street-food": "Street food",
  bizarre: "Insolites", "fruits-legumes": "Fruits et légumes", boissons: "Boissons", "snacks-bonbons": "Snacks",
  healthy: "Healthy",
};
const INTRO_TITLES = {
  "fast-food": "spécial fast-food", france: "spécial cuisine française", asie: "spécial Asie", italie: "spécial Italie",
  "mexique-latam": "spécial Amérique latine", "moyen-orient-afrique": "spécial Orient et Afrique",
  "fruits-de-mer": "spécial fruits de mer", viandes: "spécial viandes", fromages: "spécial fromages",
  desserts: "spécial desserts", "petit-dej": "spécial petit-déj", "street-food": "spécial street food",
  bizarre: "édition bizarre", "fruits-legumes": "spécial fruits et légumes", boissons: "spécial boissons",
  "snacks-bonbons": "spécial snacks", healthy: "spécial healthy",
};
let FOODS = null;
function foods() {
  if (FOODS) return FOODS;
  FOODS = readJson(P("data", "foods_fr.json"), []).map((f) => ({ ...f, thumb: cachedThumb(f) }));
  return FOODS;
}
function cachedThumb(item) {
  if (item.image && !/^(https?:|data:)/.test(item.image)) {
    const local = path.isAbsolute(item.image) ? item.image : P(item.image);
    return fs.existsSync(local) ? fileUrl(local) : null;
  }
  const key = slugify(`${item.image || item.query || item.name}-${item.pick || 0}`);
  const f = path.join(CACHE, `${key}.bin`);
  return fs.existsSync(f) ? fileUrl(f) : null;
}
function categories() {
  const counts = {};
  for (const f of foods()) for (const c of f.categories || []) counts[c] = (counts[c] || 0) + 1;
  return Object.keys(CATEGORY_TITLES).map((id) => ({ id, title: CATEGORY_TITLES[id], count: counts[id] || 0 }));
}

// ------------------------------------------------------------------ episodes
function agentEpisodes() {
  const ids = new Set();
  for (const a of activity(500)) if (a.tool === "create_episode" || a.tool === "make_video") ids.add(a.episode_id);
  return ids;
}
function listEpisodes() {
  fs.mkdirSync(EPISODES, { recursive: true });
  const agents = agentEpisodes();
  return fs.readdirSync(EPISODES).filter((f) => f.endsWith(".json")).map((f) => {
    const p = path.join(EPISODES, f);
    const ep = readJson(p, null);
    if (!ep) return null;
    const id = path.basename(f, ".json");
    const mp4 = path.join(OUT, `${id}.mp4`);
    return {
      id, title: ep.title || prettyTitle(ep, id), count: (ep.items || []).length,
      mtime: fs.statSync(p).mtimeMs, video: fs.existsSync(mp4) ? fileUrl(mp4) : null, agent: agents.has(id),
    };
  }).filter(Boolean).sort((a, b) => b.mtime - a.mtime);
}
function prettyTitle(ep, id) {
  const m = (ep.intro || "").match(/^Mange ou passe,?\s*(.*?)\s*[!?.]*$/i);
  const t = m && m[1] ? m[1] : id;
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function loadEpisode(id) {
  const ep = readJson(path.join(EPISODES, `${safeId(id)}.json`), null);
  if (!ep) throw new Error(`épisode introuvable : ${id}`);
  ep.id = id;
  return decorate(ep);
}
// adds the picture the app should show for each food (built photo > own picture > cached search photo)
function decorate(ep) {
  const built = P("public", "episodes", ep.id);
  const items = (ep.items || []).map((it) => {
    const slug = slugify(it.name || "item");
    const done = [".jpg", ".png"].map((e) => path.join(built, slug + e)).find((f) => fs.existsSync(f));
    let thumb = cachedThumb(it);
    if (done && !(it.image && thumb)) thumb = fileUrl(done) + `?t=${Math.round(fs.statSync(done).mtimeMs)}`;
    return { ...it, _thumb: thumb };
  });
  const mp4 = path.join(OUT, `${ep.id}.mp4`);
  return { ...ep, items, _video: fs.existsSync(mp4) ? fileUrl(mp4) + `?t=${Math.round(fs.statSync(mp4).mtimeMs)}` : null };
}
function saveEpisode(ep) {
  const id = safeId(ep.id);
  const clean = { ...ep, items: (ep.items || []).map(({ _thumb, ...it }) => it) };
  delete clean._video;
  for (const k of Object.keys(clean)) if (clean[k] === null || clean[k] === undefined) delete clean[k];
  writeJson(path.join(EPISODES, `${id}.json`), clean);
  return decorate(clean);
}
function newId() {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  let id = `ep-${stamp}`, n = 2;
  while (fs.existsSync(path.join(EPISODES, `${id}.json`))) id = `ep-${stamp}-${n++}`;
  return id;
}
function newEpisode({ category = "", count = 8, foods: names = null } = {}) {
  let pool = foods();
  if (category) pool = pool.filter((f) => (f.categories || []).includes(category));
  let picks;
  if (names && names.length) picks = names.map((n) => foods().find((f) => f.name === n) || { name: n, query: n });
  else picks = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.max(1, Math.min(count, pool.length)));
  const id = newId();
  const intro = INTRO_TITLES[category] ? `Mange ou passe, ${INTRO_TITLES[category]} !` : "Mange ou passe ?";
  const nth = listEpisodes().length + 1;
  const title = category ? `${CATEGORY_TITLES[category]} #${nth}` : `Épisode #${nth}`;
  const items = picks.map(({ thumb, categories: _c, ...f }) => f);
  return saveEpisode({
    id, title, voice: "fr-FR-DeniseNeural", rate: "+8%", intro,
    outro: "Alors, combien t'en as mangé ? Écris ton score en commentaire !", items,
  });
}

// ------------------------------------------------------------------ render jobs (one at a time)
let job = null; // { id, child, step, i, n, progress, log[] }
function startRender(id, { force = false } = {}) {
  safeId(id);
  if (job) throw new Error("un rendu est déjà en cours");
  const args = [P("scripts", "make.mjs"), path.join(EPISODES, `${id}.json`)];
  if (force) args.push("--force");
  const child = spawn(NODE.cmd, args, {
    cwd: ROOT, env: { ...ENV, ...NODE.env }, detached: !WIN, windowsHide: true,
  });
  job = { id, child, step: "prep", i: 0, n: (loadEpisode(id).items || []).length, progress: 0.01, log: [], started: Date.now() };
  const onLine = (line) => {
    if (!line.trim()) return;
    job.log.push(line); job.log = job.log.slice(-60);
    let m;
    if (/•\s*intro/.test(line)) Object.assign(job, { step: "voice", progress: 0.03 });
    else if ((m = line.match(/•\s*(\d+)\/(\d+)\s/))) {
      Object.assign(job, { step: "photos", i: +m[1], n: +m[2], progress: 0.03 + 0.12 * (+m[1] / +m[2]) });
    } else if (/props →/.test(line)) Object.assign(job, { step: "bundle", progress: 0.15 });
    else if ((m = line.match(/(Rendered|Encoded)\s+(\d+)\/(\d+)/))) {
      const r = m[1] === "Rendered";
      Object.assign(job, { step: r ? "render" : "encode", i: +m[2], n: +m[3],
        progress: (r ? 0.15 : 0.9) + (r ? 0.75 : 0.1) * (+m[2] / +m[3]) });
    }
    send("render:progress", publicJob());
  };
  let buf = "";
  const feed = (d) => {
    buf += d.toString("utf8");
    const parts = buf.split(/\r?\n|\r/);
    buf = parts.pop();
    parts.forEach(onLine);
  };
  child.stdout.on("data", feed);
  child.stderr.on("data", feed);
  child.on("error", (e) => onLine(`erreur : ${e.message}`));
  child.on("close", (code) => {
    const done = { id, ok: code === 0, cancelled: job && job.cancelled, error: code === 0 ? null : job.log.slice(-4).join("\n") };
    job = null;
    send("render:done", done);
  });
  send("render:progress", publicJob());
  return publicJob();
}
const publicJob = () => job && { id: job.id, step: job.step, i: job.i, n: job.n, progress: job.progress, last: job.log.at(-1) || "", started: job.started };

function listRenders() {
  fs.mkdirSync(OUT, { recursive: true });
  const agents = agentEpisodes();
  return fs.readdirSync(OUT).filter((f) => f.endsWith(".mp4")).map((f) => {
    const p = path.join(OUT, f), s = fs.statSync(p), id = path.basename(f, ".mp4");
    const ep = readJson(path.join(EPISODES, `${id}.json`), null);
    return {
      id, path: p, url: fileUrl(p) + `?t=${Math.round(s.mtimeMs)}`, size: s.size, mtime: s.mtimeMs,
      title: ep ? ep.title || prettyTitle(ep, id) : id, agent: agents.has(id),
      thumb: ep ? decorate({ ...ep, id }).items.find((x) => x._thumb)?._thumb || null : null,
    };
  }).sort((a, b) => b.mtime - a.mtime);
}

// ------------------------------------------------------------------ previews
function runCapture(cmd, args, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { cwd: ROOT, env: { ...ENV, ...extraEnv }, windowsHide: true });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.on("error", reject);
    c.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(out.trim().split("\n").slice(-3).join("\n") || `code ${code}`))));
  });
}
async function previewFrame(id, seconds = 5) {
  safeId(id);
  await runCapture(PYTHON, [P("scripts", "build_episode.py"), path.join(EPISODES, `${id}.json`)]);
  const props = readJson(P("public", "episodes", id, "props.json"), { fps: 30 });
  const frame = Math.max(0, Math.round(seconds * (props.fps || 30)));
  const png = path.join(OUT, "previews", `${id}-${frame}.png`);
  fs.mkdirSync(path.dirname(png), { recursive: true });
  await runCapture(NODE.cmd, [P("node_modules", "@remotion", "cli", "remotion-cli.js"), "still", "src/index.ts", "EatOrPass",
    png, `--frame=${frame}`, "--scale=0.5", `--props=${JSON.stringify({ episodeId: id })}`], NODE.env);
  return fileUrl(png) + `?t=${Date.now()}`;
}
async function voiceSample({ voice, rate = "+8%", pitch = "+0Hz", text }) {
  const mp3 = path.join(os.tmpdir(), `mop-voice-${Date.now()}.mp3`);
  await runCapture(PYTHON, ["-m", "edge_tts", "--voice", voice, `--rate=${rate}`, `--pitch=${pitch}`,
    "--text", text || "Mange ou passe ?", "--write-media", mp3]);
  return fileUrl(mp3);
}
const VOICES = [
  { id: "fr-FR-DeniseNeural", label: "Denise · France" }, { id: "fr-FR-HenriNeural", label: "Henri · France" },
  { id: "fr-FR-EloiseNeural", label: "Eloise · France" }, { id: "fr-FR-VivienneMultilingualNeural", label: "Vivienne · France" },
  { id: "fr-FR-RemyMultilingualNeural", label: "Rémy · France" }, { id: "fr-CA-SylvieNeural", label: "Sylvie · Québec" },
  { id: "fr-CA-JeanNeural", label: "Jean · Québec" }, { id: "fr-CA-AntoineNeural", label: "Antoine · Québec" },
  { id: "fr-BE-CharlineNeural", label: "Charline · Belgique" }, { id: "fr-BE-GerardNeural", label: "Gérard · Belgique" },
  { id: "fr-CH-ArianeNeural", label: "Ariane · Suisse" }, { id: "fr-CH-FabriceNeural", label: "Fabrice · Suisse" },
];

// ------------------------------------------------------------------ own pictures
const IMG_EXT = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"];
function importImage(src) {
  const ext = path.extname(src).toLowerCase();
  if (!IMG_EXT.includes(ext)) throw new Error(`format non pris en charge : ${ext || "?"}`);
  fs.mkdirSync(UPLOADS, { recursive: true });
  const name = `${slugify(path.basename(src, ext))}-${Math.random().toString(16).slice(2, 8)}${ext}`;
  fs.copyFileSync(src, path.join(UPLOADS, name));
  return `uploads/${name}`;
}
function listUploads() {
  fs.mkdirSync(UPLOADS, { recursive: true });
  return fs.readdirSync(UPLOADS).filter((f) => IMG_EXT.includes(path.extname(f).toLowerCase())).map((f) => ({
    name: f.replace(/-[0-9a-f]{6}(?=\.\w+$)/, "").replace(/\.\w+$/, "").replace(/-/g, " "),
    image: `uploads/${f}`, thumb: fileUrl(path.join(UPLOADS, f)), mtime: fs.statSync(path.join(UPLOADS, f)).mtimeMs,
  })).sort((a, b) => b.mtime - a.mtime);
}

// ------------------------------------------------------------------ settings (.env)
function readEnv() {
  const f = P(".env");
  return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
}
function setPexelsKey(key) {
  let txt = readEnv();
  const line = `PEXELS_API_KEY=${String(key || "").trim()}`;
  txt = /^PEXELS_API_KEY=.*$/m.test(txt) ? txt.replace(/^PEXELS_API_KEY=.*$/m, line) : `${txt.trimEnd()}\n${line}\n`;
  fs.writeFileSync(P(".env"), txt.replace(/^\n/, ""), "utf8");
  return hasPexels();
}
const hasPexels = () => /^PEXELS_API_KEY=\S+/m.test(readEnv());

// ------------------------------------------------------------------ MCP
let mcpChild = null;
const mcpSnippets = () => {
  const server = P("mcp_server.py");
  return {
    desktop: JSON.stringify({ mcpServers: { "eat-or-pass": { command: PYTHON, args: [server] } } }, null, 2),
    code: `claude mcp add eat-or-pass -- "${PYTHON}" "${server}"`,
    http: `http://127.0.0.1:${MCP_PORT}/mcp`,
  };
};
function claudeDesktopConfig() {
  if (MAC) return path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
  if (WIN) return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Claude", "claude_desktop_config.json");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "Claude", "claude_desktop_config.json");
}
function installClaudeDesktop() {
  const f = claudeDesktopConfig();
  let cfg = {};
  if (fs.existsSync(f)) {
    cfg = readJson(f, null);
    if (!cfg) throw new Error(`${f} n'est pas un JSON valide : corrige-le d'abord`);
    fs.copyFileSync(f, f + ".bak");
  }
  cfg.mcpServers = { ...(cfg.mcpServers || {}), "eat-or-pass": { command: PYTHON, args: [P("mcp_server.py")] } };
  writeJson(f, cfg);
  return { path: f };
}
function mcpStatus() {
  return { running: !!mcpChild, port: MCP_PORT, snippets: mcpSnippets(), desktopInstalled: !!readJson(claudeDesktopConfig(), {})?.mcpServers?.["eat-or-pass"] };
}
function mcpStart() {
  if (mcpChild) return mcpStatus();
  mcpChild = spawn(PYTHON, [P("mcp_server.py"), "--http", "--port", String(MCP_PORT)], { cwd: ROOT, env: ENV, windowsHide: true, detached: !WIN });
  let err = "";
  mcpChild.stderr.on("data", (d) => (err = (err + d).slice(-600)));
  mcpChild.on("close", (code) => {
    mcpChild = null;
    send("mcp:status", { ...mcpStatus(), error: code ? err.trim().split("\n").at(-1) : null });
  });
  mcpChild.on("error", () => {});
  return mcpStatus();
}
function mcpStop() {
  killTree(mcpChild);
  mcpChild = null;
  return mcpStatus();
}
function activity(limit = 30) {
  if (!fs.existsSync(ACTIVITY)) return [];
  return fs.readFileSync(ACTIVITY, "utf8").trim().split("\n").slice(-limit).map(safeParse).filter(Boolean).reverse();
}
const safeParse = (l) => { try { return JSON.parse(l); } catch { return null; } };

// ------------------------------------------------------------------ IPC
const handlers = {
  "app:init": () => ({
    root: ROOT, platform: process.platform, categories: categories(), total: foods().length,
    voices: VOICES, pexels: hasPexels(), cache: dirSize(CACHE), job: publicJob(),
    pythonOk: fs.existsSync(PYTHON), remotionOk: fs.existsSync(P("node_modules", "@remotion", "cli")),
  }),
  "foods:list": () => foods().map(({ categories: c, ...f }) => ({ ...f, categories: c || [] })),
  "uploads:list": () => listUploads(),
  "episodes:list": () => listEpisodes(),
  "episode:load": (_e, id) => loadEpisode(id),
  "episode:save": (_e, ep) => saveEpisode(ep),
  "episode:new": (_e, opts) => newEpisode(opts),
  "episode:duplicate": (_e, id) => {
    const ep = loadEpisode(id);
    return saveEpisode({ ...ep, id: newId(), title: `${ep.title || prettyTitle(ep, id)} (copie)` });
  },
  "episode:trash": async (_e, id) => {
    const r = await dialog.showMessageBox({ type: "warning", buttons: ["Annuler", "Mettre à la corbeille"], defaultId: 0, cancelId: 0,
      message: "Mettre cet épisode à la corbeille ?", detail: "Le fichier de l'épisode va dans la corbeille du système. La vidéo déjà rendue reste dans out/." });
    if (r.response !== 1) return false;
    await shell.trashItem(path.join(EPISODES, `${safeId(id)}.json`));
    return true;
  },
  "render:start": (_e, id, opts) => startRender(id, opts),
  "render:cancel": () => { if (job) { job.cancelled = true; killTree(job.child); } return true; },
  "render:status": () => publicJob(),
  "renders:list": () => listRenders(),
  "preview:frame": (_e, id, s) => previewFrame(id, s),
  "voice:sample": (_e, o) => voiceSample(o),
  "image:choose": async (_e) => {
    const r = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "Images", extensions: IMG_EXT.map((x) => x.slice(1)) }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const rel = importImage(r.filePaths[0]);
    return { image: rel, thumb: fileUrl(P(rel)) };
  },
  "image:import": (_e, files) => files.map((f) => importImage(f)),
  "cache:clear": async () => {
    const r = await dialog.showMessageBox({ type: "warning", buttons: ["Annuler", "Vider le cache"], defaultId: 0, cancelId: 0,
      message: "Vider le cache des photos ?", detail: "Les photos téléchargées seront supprimées et recherchées à nouveau au prochain rendu. Tes propres images ne sont pas touchées." });
    if (r.response !== 1) return dirSize(CACHE);
    for (const f of fs.existsSync(CACHE) ? fs.readdirSync(CACHE) : []) fs.rmSync(path.join(CACHE, f), { force: true });
    FOODS = null;
    return dirSize(CACHE);
  },
  "env:pexels": (_e, key) => setPexelsKey(key),
  "mcp:status": () => mcpStatus(),
  "mcp:start": () => mcpStart(),
  "mcp:stop": () => mcpStop(),
  "mcp:installDesktop": () => installClaudeDesktop(),
  "activity:list": () => activity(30),
  "clipboard:write": (_e, t) => { clipboard.writeText(String(t)); return true; },
  "shell:openOut": () => { fs.mkdirSync(OUT, { recursive: true }); return shell.openPath(OUT); },
  "shell:show": (_e, p) => { if (path.resolve(p).startsWith(ROOT)) shell.showItemInFolder(p); return true; },
  "shell:open": (_e, p) => (path.resolve(p).startsWith(ROOT) ? shell.openPath(p) : ""),
};
// updates from GitHub (polling, install, restart)
const updates = require("./updater.cjs")({ root: ROOT, send, busy: () => !!job, beforeUpdate: () => mcpStop() });
Object.assign(handlers, updates.handlers);

for (const [ch, fn] of Object.entries(handlers)) {
  ipcMain.handle(ch, async (...a) => {
    try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: e.message || String(e) }; }
  });
}

// live updates: agent activity and new videos
function watch() {
  fs.mkdirSync(OUT, { recursive: true });
  let t = null;
  const ping = () => { clearTimeout(t); t = setTimeout(() => send("fs:changed", {}), 400); };
  try { fs.watch(OUT, ping); } catch {}
  try { fs.watch(EPISODES, ping); } catch {}
}

// ------------------------------------------------------------------ window
function createWindow() {
  const icon = nativeImage.createFromPath(path.join(__dirname, "icons", "icon.png"));
  if (MAC && app.dock) app.dock.setIcon(icon);
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1080, minHeight: 700, show: false, icon,
    title: "Mange ou Passe Studio", backgroundColor: "#F2F3F6",
    titleBarStyle: MAC ? "hiddenInset" : "default", trafficLightPosition: { x: 26, y: 26 },
    autoHideMenuBar: !MAC,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.once("ready-to-show", () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => { createWindow(); watch(); });
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  app.on("window-all-closed", () => { if (!MAC) app.quit(); });
  app.on("before-quit", () => { updates.onQuit(); killTree(mcpChild); if (job) killTree(job.child); });
}
