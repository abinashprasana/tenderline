import { useEffect, useState } from "react";

import { cn } from "@/lib/cn";

import type { WrenMood } from "./use-wren";

/** Wren's pictures in /art, all drawn in the same square with the feet at the same spot, so they swap cleanly. */
const POSES = ["up", "down", "wave", "point", "asleep", "fly"] as const;
export type WrenPose = (typeof POSES)[number];

const POSE: Record<WrenMood, WrenPose> = {
  idle: "up",
  talk: "up",
  hello: "wave",
  happy: "wave",
  nod: "down",
  worried: "down",
  sleep: "asleep",
  fly: "fly",
};

/**
 * Wren, the Tenderline owl: a handmade puppet in a sorting clerk's waistcoat, moved like a stop-motion film,
 * one still picture at a time. At rest it only blinks. With `calm` even that stops.
 */
export function Wren({
  mood,
  pose,
  size = 36,
  calm = false,
  flip = false,
  className,
}: {
  mood: WrenMood;
  /** A pose to hold whatever the mood, such as pointing at a control. */
  pose?: WrenPose;
  size?: number;
  calm?: boolean;
  /** Face right instead of left. */
  flip?: boolean;
  className?: string;
}) {
  const [blink, setBlink] = useState(false);
  const wanted = pose ?? POSE[mood];
  const resting = wanted === "up" && !calm;

  useEffect(() => {
    if (!resting) return;
    let timer = 0;
    const wait = () => {
      timer = window.setTimeout(() => {
        setBlink(true);
        timer = window.setTimeout(() => {
          setBlink(false);
          wait();
        }, 130);
      }, 6000 + Math.random() * 4000);
    };
    wait();
    return () => {
      window.clearTimeout(timer);
      setBlink(false);
    };
  }, [resting]);

  const shown = resting && blink ? "asleep" : wanted;
  return (
    <span
      className={cn("wren", !calm && `wren-${mood}`, className)}
      style={{ width: size, height: size }}
      aria-hidden
      data-wren="still"
      data-mood={mood}
      data-pose={wanted}
      data-calm={calm || undefined}
    >
      {/* Every pose is loaded once and stacked, so a change of pose never flickers. */}
      {POSES.map((name) => (
        <img key={name} src={`/art/wren-${name}.webp`} alt="" draggable={false} className={cn(name !== shown && "invisible", flip && "-scale-x-100")} />
      ))}
    </span>
  );
}
