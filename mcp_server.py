#!/usr/bin/env python3
"""
MCP server for the "Mange ou Passe" video engine.

Lets AI agents browse the food dataset, write episodes, render TikTok videos and look at frames.

Run (stdio):       .venv/bin/python mcp_server.py          (Windows: .venv\\Scripts\\python.exe mcp_server.py)
Run (HTTP):        .venv/bin/python mcp_server.py --http --port 8765
Claude Code:       claude mcp add eat-or-pass -- /abs/path/.venv/bin/python /abs/path/mcp_server.py
The installer (install.sh / install.ps1) prints the exact command for your machine.

Everything slow (voice, photos, rendering) runs as a background job: render_video returns a job id,
then poll job_status or block with wait_for_job.
"""
from __future__ import annotations

import argparse
import base64
import binascii
import contextlib
import json
import os
import shutil
import re
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from mcp.server.mcpserver import Image, MCPServer
from mcp.server.mcpserver.exceptions import ToolError

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_episode as be  # noqa: E402  (dataset helpers only; builds run in a subprocess)

_VENV_PY = ROOT / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
PYTHON = str(_VENV_PY) if _VENV_PY.exists() else sys.executable
# Remotion CLI run through node directly: no npx / shell, so it works the same on Windows, macOS and Linux
_LOCAL_NODE = ROOT / ".tools" / "node" / ("node.exe" if os.name == "nt" else "bin/node")  # installed by install.*
NODE = str(_LOCAL_NODE) if _LOCAL_NODE.exists() else (shutil.which("node") or "node")
REMOTION = [NODE, str(ROOT / "node_modules" / "@remotion" / "cli" / "remotion-cli.js")]
_ENV = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"}
EPISODES = ROOT / "episodes"
UPLOADS = ROOT / "uploads"  # images/music sent by agents as base64
OUT = ROOT / "out"

mcp = MCPServer(
    name="eat-or-pass",
    title="Mange ou Passe — générateur de vidéos TikTok",
    instructions=(
        "Generates vertical 1080x1920 'Mange ou Passe' (eat or pass) food videos with French voice-over, live captions, "
        "photos, countdown, fake vote stats and random surprises. Typical flow: list_categories / search_foods -> "
        "create_episode -> render_video -> wait_for_job -> (optional) preview_frame to check the result. "
        "make_video does create + render in one call. Rendering a 60 s video takes ~1-3 minutes. "
        "Own pictures: give a food an `image` (local path, http(s) URL or data:image/...;base64 URI), or use "
        "upload_image / set_food_image. All video parameters (voice, timing, colours, labels, transitions, music, "
        "captions...) are listed by get_settings and passed as `settings`."
    ),
)

# --------------------------------------------------------------------------- jobs

JOBS: dict[str, dict[str, Any]] = {}
_LOCK = threading.Lock()
_RENDER_LOCK = threading.Lock()  # one render at a time: Remotion already uses every CPU core


def _job_update(job_id: str, **kw: Any) -> None:
    with _LOCK:
        JOBS[job_id].update(kw)


def _log(job_id: str, line: str) -> None:
    with _LOCK:
        logs = JOBS[job_id]["log"]
        logs.append(line.rstrip())
        del logs[:-40]


def _run_build(job_id: str | None, episode_id: str, force: bool, cutout: bool) -> None:
    cmd = [PYTHON, str(ROOT / "scripts" / "build_episode.py"), str(EPISODES / f"{episode_id}.json")]
    if force:
        cmd.append("--force")
    if cutout:
        cmd.append("--cutout")
    proc = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            encoding="utf-8", errors="replace", env=_ENV)
    assert proc.stdout
    lines: list[str] = []
    for line in proc.stdout:
        lines.append(line.rstrip())
        if job_id:
            _log(job_id, line)
    if proc.wait() != 0:
        raise ToolError("préparation de l'épisode échouée : " + " | ".join(l for l in lines[-3:] if l.strip()))


