import { Link } from "@tanstack/react-router";
import { animate, motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef } from "react";

import type { Summary, UpcomingDeadline } from "@/api/hooks";
import { CalendarLeaf } from "@/components/calendar-leaf";
import { Tooltip } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { countdown, STATUS_LABEL, shortTitle } from "@/lib/format";

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Counts up the first time a value arrives; later updates (the summary refreshes every minute) just show the
 * new number. Writes straight to the DOM, so render stays pure. Under reduced motion it never animates.
 */
export function Ticker({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const counted = useRef(false);
  // Layout effect: the 0 is in place before the first paint, so the final number never flashes first.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (reduce || counted.current) {
      node.textContent = String(value);
      return;
    }
    counted.current = true;
    const controls = animate(0, value, { duration: 0.56, ease: EASE, onUpdate: (v) => (node.textContent = String(Math.round(v))) });
    return () => controls.stop();
  }, [value, reduce]);
  return (
    <span ref={ref} className="tabular">
      {value}
    </span>
  );
}

const STATUS_HINT: Record<string, string> = {
  new: "Tracked, not yet decided",
  bid: "You are preparing a response",
  submitted: "Waiting for the award",
  won: "Awarded to you",
  lost: "Awarded to someone else",
  no_bid: "You decided not to bid",
};

/** Tenders in the pipeline by status: open stages first, then outcomes. Each row opens the pipeline. */
export function PipelineBars({ byStatus, orgId }: { byStatus: Summary["opportunities_by_status"]; orgId: string }) {
  // The stages a tender moves through always show; a result shows once there is one.
  const order = ["new", "bid", "submitted", ...["won", "lost", "no_bid"].filter((status) => (byStatus[status] ?? 0) > 0)];
  const max = Math.max(1, ...order.map((s) => byStatus[s] ?? 0));
  const colour: Record<string, string> = {
    new: "bg-info",
    bid: "bg-accent",
    submitted: "bg-soon",
    won: "bg-won",
    lost: "bg-lost",
    no_bid: "bg-faint",
  };
  return (
    <ul className="panel flex flex-col gap-0.5 p-3" aria-label="Tenders in the pipeline by status">
      {order.map((status, index) => {
        const count = byStatus[status] ?? 0;
        return (
          <li key={status}>
            <Tooltip label={`${STATUS_HINT[status]}: ${count}`} side="left">
              <Link
                to="/o/$orgId/opportunities"
                params={{ orgId }}
                className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-3 rounded-md px-1 py-1.5 text-sm transition-colors hover:bg-surface-2"
              >
                <span className="text-muted">{STATUS_LABEL[status]}</span>
                <span className="h-2.5 rounded-full bg-surface-2">
                  <motion.span
                    className={cn("block h-full rounded-full", colour[status])}
                    initial={{ width: 0 }}
                    animate={{ width: `${(count / max) * 100}%` }}
                    transition={{ duration: 0.56, delay: index * 0.05, ease: EASE }}
                  />
                </span>
                <span className="tabular text-right font-mono">{count}</span>
              </Link>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}

const KIND_WORD: Record<string, string> = { submission: "Submission deadline", reminder: "Reminder", clarification: "Clarification deadline", custom: "Milestone" };

/** How the waiting notices split into strong, possible and weak fits: one bar and its three numbers. */
export function FitBands({ buckets }: { buckets: Summary["fit_score_histogram"] }) {
  const count = (from: number, to: number) => buckets.filter((b) => b.lower >= from && b.lower < to).reduce((sum, b) => sum + b.notices, 0);
  const bands = [
    { label: "strong", notices: count(70, 101), colour: "bg-won" },
    { label: "possible", notices: count(40, 70), colour: "bg-soon" },
    { label: "weak", notices: count(0, 40), colour: "bg-lost" },
  ].filter((band) => band.notices > 0);
  if (!bands.length) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-[0.8125rem] text-muted">
      <span className="flex h-1.5 min-w-32 flex-1 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {bands.map((band) => (
          <span key={band.label} className={cn("rounded-full", band.colour)} style={{ flexGrow: band.notices }} />
        ))}
      </span>
      {bands.map((band) => (
        <span key={band.label} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", band.colour)} aria-hidden />
          {band.notices} {band.label}
        </span>
      ))}
    </div>
  );
}

/** The next few dated items, nearest first, each with its date torn off a calendar. */
export function NextDeadlines({ deadlines, now, orgId, count = 5 }: { deadlines: UpcomingDeadline[]; now: number; orgId: string; count?: number }) {
  const next = deadlines
    .filter((d) => new Date(d.due_at).getTime() >= now)
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
    .slice(0, count);
  return (
    <ul className="panel divide-y divide-hairline overflow-hidden">
      {next.map((d) => (
        <li key={d.id}>
          <Link
            to="/o/$orgId/opportunities/$oppId"
            params={{ orgId, oppId: d.opportunity_id }}
            className="group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2"
          >
            <CalendarLeaf at={d.due_at} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 leading-snug font-medium group-hover:text-accent">{shortTitle(d.opportunity_title)}</span>
              <span className="mt-0.5 block text-[0.8125rem] text-muted">
                {KIND_WORD[d.kind] ?? "Deadline"}, {countdown(d.due_at, now)} left
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
