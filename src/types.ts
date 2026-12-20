export type Word = { text: string; start: number; end: number };

export type Voice = {
  text: string;
  file: string; // relative to public/
  duration: number; // seconds
  words: Word[];
};

export type Item = {
  name: string;
  emoji?: string;
  image: string; // relative to public/
  voice: Voice;
  eatPercent: number; // fake stat shown after the countdown
  surprise?: Surprise | null;
  revealSeconds?: number; // per-item reveal length (longer with some surprises)
};

export type Surprise = {
  type: "zoom" | "rain" | "fakeout" | "tap" | "sticker" | "reaction";
  text?: string; // sticker label / reaction line
  voice?: Voice; // reaction voice line
  fakePercent?: number; // fakeout: fake "eat" % shown before the glitch
  side?: "eat" | "pass"; // tap: which button the hand presses
};

export type Theme = {
  eat: string;
  pass: string;
  highlight: string;
  ink: string;
  pattern?: boolean; // faint dot grid on the white background
};

export type EpisodeData = {
  id: string;
  fps: number;
  decisionSeconds: number;
  revealSeconds: number;
  statsLabel: string;
  eatLabel: string;
  passLabel: string;
  eatEmoji?: string;
  passEmoji?: string;
  titleTop: string;
  titleMid: string;
  titleBottom: string;
  outroTitle: string;
  handle?: string;
  music?: string | null;
  musicVolume: number;
  theme: Theme;
  background?: string; // scene background colour (default white)
  sfxVolume?: number; // 0 = no sound effects, 1 = default, 2 = louder
  captionWords?: number; // max words on screen at once (3-5)
  showHeader?: boolean; // progress bar + "MANGE OU PASSE · i/n"
  showNumber?: boolean; // "#N" badge on the photo
  zoom?: number; // layout scale kept inside TikTok's safe zone (1 = full frame, default 0.7)
  transitions?: string[]; // cycle of: slide, slide-up, wipe, flip, iris, clock, fade, none
  intro: Voice;
  items: Item[];
  outro: Voice;
};

export type CompProps = {
  episodeId: string;
  data?: EpisodeData; // filled by calculateMetadata
};