def _run_render(job_id: str, episode_id: str) -> Path:
    OUT.mkdir(exist_ok=True)
    out = OUT / f"{episode_id}.mp4"
    cmd = [*REMOTION, "render", "src/index.ts", "EatOrPass", str(out),
           f"--props={json.dumps({'episodeId': episode_id})}"]
    proc = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            encoding="utf-8", errors="replace", env=_ENV)
    assert proc.stdout
    for line in proc.stdout:
        m = re.search(r"(Rendered|Encoded) (\d+)/(\d+)", line)
        if m:
            done, total = int(m.group(2)), int(m.group(3))
            base = 0.15 if m.group(1) == "Rendered" else 0.9
            span = 0.75 if m.group(1) == "Rendered" else 0.1
            _job_update(job_id, progress=round(base + span * done / total, 3))
        else:
            _log(job_id, line)
    if proc.wait() != 0:
        raise ToolError("remotion render failed")
    return out


def _job_thread(job_id: str, episode_id: str, force: bool, cutout: bool) -> None:
    try:
        _job_update(job_id, state="running", phase="assets (voix, photos, surprises)", progress=0.02)
        _run_build(job_id, episode_id, force, cutout)
        _job_update(job_id, phase="en attente du moteur de rendu", progress=0.15)
        with _RENDER_LOCK:
            _job_update(job_id, phase="rendu vidéo")
            out = _run_render(job_id, episode_id)
        _job_update(job_id, state="done", phase="terminé", progress=1.0, output=str(out),
                    finished_at=time.time(), duration_seconds=_video_seconds(episode_id))
    except Exception as e:  # report, never crash the server
        _job_update(job_id, state="error", error=str(e), finished_at=time.time())


def _start_job(episode_id: str, force: bool = False, cutout: bool = False) -> str:
    job_id = uuid.uuid4().hex[:10]
    with _LOCK:
        JOBS[job_id] = {"job_id": job_id, "episode_id": episode_id, "state": "queued", "phase": "en file",
                        "progress": 0.0, "output": None, "error": None, "log": [], "started_at": time.time()}
    threading.Thread(target=_job_thread, args=(job_id, episode_id, force, cutout), daemon=True).start()
    return job_id


def _public_job(job_id: str) -> dict:
    with _LOCK:
        if job_id not in JOBS:
            raise ToolError(f"job inconnu : {job_id}")
        j = dict(JOBS[job_id])
    j["log_tail"] = j.pop("log")[-8:]
    return j


# --------------------------------------------------------------------------- episode helpers

ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,60}$")


def _episode_path(episode_id: str) -> Path:
    if not ID_RE.match(episode_id):
        raise ToolError("episode_id : minuscules, chiffres et tirets uniquement")
    return EPISODES / f"{episode_id}.json"


def _load_episode(episode_id: str) -> dict:
    p = _episode_path(episode_id)
    if not p.exists():
        raise ToolError(f"épisode inconnu : {episode_id}")
    return json.loads(p.read_text(encoding="utf-8"))


IMG_EXT = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
           "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/wav": ".wav", "audio/x-wav": ".wav"}


def _save_upload(data: str, filename: str = "") -> str:
    """Store base64 / data-URI bytes under uploads/ and return the project-relative path."""
    mime = ""
    if data.startswith("data:"):
        head, _, data = data.partition(",")
        mime = head[5:].split(";")[0]
    try:
        raw = base64.b64decode(data, validate=False)
    except binascii.Error as e:
        raise ToolError(f"base64 invalide : {e}") from e
    if not raw:
        raise ToolError("fichier vide")
    ext = Path(filename).suffix.lower() or IMG_EXT.get(mime) or (".png" if raw[:4] == b"\x89PNG" else ".jpg")
    stem = re.sub(r"[^a-z0-9-]+", "-", Path(filename).stem.lower()).strip("-")[:40] or "upload"
    UPLOADS.mkdir(exist_ok=True)
    path = UPLOADS / f"{stem}-{uuid.uuid4().hex[:6]}{ext}"
    path.write_bytes(raw)
    return path.relative_to(ROOT).as_posix()


