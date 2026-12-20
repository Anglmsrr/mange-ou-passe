import React from "react";
import {
  AbsoluteFill,
  Html5Audio as Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  Easing,
  random,
} from "remotion";
import type { EpisodeData, Item } from "../types";
import { FONT } from "../fonts";
import { Captions } from "./Captions";
import { FAKEOUT_SECONDS, GLITCH_FRAMES, INTRO_VOICE_DELAY, ITEM_VOICE_DELAY, decisionStart, revealStart, sec, spoken } from "../timing";
import { EmojiRain, GlitchLabel, ReactionBubble, ShockEmoji, Sticker, TapHand } from "./Surprises";

const BASE_SFX = 0.35;

/* ------------------------------------------------------------------ shared bits */

/**
 * Keeps everything inside TikTok's safe zone: the layout is drawn on the full 1080x1920 canvas, then
 * scaled down by `zoom` and moved up-left, away from the top tabs, the caption/music block at the
 * bottom and the like/comment/share column on the right. zoom = 1 is the old full-frame layout.
 */
export const Stage: React.FC<{ d: EpisodeData; children: React.ReactNode }> = ({ d, children }) => {
  const z = Math.min(1, Math.max(0.4, d.zoom ?? 0.7));
  const t = Math.min(1, (1 - z) / 0.3);
  // design content spans x 100..980, y 90..1790: centre (540, 940) -> safe-zone centre (~500, ~800)
  const dx = -40 * t;
  const dy = -140 * t;
  if (z === 1) return <AbsoluteFill>{children}</AbsoluteFill>;
  return (
    <AbsoluteFill style={{ transformOrigin: "540px 940px", transform: `translate(${dx}px, ${dy}px) scale(${z})` }}>
      {children}
    </AbsoluteFill>
  );
};

export const WhiteBackground: React.FC<{ pattern?: boolean; color?: string }> = ({ pattern, color }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        backgroundColor: color || "#FFFFFF",
        backgroundImage: pattern ? "radial-gradient(rgba(0,0,0,0.06) 3px, transparent 3.5px)" : undefined,
        backgroundSize: "54px 54px",
        backgroundPosition: `${frame * 0.4}px ${frame * 0.8}px`,
      }}
    />
  );
};

const Choice: React.FC<{
  label: string;
  emoji: string;
  color: string;
  enter: number; // 0..1
  pulse: number; // 0..1
  side: "left" | "right";
  reveal?: number; // 0..1, stats reveal progress
  percent?: number; // value currently displayed (counts up)
  winner?: boolean;
}> = ({ label, emoji, color, enter, pulse, side, reveal = 0, percent = 0, winner = false }) => (
  <div
    style={{
      width: 430,
      height: 170,
      borderRadius: 999,
      background: color,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 18,
      color: "white",
      fontFamily: FONT,
      fontWeight: 900,
      fontSize: 70,
      letterSpacing: -1,
      boxShadow: `0 ${18 + pulse * 10}px ${40 + pulse * 30}px ${color}66, inset 0 -10px 0 rgba(0,0,0,0.15)`,
      transform: `translateY(${interpolate(enter, [0, 1], [320, 0])}px) rotate(${(side === "left" ? -3 : 3) * (1 - enter)}deg) scale(${1 + pulse * 0.09 + (winner ? 0.1 : -0.06) * reveal})`,
      opacity: enter * (winner ? 1 : 1 - 0.35 * reveal),
      position: "relative",
    }}
  >
    <span style={{ fontSize: 76 }}>{emoji}</span>
    <span style={{ position: "relative", display: "inline-block", minWidth: 250, textAlign: "center" }}>
      <span style={{ opacity: 1 - reveal, transform: `translateY(${-50 * reveal}px)`, display: "inline-block" }}>{label}</span>
      <span style={{ position: "absolute", left: 0, right: 0, opacity: reveal, fontSize: 84,
        transform: `translateY(${50 * (1 - reveal)}px)` }}>{Math.round(percent)}%</span>
    </span>
    {winner && reveal > 0.5 ? (
      <span style={{ position: "absolute", top: -70, left: -18, fontSize: 84,
        transform: `scale(${interpolate(reveal, [0.5, 1], [0, 1], { extrapolateLeft: "clamp" })}) rotate(-18deg)` }}>👑</span>
    ) : null}
  </div>
);

