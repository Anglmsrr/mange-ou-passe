import React from "react";
import { AbsoluteFill, Html5Audio as Audio, staticFile, useVideoConfig, interpolate } from "remotion";
import { TransitionSeries, springTiming } from "@remotion/transitions";
import type { TransitionPresentation } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { flip } from "@remotion/transitions/flip";
import { iris } from "@remotion/transitions/iris";
import { clockWipe } from "@remotion/transitions/clock-wipe";
import { fade } from "@remotion/transitions/fade";
import { none } from "@remotion/transitions/none";
import type { CompProps } from "./types";
import { Header, IntroScene, ItemScene, OutroScene, Stage } from "./components/Scenes";
import { TRANSITION_FRAMES, sceneLengths, sceneStarts } from "./timing";

export const EatOrPass: React.FC<CompProps> = ({ data: d }) => {
  const { width, height, durationInFrames } = useVideoConfig();
  if (!d) return <AbsoluteFill style={{ background: "white" }} />;

  const lens = sceneLengths(d);
  const starts = sceneStarts(d);
  // rotating set of transitions so each food enters differently
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const byName: Record<string, TransitionPresentation<any>> = {
    slide: slide({ direction: "from-right" }),
    wipe: wipe({ direction: "from-bottom-left" }),
    flip: flip({ direction: "from-right", perspective: 2200 }),
    iris: iris({ width, height }),
    "slide-up": slide({ direction: "from-bottom" }),
    clock: clockWipe({ width, height }),
    fade: fade(),
    none: none(),
  };
  const names = (d.transitions?.length ? d.transitions : ["slide", "wipe", "flip", "iris", "slide-up", "clock"])
    .filter((n) => n in byName);
  const presentations = (names.length ? names : ["slide"]).map((n) => byName[n]);
  const timing = springTiming({ config: { damping: 200 }, durationInFrames: TRANSITION_FRAMES });

  const scenes: React.ReactNode[] = [];
  const push = (node: React.ReactNode, len: number, i: number) => {
    scenes.push(
      <TransitionSeries.Sequence key={`s${i}`} durationInFrames={len}>
        {node}
      </TransitionSeries.Sequence>,
    );
    if (i < lens.length - 1) {
      scenes.push(
        <TransitionSeries.Transition key={`t${i}`} presentation={presentations[i % presentations.length]} timing={timing} />,
      );
    }
  };
  push(<IntroScene d={d} />, lens[0], 0);
  d.items.forEach((item, i) => push(<ItemScene d={d} item={item} index={i} />, lens[i + 1], i + 1));
  push(<OutroScene d={d} />, lens[lens.length - 1], lens.length - 1);

  return (
    <AbsoluteFill style={{ background: d.background || "white" }}>
      <TransitionSeries>{scenes}</TransitionSeries>
      <Stage d={d}><Header d={d} starts={starts} /></Stage>
      {d.music ? (
        <Audio
          src={staticFile(d.music)}
          loop
          volume={(f) => d.musicVolume * interpolate(f, [0, 15, durationInFrames - 30, durationInFrames], [0, 1, 1, 0], { extrapolateRight: "clamp" })}
        />
      ) : null}
    </AbsoluteFill>
  );
};