def _check_image(src: str) -> str:
    """Normalise an item's image: data URI -> uploads/ file; local path must exist."""
    if src.startswith("data:"):
        return _save_upload(src)
    if src.startswith(("http://", "https://")):
        try:
            be.http_bytes(src)
        except Exception as e:
            raise ToolError(f"image inaccessible : {src} ({e})") from e
        return src
    p = Path(src).expanduser()
    if not (p if p.is_absolute() else ROOT / p).is_file():
        raise ToolError(f"image introuvable : {src}")
    return src


def _resolve_foods(foods: list[Any]) -> list[dict]:
    """Accepts dataset names, free text, or full item dicts (with an optional own image)."""
    index = {f["name"].lower(): f for f in be.load_foods()}
    items = []
    for f in foods:
        if isinstance(f, dict):
            if not f.get("name"):
                raise ToolError(f"aliment sans nom : {f}")
            base = index.get(str(f["name"]).lower(), {})
            item = {**base, **f}
            if item.get("image"):
                item["image"] = _check_image(str(item["image"]))
            if item.get("imageFit") not in (None, "cover", "contain"):
                raise ToolError("imageFit : cover ou contain")
            items.append(item)
        else:
            items.append(dict(index.get(str(f).lower(), {"name": str(f), "query": str(f)})))
    return items


def _check_settings(settings: dict) -> dict:
    """Validate episode settings against build_episode.SETTINGS (unknown keys and wrong types are refused)."""
    out = {}
    for k, v in (settings or {}).items():
        if k not in be.SETTINGS:
            raise ToolError(f"réglage inconnu : {k}. Voir get_settings.")
        default = be.SETTINGS[k][0]
        if k == "theme":
            if not isinstance(v, dict) or set(v) - set(default):
                raise ToolError(f"theme : objet avec les clés {', '.join(default)}")
        elif k == "transitions":
            ok = {"slide", "slide-up", "wipe", "flip", "iris", "clock", "fade", "none"}
            if not isinstance(v, list) or not v or set(v) - ok:
                raise ToolError(f"transitions : liste non vide parmi {', '.join(sorted(ok))}")
        elif k == "music" and v:
            if not isinstance(v, str):
                raise ToolError("music : chemin, URL ou data URI")
            v = _save_upload(v, "music") if v.startswith("data:") else v
        elif k == "imageFit" and v not in ("cover", "contain"):
            raise ToolError("imageFit : cover ou contain")
        elif isinstance(default, bool) and not isinstance(v, bool):
            raise ToolError(f"{k} : true ou false")
        elif isinstance(default, (int, float)) and not isinstance(default, bool):
            if isinstance(v, bool) or not isinstance(v, (int, float)):
                raise ToolError(f"{k} : nombre attendu")
        elif isinstance(default, str) and not isinstance(v, str):
            raise ToolError(f"{k} : texte attendu")
        out[k] = v
    if "captionWords" in out and not 2 <= out["captionWords"] <= 6:
        raise ToolError("captionWords : entre 2 et 6")
    if "zoom" in out and not 0.4 <= out["zoom"] <= 1:
        raise ToolError("zoom : entre 0.4 et 1")
    if "fps" in out and not 15 <= out["fps"] <= 60:
        raise ToolError("fps : entre 15 et 60")
    return out


def _find_item(ep: dict, food: str | int) -> int:
    items = ep["items"]
    if isinstance(food, int) or str(food).isdigit():
        i = int(food) - 1
        if not 0 <= i < len(items):
            raise ToolError(f"aliment n°{food} : l'épisode en a {len(items)}")
        return i
    for i, it in enumerate(items):
        if it["name"].lower() == str(food).lower():
            return i
    raise ToolError(f"aliment introuvable : {food}. Aliments : {', '.join(it['name'] for it in items)}")