/* ------------------------------------------------------------------ intro */

const DEFAULT_EMOJIS = ["🍣", "🍕", "🦪", "🍜", "🌮", "🍔", "🥐", "🍩"];

export const IntroScene: React.FC<{ d: EpisodeData }> = ({ d }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const SFX_VOL = BASE_SFX * (d.sfxVolume ?? 1);
  const word = (delay: number) => spring({ frame: frame - delay, fps, config: { damping: 9, stiffness: 160, mass: 0.7 } });
  const top = word(2);
  const mid = word(9);
  const bot = word(14);
  const wobble = Math.sin(frame / 7) * 2;
  const emojis = d.items.map((i) => i.emoji).filter(Boolean) as string[];
  const ring = (emojis.length >= 4 ? emojis : DEFAULT_EMOJIS).slice(0, 8);

  return (
    <AbsoluteFill>
      <WhiteBackground pattern={d.theme.pattern} color={d.background} />
      <Sequence from={0}><Audio src={staticFile("sfx/whoosh.wav")} volume={SFX_VOL} /></Sequence>
      <Sequence from={2}><Audio src={staticFile("sfx/pop.wav")} volume={SFX_VOL} /></Sequence>
      <Sequence from={14}><Audio src={staticFile("sfx/pop.wav")} volume={SFX_VOL} /></Sequence>
      <Sequence from={sec(INTRO_VOICE_DELAY, fps)}><Audio src={staticFile(d.intro.file)} /></Sequence>
      <Stage d={d}>

      {/* floating food emojis: a band above the title and one below it */}
      {ring.map((e, i) => {
        const half = Math.ceil(ring.length / 2);
        const row = i < half ? 0 : 1;
        const col = row === 0 ? i : i - half;
        const perRow = row === 0 ? half : ring.length - half;
        const x = ((col + 0.5) / perRow) * width;
        const y = (row === 0 ? 250 : 1150) + (col % 2 ? 70 : 0);
        const appear = spring({ frame: frame - 4 - i * 3, fps, config: { damping: 10, stiffness: 140 } });
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - 60,
              top: y - 60 + Math.sin(frame / 9 + i * 1.3) * 18,
              fontSize: 120,
              transform: `scale(${appear}) rotate(${Math.sin(frame / 11 + i) * 14}deg)`,
            }}
          >
            {e}
          </div>
        );
      })}

      <AbsoluteFill style={{ alignItems: "center", top: 470, fontFamily: FONT, fontWeight: 900 }}>
        <div style={{ fontSize: 210, color: d.theme.eat, letterSpacing: -8, lineHeight: 1,
          transform: `scale(${top}) rotate(${-4 + wobble}deg)`, textShadow: "0 14px 0 rgba(0,0,0,0.08)" }}>
          {d.titleTop}
        </div>
        <div style={{ fontSize: 90, color: d.theme.ink, fontWeight: 800, margin: "10px 0",
          transform: `scale(${mid})` }}>
          {d.titleMid}
        </div>
        <div style={{ fontSize: 210, color: d.theme.pass, letterSpacing: -8, lineHeight: 1,
          transform: `scale(${bot}) rotate(${3 - wobble}deg)`, textShadow: "0 14px 0 rgba(0,0,0,0.08)" }}>
          {d.titleBottom}
        </div>
      </AbsoluteFill>

      <AbsoluteFill style={{ top: 1360, height: 360, justifyContent: "center" }}>
        <Captions words={d.intro.words} delay={INTRO_VOICE_DELAY} highlight={d.theme.highlight} ink={d.theme.ink} fontSize={78} maxWords={d.captionWords} />
      </AbsoluteFill>
      </Stage>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ item */

