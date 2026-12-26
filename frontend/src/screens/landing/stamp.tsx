import { useInView, useReducedMotion } from "motion/react";
import { useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type Ref, type RefObject } from "react";

import { cn } from "@/lib/cn";

import type { StampStage } from "./stamp-stage";

export interface StampHandle {
  /** Swings over to the letter, presses down, and comes back. Calls `onInk` as it touches the paper. */
  press: (onInk: () => void) => void;
}

const EASE = "cubic-bezier(0.3, 0.9, 0.3, 1)";

/**
 * The rubber stamp. Drag it onto the letter, or let the Approve button swing it over. Dragging is an extra:
 * the button does the same thing, so this is hidden from the keyboard and screen readers. A picture of the
 * stamp shows until the 3D one is ready, and stays on phones, without WebGL, or with reduced motion.
 */
export function Stamp({ letter, onStamp, disabled, className, ref }: { letter: RefObject<HTMLElement | null>; onStamp: () => void; disabled: boolean; className?: string; ref: Ref<StampHandle> }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<StampStage | null>(null);
  const drag = useRef<{ x: number; y: number; lastX: number } | null>(null);
  const [solid, setSolid] = useState(false);
  const reduce = useReducedMotion();
  const near = useInView(box, { once: true, margin: "300px" });

  useEffect(() => {
    if (!near || reduce || window.innerWidth < 640) return;
    let cancelled = false;
    void import("./stamp-stage")
      .then(({ StampStage }) => {
        if (cancelled || !canvas.current) return;
        stage.current = new StampStage(canvas.current);
        setSolid(true);
      })
      .catch(() => {}); // no WebGL or no connection: the picture stays
    return () => {
      cancelled = true;
      stage.current?.dispose();
      stage.current = null;
    };
  }, [near, reduce]);

  /** How far the stamp's base is from the spot on the letter where the ink goes. */
  const toLetter = () => {
    const from = box.current!.getBoundingClientRect();
    const to = letter.current!.getBoundingClientRect();
    // On a phone the letter has scrolled away: press where the stamp stands instead of flying out of sight.
    if (to.top + to.height * 0.76 < 80) return { x: 0, y: 0 };
    return { x: to.left + to.width * 0.85 - (from.left + from.width / 2), y: to.top + to.height * 0.82 - (from.top + from.height * 0.84) };
  };

  const strike = (start: string, onInk: () => void) => {
    const el = box.current;
    if (!el || !letter.current || reduce) return onInk();
    const spot = toLetter();
    const over = `translate(${spot.x}px, ${spot.y - 46}px) scale(1.06)`;
    const down = `translate(${spot.x}px, ${spot.y}px) scale(1)`;
    stage.current?.tilt(0, 0);
    el.animate([{ transform: start }, { transform: over, offset: 0.62, easing: "cubic-bezier(0.6, 0, 0.9, 0.4)" }, { transform: down }], { duration: 420, easing: EASE, fill: "forwards" }).onfinish = () => {
      onInk();
      el.animate([{ transform: down }, { transform: over, offset: 0.35 }, { transform: "none" }], { duration: 620, delay: 90, easing: EASE, fill: "both" }).onfinish = () => el.getAnimations().forEach((a) => a.cancel());
    };
  };
  useImperativeHandle(ref, () => ({ press: (onInk) => strike("none", onInk) }));

  const onDown = (event: PointerEvent) => {
    if (disabled || event.button !== 0) return;
    drag.current = { x: event.clientX, y: event.clientY, lastX: event.clientX };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onMove = (event: PointerEvent) => {
    if (!drag.current || !box.current) return;
    const { x, y, lastX } = drag.current;
    box.current.style.transform = `translate(${event.clientX - x}px, ${event.clientY - y}px) scale(1.04)`;
    stage.current?.tilt(0.12, Math.max(-0.4, Math.min(0.4, (lastX - event.clientX) * 0.03)));
    drag.current.lastX = event.clientX;
  };
  const onUp = (event: PointerEvent) => {
    const el = box.current;
    if (!drag.current || !el || !letter.current) return;
    drag.current = null;
    const held = el.style.transform;
    const base = el.getBoundingClientRect();
    const paper = letter.current.getBoundingClientRect();
    const x = base.left + base.width / 2;
    const y = base.top + base.height * 0.84;
    el.style.transform = "";
    stage.current?.tilt(0, 0);
    if (event.type === "pointerup" && x > paper.left && x < paper.right && y > paper.top && y < paper.bottom) strike(held || "none", onStamp);
    else if (held && !reduce) el.animate([{ transform: held }, { transform: "none" }], { duration: 320, easing: EASE });
  };

  return (
    <div
      ref={box}
      aria-hidden
      data-stamp={solid ? "3d" : "picture"}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      className={cn("aspect-square touch-none select-none", disabled ? "cursor-default" : "cursor-grab active:cursor-grabbing", className)}
      style={{ filter: "drop-shadow(0 14px 12px oklch(0.05 0.02 60 / 0.5))" }}
    >
      <canvas ref={canvas} width={260} height={260} className={cn("absolute inset-0 size-full", !solid && "invisible")} />
      <img src="/art/stamp.webp" alt="" draggable={false} loading="lazy" className={cn("absolute inset-0 size-full object-contain p-[6%]", solid && "invisible")} />
    </div>
  );
}
