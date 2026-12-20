"""MCP test: agent-supplied images (local file, data URI, upload_image, set_food_image) and video settings.

Usage: <venv python> scripts/test_mcp_custom.py [--render]
"""
import asyncio
import base64
import io
import json
import sys
from pathlib import Path

from mcp import ClientSession
from mcp.client.stdio import StdioServerParameters, stdio_client
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
EP = "mcp-custom"


def text(res):
    return "\n".join(c.text for c in res.content if getattr(c, "type", "") == "text")


def fake_photo(color: str, label: str, size=(900, 600), transparent=False) -> bytes:
    img = Image.new("RGBA", size, (0, 0, 0, 0) if transparent else color)
    d = ImageDraw.Draw(img)
    d.ellipse((150, 60, size[0] - 150, size[1] - 60), fill=color, outline="black", width=12)
    d.text((size[0] // 2, size[1] // 2), label, fill="black", anchor="mm", font_size=90)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


async def main(render: bool) -> None:
    tmp = ROOT / "out" / "test-images"
    tmp.mkdir(parents=True, exist_ok=True)
    local = tmp / "mon-burger.png"
    local.write_bytes(fake_photo("#F4A261", "MON BURGER", transparent=True))
    data_uri = "data:image/png;base64," + base64.b64encode(fake_photo("#90BE6D", "DATA URI")).decode()
    upload_b64 = base64.b64encode(fake_photo("#9B5DE5", "UPLOAD", (700, 1000))).decode()

    params = StdioServerParameters(command=sys.executable, args=[str(ROOT / "mcp_server.py")], cwd=str(ROOT))
    async with stdio_client(params) as (r, w), ClientSession(r, w) as s:
        await s.initialize()
        names = [t.name for t in (await s.list_tools()).tools]
        print("tools:", len(names), names)
        st = json.loads(text(await s.call_tool("get_settings", {})))
        print("settings:", list(st["episode_settings"]))

        up = await s.call_tool("upload_image", {"data_base64": upload_b64, "filename": "tarte maison.png"})
        up_path = json.loads(text(up))["path"]
        print("upload:", up_path)

        bad = await s.call_tool("create_episode", {"foods": ["Natto"], "settings": {"colour": "red"}})
        print("unknown setting refused:", bad.is_error, text(bad)[:80])
        bad = await s.call_tool("create_episode", {"foods": [{"name": "X", "image": "/nope.png"}]})
        print("missing image refused:", bad.is_error, text(bad)[:80])
        bad = await s.call_tool("set_food_image", {"episode_id": "demo", "food": "1", "image": "https://example.com/nope.jpg"})
        print("bad url refused:", bad.is_error, text(bad)[:100])

        res = await s.call_tool("create_episode", {
            "episode_id": EP,
            "foods": [
                {"name": "Mon burger maison", "image": str(local), "imageFit": "contain", "eatPercent": 81,
                 "surprise": "sticker", "sticker": "🍔 FAIT MAISON"},
                {"name": "Salade mystère", "image": data_uri, "surprise": False},
                {"name": "Tarte de mamie", "image": up_path, "imageFit": "contain", "surprise": "rain", "eatPercent": 93},
                "Natto",
            ],
            "intro": "Mange ou passe, mes recettes à moi !",
            "decision_seconds": 2.5,
            "settings": {
                "background": "#FFF6E9", "theme": {"eat": "#2A9D8F", "pass": "#E76F51", "highlight": "#E9C46A"},
                "eatLabel": "MIAM", "passLabel": "BEURK", "eatEmoji": "🤤", "passEmoji": "🙅",
                "titleTop": "MIAM", "titleBottom": "BEURK ?", "outroTitle": "VERDICT ?",
                "transitions": ["fade", "slide-up"], "captionWords": 3, "showNumber": False,
                "sfxVolume": 0.6, "handle": "@test",
            },
        })
        print("create:", "error " + text(res) if res.is_error else "ok", )
        res = await s.call_tool("update_episode", {"episode_id": EP, "changes": {"theme": {"ink": "#264653"},
                                                                                "showHeader": True}})
        print("update theme merged:", json.loads(text(res))["episode"]["theme"])
        res = await s.call_tool("set_food_image", {"episode_id": EP, "food": "4",
                                                   "image": str(local), "image_fit": "cover"})
        print("set_food_image:", "error " + text(res) if res.is_error else json.loads(text(res))["food"]["name"])
        res = await s.call_tool("set_food_image", {"episode_id": EP, "food": "Natto",
                                                   "image": "https://commons.wikimedia.org/wiki/Special:FilePath/Perfect_luther_burger.JPG?width=900"})
        print("set_food_image url:", "error " + text(res) if res.is_error else "ok")

        img = await s.call_tool("preview_frame", {"episode_id": EP, "seconds": 4.0}, read_timeout_seconds=400)
        print("preview:", [c.type for c in img.content], "error " + text(img) if img.is_error else "ok")
        ep = json.loads(text(await s.call_tool("get_episode", {"episode_id": EP})))
        print("timeline:", json.dumps(ep["timeline"], ensure_ascii=False))
        if render:
            job = json.loads(text(await s.call_tool("render_video", {"episode_id": EP})))
            st = json.loads(text(await s.call_tool("wait_for_job", {"job_id": job["job_id"], "timeout_seconds": 600},
                                                   read_timeout_seconds=700)))
            print("status:", {k: st[k] for k in ("state", "output", "error", "duration_seconds")})


if __name__ == "__main__":
    asyncio.run(main("--render" in sys.argv))
