import React from "react";
import { spring, useCurrentFrame, useVideoConfig, interpolate } from "remotion";
import type { Word } from "../types";
import { FONT } from "../fonts";

type Page = { words: Word[]; start: number; end: number };

/** Split spoken words into TikTok "pages" of 3-5 words, breaking on punctuation. */
export const buildPages = (words: Word[], maxWords = 4): Page[] => {
  const pages: Page[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) pages.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end });
    cur = [];
  };
  words.forEach((w) => {
    cur.push(w);
    if (cur.length >= maxWords || /[?!.,…:;]$/.test(w.text)) flush();
  });
  flush();
  // avoid a lonely last word: merge it into the previous page when it fits
  if (pages.length > 1 && pages[pages.length - 1].words.length === 1 && pages[pages.length - 2].words.length < 5) {
    const last = pages.pop()!;
    const prev = pages[pages.length - 1];
    prev.words.push(...last.words);
    prev.end = last.end;
  }
  return pages;
};

export const Captions: React.FC<{
  words: Word[];
  delay: number; // seconds between scene start and audio start
  highlight: string;
  ink: string;
  maxWords?: number;
  fontSize?: number;
  holdLast?: boolean; // keep the last page on screen after the voice ends
}> = ({ words, delay, highlight, ink, maxWords = 4, fontSize = 96, holdLast = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps - delay;
  const pages = buildPages(words, maxWords);
  if (!pages.length || t < pages[0].start - 0.05) return null;

  let idx = pages.findIndex((p, i) => t >= p.start - 0.05 && (i === pages.length - 1 || t < pages[i + 1].start - 0.05));
  if (idx === -1) idx = pages.length - 1;
  const page = pages[idx];
  if (!holdLast && t > page.end + 0.6) return null;

  const pageIn = spring({ frame: Math.round((t - page.start + 0.05) * fps), fps, config: { damping: 14, stiffness: 180 } });
  const totalChars = page.words.reduce((n, w) => n + w.text.length + 1, 0);
  const size = totalChars > 22 ? fontSize * 0.8 : fontSize;

  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        gap: "6px 18px",
        padding: "0 60px",
        transform: `scale(${interpolate(pageIn, [0, 1], [0.92, 1])})`,
      }}
    >
      {page.words.map((w, i) => {
        const wf = Math.round((t - w.start) * fps);
        if (wf < -1) return null; // live text: a word appears only when it is spoken
        const pop = spring({ frame: wf + 1, fps, config: { damping: 11, stiffness: 220, mass: 0.6 } });
        const next = page.words[i + 1];
        const active = t >= w.start && (next ? t < next.start : t < w.end + 0.25);
        const hl = spring({ frame: wf, fps, config: { damping: 18, stiffness: 260 } });
        return (
          <span
            key={i}
            style={{
              position: "relative",
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: size,
              lineHeight: 1.12,
              letterSpacing: -1.5,
              color: ink,
              transform: `translateY(${interpolate(pop, [0, 1], [40, 0])}px) scale(${interpolate(pop, [0, 1], [0.4, 1])}) rotate(${active ? -2 : 0}deg)`,
              display: "inline-block",
              isolation: "isolate",
              padding: "2px 14px",
            }}
          >
            <span
              style={{
                position: "absolute",
                inset: "6px 0 2px 0",
                background: highlight,
                borderRadius: 18,
                transform: `scaleX(${active ? hl : 0})`,
                transformOrigin: "left center",
                zIndex: -1,
              }}
            />
            {w.text.toUpperCase()}
          </span>
        );
      })}
    </div>
  );
};