def _activity(tool: str, text: str, episode_id: str = "") -> None:
    """Append one line to out/agent-activity.jsonl: the desktop app shows it as the agents' activity."""
    with contextlib.suppress(OSError):
        OUT.mkdir(parents=True, exist_ok=True)
        with (OUT / "agent-activity.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.time(), "tool": tool, "text": text, "episode_id": episode_id},
                               ensure_ascii=False) + "\n")


def _save_episode(ep: dict) -> None:
    _episode_path(ep["id"]).write_text(json.dumps(ep, ensure_ascii=False, indent=2), encoding="utf-8")


def _props(episode_id: str) -> dict | None:
    p = ROOT / "public" / "episodes" / episode_id / "props.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def _timeline(props: dict) -> dict:
    """Python mirror of src/timing.ts (keep in sync)."""
    fps, T = props["fps"], 14
    sec = lambda s: round(s * fps)  # noqa: E731

    def spoken(v: dict) -> float:
        return min(v["duration"], v["words"][-1]["end"] + 0.1) if v["words"] else v["duration"]

    intro = max(sec(1.8), sec(0.1 + spoken(props["intro"]) + 0.2)) + T
    start = intro - T
    rows = []
    for i, it in enumerate(props["items"]):
        ds = sec(0.35 + spoken(it["voice"]) + 0.12)
        rs = ds + sec(props["decisionSeconds"])
        length = rs + sec(it.get("revealSeconds") or props["revealSeconds"]) + T
        rows.append({"n": i + 1, "name": it["name"], "start_s": round(start / fps, 2),
                     "countdown_s": round((start + ds) / fps, 2), "reveal_s": round((start + rs) / fps, 2),
                     "eat_percent": it["eatPercent"], "surprise": (it.get("surprise") or {}).get("type")})
        start += length - T
    outro_len = sec(0.1 + spoken(props["outro"]) + 1.6)
    return {"items": rows, "outro_s": round(start / fps, 2), "total_s": round((start + outro_len) / fps, 2)}


def _video_seconds(episode_id: str) -> float | None:
    p = _props(episode_id)
    return _timeline(p)["total_s"] if p else None


# --------------------------------------------------------------------------- tools


@mcp.tool()
def list_categories() -> list[dict]:
    """Food categories available in the dataset, with how many foods each holds."""
    from collections import Counter

    c = Counter(cat for f in be.load_foods() for cat in f.get("categories", []))
    return [{"category": k, "foods": v, "intro_title": be.CATEGORY_TITLES.get(k, "")} for k, v in sorted(c.items())]


@mcp.tool()
def search_foods(text: str = "", category: str = "", limit: int = 40) -> dict:
    """Search the food dataset (504+ foods) by name/English query substring and/or category."""
    foods = be.load_foods()
    t = text.lower().strip()
    res = [f for f in foods
           if (not category or category in f.get("categories", []))
           and (not t or t in f["name"].lower() or t in f.get("query", "").lower())]
    return {"total": len(res), "foods": res[: max(1, min(limit, 500))]}


@mcp.tool()
def list_voices(locale_prefix: str = "fr-") -> list[dict]:
    """Neural TTS voices usable in an episode's "voice" field (edge-tts). Default: French voices."""
    import asyncio

    import edge_tts

    voices = asyncio.run(edge_tts.list_voices())
    return [{"voice": v["ShortName"], "gender": v["Gender"], "locale": v["Locale"]}
            for v in voices if v["ShortName"].startswith(locale_prefix)]


