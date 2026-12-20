// Mange ou Passe Studio: interface. Plain DOM, one state object, full redraw per change
// (focus, scroll and the playing video are kept across redraws).
"use strict";
const api = window.mop;
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fr = (n, d = 1) => Number(n).toLocaleString("fr-FR", { maximumFractionDigits: d });
const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const DEFAULTS = {
  voice: "fr-FR-DeniseNeural", rate: "+8%", pitch: "+0Hz", decisionSeconds: 3, revealSeconds: 1.6, surprises: true, surpriseRate: 0.45,
  zoom: 0.7, captionWords: 4, showHeader: true, showNumber: true, imageFit: "cover", handle: "", sfxVolume: 1,
  theme: { eat: "#16C47F", pass: "#FF4D4D", highlight: "#FFD23F", ink: "#111111", pattern: false },
  eatLabel: "MANGE", passLabel: "PASSE",
};
const SURPRISES = [["", "Au hasard"], ["false", "Aucun"], ["zoom", "Zoom dramatique"], ["rain", "Pluie d'emojis"],
  ["fakeout", "Fausse stat"], ["tap", "Main qui tape"], ["sticker", "Sticker"], ["reaction", "Réaction vocale"]];
const PASTELS = ["#FDE2C2", "#CFEEDD", "#E2DCFA", "#FCDADA", "#D6E7FB", "#F3E7C6", "#DDEFC0", "#F7D8EA"];
const pastel = (s) => PASTELS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % PASTELS.length];

const S = {
  view: "studio", init: null, episodes: [], ep: null, sel: 0, safe: false, mock: false,
  foods: null, uploads: [], lib: { q: "", cat: "all", picked: new Set(), limit: 120 },
  renders: [], job: null, mcp: null, mcpTab: 0, activity: [], dur: {}, busy: {}, sheet: null, seen: 0,
};
const get = (k, ep = S.ep) => (ep && ep[k] !== undefined ? ep[k] : DEFAULTS[k]);
const theme = () => ({ ...DEFAULTS.theme, ...((S.ep && S.ep.theme) || {}) });
const item = () => S.ep && S.ep.items[S.sel];

// ------------------------------------------------------------------ icons
const I = {
  studio: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="4"/><path d="M10 9l5 3-5 3z"/></svg>',
  lib: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7.5" height="7.5" rx="2.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2.5"/></svg>',
  renders: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>',
  mcp: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.3 11l7.4-3.8M8.3 13l7.4 3.8"/></svg>',
  chev: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="#8E8E93" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 1l6 6-6 6"/></svg>',
  play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"/></svg>',
  pause: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
  folder: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>',
  x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  up: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  search: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#8E8E93" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  check: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
  img: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
};

// ------------------------------------------------------------------ small UI helpers
function toast(msg, err = false) {
  const t = document.createElement("div");
  t.className = "toast g" + (err ? " err" : "");
  t.setAttribute("role", err ? "alert" : "status");
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), err ? 6000 : 2800);
}
async function call(ch, ...a) {
  try { return await api.call(ch, ...a); } catch (e) { toast(e.message, true); throw e; }
}
const tile = (it, cls = "tile", fit = "") =>
  `<span class="${cls}${fit === "contain" ? " contain" : ""}" style="background:${pastel(it.name)}">${it._thumb || it.thumb ? `<img alt="" src="${esc(it._thumb || it.thumb)}" loading="lazy">` : esc(it.emoji || (it.name || "?")[0])}</span>`;
const sw = (key, on, label) => `<label class="row"><span class="lbl">${label}</span><input class="sw" type="checkbox" data-key="${key}" data-set="${key}" ${on ? "checked" : ""}></label>`;
const slider = (key, label, val, min, max, step, shown) =>
  `<div class="row col"><label for="s-${key}" style="display:flex;justify-content:space-between;font-size:15px">${label}<span class="muted" data-out="${key}">${shown}</span></label>
   <input id="s-${key}" class="sl" type="range" data-key="${key}" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${val}" style="--p:${((val - min) / (max - min)) * 100}%"></div>`;
const rateNum = (r) => parseInt(String(r).replace("%", ""), 10) || 0;
const sec = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const when = (ms) => {
  const d = new Date(ms), now = new Date(), y = new Date(now); y.setDate(now.getDate() - 1);
  const hm = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `aujourd'hui ${hm}`;
  if (d.toDateString() === y.toDateString()) return `hier ${hm}`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
};
const mb = (b) => `${fr(b / 1048576, 1)} Mo`;

// ------------------------------------------------------------------ redraw
let drawT = null;
function draw() { clearTimeout(drawT); drawT = null; _draw(); }
function drawSoon(ms = 250) { if (!drawT) drawT = setTimeout(draw, ms); }
function _draw() {
  const act = document.activeElement;
  const key = act && act.dataset && act.dataset.key;
  const selStart = key && act.selectionStart, selEnd = key && act.selectionEnd;
  const scroll = $(".scroll") ? $(".scroll").scrollTop : 0;
  const vid = $("#vid");
  document.documentElement.style.setProperty("--tint", "#0068DA");
  $("#side").innerHTML = sideHTML();
  $("#main").innerHTML = S.view === "studio" ? studioHTML() : S.view === "library" ? libraryHTML() : rendersHTML();
  const slot = $("#vidslot");
  if (slot && vid && slot.dataset.src === vid.dataset.src) slot.replaceWith(vid);
  else if (slot) slot.outerHTML = `<video id="vid" data-src="${esc(slot.dataset.src)}" src="${esc(slot.dataset.src)}" playsinline preload="metadata"></video>`;
  bindVideo();
  if ($(".scroll")) $(".scroll").scrollTop = scroll;
  if (key) {
    const el = document.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el) { el.focus({ preventScroll: true }); try { if (selStart != null) el.setSelectionRange(selStart, selEnd); } catch {} }
  }
  drawSheet();
}

