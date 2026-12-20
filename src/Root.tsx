import React from "react";
import { Composition, staticFile } from "remotion";
import { EatOrPass } from "./EatOrPass";
import type { CompProps, EpisodeData } from "./types";
import { totalFrames } from "./timing";

export const RemotionRoot: React.FC = () => (
  <Composition
    id="EatOrPass"
    component={EatOrPass}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={300}
    defaultProps={{ episodeId: "demo" } as CompProps}
    calculateMetadata={async ({ props }) => {
      const res = await fetch(staticFile(`episodes/${props.episodeId}/props.json`));
      if (!res.ok) throw new Error(`Episode "${props.episodeId}" introuvable : lance d'abord build_episode.py`);
      const data = (await res.json()) as EpisodeData;
      return { fps: data.fps, durationInFrames: totalFrames(data), props: { ...props, data } };
    }}
  />
);
