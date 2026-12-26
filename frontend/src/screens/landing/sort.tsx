import { useState, type CSSProperties } from "react";

import { cn } from "@/lib/cn";

const TRADES = [
  { key: "it", label: "IT services", company: "an IT company" },
  { key: "cleaning", label: "Cleaning", company: "a cleaning company" },
  { key: "building", label: "Building works", company: "a builder" },
] as const;
type Trade = (typeof TRADES)[number]["key"];

// Invented examples of the kind of thing public bodies buy. Mixed up on purpose: that is the point.
const LETTERS: { title: string; trade?: Trade }[] = [
  { title: "School meals" },
  { title: "Cloud hosting", trade: "it" },
  { title: "Road salt" },
  { title: "Fire station roof", trade: "building" },
  { title: "Legal advice" },
  { title: "Library cleaning", trade: "cleaning" },
  { title: "Ambulance tyres" },
  { title: "Tree surgery" },
  { title: "Playground repairs", trade: "building" },
  { title: "Translation" },
  { title: "Security monitoring", trade: "it" },
  { title: "Lab equipment" },
  { title: "Bus shelters" },
  { title: "Window cleaning", trade: "cleaning" },
  { title: "Museum audio guides" },
  { title: "Health centre extension", trade: "building" },
  { title: "Uniforms" },
  { title: "Payroll audit" },
  { title: "Booking website", trade: "it" },
  { title: "Harbour dredging" },
  { title: "Office furniture" },
  { title: "Housing insulation", trade: "building" },
  { title: "Water testing" },
  { title: "Event catering" },
];

/** A steady "random" from 0 to 1, so the pile looks untidy but the same on every visit. */
const jitter = (seed: number) => Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;

/**
 * Where a letter lies: in the loose pile, picked out large, or heaped in the mouth of the sack. Units are % of
 * the box (x, y, s for wide screens; mx, my, ms for phones). Letters scale from their middle.
 */
function place(index: number, kept: number | null, trade: Trade | null): CSSProperties {
  const a = jitter(index + 1);
  const b = jitter(index + 60);
  const side = Math.abs(a - 0.5); // letters near the edge of the sack sit lower, so the heap is round
  const vars =
    trade === null
      ? { x: 1.5 + (index % 6) * 16.4 + a * 2, y: 3 + Math.floor(index / 6) * 23.5 + b * 4, s: 1, mx: 1 + (index % 4) * 25 + a * 2, my: 2 + Math.floor(index / 4) * 16 + b * 2, ms: 1, r: (a - 0.5) * 14 }
      : kept !== null
        ? { x: 47.5 + (kept % 2) * 27, y: 14 + Math.floor(kept / 2) * 45, s: 1.7, mx: 13.5 + (kept % 2) * 49.5, my: 9 + Math.floor(kept / 2) * 28, ms: 1.95, r: kept % 2 ? 1.5 : -1.5 }
        : { x: 8.5 + (a - 0.5) * 13, y: 53 - b * 22 + side * 16, s: 0.55, mx: 37.5 + (a - 0.5) * 24, my: 67 - b * 13 + side * 10, ms: 0.72, r: (a - 0.5) * 70 };
  return {
    ...Object.fromEntries(Object.entries(vars).map(([key, value]) => [`--${key}`, key === "r" ? `${value}deg` : value])),
    "--delay": `${Math.round(jitter(index + 9) * 220)}ms`,
    zIndex: kept !== null ? 3 : 1,
  } as CSSProperties;
}

/** What a watchlist does, by hand: choose a trade and most of the pile goes back in the sack. */
export function SortThePile() {
  const [trade, setTrade] = useState<Trade | null>(null);
  const kept = LETTERS.filter((letter) => trade && letter.trade === trade);
  const chosen = TRADES.find((item) => item.key === trade);

  return (
    <section className="mx-auto max-w-6xl px-4 pt-20 pb-16 sm:px-6 lg:pt-28" aria-labelledby="sort-title">
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-end">
        <div>
          <h2 id="sort-title" className="max-w-xl text-[clamp(1.8rem,3.6vw,2.6rem)] leading-tight font-semibold tracking-[-0.02em]">
            Pick your trade and watch the pile shrink
          </h2>
          <p className="mt-3 text-muted">These letters are examples. Your watchlists do this with real notices every day.</p>
        </div>
        <div className="flex flex-wrap gap-2 lg:justify-end" role="group" aria-label="Your trade">
          {TRADES.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={trade === item.key}
              onClick={() => setTrade(trade === item.key ? null : item.key)}
              className={cn(
                "h-11 rounded-full border px-5 text-[0.9375rem] font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97]",
                trade === item.key ? "border-accent bg-accent text-accent-fg" : "border-hairline-strong bg-surface hover:border-accent",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-10 overflow-hidden rounded-3xl border border-hairline bg-[oklch(0.27_0.045_165)] p-3 shadow-[inset_0_2px_24px_oklch(0.1_0.03_165/0.5)] sm:p-5">
        <div className="sorter" aria-hidden>
          <img
            src="/art/empty-sack.webp"
            alt=""
            loading="lazy"
            className={cn("absolute bottom-0 left-[30%] z-[2] w-[38%] transition-opacity duration-300 sm:left-[7%] sm:w-[17%]", trade ? "opacity-100" : "opacity-0")}
          />
          {LETTERS.map((letter, index) => {
            const slot = kept.indexOf(letter);
            return (
              <span key={letter.title} className="sorter-letter" data-kept={slot >= 0 || undefined} data-away={(trade && slot < 0) || undefined} style={place(index, slot >= 0 ? slot : null, trade)}>
                <span>{letter.title}</span>
              </span>
            );
          })}
        </div>
      </div>
      <p className="mt-4 min-h-6 text-muted" role="status">
        {chosen ? (
          <>
            <strong className="font-semibold text-text">{kept.length} of 24 letters</strong> suit {chosen.company}. The other {24 - kept.length} go back in the sack, and you never have to open them.
            <span className="sr-only"> Kept: {kept.map((letter) => letter.title).join(", ")}.</span>
          </>
        ) : (
          "24 letters came in. Which ones are for you?"
        )}
      </p>
    </section>
  );
}