// ------------------------------------------------------------------ sidebar
function sideHTML() {
  const nav = (v, icon, label, end = "") =>
    `<button class="navlink" data-act="go" data-v="${v}" ${S.view === v || (v === "mcp" && false) ? 'aria-current="page"' : ""}>${icon}${label}${end}</button>`;
  const newRenders = S.renders.filter((r) => r.mtime > S.seen).length;
  const badge = S.job ? `<span class="badge" style="background:var(--tint)">${Math.round(S.job.progress * 100)} %</span>` : newRenders ? `<span class="badge">${newRenders}</span>` : "";
  return `<div class="brand"><div class="logo" aria-hidden="true"><i></i><i></i></div><b>Mange ou Passe<span class="muted small" style="display:block;font-weight:500">Studio</span></b></div>
  ${nav("studio", I.studio, "Studio")}
  ${nav("library", I.lib, "Bibliothèque", `<span class="end">${S.init ? S.init.total : ""}</span>`)}
  ${nav("renders", I.renders, "Rendus", badge)}
  <button class="navlink" data-act="go" data-v="renders" data-anchor="mcp">${I.mcp}Agents MCP<span class="dot ${S.mcp && S.mcp.running ? "on" : ""}" title="${S.mcp && S.mcp.running ? "serveur HTTP actif" : "serveur HTTP arrêté"}"></span></button>
  <h2 class="hd" style="margin-top:24px">Épisodes</h2>
  <div class="eplist">${S.episodes.map((e) => `<button class="ep nodrag" data-act="open" data-id="${esc(e.id)}" ${S.ep && S.ep.id === e.id && S.view === "studio" ? 'aria-current="true"' : ""}>${esc(e.title)}<small>${e.count} aliments${e.agent ? " · créé par un agent" : e.video ? " · rendu" : ""}</small></button>`).join("") || '<div class="muted small" style="padding:8px 14px">Aucun épisode</div>'}</div>
  ${updLine()}
  <button class="gb nodrag" style="margin-top:10px" data-act="newSheet">+ Nouvel épisode</button>`;
}
const short = (sha) => (sha ? sha.slice(0, 7) : "inconnue");
function updLine() {
  const u = S.upd;
  if (!u) return "";
  if (u.state === "available") return `<button class="upd pill nodrag" data-act="updSheet">${I.renders}Mise à jour disponible</button>`;
  if (u.state === "updating") return `<button class="upd pill busy nodrag" data-act="updSheet"><span class="spin dark"></span>Mise à jour en cours…</button>`;
  if (u.state === "done") return `<button class="upd pill ok nodrag" data-act="updRestart">Redémarrer l’app</button>`;
  if (u.state === "failed") return `<button class="upd pill bad nodrag" data-act="updSheet">Mise à jour échouée</button>`;
  const label = u.state === "checking" ? "recherche…" : u.state === "uptodate" ? "à jour" : u.state === "error" ? "vérification impossible" : "";
  return `<button class="upd nodrag" data-act="updSheet">Version ${short(u.local)}${label ? ` · ${label}` : ""}</button>`;
}

