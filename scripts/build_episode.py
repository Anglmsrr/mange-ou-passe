#!/usr/bin/env python3
"""
Eat or Pass — asset builder.

Reads an episode JSON, then:
  1. generates the voice-over (edge-tts, word-level timings) per segment
  2. fetches / normalises one photo per food (local file > Pexels > Openverse)
  3. optionally cuts the food out of its background (rembg, --cutout)
  4. synthesises the sound effects (pop, tick, whoosh, ding) if missing
  5. writes public/episodes/<id>/props.json, consumed by the Remotion composition

Usage:
  python scripts/build_episode.py episodes/demo.json [--cutout] [--force]
  python scripts/build_episode.py --random 8 --title "Spécial street food"   # writes episodes/<id>.json then builds
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import hashlib
import io
import json
import math
import os
import random
import re
import struct
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
UA = "EatOrPassEngine/1.0 (video generator)"

try:  # python.org macOS builds ship without CA certs
    import certifi, ssl
    _SSL = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    _SSL = None

# --------------------------------------------------------------------------- utils


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "item"


def http_json(url: str, headers: dict | None = None) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=30, context=_SSL) as r:
        return json.loads(r.read().decode())


def http_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60, context=_SSL) as r:
        return r.read()


def load_dotenv() -> None:
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"'))


# --------------------------------------------------------------------------- TTS

# edge-tts output format: audio-24khz-48kbitrate-mono-mp3 (CBR) -> duration from size
EDGE_BITRATE = 48_000


async def _edge_tts(text: str, voice: str, rate: str, pitch: str, out: Path) -> tuple[float, list[dict]]:
    import edge_tts

    com = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    words: list[dict] = []
    size = 0
    with out.open("wb") as f:
        async for chunk in com.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
                size += len(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                words.append({"text": chunk["text"], "start": round(start, 3),
                              "end": round(start + chunk["duration"] / 1e7, 3)})
    duration = size * 8 / EDGE_BITRATE
    return round(duration, 3), words


def attach_punctuation(text: str, words: list[dict]) -> list[dict]:
    """edge-tts drops punctuation: re-attach '?' '!' ',' to the words for nicer captions."""
    out, cursor = [], 0
    for w in words:
        idx = text.find(w["text"], cursor)
        if idx == -1:
            out.append(w)
            continue
        end = idx + len(w["text"])
        m = re.match(r"\s*([?!.,…:;]+)", text[end:])
        punct = m.group(1).replace(" ", "") if m and m.group(1) != "." else ""
        if punct and punct[0] in "?!:;":
            punct = "\u202f" + punct  # French typography: narrow no-break space before ? ! : ;
        disp = w["text"] + punct
        out.append({**w, "text": disp})
        cursor = end
    return out


def tts(text: str, cfg: dict, out: Path, force: bool) -> dict:
    meta = out.with_suffix(".json")
    if out.exists() and meta.exists() and not force:
        cached = json.loads(meta.read_text(encoding="utf-8"))
        if cached.get("text") == text and cached.get("voice") == cfg["voice"]:
            return cached
    for attempt in range(3):
        try:
            duration, words = asyncio.run(_edge_tts(text, cfg["voice"], cfg["rate"], cfg["pitch"], out))
            break
        except Exception as e:  # network hiccup
            if attempt == 2:
                raise
            print(f"   tts retry ({e})")
            time.sleep(2)
    data = {"text": text, "voice": cfg["voice"], "file": out.relative_to(PUBLIC).as_posix(),
            "duration": duration, "words": attach_punctuation(text, words)}
    meta.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    return data


# --------------------------------------------------------------------------- images


def search_pexels(query: str, pick: int = 0) -> tuple[str, str] | None:
    key = os.environ.get("PEXELS_API_KEY")
    if not key:
        return None
    q = urllib.parse.quote(query)
    data = http_json(f"https://api.pexels.com/v1/search?query={q}&per_page=8&orientation=square",
                     {"Authorization": key})
    photos = data.get("photos") or []
    if not photos:
        return None
    p = photos[min(pick, len(photos) - 1)]
    return p["src"]["large2x"], f'Photo by {p["photographer"]} on Pexels ({p["url"]})'


_OPENVERSE_BLOCKED = False


def search_openverse(query: str, pick: int = 0) -> tuple[str, str] | None:
    global _OPENVERSE_BLOCKED
    if _OPENVERSE_BLOCKED:  # rate-limited earlier in this run: don't waste time
        return None
    q = urllib.parse.quote(query)
    url = (f"https://api.openverse.org/v1/images/?q={q}&page_size=12"
           "&license_type=commercial&mature=false&aspect_ratio=square,wide")
    data = None
    for wait in (0, 4):  # anonymous API is rate-limited (HTTP 429) -> fall back to Commons
        time.sleep(wait)
        try:
            data = http_json(url)
            break
        except Exception as e:
            print(f"   openverse: {e}")
    if not data:
        _OPENVERSE_BLOCKED = True
        return None
    ok = [r for r in data.get("results") or [] if (r.get("width") or 0) >= 800 and r.get("url")]
    for r in ok[min(pick, len(ok) - 1):] if ok else []:
        if True:
            credit = f'"{r.get("title")}" by {r.get("creator")} — {r.get("license", "").upper()} {r.get("license_version", "")} ({r.get("foreign_landing_url")})'
            return r["url"], credit
    return None


def trim_flat_borders(img):
    """Remove uniform rows/columns at the edges (letterbox bars, scanned frames)."""
    from PIL import ImageStat

    g = img.convert("L")
    w, h = g.size

    def flat(box):
        st = ImageStat.Stat(g.crop(box))
        return st.stddev[0] < 10

    top, bottom, left, right = 0, h, 0, w
    step = max(1, h // 200)
    while top < h // 3 and flat((0, top, w, top + step)):
        top += step
    while bottom > h * 2 // 3 and flat((0, bottom - step, w, bottom)):
        bottom -= step
    step = max(1, w // 200)
    while left < w // 3 and flat((left, top, left + step, bottom)):
        left += step
    while right > w * 2 // 3 and flat((right - step, top, right, bottom)):
        right -= step
    return img.crop((left, top, right, bottom))


def search_commons(query: str, pick: int = 0) -> tuple[str, str] | None:
    """Wikimedia Commons: free licences, no key, generous rate limits."""
    for q in (f"{query} filetype:bitmap", f"{query} food filetype:bitmap", query):
        found = _search_commons(q, pick, query)
        if found:
            return found
    return None


def _search_commons(query: str, pick: int = 0, topic: str = "") -> tuple[str, str] | None:
    q = urllib.parse.quote(query)
    url = ("https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search"
           f"&gsrsearch={q}&gsrnamespace=6&gsrlimit=15&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1400")
    data = None
    for wait in (0, 3, 8):
        time.sleep(wait)
        try:
            data = http_json(url)
            if "error" in data:  # e.g. cirrussearch-too-busy-error: throttled, retry later
                print(f"   commons: {data['error'].get('code')}")
                data = None
                continue
            break
        except Exception as e:
            print(f"   commons: {e}")
    if data is None:
        return None
    pages = sorted((data.get("query") or {}).get("pages", {}).values(), key=lambda p: p.get("index", 0))
    ok = []
    for p in pages:
        ii = (p.get("imageinfo") or [{}])[0]
        if (ii.get("width") or 0) >= 800 and ii.get("thumburl"):
            meta = ii.get("extmetadata") or {}
            # skip off-topic files (scanned newspapers...): the title must mention a word of the query
            words = [w for w in re.findall(r"[a-z]+", (topic or query).lower()) if len(w) > 3]
            if words and not any(w[:5] in p["title"].lower() for w in words):
                continue
            artist = " ".join(re.sub(r"<[^>]+>", "", (meta.get("Artist") or {}).get("value", "unknown")).split())
            lic = (meta.get("LicenseShortName") or {}).get("value", "")
            ok.append((ii["thumburl"], f'{p["title"]} by {artist} — {lic} ({ii.get("descriptionurl")})'))
    return ok[min(pick, len(ok) - 1)] if ok else None


def placeholder_card(item: dict) -> bytes:
    """Pastel card with the food emoji (Apple Color Emoji on macOS) when no photo is found."""
    from PIL import Image, ImageDraw, ImageFont

    rnd = random.Random(item["name"])
    bg = rnd.choice(["#FFE8D6", "#E3F6EC", "#FFF4C2", "#E6EEFF", "#FDE2F3"])
    img = Image.new("RGB", (1080, 1080), bg)
    draw = ImageDraw.Draw(img)
    emoji = item.get("emoji") or "🍽️"
    for path in ("/System/Library/Fonts/Apple Color Emoji.ttc",            # macOS
                 "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf",      # Debian / Ubuntu
                 "/usr/share/fonts/noto/NotoColorEmoji.ttf",               # Arch
                 "/usr/share/fonts/google-noto-emoji/NotoColorEmoji.ttf",  # Fedora
                 "C:/Windows/Fonts/seguiemj.ttf"):                         # Windows
        try:
            font = ImageFont.truetype(path, 160)
            em = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
            ImageDraw.Draw(em).text((100, 100), emoji, font=font, embedded_color=True, anchor="mm")
            em = em.resize((640, 640), Image.LANCZOS)
            img.paste(em, (220, 190), em)
            break
        except Exception:
            continue
    else:
        draw.text((540, 540), item["name"], fill="#111", anchor="mm", font=ImageFont.load_default(size=80))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def normalise_image(raw: bytes, out: Path, cutout: bool, fit: str = "cover", pad: str = "#FFFFFF") -> None:
    """Square 1080 px photo. fit=cover: centre-crop; fit=contain: whole picture on a `pad` coloured square."""
    from PIL import Image, ImageOps

    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
    if img.mode in ("RGBA", "LA", "P"):  # transparent PNG: flatten on the pad colour
        img = img.convert("RGBA")
        bg = Image.new("RGBA", img.size, pad)
        bg.alpha_composite(img)
        img = bg
    img = img.convert("RGB")
    img = trim_flat_borders(img)
    if fit == "contain":
        img.thumbnail((1000, 1000), Image.LANCZOS)
        sq = Image.new("RGB", (1080, 1080), pad)
        sq.paste(img, ((1080 - img.width) // 2, (1080 - img.height) // 2))
        img = sq
    else:  # centre-crop square
        side = min(img.size)
        left, top = (img.width - side) // 2, (img.height - side) // 2
        img = img.crop((left, top, left + side, top + side)).resize((1080, 1080), Image.LANCZOS)
    if cutout:
        try:
            from rembg import remove  # optional dependency
            img = remove(img)
            out = out.with_suffix(".png")
            img.save(out)
            return
        except ImportError:
            print("   rembg non installé : pip install rembg  (cutout ignoré)")
    img.save(out, quality=90)


def get_image(item: dict, ep_dir: Path, cutout: bool, force: bool, credits: list[str],
              fit: str = "cover", pad: str = "#FFFFFF") -> str:
    n = len(credits)
    path = _get_image(item, ep_dir, cutout, force, credits, fit, pad)
    if len(credits) > n:
        (ep_dir / f"{slugify(item['name'])}.credit.txt").write_text(credits[-1], encoding="utf-8")
    return path


def resolve_local_image(src: str) -> Path | None:
    """Local path given by the user/agent: absolute, ~/..., or relative to the project root."""
    if src.startswith(("http://", "https://", "data:")):
        return None
    p = Path(src).expanduser()
    p = p if p.is_absolute() else ROOT / p
    if not p.is_file():
        raise SystemExit(f'image introuvable : {src}')
    return p


def image_signature(item: dict, cutout: bool, fit: str, pad: str) -> str:
    """What the episode image was made from: rebuilt when the source or the framing changes."""
    src = item.get("image") or ""
    local = resolve_local_image(src) if src else None
    if local:
        st = local.stat()
        src = f"{local}|{st.st_size}|{int(st.st_mtime)}"
    elif src.startswith("data:"):
        src = "data:" + hashlib.sha1(src.encode()).hexdigest()
    return json.dumps([src, item.get("query"), item.get("pick", 0), cutout, fit, pad])


def _get_image(item: dict, ep_dir: Path, cutout: bool, force: bool, credits: list[str],
               fit: str = "cover", pad: str = "#FFFFFF") -> str:
    slug = slugify(item["name"])
    sig = image_signature(item, cutout, fit, pad)
    sig_file = ep_dir / f"{slug}.src.txt"
    existing = [p for p in (ep_dir / f"{slug}.png", ep_dir / f"{slug}.jpg") if p.exists()]
    same_source = sig_file.exists() and sig_file.read_text(encoding="utf-8") == sig
    if existing and not force and (same_source or not sig_file.exists() and not item.get("image")):
        sidecar = ep_dir / f"{slug}.credit.txt"
        if sidecar.exists():
            credits.append(sidecar.read_text(encoding="utf-8").strip())
        return existing[0].relative_to(PUBLIC).as_posix()
    for p in existing:
        p.unlink()
    sig_file.write_text(sig, encoding="utf-8")

    target = ep_dir / f"{slug}.jpg"
    src = item.get("image") or ""
    if src and not src.startswith(("http://", "https://")):  # user's own file / data URI: never cached
        if src.startswith("data:"):
            raw = base64.b64decode(src.split(",", 1)[1])
            credits.append(f'{item["name"]}: image fournie (data URI)')
        else:
            local = resolve_local_image(src)
            raw = local.read_bytes()
            credits.append(f'{item["name"]}: image fournie ({local.name})')
        normalise_image(raw, target, cutout, fit, pad)
        final = target if target.exists() else target.with_suffix(".png")
        return final.relative_to(PUBLIC).as_posix()
    # global cache shared by all episodes: the same food is never searched/downloaded twice
    cache_dir = ROOT / "cache" / "images"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_key = slugify(f'{item.get("image") or item.get("query") or item["name"]}-{item.get("pick", 0)}')
    cached = cache_dir / f"{cache_key}.bin"
    if cached.exists() and not force:
        normalise_image(cached.read_bytes(), target, cutout, fit, pad)
        credits.append((cache_dir / f"{cache_key}.txt").read_text(encoding="utf-8").strip())
        final = target if target.exists() else target.with_suffix(".png")
        return final.relative_to(PUBLIC).as_posix()
    if item.get("image"):  # URL provided by the user
        src = item["image"]
        try:
            raw = http_bytes(src)
        except Exception as e:
            raise SystemExit(f'image inaccessible pour "{item["name"]}" : {src} ({e})')
        credits.append(f'{item["name"]}: {src}')
    else:
        query = item.get("query") or item["name"]
        pick = int(item.get("pick", 0))  # "pick": n -> take the n-th search result instead of the first
        found = search_pexels(query, pick) or search_openverse(query, pick) or search_commons(query, pick)
        if not found:
            print(f'   ⚠️ aucune photo trouvée pour "{item["name"]}" : carte emoji de secours '
                  '(ajoute "image": "chemin/ou/url" ou une clé PEXELS_API_KEY)')
            raw = placeholder_card(item)
            credits.append(f'{item["name"]}: placeholder (no photo found)')
            normalise_image(raw, target, cutout, fit, pad)  # not cached: retry the search next time
            final = target if target.exists() else target.with_suffix(".png")
            return final.relative_to(PUBLIC).as_posix()
        else:
            url, credit = found
            raw = http_bytes(url)
            credits.append(f'{item["name"]}: {credit}')
    cached.write_bytes(raw)
    (cache_dir / f"{cache_key}.txt").write_text(credits[-1], encoding="utf-8")
    normalise_image(raw, target, cutout, fit, pad)
    final = target if target.exists() else target.with_suffix(".png")
    return final.relative_to(PUBLIC).as_posix()


# --------------------------------------------------------------------------- SFX (synthesised, no licence issue)

SR = 44_100


def _write_wav(path: Path, samples: list[float]) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 32000)) for s in samples))


def make_sfx() -> None:
    d = PUBLIC / "sfx"
    d.mkdir(parents=True, exist_ok=True)
    rnd = random.Random(7)
    if not (d / "pop.wav").exists():  # bubbly pop: fast downward pitch sweep
        n = int(SR * 0.12)
        s, ph = [], 0.0
        for i in range(n):
            t = i / n
            ph += 2 * math.pi * (900 - 650 * t) / SR
            s.append(math.sin(ph) * (1 - t) ** 2.5 * 0.8)
        _write_wav(d / "pop.wav", s)
    if not (d / "tick.wav").exists():  # clock tick
        n = int(SR * 0.04)
        _write_wav(d / "tick.wav", [math.sin(2 * math.pi * 2200 * i / SR) * math.exp(-i / (SR * 0.006)) * 0.5
                                    for i in range(n)])
    if not (d / "whoosh.wav").exists():  # filtered noise swell
        n = int(SR * 0.35)
        s, lp = [], 0.0
        for i in range(n):
            t = i / n
            a = 0.04 + 0.5 * t
            lp += a * ((rnd.random() * 2 - 1) - lp)
            s.append(lp * math.sin(math.pi * t) ** 1.5 * 1.6)
        _write_wav(d / "whoosh.wav", s)
    if not (d / "ding.wav").exists():  # two-note chime for the outro
        n = int(SR * 0.7)
        s = []
        for i in range(n):
            t = i / SR
            f = 1046.5 if t < 0.12 else 1568.0
            t0 = t if t < 0.12 else t - 0.12
            s.append(math.sin(2 * math.pi * f * t) * math.exp(-t0 * 6) * 0.45)
        _write_wav(d / "ding.wav", s)
    if not (d / "boom.wav").exists():  # dramatic low boom
        n = int(SR * 0.9)
        s, ph = [], 0.0
        for i in range(n):
            t = i / n
            ph += 2 * math.pi * (95 - 60 * t) / SR
            s.append((math.sin(ph) * 0.9 + (rnd.random() * 2 - 1) * 0.15 * (1 - t) ** 6) * (1 - t) ** 1.6)
        _write_wav(d / "boom.wav", s)
    if not (d / "click.wav").exists():  # finger tap
        n = int(SR * 0.05)
        _write_wav(d / "click.wav", [((rnd.random() * 2 - 1) * 0.6 + math.sin(2 * math.pi * 1500 * i / SR) * 0.4)
                                     * math.exp(-i / (SR * 0.004)) for i in range(n)])
    if not (d / "stamp.wav").exists():  # sticker slap
        n = int(SR * 0.25)
        s, lp = [], 0.0
        for i in range(n):
            lp += 0.15 * ((rnd.random() * 2 - 1) - lp)
            s.append((lp * 2.5 + math.sin(2 * math.pi * 80 * i / SR)) * math.exp(-i / (SR * 0.04)) * 0.7)
        _write_wav(d / "stamp.wav", s)
    if not (d / "glitch.wav").exists():  # digital glitch bursts
        n = int(SR * 0.45)
        s, hold, v = [], 0, 0.0
        for i in range(n):
            if hold <= 0:
                hold = rnd.randint(40, 900)
                v = rnd.choice([-1, 1]) * rnd.random() * (0.5 if rnd.random() < 0.7 else 0)
            hold -= 1
            sq = 1 if (i // rnd.choice([18, 30, 55])) % 2 else -1
            s.append(v * sq)
        _write_wav(d / "glitch.wav", s)


# --------------------------------------------------------------------------- surprises
# Small unexpected moments sprinkled at random in the videos. Deterministic per episode id,
# overridable per item with "surprise": "<type>" (or false), and disabled with "surprises": false.

SURPRISES = ["zoom", "rain", "fakeout", "tap", "sticker", "reaction"]

REACTIONS = {
    "high": ["Unanimité !", "Évidemment.", "Tout le monde valide !", "Logique.", "Ça, c'est validé !"],
    "low": ["Personne n'en veut !", "Aïe, carton rouge.", "Ouch, la honte.", "Même pas en rêve !",
            "Vous êtes durs !"],
    "close": ["C'est ultra serré !", "Cinquante-cinquante !", "Ça se joue à rien !"],
    "mid": ["Hmm, intéressant.", "Je m'y attendais pas !", "Sérieux ?", "Vous êtes sûrs ?", "Ah ouais, quand même.",
            "Bon. D'accord."],
}
STICKERS = {
    "low": ["⚠️ RISQUÉ", "💀 DANGER", "🤔 BIZARRE", "🧪 EXPÉRIMENTAL", "🚨 ALERTE", "😬 OSÉ"],
    "high": ["🔥 VIRAL", "😍 PÉPITE", "🏆 CLASSIQUE", "⭐ CULTE", "🤤 MIAM"],
}


def fake_eat_percent(item: dict) -> int:
    """Believable fake vote: weird food scores low, comfort food high. Stable per food name."""
    if "eatPercent" in item:
        return int(item["eatPercent"])
    rnd = random.Random(item["name"])
    cats = set(item.get("categories", []))
    if "bizarre" in cats:
        return rnd.randint(6, 42)
    if cats & {"desserts", "fast-food", "petit-dej", "snacks-bonbons"}:
        return rnd.randint(52, 95)
    return rnd.randint(18, 88)


def plan_surprises(ep: dict, ep_id: str) -> list[dict | None]:
    items = ep["items"]
    out: list[dict | None] = [None] * len(items)
    if ep.get("surprises") is False:
        return out
    rnd = random.Random(f"surprise:{ep_id}")
    rate = float(ep.get("surpriseRate", 0.45))
    last = None
    for i, it in enumerate(items):
        forced = it.get("surprise", "auto")
        if forced is False or forced is None:
            continue
        pct = fake_eat_percent(it)
        if forced != "auto":
            kind = forced
        else:
            if rnd.random() > rate:
                continue
            weights = {k: 1.0 for k in SURPRISES}
            if pct >= 80 or pct <= 20:
                weights["rain"] += 1.5
                weights["reaction"] += 1
            if 45 <= pct <= 55:
                weights["reaction"] += 2
                weights["fakeout"] += 1
            if pct <= 35:
                weights["zoom"] += 1
                weights["sticker"] += 0.5
            if last:
                weights[last] = 0
            kind = rnd.choices(list(weights), list(weights.values()))[0]
        bucket = "high" if pct >= 75 else "low" if pct <= 30 else "close" if 45 <= pct <= 55 else "mid"
        s: dict = {"type": kind}
        if kind == "reaction":
            s["text"] = it.get("reaction") or rnd.choice(REACTIONS[bucket])
        elif kind == "sticker":
            s["text"] = it.get("sticker") or rnd.choice(STICKERS["high" if pct >= 55 else "low"])
        elif kind == "fakeout":
            s["fakePercent"] = rnd.choice([97, 99, 3, 1])
        elif kind == "tap":
            s["side"] = rnd.choice(["eat", "pass"])
        out[i] = s
        last = kind
    return out


# --------------------------------------------------------------------------- main


CATEGORY_TITLES = {
    "fast-food": "spécial fast-food", "france": "spécial cuisine française", "asie": "spécial Asie",
    "italie": "spécial Italie", "mexique-latam": "spécial Amérique latine",
    "moyen-orient-afrique": "spécial Orient et Afrique", "fruits-de-mer": "spécial fruits de mer",
    "viandes": "spécial viandes", "fromages": "spécial fromages", "desserts": "spécial desserts",
    "petit-dej": "spécial petit-déj", "street-food": "spécial street food", "bizarre": "édition bizarre",
    "fruits-legumes": "spécial fruits et légumes", "boissons": "spécial boissons",
    "snacks-bonbons": "spécial snacks", "healthy": "spécial healthy",
}


def load_foods() -> list[dict]:
    return json.loads((ROOT / "data" / "foods_fr.json").read_text(encoding="utf-8"))


def random_episode(n: int, title: str | None, category: str | None = None, seed: str | None = None,
                   ep_id: str | None = None) -> Path:
    pool = load_foods()
    if category:
        pool = [f for f in pool if category in f.get("categories", [])]
        if not pool:
            raise SystemExit(f"catégorie inconnue : {category}. Dispo : {', '.join(CATEGORY_TITLES)}")
        title = title or CATEGORY_TITLES.get(category)
    rnd = random.Random(seed) if seed else random
    items = [dict(f) for f in rnd.sample(pool, min(n, len(pool)))]
    ep_id = ep_id or time.strftime("ep-%Y%m%d-%H%M%S")
    intro = f"Mange ou passe, {title} !" if title else "Mange ou passe ?"
    ep = {"id": ep_id, "intro": intro,
          "outro": "Alors, combien t'en as mangé ? Écris ton score en commentaire !", "items": items}
    path = ROOT / "episodes" / f"{ep_id}.json"
    path.write_text(json.dumps(ep, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"→ épisode aléatoire écrit : {path.relative_to(ROOT)}")
    return path


# Every episode-level setting the video understands: key -> (default, description).
# Single source of truth for build() and the MCP server (get_settings / create_episode settings=...).
SETTINGS: dict[str, tuple] = {
    "voice": ("fr-FR-DeniseNeural", "voix TTS edge-tts (list_voices)"),
    "rate": ("+8%", "débit de la voix, ex. +0%, +15%, -10%"),
    "pitch": ("+0Hz", "hauteur de la voix, ex. +20Hz, -10Hz"),
    "fps": (30, "images par seconde (24-60)"),
    "decisionSeconds": (3.0, "durée du compte à rebours par aliment (s)"),
    "revealSeconds": (1.6, "durée d'affichage des stats après le compteur (s)"),
    "surprises": (True, "active les moments imprévus"),
    "surpriseRate": (0.45, "proportion d'aliments avec un imprévu (0-1)"),
    "statsLabel": ("📊 Ce qu'ont choisi les autres", "texte sous les boutons au moment des stats"),
    "eatLabel": ("MANGE", "texte du bouton vert"),
    "passLabel": ("PASSE", "texte du bouton rouge"),
    "eatEmoji": ("😋", "emoji du bouton vert"),
    "passEmoji": ("🤢", "emoji du bouton rouge"),
    "titleTop": ("MANGE", "titre de l'intro, ligne 1"),
    "titleMid": ("ou", "titre de l'intro, ligne 2"),
    "titleBottom": ("PASSE ?", "titre de l'intro, ligne 3"),
    "outroTitle": ("TON SCORE ?", "grand titre de fin"),
    "handle": ("", "@compte affiché à la fin"),
    "music": (None, "fichier musique dans public/ (ex. music/lofi.mp3) ou chemin/URL (copié)"),
    "musicVolume": (0.12, "volume de la musique (0-1)"),
    "sfxVolume": (1.0, "volume des bruitages (0 = aucun, 1 = normal, 2 = fort)"),
    "background": ("#FFFFFF", "couleur de fond des scènes"),
    "theme": ({"eat": "#16C47F", "pass": "#FF4D4D", "highlight": "#FFD23F", "ink": "#111111", "pattern": False},
              "couleurs : eat (vert), pass (rouge), highlight (surlignage sous-titres), ink (texte), pattern (points)"),
    "captionWords": (4, "mots max à l'écran en même temps (3-5)"),
    "showHeader": (True, "barre de progression + compteur i/n en haut"),
    "showNumber": (True, "pastille #N sur la photo"),
    "transitions": (["slide", "wipe", "flip", "iris", "slide-up", "clock"],
                    "transitions en boucle : slide, slide-up, wipe, flip, iris, clock, fade, none"),
    "imageFit": ("cover", "cadrage des photos : cover (recadre en carré) ou contain (photo entière)"),
    "cutout": (False, "détoure les aliments (rembg requis)"),
}


def setting(ep: dict, key: str):
    default = SETTINGS[key][0]
    if key == "theme":
        return {**default, **(ep.get("theme") or {})}
    return ep.get(key, default)


def stage_music(src: str | None, ep_dir: Path) -> str | None:
    """music may be a path inside public/, any local path or a URL: copy the latter two into the episode folder."""
    if not src:
        return None
    if not src.startswith(("http://", "https://")) and (PUBLIC / src).is_file():
        return src
    ext = Path(urllib.parse.urlparse(src).path).suffix or ".mp3"
    target = ep_dir / f"music{ext}"
    if src.startswith(("http://", "https://")):
        target.write_bytes(http_bytes(src))
    else:
        target.write_bytes(resolve_local_image(src).read_bytes())
    return target.relative_to(PUBLIC).as_posix()


def build(ep_path: Path, cutout: bool, force: bool) -> Path:
    load_dotenv()
    ep = json.loads(ep_path.read_text(encoding="utf-8"))
    ep_id = ep.get("id") or ep_path.stem
    ep_dir = PUBLIC / "episodes" / ep_id
    ep_dir.mkdir(parents=True, exist_ok=True)
    cfg = {"voice": setting(ep, "voice"), "rate": setting(ep, "rate"), "pitch": setting(ep, "pitch")}
    unknown = set(ep) - set(SETTINGS) - {"id", "intro", "outro", "items", "lang", "title", "description"}
    if unknown:
        print(f"   ⚠️ réglages inconnus ignorés : {', '.join(sorted(unknown))}")
    fit, pad = setting(ep, "imageFit"), setting(ep, "background")

    make_sfx()
    credits: list[str] = []
    print(f"▶ {ep_id} — voix {cfg['voice']}")

    print("  • intro")
    intro = tts(ep.get("intro", "Mange ou passe ?"), cfg, ep_dir / "intro.mp3", force)

    surprises = plan_surprises(ep, ep_id)
    base_reveal = float(setting(ep, "revealSeconds"))
    items = []
    for i, item in enumerate(ep["items"], 1):
        print(f"  • {i}/{len(ep['items'])} {item['name']}")
        say = item.get("say") or item["name"]
        voice = tts(say, cfg, ep_dir / f"item-{i:02d}.mp3", force)
        image = get_image(item, ep_dir, cutout or item.get("cutout", setting(ep, "cutout")), force, credits,
                          item.get("imageFit", fit), pad)
        # fake "what other people chose" stat, stable per food name (override with "eatPercent")
        pct = fake_eat_percent(item)
        surprise = surprises[i - 1]
        reveal = base_reveal
        if surprise:
            print(f"     ✨ surprise : {surprise['type']}")
            if surprise["type"] == "reaction":
                surprise["voice"] = tts(surprise["text"], cfg, ep_dir / f"reaction-{i:02d}.mp3", force)
                spoken_end = surprise["voice"]["words"][-1]["end"] if surprise["voice"]["words"] else surprise["voice"]["duration"]
                reveal = max(reveal, 0.45 + spoken_end + 0.5)
            elif surprise["type"] == "fakeout":
                reveal += 0.9  # fake numbers, glitch, then the real ones
            elif surprise["type"] == "rain":
                reveal += 0.4
        items.append({"name": item["name"], "emoji": item.get("emoji", ""), "image": image, "voice": voice,
                      "eatPercent": int(pct), "surprise": surprise, "revealSeconds": round(reveal, 2)})

    print("  • outro")
    outro = tts(ep.get("outro", "Combien t'en as mangé ? Dis-le en commentaire !"), cfg, ep_dir / "outro.mp3", force)

    props = {k: setting(ep, k) for k in SETTINGS if k not in ("voice", "rate", "pitch", "surprises", "surpriseRate",
                                                              "imageFit", "cutout")}
    props["music"] = stage_music(props["music"], ep_dir)
    props.update({"id": ep_id, "intro": intro, "items": items, "outro": outro})
    out = ep_dir / "props.json"
    out.write_text(json.dumps(props, ensure_ascii=False, indent=1), encoding="utf-8")
    (ep_dir / "CREDITS.txt").write_text("\n".join(credits) + "\n", encoding="utf-8")
    print(f"✔ props → {out.relative_to(ROOT)}  (crédits photo : {(ep_dir / 'CREDITS.txt').relative_to(ROOT)})")
    return out


def main() -> None:
    for stream in (sys.stdout, sys.stderr):  # emojis in logs: Windows consoles default to cp1252
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("episode", nargs="?", help="episodes/xxx.json")
    ap.add_argument("--random", type=int, help="génère un épisode aléatoire de N aliments")
    ap.add_argument("--title", help="titre pour --random (ex: 'Spécial street food')")
    ap.add_argument("--category", help="catégorie du dataset pour --random (ex: bizarre, desserts, asie)")
    ap.add_argument("--list-categories", action="store_true")
    ap.add_argument("--cutout", action="store_true", help="détoure les aliments (rembg)")
    ap.add_argument("--force", action="store_true", help="régénère voix et images")
    a = ap.parse_args()
    if a.list_categories:
        from collections import Counter
        c = Counter(cat for f in load_foods() for cat in f.get("categories", []))
        for k, v in sorted(c.items()):
            print(f"{k:22} {v:4}  ({CATEGORY_TITLES.get(k, '')})")
        return
    if a.random:
        path = random_episode(a.random, a.title, a.category)
    elif a.episode:
        path = Path(a.episode).resolve()
    else:
        ap.error("donne un épisode ou --random N")
    props = build(path, a.cutout, a.force)
    print(f"PROPS={props}")


if __name__ == "__main__":
    sys.exit(main())
