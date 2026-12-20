"""End-to-end test of the MCP server through a real stdio MCP client.

Usage: <venv python> scripts/test_mcp.py [--render]
"""
import asyncio
import json
import sys
from pathlib import Path

from mcp import ClientSession
from mcp.client.stdio import StdioServerParameters, stdio_client

ROOT = Path(__file__).resolve().parent.parent


def text(res):
    return "\n".join(c.text for c in res.content if getattr(c, "type", "") == "text")


async def main(render: bool) -> None:
    params = StdioServerParameters(command=sys.executable, args=[str(ROOT / "mcp_server.py")], cwd=str(ROOT))
    async with stdio_client(params) as (r, w), ClientSession(r, w) as s:
        await s.initialize()
        tools = await s.list_tools()
        print("tools:", [t.name for t in tools.tools])
        print("categories:", text(await s.call_tool("list_categories", {}))[:200], "...")
        print("search natto:", text(await s.call_tool("search_foods", {"text": "natto"}))[:200])
        res = await s.call_tool("create_episode", {"category": "bizarre", "count": 5, "episode_id": "mcp-test",
                                                    "seed": "42", "surprise_rate": 0.8})
        print("create:", json.loads(text(res))["foods"], "error" if res.is_error else "ok")
        if render:
            job = json.loads(text(await s.call_tool("render_video", {"episode_id": "mcp-test"})))
            print("job:", job)
            st = json.loads(text(await s.call_tool("wait_for_job", {"job_id": job["job_id"], "timeout_seconds": 600},
                                                   read_timeout_seconds=700)))
            print("status:", {k: st[k] for k in ("state", "progress", "output", "error", "duration_seconds")})
            ep = json.loads(text(await s.call_tool("get_episode", {"episode_id": "mcp-test"})))
            print("timeline:", json.dumps(ep["timeline"], ensure_ascii=False))
            img = await s.call_tool("preview_frame", {"episode_id": "mcp-test", "seconds": ep["timeline"]["items"][0]["reveal_s"] + 0.8})
            print("preview:", [c.type for c in img.content], "error" if img.is_error else "ok")
            for c in img.content:
                if c.type == "image":
                    import base64
                    (ROOT / "out" / "previews" / "mcp-preview.png").write_bytes(base64.b64decode(c.data))


asyncio.run(main("--render" in sys.argv))