// ------------------------------------------------------------------ studio
function studioHTML() {
  if (!S.ep) {
    return `<header class="top drag"><div class="t"><h1>Studio</h1></div></header>
    <div class="grp" style="margin:40px auto;max-width:460px;padding:28px;text-align:center"><div style="font-size:44px">🍽️</div>
    <h2 style="margin:8px 0 6px;font-size:22px">Aucun épisode ouvert</h2><p class="muted">Crée un épisode avec des aliments tirés au hasard, ou choisis-les dans la bibliothèque.</p>
    <div style="display:flex;gap:8px;justify-content:center;margin-top:16px"><button class="pb" data-act="newSheet">Nouvel épisode</button><button class="gb" data-act="go" data-v="library">Bibliothèque</button></div></div>`;
  }
  const ep = S.ep, it = item(), th = theme(), busy = S.job && S.job.id === ep.id, other = S.job && !busy;
  const fit = (it && it.imageFit) || get("imageFit");
  const action = busy
    ? `<button class="pb" data-act="go" data-v="renders"><span class="spin"></span>Rendu ${Math.round(S.job.progress * 100)} %</button>`
    : `<button class="pb" data-act="render" ${other || !ep.items.length ? "disabled" : ""} title="${other ? "un autre rendu est en cours" : ""}">${ep._video ? "Régénérer la vidéo" : "Générer la vidéo"}</button>`;
  const foods = ep.items.map((f, i) => `<button class="row food" data-act="sel" data-i="${i}" aria-pressed="${i === S.sel}">
      ${tile(f)}<span class="nm"><b>${esc(f.name)}</b><span>${f.image ? "Image perso" : f.query ? `Recherche « ${esc(f.query)} »` : "Recherche automatique"}</span></span>
      <span class="small muted" style="font-weight:600">${f.eatPercent != null ? `${f.eatPercent} %` : "auto"}</span>${I.chev}</button>`).join("");
  const src = ep._video && !S.mock ? ep._video : null;
  const zoom = get("zoom");
  const phone = `<div class="phone"><div class="screen">
      ${src ? `<div id="vidslot" data-src="${esc(src)}"></div>` : `<div class="mock"><div class="in" style="transform:scale(${zoom / 0.7})">
        ${get("showHeader") ? `<div class="bars">${ep.items.map((_, i) => `<span class="${i <= S.sel ? "on" : ""}"></span>`).join("")}</div>` : ""}
        <div class="q">Tu manges ou tu passes ?</div>
        ${it ? tile(it, "pic", fit) : '<span class="pic" style="background:#F2F2F7">🍽️</span>'}
        <div class="name">${esc(it ? it.name : "Ajoute un aliment")}</div>
        <div class="btns"><span style="background:${esc(th.eat)}">${esc(get("eatLabel"))} ${it && it.eatPercent != null ? it.eatPercent + "%" : ""}</span><span style="background:${esc(th.pass)}">${esc(get("passLabel"))} ${it && it.eatPercent != null ? 100 - it.eatPercent + "%" : ""}</span></div>
      </div></div>`}
      ${S.safe ? '<div class="zones" aria-hidden="true"><div class="z1"></div><div class="z2"></div><div class="z3"></div></div>' : ""}
      ${src ? `<div class="player g"><button class="pp" data-act="pp" aria-label="Lire ou mettre en pause">${I.play}</button><input class="sl" id="seek" type="range" min="0" max="1000" value="0" aria-label="Position"><span id="vtime">0:00</span></div>` : ""}
    </div></div>
    <div class="phone-note">${ep._video ? `<button class="gb" style="min-height:34px;font-size:13px" data-act="mock">${S.mock ? "Voir la vidéo rendue" : "Voir la maquette"}</button>` : "Maquette : génère la vidéo pour la voir ici."}</div>`;

  const voiceOpts = S.init.voices.map((v) => `<option value="${v.id}" ${v.id === get("voice") ? "selected" : ""}>${esc(v.label)}</option>`).join("")
    + (S.init.voices.some((v) => v.id === get("voice")) ? "" : `<option selected value="${esc(get("voice"))}">${esc(get("voice"))}</option>`);
  const r = rateNum(get("rate"));
  const small = 'style="min-height:30px;width:30px"';
  const itemPanel = it ? `<h2 class="hd" style="display:flex;align-items:center;gap:6px"><span style="flex:1">Aliment ${S.sel + 1} / ${ep.items.length}</span>
      <button class="gb icon" ${small} data-act="move" data-d="-1" aria-label="Monter" ${S.sel === 0 ? "disabled" : ""}>${I.up}</button>
      <button class="gb icon" ${small} data-act="move" data-d="1" aria-label="Descendre" ${S.sel === ep.items.length - 1 ? "disabled" : ""}>${I.down}</button>
      <button class="gb icon danger" ${small} data-act="removeItem" aria-label="Retirer l'aliment">${I.trash}</button></h2>
    <div class="grp">
      <div class="row" style="padding:12px 16px;gap:12px">${tile(it, "tile", fit).replace('class="tile', 'style="width:56px;height:56px;flex-basis:56px;border-radius:16px" class="tile')}
        <span style="flex:1;font-size:13px;color:var(--muted);line-height:1.4" id="dropimg">${it.image ? "Image fournie par toi." : "Photo cherchée sur Pexels, Openverse ou Wikimedia Commons."} Glisse une image ici pour la remplacer.</span></div>
      <div class="row" style="gap:8px;padding:10px 12px;flex-wrap:wrap"><button class="gb tint" style="min-height:36px;font-size:13px" data-act="chooseImg">Choisir une image…</button>
        ${it.image ? '<button class="gb" style="min-height:36px;font-size:13px" data-act="clearImg">Revenir à la recherche</button>' : ""}</div>
      <label class="row"><span class="lbl">Nom</span><input class="field" data-key="item.name" data-set="item.name" value="${esc(it.name)}"></label>
      <label class="row"><span class="lbl">Texte dit</span><input class="field" data-key="item.say" data-set="item.say" placeholder="le nom" value="${esc(it.say || "")}"></label>
      ${it.image ? "" : `<label class="row"><span class="lbl">Recherche photo</span><input class="field" data-key="item.query" data-set="item.query" placeholder="en anglais" value="${esc(it.query || "")}"></label>
      <label class="row"><span class="lbl">Autre photo</span><select class="field" data-key="item.pick" data-set="item.pick">${[0, 1, 2, 3, 4].map((n) => `<option value="${n}" ${(it.pick || 0) === n ? "selected" : ""}>${n === 0 ? "1er résultat" : `${n + 1}e résultat`}</option>`).join("")}</select></label>`}
      <label class="row"><span class="lbl">Cadrage</span><select class="field" data-key="item.imageFit" data-set="item.imageFit"><option value="">comme l'épisode</option><option value="cover" ${it.imageFit === "cover" ? "selected" : ""}>recadrer</option><option value="contain" ${it.imageFit === "contain" ? "selected" : ""}>photo entière</option></select></label>
      <label class="row"><span class="lbl">Stat MANGE auto</span><input class="sw" type="checkbox" data-key="item.autoPct" data-set="item.autoPct" ${it.eatPercent == null ? "checked" : ""}></label>
      ${it.eatPercent != null ? slider("item.eatPercent", "MANGE", it.eatPercent, 0, 100, 1, `${it.eatPercent} %`) : ""}
      <label class="row"><span class="lbl">Imprévu</span><select class="field" data-key="item.surprise" data-set="item.surprise">${SURPRISES.map(([v, l]) => `<option value="${v}" ${String(it.surprise ?? "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    </div>` : "";

  return `<header class="top drag"><div class="t"><div class="small muted">Épisodes › ${esc(ep.id)}</div>
      <input class="h1" data-key="ep.title" data-set="ep.title" value="${esc(ep.title || (S.episodes.find((e) => e.id === ep.id) || {}).title || ep.id)}" aria-label="Titre de l'épisode"></div>
    <div class="capsules g"><button data-act="voice">${S.busy.voice ? '<span class="spin dark"></span>' : ""}Aperçu son</button><span class="div"></span><button data-act="dup">Dupliquer</button><span class="div"></span><button data-act="trashEp" style="color:#D70015">Supprimer</button></div>
    ${action}</header>
  <div class="scroll"><div class="cols">
    <section class="colA" aria-label="Aliments de l'épisode"><h2 class="hd">Aliments · ${ep.items.length}</h2>
      <div class="grp">${foods || '<div class="empty">Aucun aliment</div>'}</div>
      <div style="display:flex;gap:8px;margin-top:10px"><button class="gb tint" data-act="addSheet">+ Ajouter un aliment</button><button class="gb" data-act="go" data-v="library">Bibliothèque</button></div>
      <h2 class="hd" style="margin-top:22px">Textes</h2>
      <div class="grp">
        <div class="row col"><span class="small muted">Intro</span><textarea class="field left" rows="2" data-key="ep.intro" data-set="ep.intro">${esc(ep.intro || "")}</textarea></div>
        <div class="row col"><span class="small muted">Outro</span><textarea class="field left" rows="2" data-key="ep.outro" data-set="ep.outro">${esc(ep.outro || "")}</textarea></div>
        <label class="row"><span class="lbl">Compte affiché</span><input class="field" data-key="ep.handle" data-set="ep.handle" placeholder="@toncompte" value="${esc(get("handle"))}"></label>
      </div>
    </section>
    <section class="colB" aria-label="Aperçu">
      <div class="seg g" role="group" aria-label="Affichage"><button data-act="safe" data-on="0" aria-pressed="${!S.safe}">Aperçu</button><button data-act="safe" data-on="1" aria-pressed="${S.safe}">Zones TikTok</button></div>
      ${phone}
    </section>
    <section class="colC" aria-label="Réglages">
      ${itemPanel}
      <h2 class="hd">Voix et rythme</h2>
      <div class="grp">
        <label class="row"><span class="lbl">Voix</span><select class="field" data-key="ep.voice" data-set="ep.voice">${voiceOpts}</select></label>
        ${slider("ep.rate", "Débit", r, -30, 50, 1, `${r > 0 ? "+" : ""}${r} %`)}
        ${slider("ep.decisionSeconds", "Compte à rebours", get("decisionSeconds"), 2, 8, 0.5, `${fr(get("decisionSeconds"))} s`)}
        ${slider("ep.revealSeconds", "Affichage des stats", get("revealSeconds"), 0.8, 4, 0.2, `${fr(get("revealSeconds"))} s`)}
        ${slider("ep.zoom", "Zoom zone sûre", get("zoom"), 0.5, 1, 0.05, fr(get("zoom"), 2))}
        ${slider("ep.captionWords", "Mots à l'écran", get("captionWords"), 3, 5, 1, get("captionWords"))}
      </div>
      <h2 class="hd">Effets</h2>
      <div class="grp">
        ${sw("ep.surprises", get("surprises"), "Imprévus")}
        ${get("surprises") ? slider("ep.surpriseRate", "Fréquence des imprévus", get("surpriseRate"), 0, 1, 0.05, `${Math.round(get("surpriseRate") * 100)} %`) : ""}
        ${sw("ep.showHeader", get("showHeader"), "Barre de progression")}
        ${sw("ep.showNumber", get("showNumber"), "Numéro sur la photo")}
        ${sw("ep.fitContain", get("imageFit") === "contain", "Photos entières")}
        ${slider("ep.sfxVolume", "Bruitages", get("sfxVolume"), 0, 2, 0.1, get("sfxVolume") ? `${Math.round(get("sfxVolume") * 100)} %` : "coupés")}
      </div>
      <h2 class="hd">Couleurs</h2>
      <div class="grp">
        <label class="row"><span class="lbl">Bouton MANGE</span><input type="color" class="swatch" data-key="theme.eat" data-set="theme.eat" value="${esc(th.eat)}"></label>
        <label class="row"><span class="lbl">Bouton PASSE</span><input type="color" class="swatch" data-key="theme.pass" data-set="theme.pass" value="${esc(th.pass)}"></label>
        <label class="row"><span class="lbl">Surlignage</span><input type="color" class="swatch" data-key="theme.highlight" data-set="theme.highlight" value="${esc(th.highlight)}"></label>
      </div>
    </section>
  </div></div>
  <footer class="tl g" aria-label="Timeline"><button class="dark" tabindex="-1">Intro</button>${ep.items.map((f, i) => `<button data-act="sel" data-i="${i}" aria-pressed="${i === S.sel}">${esc(f.name)}</button>`).join("")}<button class="dark" tabindex="-1">Outro</button></footer>`;
}

// ------------------------------------------------------------------ library
function libFiltered() {
  const q = norm(S.lib.q);
  if (S.lib.cat === "mine") return S.uploads.filter((u) => !q || norm(u.name).includes(q)).map((u) => ({ ...u, key: "up:" + u.image, mine: true }));
  return (S.foods || []).filter((f) => (S.lib.cat === "all" || f.categories.includes(S.lib.cat)) && (!q || norm(f.name).includes(q) || norm(f.query).includes(q)))
    .map((f) => ({ ...f, key: f.name }));
}
function libraryHTML() {
  if (!S.foods) return `<div class="empty"><span class="spin dark"></span>Chargement…</div>`;
  const list = libFiltered(), n = S.lib.picked.size;
  const cats = [["all", "Tous", S.foods.length], ...S.init.categories.map((c) => [c.id, c.title, c.count]), ["mine", "Mes images", S.uploads.length]];
  const titleOf = Object.fromEntries(S.init.categories.map((c) => [c.id, c.title]));
  return `<header class="top drag"><div class="t"><div class="small muted">${S.foods.length} aliments · ${S.uploads.length} images perso</div><h1>Bibliothèque</h1></div>
    <label class="search g nodrag">${I.search}<input type="search" placeholder="Rechercher un aliment" data-key="lib.q" data-set="lib.q" value="${esc(S.lib.q)}"></label>
    ${n ? `<button class="gb" data-act="clearPick">Désélectionner</button>` : ""}
    <button class="gb" data-act="pickNew" ${n ? "" : "disabled"}>Nouvel épisode (${n})</button>
    <button class="pb" data-act="pickAdd" ${n && S.ep ? "" : "disabled"}>Ajouter à l'épisode (${n})</button></header>
  <div class="lib"><div class="grid-wrap">
    <div class="seg g chips" role="group" aria-label="Catégories">${cats.map(([id, t, c]) => `<button data-act="cat" data-c="${id}" aria-pressed="${S.lib.cat === id}">${esc(t)}<span class="n">${c}</span></button>`).join("")}</div>
    <div class="scroll"><div class="grid">${list.slice(0, S.lib.limit).map((f) => `<button class="card grp" data-act="pick" data-k="${esc(f.key)}" aria-pressed="${S.lib.picked.has(f.key)}">
        <span class="ph" style="background:${pastel(f.name)}">${f.thumb ? `<img alt="" src="${esc(f.thumb)}" loading="lazy">` : esc(f.emoji || "🍽️")}</span>
        <b>${esc(f.name)}</b><small>${f.mine ? "image perso" : esc(f.categories.map((c) => titleOf[c] || c).join(", "))}</small><span class="check" aria-hidden="true">${S.lib.picked.has(f.key) ? I.check : ""}</span></button>`).join("")}</div>
      ${list.length > S.lib.limit ? `<div style="text-align:center;margin:16px"><button class="gb" data-act="more">Afficher plus (${list.length - S.lib.limit})</button></div>` : ""}
      ${!list.length ? `<div class="empty">${S.lib.cat === "mine" ? "Aucune image perso. Glisse des images dans la zone à droite." : "Aucun aliment trouvé."}</div>` : ""}
    </div></div>
    <aside class="libside">
      <h2 class="hd">Mes images</h2>
      <div class="grp"><div class="drop" id="dropzone">${I.img}<b>Glisse tes images ici</b>PNG, JPG, WebP. Elles sont copiées dans uploads/.<div style="margin-top:12px"><button class="gb tint" style="min-height:36px;font-size:13px" data-act="importImgs">Choisir des fichiers…</button></div></div></div>
      <h2 class="hd">Photos des aliments</h2>
      <div class="grp">
        <div class="row" style="min-height:44px"><span class="lbl">1. Pexels</span><span class="small muted">${S.init.pexels ? "clé ajoutée" : "clé requise"}</span></div>
        <div class="row" style="min-height:44px"><span class="lbl">2. Openverse</span></div>
        <div class="row" style="min-height:44px"><span class="lbl">3. Wikimedia Commons</span></div>
        <div class="row col"><span class="small muted">Clé API Pexels (gratuite sur pexels.com/api) : meilleures photos</span><input class="field left" type="password" data-key="pexels" data-set="pexels" placeholder="${S.init.pexels ? "•••••••• (remplacer)" : "colle ta clé ici"}"></div>
      </div>
      <h2 class="hd">Cache</h2>
      <div class="grp"><div class="row"><span class="lbl">Photos téléchargées</span><span class="val">${S.init.cache.count} · ${mb(S.init.cache.bytes)}</span></div>
        <button class="row" data-act="clearCache" style="color:#D70015;font-size:15px">Vider le cache</button></div>
    </aside></div>`;
}

// ------------------------------------------------------------------ renders + MCP
const STEPS = [["prep", "Voix et photos"], ["bundle", "Préparation"], ["render", "Rendu vidéo"], ["encode", "Encodage"]];
function rendersHTML() {
  const j = S.job;
  const stepIdx = j ? Math.max(0, STEPS.findIndex(([k]) => k === (j.step === "voice" || j.step === "photos" ? "prep" : j.step))) : -1;
  const jobTitle = j ? (S.episodes.find((e) => e.id === j.id) || { title: j.id }).title : "";
  const detail = j ? (j.step === "render" || j.step === "encode" ? `${j.step === "render" ? "Images" : "Encodage"} ${j.i} / ${j.n}` : j.step === "photos" ? `Aliment ${j.i} / ${j.n}` : "Démarrage…") : "";
  const elapsed = j ? (Date.now() - j.started) / 1000 : 0;
  const eta = j && j.progress > 0.2 ? ` · reste ~${Math.max(5, Math.round((elapsed / j.progress) * (1 - j.progress)))} s` : "";
  const m = S.mcp || { running: false, snippets: {} };
  const tabs = [["Claude Desktop", "Ajoute le serveur à la config de Claude Desktop en un clic (une sauvegarde .bak est gardée).", m.snippets.desktop, m.desktopInstalled ? "Réinstaller dans Claude Desktop" : "Installer dans Claude Desktop", "installDesktop"],
    ["Claude Code", "Une commande à lancer dans le terminal.", m.snippets.code, "Copier la commande", "copySnippet"],
    ["HTTP", "Pour tout agent qui parle MCP en HTTP : active le serveur ci-dessus.", m.snippets.http, "Copier l\u2019URL", "copySnippet"]];
  const t = tabs[S.mcpTab];
  return `<header class="top drag"><div class="t"><div class="small muted">Vidéos 1080×1920 · dossier out/</div><h1>Rendus et agents</h1></div>
    <button class="gb" data-act="openOut">Ouvrir le dossier</button></header>
  <div class="scroll"><div class="cols" style="flex-wrap:wrap">
  <section style="flex:1 1 420px;min-width:0" aria-label="File de rendu">
    <h2 class="hd">En cours</h2>
    <div class="grp" style="padding:16px;display:flex;flex-direction:column;gap:14px;margin-bottom:16px">${j ? `
      <div style="display:flex;align-items:center;gap:14px"><span class="thumbv" style="width:44px;height:78px;flex-basis:44px;background:#FDE2C2">🎬</span>
        <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:17px">${esc(jobTitle)}</div><div class="small muted">${detail}${eta}</div></div>
        <button class="gb icon" data-act="cancel" aria-label="Annuler le rendu">${I.x}</button></div>
      <div class="progress" role="progressbar" aria-valuenow="${Math.round(j.progress * 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${j.progress * 100}%"></i></div>
      <div class="steps">${STEPS.map(([, l], i) => `<span class="${i < stepIdx ? "done" : i === stepIdx ? "now" : ""}">${i < stepIdx ? "✓ " : ""}${l}</span>`).join("")}</div>
      <div class="small muted" style="font-family:var(--mono);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(j.last)}</div>`
      : `<div class="muted" style="text-align:center;padding:8px">Aucun rendu en cours.</div>`}</div>
    <h2 class="hd">Terminés</h2>
    <div class="grp">${S.renders.map((r) => `<div class="row" style="min-height:92px">
        <span class="thumbv" style="background:${pastel(r.title)}">${r.thumb ? `<img alt="" src="${esc(r.thumb)}">` : "🎬"}</span>
        <div style="flex:1;min-width:0"><div style="font-weight:600;font-size:15px">${esc(r.title)}</div><div class="small muted">${S.dur[r.id] ? sec(S.dur[r.id]) + " · " : ""}${mb(r.size)} · ${r.agent ? "créé par un agent" : when(r.mtime)}</div></div>
        <button class="gb icon tint" data-act="playRender" data-id="${esc(r.id)}" aria-label="Lire">${I.play}</button>
        <button class="gb icon tint" data-act="show" data-p="${esc(r.path)}" aria-label="Afficher dans le dossier">${I.folder}</button></div>`).join("") || '<div class="empty">Aucune vidéo pour l\u2019instant.</div>'}</div>
  </section>
  <section id="mcp" style="flex:1 1 420px;min-width:0" aria-label="Serveur MCP">
    <h2 class="hd">Serveur MCP pour agents IA</h2>
    <div class="grp" style="margin-bottom:16px">
      <label class="row" style="min-height:64px"><span class="dot ${m.running ? "on" : ""}" style="margin:0"></span>
        <span style="flex:1"><span style="display:block;font-weight:600;font-size:15px">${m.running ? "Serveur HTTP actif" : "Serveur HTTP arrêté"}</span><span class="small muted" style="display:block">16 outils · stdio (lancé par le client) ou HTTP sur le port ${m.port || 8765}</span></span>
        <input class="sw" type="checkbox" data-key="mcp.on" data-set="mcp.on" ${m.running ? "checked" : ""} aria-label="Serveur HTTP"></label>
      <div style="padding:14px 16px 16px;display:flex;flex-direction:column;gap:12px">
        <div class="seg flat" role="group" aria-label="Client">${tabs.map((x, i) => `<button data-act="mcpTab" data-i="${i}" aria-pressed="${i === S.mcpTab}">${x[0]}</button>`).join("")}</div>
        <div class="small" style="color:#48484D">${t[1]}</div>
        <pre class="code">${esc(t[2] || "")}</pre>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="pb" data-act="${t[4]}">${t[3]}</button>${t[4] === "installDesktop" ? '<button class="gb" data-act="copySnippet">Copier</button>' : ""}</div>
      </div></div>
    <h2 class="hd">Activité des agents</h2>
    <div class="grp">${S.activity.map((a) => `<div class="row" style="gap:10px"><span class="small muted" style="flex:0 0 42px">${new Date(a.t * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span><code class="tool">${esc(a.tool)}</code><span style="flex:1;min-width:0;font-size:14px;color:#3A3A3F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.text || a.episode_id || "")}</span></div>`).join("") || '<div class="empty">Rien pour l\u2019instant. Quand un agent utilise le serveur MCP, ses actions apparaissent ici.</div>'}</div>
  </section></div></div>`;
}

// ------------------------------------------------------------------ sheets (modals)
function drawSheet() {
  const L = $("#layer");
  if (!S.sheet) { L.innerHTML = ""; return; }
  const keep = L.querySelector("[data-key]") && document.activeElement && document.activeElement.dataset.key;
  if (S.sheet.type === "new") {
    const cats = [["", "Au hasard (tout)"], ...S.init.categories.map((c) => [c.id, `${c.title} (${c.count})`])];
    L.innerHTML = `<div class="backdrop" data-act="closeSheet"><div class="sheet g" role="dialog" aria-modal="true" aria-label="Nouvel épisode" data-stop>
      <h2>Nouvel épisode</h2><p class="muted" style="margin:0">Les aliments sont tirés au hasard. Tu pourras les changer ensuite.</p>
      <div class="grp"><label class="row"><span class="lbl">Catégorie</span><select class="field" data-key="new.cat" data-set="new.cat">${cats.map(([v, l]) => `<option value="${v}" ${S.sheet.cat === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      ${slider("new.count", "Nombre d'aliments", S.sheet.count, 3, 15, 1, S.sheet.count)}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="gb" data-act="closeSheet">Annuler</button><button class="pb" data-act="create">Créer</button></div></div></div>`;
  } else if (S.sheet.type === "add") {
    const q = norm(S.sheet.q);
    const hits = (S.foods || []).filter((f) => !q || norm(f.name).includes(q) || norm(f.query).includes(q)).slice(0, 60);
    L.innerHTML = `<div class="backdrop" data-act="closeSheet"><div class="sheet g" role="dialog" aria-modal="true" aria-label="Ajouter un aliment" data-stop>
      <h2>Ajouter un aliment</h2>
      <label class="search g" style="flex:0 0 auto">${I.search}<input type="search" placeholder="Nom de l'aliment" data-key="add.q" data-set="add.q" value="${esc(S.sheet.q)}"></label>
      <div class="grp list">${S.sheet.q.trim() ? `<button class="row food" data-act="addFree">${tile({ name: S.sheet.q, emoji: "✏️" })}<span class="nm"><b>« ${esc(S.sheet.q.trim())} »</b><span>Aliment libre : photo cherchée avec ce nom</span></span></button>` : ""}
        ${hits.map((f) => `<button class="row food" data-act="addFood" data-n="${esc(f.name)}">${tile(f)}<span class="nm"><b>${esc(f.name)}</b><span>${esc(f.query || "")}</span></span>${I.chev}</button>`).join("")}</div>
      <div style="display:flex;justify-content:flex-end"><button class="gb" data-act="closeSheet">Fermer</button></div></div></div>`;
  } else if (S.sheet.type === "video") {
    L.innerHTML = `<div class="backdrop" data-act="closeSheet"><div class="sheet g" style="width:auto;align-items:center" role="dialog" aria-modal="true" aria-label="Vidéo" data-stop>
      <video src="${esc(S.sheet.url)}" controls autoplay style="height:min(70vh,720px);aspect-ratio:9/16;border-radius:26px;background:#000"></video>
      <div style="display:flex;gap:8px"><button class="gb" data-act="show" data-p="${esc(S.sheet.path)}">Afficher dans le dossier</button><button class="pb" data-act="closeSheet">Fermer</button></div></div></div>`;
  }
  if (S.sheet.type === "update") L.innerHTML = updSheetHTML();
  const first = keep ? L.querySelector(`[data-key="${keep}"]`) : L.querySelector("input[type=search]");
  if (first && document.activeElement !== first) { first.focus(); if (first.setSelectionRange && first.value) first.setSelectionRange(first.value.length, first.value.length); }
}

function updSheetHTML() {
  const u = S.upd || {};
  const day = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const head = {
    idle: "Pas encore vérifié", checking: "Recherche d'une nouvelle version…", uptodate: "Tu as la dernière version",
    available: `${u.ahead > 1 ? `${u.ahead} nouveautés` : "Une nouveauté"} sur GitHub`, updating: "Installation de la mise à jour…",
    done: "Mise à jour installée : redémarre l'app pour l'utiliser", failed: "La mise à jour a échoué", error: "Vérification impossible",
  }[u.state] || "";
  const appFiles = (u.files || []).some((f) => f.startsWith("app/"));
  const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${l}</option>`;
  const log = (u.log || []).length && ["updating", "done", "failed"].includes(u.state);
  const main = u.state === "available" ? `<button class="pb" data-act="updRun">Mettre à jour</button>`
    : u.state === "done" ? `<button class="pb" data-act="updRestart">Redémarrer</button>`
    : u.state === "failed" ? `<button class="pb" data-act="updRun">Réessayer</button>` : "";
  return `<div class="backdrop" data-act="closeSheet"><div class="sheet g" role="dialog" aria-modal="true" aria-label="Mises à jour" data-stop>
    <h2>Mises à jour</h2>
    <div class="grp">
      <div class="row"><span class="lbl"><b>${esc(head)}</b><span class="muted small" style="display:block">${u.error ? esc(u.error) : `Version installée ${short(u.local)}${u.remote ? ` · GitHub ${short(u.remote.sha)} du ${day(u.remote.date)}` : ""}${u.checkedAt ? ` · vérifié ${when(u.checkedAt)}` : ""}`}</span></span>
        ${u.state === "checking" || u.state === "updating" ? '<span class="spin dark"></span>' : ""}</div>
      ${u.state === "available" ? u.commits.map((c) => `<div class="row"><span class="lbl">${esc(c.message)}</span><span class="muted small">${day(c.date)}</span></div>`).join("") : ""}
    </div>
    ${u.state === "available" ? `<p class="muted small" style="margin:0">${u.platform === "win32" ? "L'app se ferme, la mise à jour s'installe dans une fenêtre à part, puis l'app se rouvre." : `L'installeur récupère la nouvelle version et ne réinstalle que ce qui a changé${appFiles ? ", puis tu redémarres l'app" : ""}.`}</p>` : ""}
    ${log ? `<pre class="code" id="updlog" style="max-height:220px;overflow:auto">${esc(u.log.join("\n"))}</pre>` : ""}
    <div class="grp">
      <label class="row"><span class="lbl">Mises à jour</span><select class="field" data-set="upd.mode">${opt("auto", "Installer automatiquement", u.mode)}${opt("notify", "Me prévenir", u.mode)}${opt("off", "Ne pas vérifier", u.mode)}</select></label>
      <label class="row"><span class="lbl">Vérifier sur GitHub</span><select class="field" data-set="upd.every" ${u.mode === "off" ? "disabled" : ""}>${opt(1, "toutes les heures", u.every)}${opt(6, "toutes les 6 heures", u.every)}${opt(24, "une fois par jour", u.every)}${opt(168, "une fois par semaine", u.every)}</select></label>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end"><button class="gb" data-act="updCheck" ${["checking", "updating"].includes(u.state) ? "disabled" : ""}>Vérifier maintenant</button><button class="gb" data-act="closeSheet">Fermer</button>${main}</div>
  </div></div>`;
}

// ------------------------------------------------------------------ video in the phone
function bindVideo() {
  const v = $("#vid"), seek = $("#seek");
  if (!v || !seek) return;
  const pp = $(".player .pp"), time = $("#vtime");
  const upd = () => {
    if (v.duration) seek.value = Math.round((v.currentTime / v.duration) * 1000);
    seek.style.setProperty("--p", `${seek.value / 10}%`);
    time.textContent = sec(v.currentTime || 0);
    pp.innerHTML = v.paused ? I.play : I.pause;
  };
  v.ontimeupdate = upd; v.onplay = upd; v.onpause = upd;
  // frame 0 is a blank background: show a frame from the intro instead
  const first = () => { if (!v.currentTime && v.paused && v.duration) v.currentTime = Math.min(1.8, v.duration / 2); upd(); };
  v.onloadedmetadata = first;
  if (v.readyState >= 1) first();
  seek.oninput = () => { if (v.duration) v.currentTime = (seek.value / 1000) * v.duration; };
  upd();
}

// ------------------------------------------------------------------ data
let saveT = null;
function saveSoon() {
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    const ep = S.ep;
    if (!ep) return;
    await call("episode:save", ep);
    const row = S.episodes.find((e) => e.id === ep.id);
    if (row) { row.title = ep.title || ep.id; row.count = ep.items.length; }
    drawSoon(0);
  }, 450);
}
async function flushSave() { if (saveT) { clearTimeout(saveT); saveT = null; if (S.ep) await call("episode:save", S.ep); } }
async function openEpisode(id) {
  await flushSave();
  S.ep = await call("episode:load", id);
  S.sel = 0; S.mock = false; S.view = "studio";
  draw();
}
async function refreshLists() {
  [S.episodes, S.renders] = await Promise.all([call("episodes:list"), call("renders:list")]);
  if (S.view === "renders") S.activity = await call("activity:list");
  measureDurations();
  drawSoon(0);
}
function measureDurations() {
  for (const r of S.renders) {
    if (S.dur[r.id]) continue;
    const v = document.createElement("video");
    v.preload = "metadata"; v.src = r.url;
    v.onloadedmetadata = () => { S.dur[r.id] = v.duration; v.removeAttribute("src"); v.load(); if (S.view === "renders") drawSoon(); };
  }
}
const ensureFoods = async () => { if (!S.foods) { [S.foods, S.uploads] = await Promise.all([call("foods:list"), call("uploads:list")]); } };
async function addItems(list) {
  if (!S.ep) return;
  S.ep.items.push(...list);
  S.sel = S.ep.items.length - 1;
  S.ep = await call("episode:save", S.ep);
  refreshLists();
}
const foodToItem = (f) => { const { thumb, categories, key, mine, mtime, ...it } = f; return it; };
function pickedItems() {
  const out = [];
  for (const k of S.lib.picked) {
    if (k.startsWith("up:")) { const u = S.uploads.find((x) => "up:" + x.image === k); if (u) out.push({ name: u.name.charAt(0).toUpperCase() + u.name.slice(1), image: u.image }); }
    else { const f = S.foods.find((x) => x.name === k); if (f) out.push(foodToItem(f)); }
  }
  return out;
}

// ------------------------------------------------------------------ actions
const A = {
  go: async (el) => {
    S.view = el.dataset.v;
    if (S.view === "library") await ensureFoods();
    if (S.view === "renders") { S.activity = await call("activity:list"); S.seen = Date.now(); }
    draw();
    if (el.dataset.anchor) $("#" + el.dataset.anchor)?.scrollIntoView({ behavior: "smooth" });
  },
  open: (el) => openEpisode(el.dataset.id),
  sel: (el) => { S.sel = +el.dataset.i; draw(); },
  safe: (el) => { S.safe = el.dataset.on === "1"; draw(); },
  mock: () => { S.mock = !S.mock; draw(); },
  pp: () => { const v = $("#vid"); if (v) v.paused ? v.play() : v.pause(); },
  newSheet: async () => { await ensureFoods(); S.sheet = { type: "new", cat: "", count: 8 }; drawSheet(); },
  addSheet: async () => { await ensureFoods(); S.sheet = { type: "add", q: "" }; drawSheet(); },
  closeSheet: (el, ev) => { if (ev.target.closest("[data-stop]") && el.classList.contains("backdrop")) return; S.sheet = null; drawSheet(); },
  create: async () => {
    const ep = await call("episode:new", { category: S.sheet.cat, count: S.sheet.count });
    S.sheet = null; await refreshLists(); await openEpisode(ep.id);
  },
  addFood: async (el) => { const f = S.foods.find((x) => x.name === el.dataset.n); S.sheet = null; await addItems([foodToItem(f)]); },
  addFree: async () => { const n = S.sheet.q.trim(); S.sheet = null; await addItems([{ name: n.charAt(0).toUpperCase() + n.slice(1) }]); },
  move: (el) => {
    const d = +el.dataset.d, i = S.sel, j = i + d, it = S.ep.items;
    if (j < 0 || j >= it.length) return;
    [it[i], it[j]] = [it[j], it[i]]; S.sel = j; saveSoon(); draw();
  },
  removeItem: () => { S.ep.items.splice(S.sel, 1); S.sel = Math.max(0, Math.min(S.sel, S.ep.items.length - 1)); saveSoon(); draw(); },
  chooseImg: async () => {
    const r = await call("image:choose");
    if (!r) return;
    Object.assign(item(), { image: r.image, _thumb: r.thumb }); delete item().query; delete item().pick;
    saveSoon(); draw();
  },
  clearImg: () => { const it = item(); delete it.image; it._thumb = null; it.query = it.query || it.name; saveSoon(); draw(); },
  render: async () => {
    await flushSave();
    S.job = await call("render:start", S.ep.id, {});
    draw();
  },
  cancel: () => call("render:cancel"),
  voice: async () => {
    if (S.busy.voice) return;
    S.busy.voice = true; draw();
    try {
      const url = await call("voice:sample", { voice: get("voice"), rate: get("rate"), pitch: get("pitch"), text: S.ep.intro || "Mange ou passe ?" });
      new Audio(url).play();
    } finally { S.busy.voice = false; draw(); }
  },
  dup: async () => { await flushSave(); const ep = await call("episode:duplicate", S.ep.id); await refreshLists(); await openEpisode(ep.id); toast("Épisode dupliqué"); },
  trashEp: async () => {
    await flushSave();
    if (await call("episode:trash", S.ep.id)) { S.ep = null; await refreshLists(); if (S.episodes[0]) await openEpisode(S.episodes[0].id); else draw(); }
  },
  cat: (el) => { S.lib.cat = el.dataset.c; S.lib.limit = 120; draw(); },
  pick: (el) => { const k = el.dataset.k; S.lib.picked.has(k) ? S.lib.picked.delete(k) : S.lib.picked.add(k); draw(); },
  clearPick: () => { S.lib.picked.clear(); draw(); },
  more: () => { S.lib.limit += 120; draw(); },
  pickAdd: async () => { const list = pickedItems(); S.lib.picked.clear(); S.view = "studio"; await addItems(list); toast(`${list.length} aliment(s) ajouté(s)`); },
  pickNew: async () => {
    const list = pickedItems(); S.lib.picked.clear();
    const ep = await call("episode:new", { foods: [] });
    ep.items = list; await call("episode:save", ep);
    await refreshLists(); await openEpisode(ep.id);
  },
  importImgs: async () => { const r = await call("image:choose"); if (r) { S.uploads = await call("uploads:list"); S.lib.cat = "mine"; draw(); } },
  clearCache: async () => { S.init.cache = await call("cache:clear"); S.foods = null; await ensureFoods(); draw(); },
  openOut: () => call("shell:openOut"),
  show: (el) => call("shell:show", el.dataset.p),
  playRender: (el) => { const r = S.renders.find((x) => x.id === el.dataset.id); S.sheet = { type: "video", url: r.url, path: r.path }; drawSheet(); },
  mcpTab: (el) => { S.mcpTab = +el.dataset.i; draw(); },
  copySnippet: async () => {
    const t = [S.mcp.snippets.desktop, S.mcp.snippets.code, S.mcp.snippets.http][S.mcpTab];
    await call("clipboard:write", t); toast("Copié");
  },
  updSheet: () => { S.sheet = { type: "update" }; drawSheet(); },
  updCheck: async () => { S.upd = await call("update:check"); drawSheet(); },
  updRun: async () => {
    try { S.upd = await call("update:run"); } catch (e) { toast(e.message, true); }
    if (S.sheet && S.sheet.type === "update") drawSheet(); else { S.sheet = { type: "update" }; drawSheet(); }
  },
  updRestart: () => call("update:restart"),
  installDesktop: async () => {
    const r = await call("mcp:installDesktop");
    S.mcp = await call("mcp:status"); draw();
    toast("Ajouté à Claude Desktop : redémarre-le pour voir les outils");
    console.log("config", r.path);
  },
};

// ------------------------------------------------------------------ inputs
function setValue(path, el) {
  const v = el.type === "checkbox" ? el.checked : el.type === "range" ? Number(el.value) : el.value;
  const [scope, key] = path.split(".");
  if (scope === "lib") { S.lib.q = v; S.lib.limit = 120; return "draw"; }
  if (scope === "add") { S.sheet.q = v; drawSheet(); return; }
  if (scope === "new") { S.sheet[key === "cat" ? "cat" : "count"] = v; return el.type === "range" ? "out" : null; }
  if (path === "pexels") return "pexels";
  if (path === "mcp.on") return "mcp";
  if (scope === "upd") return "upd";
  if (!S.ep) return;
  if (scope === "theme") { S.ep.theme = { ...(S.ep.theme || {}), [key]: v }; return "save"; }
  if (scope === "ep") {
    if (key === "rate") S.ep.rate = `${v >= 0 ? "+" : ""}${v}%`;
    else if (key === "fitContain") S.ep.imageFit = v ? "contain" : "cover";
    else S.ep[key] = v;
    return "save";
  }
  if (scope === "item") {
    const it = item();
    if (key === "autoPct") { if (v) delete it.eatPercent; else it.eatPercent = 50; return "saveDraw"; }
    if (key === "surprise") { if (v === "") delete it.surprise; else it.surprise = v === "false" ? false : v; return "save"; }
    if (key === "pick") { it.pick = Number(v); if (!it.pick) delete it.pick; return "save"; }
    if (["say", "query", "imageFit"].includes(key) && v === "") { delete it[key]; return "save"; }
    it[key] = v;
    return "save";
  }
}
function liveOut(el) {  // update a slider's label without redrawing
  const k = el.dataset.set, v = Number(el.value), out = document.querySelector(`[data-out="${CSS.escape(k)}"]`);
  el.style.setProperty("--p", `${((v - el.min) / (el.max - el.min)) * 100}%`);
  const txt = { "ep.rate": `${v > 0 ? "+" : ""}${v} %`, "ep.decisionSeconds": `${fr(v)} s`, "ep.revealSeconds": `${fr(v)} s`, "ep.zoom": fr(v, 2),
    "ep.surpriseRate": `${Math.round(v * 100)} %`, "ep.sfxVolume": v ? `${Math.round(v * 100)} %` : "coupés", "item.eatPercent": `${v} %` }[k] ?? String(v);
  if (out) out.textContent = txt;
  if (k === "ep.zoom") { const m = $(".mock .in"); if (m) m.style.transform = `scale(${v / 0.7})`; }
}
document.addEventListener("input", (ev) => {
  const el = ev.target.closest("[data-set]");
  if (!el) return;
  const r = setValue(el.dataset.set, el);
  if (el.type === "range") liveOut(el);
  if (r === "draw") drawSoon(120);
  if (r === "save" || r === "saveDraw") saveSoon();
  if (el.dataset.set === "ep.title") { const row = S.episodes.find((e) => S.ep && e.id === S.ep.id); if (row) row.title = el.value; }
});
document.addEventListener("change", async (ev) => {
  const el = ev.target.closest("[data-set]");
  if (!el) return;
  const k = el.dataset.set;
  if (k === "pexels") { if (el.value.trim()) { S.init.pexels = await call("env:pexels", el.value); toast("Clé Pexels enregistrée"); el.value = ""; draw(); } return; }
  if (k === "mcp.on") { S.mcp = await call(el.checked ? "mcp:start" : "mcp:stop"); draw(); return; }
  if (k.startsWith("upd.")) { S.upd = await call("update:settings", { [k.slice(4)]: el.value }); drawSheet(); return; }
  if (k.startsWith("add.") || k.startsWith("new.")) return;
  if (el.tagName === "SELECT" || el.type === "checkbox" || el.type === "range" || el.type === "color" || k === "item.name") draw();
});
document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const f = A[el.dataset.act];
  if (f) { ev.preventDefault(); Promise.resolve(f(el, ev)).catch((e) => console.error(e)); }
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && S.sheet) { S.sheet = null; drawSheet(); }
  if (ev.key === "Enter" && S.sheet && S.sheet.type === "add" && S.sheet.q.trim()) A.addFree();
});

// pictures that fail to load (no photo cached yet) leave the pastel tile and its emoji
document.addEventListener("error", (ev) => { if (ev.target.tagName === "IMG") ev.target.remove(); }, true);

// drag and drop of pictures: on a food (Studio) or into the library
document.addEventListener("dragover", (ev) => {
  ev.preventDefault();
  const z = ev.target.closest("#dropzone, .colC .grp, .phone");
  document.querySelectorAll(".drop.over").forEach((d) => d !== z && d.classList.remove("over"));
  if (z && z.id === "dropzone") z.classList.add("over");
});
document.addEventListener("dragleave", (ev) => { if (ev.target.id === "dropzone") ev.target.classList.remove("over"); });
document.addEventListener("drop", async (ev) => {
  ev.preventDefault();
  const files = [...ev.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean);
  if (!files.length) return;
  const rels = await call("image:import", files);
  S.uploads = await call("uploads:list");
  if (S.view === "studio" && S.ep && item()) {
    const it = item();
    it.image = rels[0]; it._thumb = (S.uploads.find((u) => u.image === rels[0]) || {}).thumb; delete it.query; delete it.pick;
    saveSoon(); toast(`Image de « ${it.name} » remplacée`);
  } else {
    S.lib.cat = "mine"; toast(`${rels.length} image(s) ajoutée(s)`);
  }
  draw();
});

// ------------------------------------------------------------------ live events from the main process
api.on("render:progress", (j) => { S.job = j; drawSoon(300); });
api.on("render:done", async (d) => {
  S.job = null;
  if (d.ok) toast("Vidéo prête 🎬");
  else if (d.cancelled) toast("Rendu annulé");
  else toast("Rendu échoué : " + (d.error || "voir le terminal"), true);
  if (S.ep && S.ep.id === d.id && d.ok) { const sel = S.sel; S.ep = await call("episode:load", d.id); S.sel = sel; S.mock = false; }
  await refreshLists();
});
api.on("mcp:status", (m) => { S.mcp = m; if (m.error) toast("Serveur MCP arrêté : " + m.error, true); drawSoon(0); });
api.on("fs:changed", () => refreshLists());
api.on("update:status", (u) => {
  const was = S.upd && S.upd.state;
  S.upd = u; drawSoon(0);
  if (S.sheet && S.sheet.type === "update") drawSheet();
  if (u.state === "available" && was !== "available" && u.mode === "notify") toast("Mise à jour disponible : clique en bas de la barre latérale");
});
api.on("update:log", (line) => {
  if (!S.upd) return;
  S.upd.log.push(line);
  const pre = $("#updlog");
  if (pre) { pre.textContent += "\n" + line; pre.scrollTop = pre.scrollHeight; }
  else if (S.sheet && S.sheet.type === "update") drawSheet();
});
api.on("update:open", () => { S.sheet = { type: "update" }; drawSheet(); });

// ------------------------------------------------------------------ start
(async () => {
  if (api.platform === "darwin") document.body.classList.add("mac");
  S.init = await call("app:init");
  S.job = S.init.job;
  S.mcp = await call("mcp:status");
  S.upd = await call("update:status");
  S.seen = Date.now();
  await refreshLists();
  if (!S.init.pythonOk || !S.init.remotionOk) toast("Moteur incomplet : relance l'installeur (install.sh ou install.cmd).", true);
  if (S.episodes[0]) await openEpisode(S.episodes[0].id); else draw();
})();
