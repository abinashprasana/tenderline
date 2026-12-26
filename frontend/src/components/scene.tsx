import { useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/theme";

/** A picture of the sorting office that fills its box, with anything in `children` pinned to spots on it. */
export function Scene({
  name,
  widths,
  priority,
  focus,
  ratio = 16 / 9,
  className,
  children,
}: {
  name: string;
  widths: number[];
  /** The first picture on the page: fetched early, never lazily. */
  priority?: boolean;
  /** Which part stays in view on narrow screens, 0 (left) to 1 (right). */
  focus?: number;
  /** The picture's own shape, width over height. */
  ratio?: number;
  className?: string;
  children?: ReactNode;
}) {
  // Things placed in the room wait for the room: they never appear alone against an empty background.
  // Loaded is not enough: a picture can be decoded and drawn a few frames later.
  const [ready, setReady] = useState(false);
  const reveal = (img: HTMLImageElement) => void img.decode().catch(() => {}).then(() => requestAnimationFrame(() => setReady(true)));
  const src = (width: number) => `/art/${name}-${width}.webp`;
  return (
    <div className={cn("scene", className)} aria-hidden>
      <div className="scene-stage" style={{ ["--ratio" as string]: ratio, ...(focus === undefined ? {} : { ["--focus" as string]: focus }) }}>
        <img
          ref={(img) => {
            if (img?.complete && img.naturalWidth) reveal(img);
          }}
          onLoad={(event) => reveal(event.currentTarget)}
          src={src(widths[widths.length - 1]!)}
          srcSet={widths.map((width) => `${src(width)} ${width}w`).join(", ")}
          sizes="(min-width: 640px) 110vw, 200vw"
          alt=""
          width={1600}
          height={Math.round(1600 / ratio)}
          fetchPriority={priority ? "high" : undefined}
          loading={priority ? undefined : "lazy"}
          decoding={priority ? "sync" : "async"}
          className="object-cover"
        />
        {ready ? children : null}
      </div>
    </div>
  );
}

// Where the last few letters of the night come to rest: on the heap by the sack.
const POST = [
  { left: 77.5, top: 86.5, turn: -14, delay: 0.5 },
  { left: 83.5, top: 90, turn: 9, delay: 0.95 },
  { left: 80, top: 93, turn: -4, delay: 1.4 },
];

/** Where Wren stands: behind the letters on the desk. The picture is square with the feet 10% from the bottom. */
const WREN = { left: "62.1%", top: "39.6%", width: "13%" };

/** The office itself: night in the dark theme, morning in the light one. Everything settles within three seconds. */
export function Office({ className, still, wren = true }: { className?: string; still?: boolean; /** Leave Wren out where the guide button already shows it. */ wren?: boolean }) {
  const night = useTheme() === "dark";
  const light = night ? "night" : "day";
  return (
    <Scene name={night ? "office-night" : "office-day"} widths={[960, 1440, 2160]} priority className={className}>
      {night && !still ? <span className="lamp-glow" /> : null}
      {wren ? (
        <>
          <span className="scene-prop rounded-[50%] bg-[oklch(0.12_0.03_50/0.55)] blur-[0.35cqw]" style={{ left: "65.6%", top: "59.4%", width: "6%", height: "1.9%" }} />
          <img src={`/art/wren-down-${light}.webp`} alt="" className={cn("scene-prop", still ? "invisible" : "wren-down")} style={WREN} />
          <img src={`/art/wren-up-${light}.webp`} alt="" className={cn("scene-prop", !still && "wren-up")} style={WREN} />
        </>
      ) : null}
      {POST.map((letter) => (
        <span key={letter.left} className={cn("scene-prop", !still && "post-in")} style={{ left: `${letter.left}%`, top: `${letter.top}%`, width: "5.4%", ["--delay" as string]: `${letter.delay}s` }}>
          <img src="/art/letter-back.webp" alt="" className="w-full" style={{ transform: `rotate(${letter.turn}deg) scaleY(0.62)`, filter: night ? "brightness(0.62)" : undefined }} />
        </span>
      ))}
    </Scene>
  );
}

/** The office, still and faded, behind sign-in and setup. The form in front is what matters. */
export function OfficeBackdrop({ wren }: { wren?: boolean }) {
  return (
    <div className="absolute inset-0 -z-10" aria-hidden>
      <Office still wren={wren} />
      <div className="absolute inset-0 bg-bg/55 sm:bg-bg/35" />
    </div>
  );
}
