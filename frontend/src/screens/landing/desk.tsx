import { AlertTriangle, Check, RotateCcw, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { Fragment, useRef, useState } from "react";

import { FitRing } from "@/components/fit-ring";
import { StampMark } from "@/components/stamp-mark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/theme";

import { Stamp, type StampHandle } from "./stamp";

type Decision = "approved" | "declined" | null;

/**
 * One decision, made by hand: an invented letter, the assistant's note clipped beside it, and a stamp only
 * the visitor can use. Says it is an example, and nothing here talks to the server.
 */
export function YourDesk() {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const [decision, setDecision] = useState<Decision>(null);
  const [busy, setBusy] = useState(false);
  const letter = useRef<HTMLElement>(null);
  const stamp = useRef<StampHandle>(null);
  const approve = () => {
    setDecision("approved");
    setBusy(false);
  };

  return (
    <section id="try-a-decision" tabIndex={-1} className="scroll-mt-4 py-12 focus:outline-none lg:py-16" aria-labelledby="desk-title">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <h2 id="desk-title" className="text-[clamp(1.8rem,3.6vw,2.6rem)] leading-tight font-semibold tracking-[-0.02em]">
          Now you decide
        </h2>
        <p className="mt-3 max-w-lg text-muted">Read the letter, check the reasons, then stamp it. Or say it's not for you.</p>
      </div>

      <div className="relative isolate mx-auto mt-10 max-w-[88rem] overflow-hidden bg-[oklch(0.3_0.05_55)] px-4 py-10 sm:px-8 sm:py-14 2xl:rounded-3xl">
        <img
          src={`/art/desk-${theme === "dark" ? "night" : "day"}-1600.webp`}
          srcSet={`/art/desk-${theme === "dark" ? "night" : "day"}-960.webp 960w, /art/desk-${theme === "dark" ? "night" : "day"}-1600.webp 1600w`}
          sizes="(min-width: 640px) 100vw, 250vw"
          alt=""
          width={1600}
          height={900}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 -z-10 size-full object-cover"
        />
        <div className="mx-auto grid max-w-4xl items-start gap-6 md:grid-cols-[1.25fr_1fr] md:gap-8">
          <article
            ref={letter}
            data-testid="example-letter"
            className={cn("paper relative rounded-[3px] p-6 sm:p-8", !reduce && "transition-[transform,filter] duration-500 ease-out-quint", decision === "declined" ? "-translate-x-3 translate-y-2 -rotate-3 brightness-[0.84]" : "md:-rotate-1")}
          >
            <p className="text-xs font-medium text-muted">Example, not a real notice</p>
            <h3 className="mt-3 text-xl leading-snug font-semibold">Managed cloud hosting and security monitoring for a county council</h3>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-hairline-strong pt-5 text-sm">
              <Fact label="Buyer">A county council</Fact>
              <Fact label="Estimated value">€180,000</Fact>
              <Fact label="Closes in">23 days</Fact>
              <Fact label="Category">IT services</Fact>
            </dl>
            <p className="mt-5 max-w-[62%] text-sm text-muted">Published on TED. It matched your watchlist "IT services, Ireland".</p>
            {decision === "approved" ? <StampMark pressed className="absolute right-[5%] bottom-[5%] w-[20%] max-w-24" /> : null}
          </article>

          <div className="paper relative rounded-[3px] p-5 pt-7 md:mt-10 md:rotate-1">
            <img src="/art/clip.webp" alt="" loading="lazy" className="absolute -top-5 left-6 w-5 rotate-6" />
            <div className="flex items-center gap-3">
              <FitRing score={82} size={52} />
              <div>
                <h3 className="font-semibold">Strong fit</h3>
                <p className="text-sm text-muted">The assistant's note</p>
              </div>
            </div>
            <ul className="mt-4 flex flex-col gap-2 text-sm">
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-won" aria-hidden /> Cloud hosting and security are what you do</li>
              <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-won" aria-hidden /> The value is in the range you take on</li>
              <li className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-soon" aria-hidden /> It asks for a certificate your profile doesn't list</li>
            </ul>
          </div>
        </div>

        <div className="mx-auto mt-6 grid max-w-4xl items-end gap-4 sm:grid-cols-[auto_1fr]">
          <Stamp ref={stamp} letter={letter} onStamp={approve} disabled={busy || decision !== null} className="relative z-10 mx-auto w-40 sm:-mt-4 sm:mx-0 sm:w-52" />
          <div className="glass glass-strong relative rounded-2xl p-5">
            {/* On a phone the letter is off screen by now, so the mark shows here as well. */}
            {decision === "approved" ? <StampMark className="absolute right-4 bottom-4 w-20 sm:hidden" /> : null}
            <p className="font-medium" role="status">
              {decision === "approved" ? "Stamped. It's in your pipeline, with its deadline." : decision === "declined" ? "Put aside. Nothing was tracked." : "Suggested: track it in your pipeline"}
            </p>
            <p className="mt-1 text-sm text-muted">
              {decision ? "Either way, the audit log keeps your name and the time." : "Drag the stamp onto the letter, or use the buttons."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {decision ? (
                <Button key="again" size="lg" onClick={() => setDecision(null)}>
                  <RotateCcw className="size-4" /> Try again
                </Button>
              ) : (
                <Fragment key="choices">
                  <Button
                    key="approve"
                    variant="primary"
                    size="lg"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      stamp.current?.press(approve);
                    }}
                  >
                    <Check className="size-4" /> Approve
                  </Button>
                  <Button size="lg" disabled={busy} onClick={() => setDecision("declined")}>
                    <X className="size-4" /> Not for us
                  </Button>
                </Fragment>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{children}</dd>
    </div>
  );
}