export const ItemScene: React.FC<{ d: EpisodeData; item: Item; index: number }> = ({ d, item, index }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const SFX_VOL = BASE_SFX * (d.sfxVolume ?? 1);
  const cutout = item.image.endsWith(".png");

  const land = spring({ frame: frame - 2, fps, config: { damping: 11, stiffness: 120, mass: 0.9 } });
  const float = Math.sin(frame / 18) * 12;
  const kenBurns = interpolate(frame, [0, 200], [1.0, 1.12], { extrapolateRight: "clamp" });
  const badge = spring({ frame: frame - 8, fps, config: { damping: 8, stiffness: 200 } });

  const dStart = decisionStart(d, spoken(item.voice));
  const dLen = sec(d.decisionSeconds, fps);
  const buttons = spring({ frame: frame - sec(ITEM_VOICE_DELAY + 0.15, fps), fps, config: { damping: 13, stiffness: 140 } });
  const inDecision = frame >= dStart && frame < dStart + dLen;
  const beat = Math.round(fps * 0.4);
  const beatPhase = inDecision ? ((frame - dStart) % beat) / beat : 1;
  const beatIdx = Math.floor((frame - dStart) / beat);
  const pulse = inDecision ? Math.sin(beatPhase * Math.PI) : 0;
  const timer = interpolate(frame, [dStart, dStart + dLen], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const timerIn = interpolate(frame, [dStart - 6, dStart], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ticks = Array.from({ length: Math.floor(dLen / beat) }, (_, i) => dStart + i * beat);

  // fake "what others chose" stats, revealed when the countdown hits zero
  const sp = item.surprise ?? null;
  const rStart = revealStart(d, spoken(item.voice));
  const reveal = spring({ frame: frame - rStart, fps, config: { damping: 14, stiffness: 160 } });

  // fakeout surprise: absurd numbers first, a glitch, then the real ones
  const fake = sp?.type === "fakeout";
  const glitchStart = rStart + sec(FAKEOUT_SECONDS, fps);
  const realStart = fake ? glitchStart + GLITCH_FRAMES : rStart;
  const glitching = fake && frame >= glitchStart && frame < realStart;
  const showFake = fake && frame < glitchStart;
  const countFrom = showFake ? rStart : realStart;
  const count = glitching ? 1 : interpolate(frame, [countFrom, countFrom + (showFake ? 12 : 22)], [0, 1], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic),
  });
  const eatPct = showFake || glitching ? sp!.fakePercent ?? 99 : item.eatPercent;
  const passPct = 100 - eatPct;
  const eatWins = eatPct >= 50;

  // dramatic zoom surprise: camera punches in on the photo when the countdown starts
  const zoomOn = sp?.type === "zoom";
  const zoomIn = zoomOn ? spring({ frame: frame - dStart, fps, config: { damping: 12, stiffness: 220 } }) : 0;
  const zoomOut = zoomOn ? spring({ frame: frame - dStart - 34, fps, config: { damping: 200 } }) : 0;
  const zoomAmt = Math.max(0, zoomIn - zoomOut);
  const shakeAmt = zoomOn && frame >= dStart && frame < dStart + 26 ? (1 - (frame - dStart) / 26) * 16 : 0;
  const shakeX = (random(`sx${frame}`) - 0.5) * 2 * shakeAmt;
  const shakeY = (random(`sy${frame}`) - 0.5) * 2 * shakeAmt;
  const glitchX = glitching ? (random(`g${frame}`) - 0.5) * 50 : 0;

  // tap surprise: hand presses a button mid-countdown
  const tapAt = dStart + Math.round(dLen * 0.55);
  const pressed = sp?.type === "tap" && frame >= tapAt && frame < tapAt + 5 ? sp.side ?? "eat" : null;

  const voiceEnd = sec(ITEM_VOICE_DELAY + spoken(item.voice), fps);
  const stickerAt = Math.max(12, voiceEnd - 6);
  const reactionAt = realStart + sec(0.45, fps);
  const rainEmojis = [item.emoji || "🍽️", eatWins ? (d.eatEmoji ?? "😋") : (d.passEmoji ?? "🤢"), eatWins ? "💚" : "❌"];

  return (
    <AbsoluteFill style={{
      transform: `translate(${shakeX + glitchX}px, ${shakeY}px)`,
      filter: glitching ? `hue-rotate(${(frame % 3) * 120}deg) saturate(2.5) contrast(1.3)` : undefined,
    }}>
      <WhiteBackground pattern={d.theme.pattern} color={d.background} />
      <Sequence from={0} durationInFrames={20}><Audio src={staticFile("sfx/whoosh.wav")} volume={SFX_VOL * 0.8} /></Sequence>
      <Sequence from={4} durationInFrames={10}><Audio src={staticFile("sfx/pop.wav")} volume={SFX_VOL} /></Sequence>
      <Sequence from={sec(ITEM_VOICE_DELAY, fps)}><Audio src={staticFile(item.voice.file)} /></Sequence>
      <Sequence from={rStart} durationInFrames={20}><Audio src={staticFile("sfx/ding.wav")} volume={SFX_VOL * 0.8} /></Sequence>
      {fake ? (
        <>
          <Sequence from={glitchStart} durationInFrames={14}><Audio src={staticFile("sfx/glitch.wav")} volume={SFX_VOL * 0.9} /></Sequence>
          <Sequence from={realStart} durationInFrames={20}><Audio src={staticFile("sfx/ding.wav")} volume={SFX_VOL * 0.8} /></Sequence>
        </>
      ) : null}
      {zoomOn ? <Sequence from={dStart} durationInFrames={27}><Audio src={staticFile("sfx/boom.wav")} volume={SFX_VOL * 1.6} /></Sequence> : null}
      {sp?.type === "tap" ? <Sequence from={tapAt} durationInFrames={3}><Audio src={staticFile("sfx/click.wav")} volume={SFX_VOL * 1.3} /></Sequence> : null}
      {sp?.type === "sticker" ? <Sequence from={stickerAt} durationInFrames={8}><Audio src={staticFile("sfx/stamp.wav")} volume={SFX_VOL * 1.4} /></Sequence> : null}
      {sp?.type === "rain" ? <Sequence from={rStart + 8} durationInFrames={18}><Audio src={staticFile("sfx/whoosh.wav")} volume={SFX_VOL} /></Sequence> : null}
      {sp?.type === "reaction" && sp.voice ? <Sequence from={reactionAt}><Audio src={staticFile(sp.voice.file)} /></Sequence> : null}
      {ticks.map((f) => (
        <Sequence key={f} from={f} durationInFrames={4}><Audio src={staticFile("sfx/tick.wav")} volume={SFX_VOL * 0.9} /></Sequence>
      ))}
      <Stage d={d}>

      {/* photo */}
      <AbsoluteFill style={{ alignItems: "center", top: 250 }}>
        <div
          style={{
            position: "relative",
            width: 840,
            height: 840,
            transform: `translateY(${interpolate(land, [0, 1], [600, 0]) + float + zoomAmt * 120}px) scale(${interpolate(land, [0, 1], [0.5, 1]) * (1 + zoomAmt * 0.3)}) rotate(${interpolate(land, [0, 1], [-14, -2]) + Math.sin(frame / 25) * 1.2 + zoomAmt * 3}deg)`,
            zIndex: zoomAmt > 0.01 ? 5 : undefined,
          }}
        >
          {cutout ? (
            <Img src={staticFile(item.image)} style={{ width: "100%", height: "100%", objectFit: "contain",
              filter: "drop-shadow(0 40px 40px rgba(0,0,0,0.22))", transform: `scale(${kenBurns})` }} />
          ) : (
            <div style={{ width: "100%", height: "100%", borderRadius: 70, overflow: "hidden", border: "14px solid white",
              boxShadow: "0 50px 90px rgba(0,0,0,0.20), 0 0 0 2px rgba(0,0,0,0.04)" }}>
              <Img src={staticFile(item.image)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${kenBurns})` }} />
            </div>
          )}
          {/* number sticker */}
          {d.showNumber !== false ? <div
            style={{
              position: "absolute",
              top: -40,
              right: -30,
              width: 170,
              height: 170,
              borderRadius: "50%",
              background: d.theme.highlight,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: 76,
              color: d.theme.ink,
              border: "8px solid white",
              boxShadow: "0 16px 30px rgba(0,0,0,0.18)",
              transform: `scale(${badge}) rotate(${12 - badge * 4}deg)`,
            }}
          >
            #{index + 1}
          </div> : null}
        </div>
      </AbsoluteFill>

      {/* live captions */}
      <AbsoluteFill style={{ top: 1150, height: 260, justifyContent: "center" }}>
        <Captions words={item.voice.words} delay={ITEM_VOICE_DELAY} highlight={d.theme.highlight} ink={d.theme.ink} maxWords={d.captionWords} />
      </AbsoluteFill>

      {/* countdown bar */}
      <AbsoluteFill style={{ top: 1440, alignItems: "center" }}>
        <div style={{ position: "relative", width: 880, height: interpolate(reveal, [0, 1], [22, 34]), borderRadius: 99,
          background: "#EFEFEF", overflow: "hidden", opacity: timerIn }}>
          {frame < rStart ? (
            <div style={{ width: `${timer * 100}%`, height: "100%", borderRadius: 99,
              background: `linear-gradient(90deg, ${d.theme.eat}, ${d.theme.highlight}, ${d.theme.pass})`,
              backgroundSize: "880px 100%" }} />
          ) : (
            <>
              <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${eatPct * count}%`, background: d.theme.eat }} />
              <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: `${passPct * count}%`, background: d.theme.pass }} />
            </>
          )}
        </div>
      </AbsoluteFill>

      {/* choices */}
      <AbsoluteFill style={{ top: 1520, flexDirection: "row", justifyContent: "center", gap: 40 }}>
        <Choice label={d.eatLabel} emoji={d.eatEmoji ?? "😋"} color={d.theme.eat} enter={buttons} side="left"
          pulse={pressed === "eat" ? -0.6 : beatIdx % 2 === 0 ? pulse : 0} reveal={reveal} percent={eatPct * count} winner={eatPct > 50} />
        <Choice label={d.passLabel} emoji={d.passEmoji ?? "🤢"} color={d.theme.pass} enter={buttons} side="right"
          pulse={pressed === "pass" ? -0.6 : beatIdx % 2 === 1 ? pulse : 0} reveal={reveal} percent={passPct * count} winner={passPct > 50} />
      </AbsoluteFill>

      {/* stats caption */}
      <AbsoluteFill style={{ top: 1735, alignItems: "center", fontFamily: FONT, fontWeight: 800, fontSize: 44,
        color: "#8A8A8A", opacity: reveal, transform: `translateY(${(1 - reveal) * 30}px)` }}>
        {d.statsLabel}
      </AbsoluteFill>

      {/* surprises */}
      {sp?.type === "sticker" && sp.text ? <Sticker start={stickerAt} text={sp.text} /> : null}
      {zoomOn ? <ShockEmoji start={dStart + 2} emoji={item.eatPercent < 50 ? "😳" : "🤤"} /> : null}
      {sp?.type === "tap" ? <TapHand start={tapAt - 14} side={sp.side ?? "eat"} tapAt={tapAt} /> : null}
      {sp?.type === "reaction" && sp.text ? <ReactionBubble start={reactionAt} text={sp.text} /> : null}
      {sp?.type === "rain" ? <EmojiRain start={rStart + 8} emojis={rainEmojis} seed={item.name} /> : null}
      <GlitchLabel active={glitching} />
      </Stage>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ outro */

