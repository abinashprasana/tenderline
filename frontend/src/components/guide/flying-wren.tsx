import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";

import { arc, facesRight, flightMs, HOME_SCALE, homePosition, onScreen, perchPosition, STAGE_SIZE, type Point, type WrenPlace } from "./flight";
import type { WrenMood } from "./use-wren";
import { Wren } from "./wren";

/**
 * Wren on wider screens: it stands on the launcher (home) or flies to a perch, the top edge of the guide
 * panel or a control it is pointing out. It follows its perch when the page scrolls or resizes and flies
 * home when the perch goes away. Decorative: the launcher button stays the real control, so this is hidden
 * from assistive technology and lets every click through to what is underneath.
 */
export function FlyingWren({
  mood,
  home,
  perch,
  onPerchLost,
}: {
  mood: WrenMood;
  home: HTMLElement | null;
  /** Where to sit: an element, or a CSS selector looked up every frame (screens re-render). `null` means home. */
  perch: HTMLElement | string | null;
  onPerchLost: () => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<WrenPlace>("home");
  const [right, setRight] = useState(false);

  // Latest values for the frame loop, without restarting it.
  const live = useRef({ home, perch, onPerchLost });
  useEffect(() => {
    live.current = { home, perch, onPerchLost };
  });

  // Position: follow the current target every frame, flying whenever the target changes.
  useEffect(() => {
    let frame = 0;
    let position: Point | null = null;
    let target: HTMLElement | null | undefined;
    let flight: { from: Point; fromScale: number; start: number; ms: number } | null = null;
    let size = HOME_SCALE;
    let shown: WrenPlace = "home";
    let missingSince = 0;

    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const el = wrap.current;
      const { home: homeEl, perch: perchEl, onPerchLost: lost } = live.current;
      if (!el || !homeEl) return;
      const viewport = { width: window.innerWidth, height: window.innerHeight };

      let goal = typeof perchEl === "string" ? document.querySelector<HTMLElement>(perchEl) : perchEl;
      if (perchEl && (!goal || !goal.isConnected || !onScreen(goal.getBoundingClientRect(), viewport))) {
        // Gone for a moment (a re-render, a scroll): wait at home, and give up only if it stays away.
        goal = null;
        missingSince ||= now;
        if (now - missingSince > 2000) {
          missingSince = 0;
          lost();
        }
      } else {
        missingSince = 0;
      }
      const dest = goal
        ? perchPosition(goal.getBoundingClientRect(), viewport, Number(goal.dataset.perchX) || undefined)
        : homePosition(homeEl.getBoundingClientRect());
      const destScale = goal ? 1 : HOME_SCALE;

      if (position === null) position = dest;
      if (target !== goal) {
        if (target !== undefined) setRight(facesRight(position, dest));
        if (target !== undefined) flight = { from: position, fromScale: size, start: now, ms: flightMs(position, dest) };
        target = goal;
      }

      let next: WrenPlace = goal ? "perch" : "home";
      let scale = destScale;
      if (flight) {
        const t = (now - flight.start) / flight.ms;
        if (t >= 1) {
          flight = null;
          position = dest;
        } else {
          position = arc(flight.from, dest, t);
          // Grows or shrinks on the way, with a little extra in the middle of the flight for depth.
          scale = flight.fromScale + (destScale - flight.fromScale) * t + 0.14 * Math.sin(Math.PI * t);
          next = "flying";
        }
      } else {
        position = dest;
      }
      size = scale;
      el.style.transform = `translate3d(${position.x}px, ${position.y}px, 0) scale(${scale})`;
      if (next !== shown) {
        shown = next;
        setPlace(next);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);

  // Beside a control it is pointing out, Wren looks down at it.
  const pose = place === "flying" ? "fly" : place === "perch" && typeof perch === "string" && mood === "idle" ? "down" : undefined;
  return (
    <div
      ref={wrap}
      aria-hidden
      data-wren="flying"
      data-mood={mood}
      data-place={place}
      data-ready={home ? true : undefined}
      className={cn("wren-flying", home ? "opacity-100" : "opacity-0")}
      style={{ width: STAGE_SIZE, height: STAGE_SIZE }}
    >
      <span className={cn("wren-shadow", place === "flying" && "opacity-0")} />
      <Wren mood={mood} pose={pose} size={STAGE_SIZE} flip={right && place === "flying"} />
    </div>
  );
}
