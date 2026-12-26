import { Link } from "@tanstack/react-router";
import { Check, X } from "lucide-react";

import { useEffect } from "react";

import { useAudit, useDeadlines, useMembers, useOrgDetails, useSearches, useSummary } from "@/api/hooks";
import { useCan, useOrg } from "@/app/org";
import { cn } from "@/lib/cn";
import { useDismissed } from "@/lib/first-run";

import { Button } from "./ui/button";
import { Skeleton } from "./ui/states";

interface Step {
  title: string;
  why: string;
  done: boolean;
  to: "/o/$orgId/settings" | "/o/$orgId/searches" | "/o/$orgId/approvals" | "/o/$orgId/opportunities" | "/o/$orgId/deadlines";
}

/**
 * "Getting started" on the Today screen. Every tick comes from real data (a watchlist exists, a decision
 * was made), so it cannot drift from what the person has actually done. Hidden once dismissed or complete.
 */
export function Checklist() {
  const org = useOrg();
  const isOwner = useCan("admin");
  const [dismissed, setDismissed] = useDismissed(`checklist.${org.id}`);
  const details = useOrgDetails(org.id);
  const searches = useSearches(org.id);
  const summary = useSummary(org.id);
  const decisions = useAudit(org.id, { actor_type: "human", action_prefix: "proposal." }, 1);
  const deadlines = useDeadlines(org.id, 365);
  const members = useMembers(org.id);

  const loaded = details.data && searches.data && summary.data && decisions.data && deadlines.data && members.data;
  if (dismissed) return null;
  // Holds its place while loading, so the page below does not jump when it arrives.
  if (!loaded) return <Skeleton className="mt-3 h-[8.25rem] rounded-[var(--radius-panel)]" />;

  const tracked = Object.values(summary.data.opportunities_by_status).reduce((sum, n) => sum + n, 0) > 0;
  const steps: Step[] = [
    {
      title: "Describe your company",
      why: "The assistant reads this to judge whether a tender fits.",
      done: Boolean((details.data.profile as { description?: string }).description),
      to: "/o/$orgId/settings",
    },
    { title: "Create a watchlist", why: "Tells Tenderline which notices to bring to you.", done: searches.data.items.length > 0, to: "/o/$orgId/searches" },
    {
      title: "Decide your first suggestion",
      why: "Approve, edit or reject what the assistant proposes.",
      done: (decisions.data.pages[0]?.items.length ?? 0) > 0,
      to: "/o/$orgId/approvals",
    },
    { title: "Track a tender in your pipeline", why: "Approve a “Track in the pipeline” suggestion, or track any notice yourself.", done: tracked, to: "/o/$orgId/opportunities" },
    {
      title: "Add a reminder",
      why: "So a submission deadline never arrives unannounced.",
      done: deadlines.data.some((d) => d.kind === "reminder"),
      to: "/o/$orgId/opportunities",
    },
    ...(isOwner
      ? [{ title: "Invite a teammate", why: "Reviewers can decide suggestions with you.", done: members.data.length > 1, to: "/o/$orgId/settings" } as Step]
      : []),
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return <Finished onSeen={() => setDismissed(true)} />;
  const next = steps.find((s) => !s.done);

  return (
    <section className="panel mt-3 px-5 py-4" aria-labelledby="checklist-title">
      <header className="flex items-center gap-4">
        <h2 id="checklist-title" className="font-semibold">
          Getting started
        </h2>
        <span className="flex max-w-40 flex-1 gap-1" aria-hidden>
          {steps.map((step) => (
            <span key={step.title} className={cn("h-1.5 flex-1 rounded-full", step.done ? "bg-accent" : "bg-surface-3")} />
          ))}
        </span>
        <p className="text-sm text-muted">
          {doneCount} of {steps.length} done
        </p>
        <Button variant="ghost" size="icon" aria-label="Hide getting started" className="-mr-2 ml-auto" onClick={() => setDismissed(true)}>
          <X className="size-4" />
        </Button>
      </header>
      <ol className="mt-2 grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map((step) => (
          <li key={step.title} className={cn(step.done && "max-sm:hidden")}>
            <Link to={step.to} params={{ orgId: org.id }} title={step.why} className="group -mx-2 flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors hover:bg-surface-2">
              <span
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border",
                  step.done ? "border-won bg-won-soft text-won" : step === next ? "border-accent text-transparent" : "border-hairline-strong text-transparent",
                )}
              >
                <Check className="size-3" aria-hidden />
              </span>
              <span className={cn("min-w-0 flex-1", step.done ? "text-muted" : step === next ? "font-medium text-accent" : "text-text")}>
                {step.title}
                <span className="sr-only">{step.done ? " (done)" : " (to do)"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Every step is done: remember it, so the list does not hold a place for itself next time. */
function Finished({ onSeen }: { onSeen: () => void }) {
  useEffect(onSeen, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