export const OutroScene: React.FC<{ d: EpisodeData }> = ({ d }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const SFX_VOL = BASE_SFX * (d.sfxVolume ?? 1);
  const title = spring({ frame: frame - 3, fps, config: { damping: 9, stiffness: 150 } });
  const score = spring({ frame: frame - 12, fps, config: { damping: 10, stiffness: 160 } });
  const bubble = spring({ frame: frame - 20, fps, config: { damping: 8 } });
  const cursor = Math.floor(frame / 12) % 2 === 0;
  const bounce = Math.abs(Math.sin(frame / 8)) * -24;

  return (
    <AbsoluteFill>
      <WhiteBackground pattern={d.theme.pattern} color={d.background} />
      <Sequence from={2}><Audio src={staticFile("sfx/ding.wav")} volume={SFX_VOL} /></Sequence>
      <Sequence from={sec(INTRO_VOICE_DELAY, fps)}><Audio src={staticFile(d.outro.file)} /></Sequence>
      <Stage d={d}>

      <AbsoluteFill style={{ alignItems: "center", top: 380, fontFamily: FONT, fontWeight: 900 }}>
        <div style={{ fontSize: 150, letterSpacing: -6, color: d.theme.ink, transform: `scale(${title}) rotate(-3deg)` }}>
          {d.outroTitle}
        </div>
        <div
          style={{
            marginTop: 50,
            fontSize: 260,
            letterSpacing: -10,
            color: d.theme.ink,
            background: d.theme.highlight,
            borderRadius: 60,
            padding: "10px 70px",
            transform: `scale(${score}) rotate(2deg)`,
            boxShadow: "0 30px 60px rgba(0,0,0,0.12)",
          }}
        >
          <span style={{ opacity: cursor ? 1 : 0.15 }}>?</span>/{d.items.length}
        </div>
        <div style={{ marginTop: 70, fontSize: 150, transform: `scale(${bubble}) translateY(${bounce}px)` }}>💬</div>
      </AbsoluteFill>

      <AbsoluteFill style={{ top: 1380, height: 300, justifyContent: "center" }}>
        <Captions words={d.outro.words} delay={INTRO_VOICE_DELAY} highlight={d.theme.highlight} ink={d.theme.ink} fontSize={80} maxWords={d.captionWords} />
      </AbsoluteFill>
      {d.handle ? (
        <AbsoluteFill style={{ top: 1740, alignItems: "center", fontFamily: FONT, fontWeight: 800, fontSize: 48, color: "#9A9A9A" }}>
          {d.handle}
        </AbsoluteFill>
      ) : null}
      </Stage>
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ persistent header */

export const Header: React.FC<{ d: EpisodeData; starts: number[] }> = ({ d, starts }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const n = d.items.length;
  const firstItem = starts[1];
  const outro = starts[starts.length - 1];
  const show = interpolate(frame, [firstItem, firstItem + 10, outro, outro + 10], [0, 1, 1, 0], {
    extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic),
  });
  if (show <= 0 || d.showHeader === false) return null;
  let current = 0;
  for (let i = 0; i < n; i++) if (frame >= starts[i + 1] + 7) current = i;

  return (
    <AbsoluteFill style={{ top: 90, height: 120, alignItems: "center", opacity: show,
      transform: `translateY(${(1 - show) * -60}px)` }}>
      <div style={{ display: "flex", gap: 12, width: 880 }}>
        {Array.from({ length: n }, (_, i) => {
          const fill = i < current ? 1 : i === current
            ? spring({ frame: frame - starts[i + 1] - 7, fps, config: { damping: 200 } }) : 0;
          return (
            <div key={i} style={{ flex: 1, height: 16, borderRadius: 99, background: "#EDEDED", overflow: "hidden" }}>
              <div style={{ width: `${fill * 100}%`, height: "100%", background: d.theme.ink, borderRadius: 99 }} />
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 22, fontFamily: FONT, fontWeight: 800, fontSize: 40, color: "#8A8A8A", letterSpacing: 2 }}>
        {d.titleTop} OU {d.titleBottom.replace("?", "").trim()} · {current + 1}/{n}
      </div>
    </AbsoluteFill>
  );
};
