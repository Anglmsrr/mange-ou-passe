#!/usr/bin/env node
// Prints the timeline of a built episode (scene starts, countdown, reveal, surprise) in seconds.
// Mirrors src/timing.ts. Usage: node scripts/timeline.mjs <episodeId>
import { readFileSync } from "node:fs";
const d = JSON.parse(readFileSync(`public/episodes/${process.argv[2]}/props.json`, "utf8"));
const fps = d.fps, T = 14, sec = (s) => Math.round(s * fps);
const spoken = (v) => (v.words.length ? Math.min(v.duration, v.words.at(-1).end + 0.1) : v.duration);
const intro = Math.max(sec(1.8), sec(0.1 + spoken(d.intro) + 0.2)) + T;
let start = intro - T;
const rows = d.items.map((it, i) => {
  const ds = sec(0.35 + spoken(it.voice) + 0.12);
  const rs = ds + sec(d.decisionSeconds);
  const len = rs + sec(it.revealSeconds ?? d.revealSeconds) + T;
  const row = { n: i + 1, name: it.name, start: start / fps, countdown: (start + ds) / fps, reveal: (start + rs) / fps,
    surprise: it.surprise?.type ?? "", eat: it.eatPercent };
  start += len - T;
  return row;
});
console.table(rows.map((r) => ({ ...r, start: r.start.toFixed(2), countdown: r.countdown.toFixed(2), reveal: r.reveal.toFixed(2) })));
console.log("outro", (start / fps).toFixed(2), "s");
