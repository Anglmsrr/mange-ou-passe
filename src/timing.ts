import type { EpisodeData, Voice } from "./types";

/** End of actual speech (edge-tts mp3s carry ~0.6 s of trailing silence). */
export const spoken = (v: Voice) =>
  v.words.length ? Math.min(v.duration, v.words[v.words.length - 1].end + 0.1) : v.duration;

/** Every timing rule of the video lives here, so pacing is tuned in one place. */
export const TRANSITION_FRAMES = 14;
export const INTRO_VOICE_DELAY = 0.1; // s, title pops before the voice
export const ITEM_VOICE_DELAY = 0.35; // s, photo lands before the voice
export const DECISION_GAP = 0.12; // s between end of voice and countdown
export const OUTRO_HOLD = 1.6; // s after the outro voice

export const sec = (s: number, fps: number) => Math.round(s * fps);

export const introFrames = (d: EpisodeData) =>
  Math.max(sec(1.8, d.fps), sec(INTRO_VOICE_DELAY + spoken(d.intro) + 0.2, d.fps)) + TRANSITION_FRAMES;

/** Frame (inside an item scene) at which the countdown starts. */
export const decisionStart = (d: EpisodeData, voiceDuration: number) =>
  sec(ITEM_VOICE_DELAY + voiceDuration + DECISION_GAP, d.fps);

/** Frame (inside an item scene) at which the fake stats are revealed. */
export const revealStart = (d: EpisodeData, voiceDuration: number) =>
  decisionStart(d, voiceDuration) + sec(d.decisionSeconds, d.fps);

export const itemFrames = (d: EpisodeData, voiceDuration: number, reveal?: number) =>
  revealStart(d, voiceDuration) + sec(reveal ?? d.revealSeconds ?? 1.6, d.fps) + TRANSITION_FRAMES;

/** Fakeout surprise: how long the fake numbers stay before the glitch. */
export const FAKEOUT_SECONDS = 0.75;
export const GLITCH_FRAMES = 9;

export const outroFrames = (d: EpisodeData) =>
  sec(INTRO_VOICE_DELAY + spoken(d.outro) + OUTRO_HOLD, d.fps);

/** Scene lengths in order: intro, items..., outro. */
export const sceneLengths = (d: EpisodeData) => [
  introFrames(d),
  ...d.items.map((it) => itemFrames(d, spoken(it.voice), it.revealSeconds)),
  outroFrames(d),
];

/** Absolute start frame of each scene, accounting for transition overlaps. */
export const sceneStarts = (d: EpisodeData) => {
  const lens = sceneLengths(d);
  const starts: number[] = [];
  let acc = 0;
  lens.forEach((l, i) => {
    starts.push(acc);
    acc += l - (i < lens.length - 1 ? TRANSITION_FRAMES : 0);
  });
  return starts;
};

export const totalFrames = (d: EpisodeData) => {
  const lens = sceneLengths(d);
  return lens.reduce((a, b) => a + b, 0) - TRANSITION_FRAMES * (lens.length - 1);
};