@mcp.tool()
def create_episode(
    foods: list[Any] | None = None,
    category: str = "",
    count: int = 8,
    title: str = "",
    episode_id: str = "",
    voice: str = "fr-FR-DeniseNeural",
    rate: str = "+8%",
    intro: str = "",
    outro: str = "",
    decision_seconds: float = 3.0,
    reveal_seconds: float = 1.6,
    surprises: bool = True,
    surprise_rate: float = 0.45,
    handle: str = "",
    seed: str = "",
    settings: dict | None = None,
    extra: dict | None = None,
) -> dict:
    """Write a new episode JSON (does not render).

    foods: list of dataset names ("Natto"), free text ("Pizza au fromage"), or item objects
      {name, image?, imageFit?, query?, say?, emoji?, eatPercent?, surprise?, reaction?, sticker?, pick?, cutout?}.
      image = your own picture instead of a searched photo: local path (absolute or relative to the project),
      http(s) URL, or "data:image/png;base64,...". imageFit: cover (crop to square) | contain (whole picture).
      say = text spoken instead of the name; eatPercent = the fake "eat" vote (0-100). surprise can be one of
      zoom|rain|fakeout|tap|sticker|reaction, or false to forbid one on that food.
      If omitted, `count` random foods are drawn (from `category` if given, see list_categories).
    title: short theme used in the intro ("spécial street food"); defaults to the category title.
    surprises/surprise_rate: random unexpected moments (dramatic zoom, emoji rain, fake stats glitch,
      tapping hand, sticker, voice reaction). seed makes the random food draw reproducible.
    settings: any video parameter from get_settings (theme colours, background, labels, emojis, titles,
      transitions, captionWords, showHeader, showNumber, zoom, music, musicVolume, sfxVolume, fps, pitch, imageFit...).
      Explicit arguments above override the same keys in settings. extra: old name of settings.
    """
    settings = _check_settings({**(extra or {}), **(settings or {})})
    episode_id = episode_id or time.strftime("ep-%Y%m%d-%H%M%S")
    path = _episode_path(episode_id)
    if foods:
        items = _resolve_foods(foods)
        title = title or be.CATEGORY_TITLES.get(category, "")
    else:
        with contextlib.redirect_stdout(sys.stderr):  # stdout is the MCP channel: keep it clean
            tmp = be.random_episode(count, title or None, category or None, seed or None, ep_id=episode_id)
        items = json.loads(tmp.read_text(encoding="utf-8"))["items"]
        title = title or be.CATEGORY_TITLES.get(category, "")
    ep = {
        "id": episode_id,
        "voice": voice,
        "rate": rate,
        "intro": intro or (f"Mange ou passe, {title} !" if title else "Mange ou passe ?"),
        "outro": outro or "Alors, combien t'en as mangé ? Écris ton score en commentaire !",
        "decisionSeconds": decision_seconds,
        "revealSeconds": reveal_seconds,
        "surprises": surprises,
        "surpriseRate": surprise_rate,
        "handle": handle,
        "items": items,
    }
    explicit = {"voice": voice, "rate": rate, "decisionSeconds": decision_seconds, "revealSeconds": reveal_seconds,
                "surprises": surprises, "surpriseRate": surprise_rate, "handle": handle}
    for k, v in settings.items():  # settings fill in, explicit non-default arguments win
        if k not in explicit or explicit[k] == be.SETTINGS[k][0]:
            ep[k] = v
    path.write_text(json.dumps(ep, ensure_ascii=False, indent=2), encoding="utf-8")
    _activity("create_episode", f"{episode_id} · {len(items)} aliments", episode_id)
    return {"episode_id": episode_id, "path": str(path), "foods": [i["name"] for i in items], "episode": ep}


@mcp.tool()
def get_episode(episode_id: str) -> dict:
    """Return an episode's JSON plus, once built, its timeline (when each food, countdown, reveal and surprise happen)."""
    ep = _load_episode(episode_id)
    p = _props(episode_id)
    out = OUT / f"{episode_id}.mp4"
    return {"episode": ep, "timeline": _timeline(p) if p else None, "video": str(out) if out.exists() else None}


