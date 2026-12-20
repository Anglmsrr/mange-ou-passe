/**
 * Little unexpected moments ("surprises") that the builder sprinkles at random on some foods.
 * Each component is a self-contained overlay; ItemScene decides when it starts.
 */
import React from "react";
import { AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT } from "../fonts";

/* Emoji confetti falling from the top (used on landslide votes). */
export const EmojiRain: React.FC<{ start: number; emojis: string[]; seed: string }> = ({ start, emojis, seed }) => {
  const frame = useCurrentFrame();
  const { height } = useVideoConfig();
  const f = frame - start;
  if (f < 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {Array.from({ length: 30 }, (_, i) => {
        const r = (k: string) => random(`${seed}-${i}-${k}`);
        const delay = r("d") * 14;
        const speed = 28 + r("s") * 22;
        const y = -150 + (f - delay) * speed;
        if (f < delay || y > height + 100) return null;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: r("x") * 1080 - 50,
              top: y,
              fontSize: 70 + r("z") * 70,
              transform: `rotate(${(f - delay) * (r("r") * 14 - 7)}deg)`,
            }}
          >
            {emojis[Math.floor(r("e") * emojis.length)]}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/* A hand comes in and taps one of the two buttons during the countdown. */
export const TapHand: React.FC<{ start: number; side: "eat" | "pass"; tapAt: number }> = ({ start, side, tapAt }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: frame - start, fps, config: { damping: 14 } });
  const leave = spring({ frame: frame - tapAt - 12, fps, config: { damping: 200 } });
  if (frame < start || leave > 0.99) return null;
  const press = interpolate(frame - tapAt, [-3, 0, 4], [1, 0.8, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ripple = frame >= tapAt ? (frame - tapAt) / 14 : 0;
  const x = side === "eat" ? 330 : 750;
  return (
    <>
      {ripple > 0 && ripple < 1 ? (
        <div style={{ position: "absolute", left: x - 30 - ripple * 120, top: 1600 - ripple * 120, width: 60 + ripple * 240,
          height: 60 + ripple * 240, borderRadius: "50%", border: "8px solid rgba(0,0,0,0.25)", opacity: 1 - ripple }} />
      ) : null}
      <div
        style={{
          position: "absolute",
          left: x - 40,
          top: 1600 + (1 - enter) * 500 + leave * 600,
          fontSize: 150,
          transform: `scale(${press}) rotate(-12deg)`,
          transformOrigin: "top center",
          filter: "drop-shadow(0 20px 14px rgba(0,0,0,0.25))",
        }}
      >
        👆
      </div>
    </>
  );
};

/* A label slapped on the photo like a sticker. */
export const Sticker: React.FC<{ start: number; text: string }> = ({ start, text }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slap = spring({ frame: frame - start, fps, config: { damping: 10, stiffness: 260 } });
  if (frame < start) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 80,
        top: 930,
        padding: "18px 34px",
        background: "white",
        color: "#111",
        border: "7px solid #111",
        borderRadius: 26,
        fontFamily: FONT,
        fontWeight: 900,
        fontSize: 58,
        letterSpacing: -1,
        boxShadow: "8px 10px 0 #111",
        transform: `scale(${interpolate(slap, [0, 1], [2.6, 1])}) rotate(${interpolate(slap, [0, 1], [-30, -9])}deg)`,
        opacity: Math.min(1, slap * 3),
      }}
    >
      {text}
    </div>
  );
};

/* Speech bubble for the voice reaction ("Sérieux ?"). */
export const ReactionBubble: React.FC<{ start: number; text: string }> = ({ start, text }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - start, fps, config: { damping: 9, stiffness: 200 } });
  if (frame < start) return null;
  return (
    <div
      style={{
        position: "absolute",
        right: 70,
        top: 900,
        maxWidth: 600,
        padding: "26px 40px",
        background: "#111",
        color: "white",
        borderRadius: 50,
        borderBottomRightRadius: 8,
        fontFamily: FONT,
        fontWeight: 900,
        fontSize: 50,
        transform: `scale(${pop}) rotate(${3 + Math.sin(frame / 6) * 1.5}deg)`,
        transformOrigin: "bottom right",
        boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
      }}
    >
      🎙️ {text}
    </div>
  );
};

/* Big reaction emoji that pops during the dramatic zoom. */
export const ShockEmoji: React.FC<{ start: number; emoji: string }> = ({ start, emoji }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - start, fps, config: { damping: 7, stiffness: 180 } });
  const out = interpolate(frame - start, [30, 40], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (frame < start || out <= 0) return null;
  return (
    <div style={{ position: "absolute", left: 70, top: 300, fontSize: 200, opacity: out,
      transform: `scale(${pop}) rotate(${-15 + Math.sin(frame) * 6}deg)` }}>
      {emoji}
    </div>
  );
};

/* "Recalculating" label shown while the fake stats glitch out. */
export const GlitchLabel: React.FC<{ active: boolean }> = ({ active }) => {
  const frame = useCurrentFrame();
  if (!active) return null;
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
      <div style={{ position: "absolute", inset: 0,
        background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.08) 0 4px, transparent 4px 9px)" }} />
      <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 80, color: "white", background: "#111", padding: "14px 36px",
        borderRadius: 20, transform: `translateX(${(frame % 3) * 14 - 14}px) skewX(${(frame % 2) * 12 - 6}deg)`,
        textShadow: "6px 0 #ff2d55, -6px 0 #00e5ff" }}>
        🤖 ERREUR… RECALCUL
      </div>
    </AbsoluteFill>
  );
};