@mcp.tool()
def update_episode(episode_id: str, changes: dict) -> dict:
    """Change an episode. `changes` may hold any get_settings key (theme is merged key by key, null resets a
    setting to its default), "intro"/"outro" texts, or "items" (replaces the whole food list, same format as
    create_episode foods). Then call render_video again: voice, photos and timing are redone only where needed."""
    ep = _load_episode(episode_id)
    changes = dict(changes)
    touched = ", ".join(map(str, changes)) or "aucun changement"
    if "items" in changes:
        ep["items"] = _resolve_foods(changes.pop("items"))
    for k in ("intro", "outro"):
        if k in changes:
            ep[k] = str(changes.pop(k))
    resets = [k for k, v in changes.items() if v is None]
    for k in resets:
        if k not in be.SETTINGS:
            raise ToolError(f"réglage inconnu : {k}")
        ep.pop(k, None)
        changes.pop(k)
    checked = _check_settings(changes)
    if "theme" in checked:
        checked["theme"] = {**ep.get("theme", {}), **checked["theme"]}
    ep.update(checked)
    ep["id"] = episode_id
    _save_episode(ep)
    _activity("update_episode", f"{episode_id} · {touched}", episode_id)
    return {"episode_id": episode_id, "episode": ep}


@mcp.tool()
def get_settings() -> dict:
    """Every video parameter an episode accepts (create_episode settings=..., update_episode changes=...),
    with its default value and meaning, plus the per-food fields."""
    return {
        "episode_settings": {k: {"default": d, "description": desc} for k, (d, desc) in be.SETTINGS.items()},
        "texts": {"intro": "phrase dite au début", "outro": "phrase dite à la fin"},
        "food_fields": {
            "name": "nom affiché et dit (obligatoire)",
            "image": "ta propre image : chemin local, URL http(s) ou data:image/...;base64,... (sinon photo cherchée)",
            "imageFit": "cover | contain (remplace le réglage de l'épisode)",
            "query": "recherche photo en anglais si pas d'image",
            "pick": "n-ième résultat de recherche (0 = premier)",
            "say": "texte prononcé à la place du nom",
            "emoji": "emoji de l'aliment (intro, pluie d'emojis, carte de secours)",
            "eatPercent": "faux pourcentage MANGE 0-100 (sinon tiré selon la catégorie)",
            "surprise": "zoom | rain | fakeout | tap | sticker | reaction | false",
            "reaction": "phrase de la surprise reaction", "sticker": "texte de la surprise sticker",
            "cutout": "détourer cette photo (rembg)",
        },
    }


@mcp.tool()
def upload_image(data_base64: str, filename: str = "image.png") -> dict:
    """Save an image (or music file) sent as base64 or a data: URI into the project's uploads/ folder.
    Returns the path to use as a food's `image` (or as the `music` setting)."""
    path = _save_upload(data_base64, filename)
    _activity("upload_image", path)
    return {"path": path}


@mcp.tool()
def set_food_image(episode_id: str, food: str, image: str, image_fit: str = "") -> dict:
    """Replace one food's picture with your own. food = its name or its number (1 = first).
    image = local path, http(s) URL, or data:image/...;base64 URI. image_fit = cover | contain (optional).
    Re-render (render_video) or preview_frame afterwards: only that photo is redone."""
    ep = _load_episode(episode_id)
    i = _find_item(ep, food)
    ep["items"][i]["image"] = _check_image(image)
    if image_fit:
        if image_fit not in ("cover", "contain"):
            raise ToolError("image_fit : cover ou contain")
        ep["items"][i]["imageFit"] = image_fit
    _save_episode(ep)
    _activity("set_food_image", f"{ep['items'][i]['name']} · image perso", episode_id)
    return {"episode_id": episode_id, "food": ep["items"][i]}


@mcp.tool()
def list_episodes() -> list[dict]:
    """All episodes on disk, with their rendered video path if any."""
    rows = []
    for p in sorted(EPISODES.glob("*.json")):
        try:
            ep = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        out = OUT / f"{p.stem}.mp4"
        rows.append({"episode_id": p.stem, "foods": len(ep.get("items", [])), "intro": ep.get("intro"),
                     "video": str(out) if out.exists() else None})
    return rows


@mcp.tool()
def render_video(episode_id: str, force: bool = False, cutout: bool = False) -> dict:
    """Start building assets (voice, photos, surprises) and rendering the MP4 in the background.
    Returns a job_id: follow it with job_status or wait_for_job. force=true regenerates voice and photos."""
    _load_episode(episode_id)
    _activity("render_video", f"{episode_id} · rendu lancé", episode_id)
    return {"job_id": _start_job(episode_id, force, cutout), "episode_id": episode_id}


@mcp.tool()
def make_video(
    foods: list[Any] | None = None,
    category: str = "",
    count: int = 8,
    title: str = "",
    episode_id: str = "",
    voice: str = "fr-FR-DeniseNeural",
    surprises: bool = True,
    handle: str = "",
    seed: str = "",
    intro: str = "",
    outro: str = "",
    settings: dict | None = None,
) -> dict:
    """One call: create an episode (same meaning as create_episode, including own images in foods and any
    get_settings parameter in settings) and start its render. Returns episode_id and job_id."""
    ep = create_episode(foods=foods, category=category, count=count, title=title, episode_id=episode_id,
                        voice=voice, surprises=surprises, handle=handle, seed=seed, intro=intro, outro=outro,
                        settings=settings)
    _activity("make_video", f"{ep['episode_id']} · rendu lancé", ep["episode_id"])
    return {"episode_id": ep["episode_id"], "foods": ep["foods"], "job_id": _start_job(ep["episode_id"])}


@mcp.tool()
def job_status(job_id: str) -> dict:
    """State of a render job: queued|running|done|error, phase, progress 0-1, output path, last log lines."""
    return _public_job(job_id)


@mcp.tool()
def wait_for_job(job_id: str, timeout_seconds: int = 300) -> dict:
    """Block until the job finishes or the timeout expires (max 600 s), then return its status."""
    deadline = time.time() + max(1, min(timeout_seconds, 600))
    while time.time() < deadline:
        j = _public_job(job_id)
        if j["state"] in ("done", "error"):
            return j
        time.sleep(1.5)
    return _public_job(job_id)


@mcp.tool()
def list_jobs() -> list[dict]:
    """All jobs started since the server launched."""
    with _LOCK:
        ids = list(JOBS)
    return [{k: v for k, v in _public_job(i).items() if k != "log_tail"} for i in ids]


@mcp.tool()
def preview_frame(episode_id: str, seconds: float = 5.0, width: int = 540) -> Image:
    """Render a single frame of the episode at `seconds` as a PNG so you can check the visuals.
    Builds what changed first (can take ~30 s the first time). Use get_episode's timeline to aim at
    a countdown, a reveal or a surprise."""
    _load_episode(episode_id)
    _run_build(None, episode_id, False, False)  # cached: only what changed is redone
    props = _props(episode_id)
    frame = max(0, round(seconds * props["fps"]))
    tmp = OUT / "previews"
    tmp.mkdir(parents=True, exist_ok=True)
    png = tmp / f"{episode_id}-{frame}.png"
    scale = max(0.1, min(1.0, width / 1080))
    r = subprocess.run([*REMOTION, "still", "src/index.ts", "EatOrPass", str(png), f"--frame={frame}",
                        f"--scale={scale}", f"--props={json.dumps({'episodeId': episode_id})}"],
                       cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", env=_ENV)
    if r.returncode != 0:
        raise ToolError(r.stdout[-800:] + r.stderr[-800:])
    return Image(path=png)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--http", action="store_true", help="streamable HTTP transport instead of stdio")
    ap.add_argument("--port", type=int, default=8765)
    a = ap.parse_args()
    if a.http:
        mcp.run("streamable-http", port=a.port)
    else:
        mcp.run("stdio")


if __name__ == "__main__":
    main()
