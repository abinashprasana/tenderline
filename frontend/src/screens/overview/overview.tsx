import { Link } from "@tanstack/react-router";
import { AlarmClock, ArrowRight, Bell, CheckCheck, Inbox, PencilLine, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState, type ReactNode } from "react";

import { useAudit, useDeadlines, useMembers, useOpportunities, useProposals, useSearches, useSummary } from "@/api/hooks";
import { useOrg } from "@/app/org";
import { useSession } from "@/auth/use-session";
import { AuditTimeline } from "@/components/audit-timeline";
import { Checklist } from "@/components/checklist";
import { Ago, DeadlineChip } from "@/components/deadline-chip";
import { FitRing } from "@/components/fit-ring";
import { AllDone, EmptyCalendar } from "@/components/illustrations";
import { Office, Scene } from "@/components/scene";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton, SkeletonRows } from "@/components/ui/states";
import { cn } from "@/lib/cn";
import { previousVisit } from "@/lib/first-run";
import { countdown, firstName, greeting, shortTitle } from "@/lib/format";
import { plural, RUN_STATUS } from "@/lib/labels";
import { useTheme } from "@/lib/theme";
import { useNow } from "@/lib/use-now";
import { groupByNotice } from "@/screens/approvals/groups";

import { FitBands, NextDeadlines, PipelineBars, Ticker } from "./charts";
import { nextAction, sinceLastVisit, type NextAction } from "./today";

const EASE = [0.22, 1, 0.36, 1] as const;
/** How many waiting notices Today lists before sending people to the full screen. */
const SHOWN = 5;

export function Overview() {
  const org = useOrg();
  const session = useSession();
  const now = useNow();
  const summary = useSummary(org.id);
  const deadlines = useDeadlines(org.id, 30);
  const pending = useProposals(org.id, { status: "pending" });
  const opportunities = useOpportunities(org.id);
  const searches = useSearches(org.id);
  const activity = useAudit(org.id, {}, 50);
  const members = useMembers(org.id);
  // Read once per visit: when this person was last here before this sitting.
  const [lastVisit] = useState(() => previousVisit(org.id));
  const s = summary.data;
  const entries = activity.data?.pages[0]?.items;
  const waiting = useMemo(() => groupByNotice(pending.data?.items ?? []), [pending.data]);

  if (summary.isLoadingError) return <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />;

  const action =
    s && deadlines.data && pending.data && opportunities.data && searches.data
      ? nextAction({
          now,
          deadlines: deadlines.data,
          pending: pending.data.items,
          opportunities: opportunities.data.items,
          watchlists: searches.data.items.length,
          assessing: s.matches_awaiting_assessment,
        })
      : null;
  const missing = [deadlines, pending, opportunities, searches].filter((query) => query.isLoadingError);
  const news = lastVisit && entries ? sinceLastVisit(entries, lastVisit) : null;
  const me = members.data?.find((member) => member.user_id === session?.userId);
  const won = s?.opportunities_by_status.won ?? 0;
  const decided = won + (s?.opportunities_by_status.lost ?? 0);

  return (
    <>
      <Desk
        greeting={`${greeting(now)}${session ? `, ${firstName(me?.name, session.login)}` : ""}`}
        action={action}
        problem={missing.length ? <ErrorState error={missing[0]!.error} onRetry={() => missing.forEach((query) => void query.refetch())} className="items-start px-0 py-2 text-left" /> : null}
      />

      <Checklist />

      {/* Four numbers in one strip. Each opens the screen it counts. */}
      <nav aria-label="At a glance" className="panel mt-3 grid grid-cols-2 overflow-hidden max-xl:[&>*:nth-child(even)]:border-l max-xl:[&>*:nth-child(n+3)]:border-t xl:grid-cols-4 xl:[&>*+*]:border-l">
        <Kpi label="To decide" value={s?.notices_awaiting_decision} to="/o/$orgId/approvals" hint={s ? `${s.decisions_today} decided today` : undefined} />
        <Kpi label="In your pipeline" value={s?.opportunities_open} to="/o/$orgId/opportunities" hint={!s ? undefined : decided ? `Won ${won} of ${plural(decided, "award")}` : "No awards yet"} />
        <Kpi label="Due in 7 days" value={s?.deadlines_next_7_days} to="/o/$orgId/deadlines" warn={Boolean(s?.deadlines_next_7_days)} hint={s ? `${s.deadlines_next_30_days} in the next 30 days` : undefined} />
        <Kpi
          label="New in 24 hours"
          value={s?.notices_ingested_24h}
          to="/o/$orgId/notices"
          hint={
            s?.last_ingestion ? (
              <>
                Checked <Ago at={s.last_ingestion.finished_at ?? s.last_ingestion.started_at} />
              </>
            ) : s ? (
              "From TED and eTenders"
            ) : undefined
          }
        />
      </nav>

      {/* Two columns that each keep their own height; on narrow screens one list, soonest needs first. */}
      <div className="mt-8 flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start lg:gap-x-10">
        <div className="flex flex-col gap-8 max-lg:contents">
        <Block title="Best fits waiting for you" to="/o/$orgId/approvals" link={waiting.length > SHOWN ? `See all ${waiting.length}` : "Open To decide"}>
          {pending.isPending ? (
            <SkeletonRows rows={4} />
          ) : pending.isLoadingError ? (
            <ErrorState error={pending.error} onRetry={() => void pending.refetch()} />
          ) : waiting.length ? (
            <>
              <ul className="panel divide-y divide-hairline overflow-hidden">
                {waiting.slice(0, SHOWN).map((group) => (
                  <li key={group.noticeId}>
                    <Link
                      to="/o/$orgId/approvals"
                      params={{ orgId: org.id }}
                      search={{ notice: group.noticeId }}
                      className="group flex items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2"
                    >
                      <FitRing score={group.fit} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 leading-snug font-medium group-hover:text-accent">{shortTitle(group.title)}</span>
                        <span className="mt-0.5 block text-[0.8125rem] text-muted">{plural(group.proposals.length, "suggested action")}</span>
                      </span>
                      <DeadlineChip at={group.deadline} />
                    </Link>
                  </li>
                ))}
              </ul>
              {s ? <FitBands buckets={s.fit_score_histogram} /> : null}
            </>
          ) : (
            <EmptyState illustration={<AllDone />} title={s?.decisions_last_7_days ? "Nothing left on your desk" : "Nothing on your desk yet"} className="panel py-8">
              {s?.matches_awaiting_assessment
                ? `${plural(s.matches_awaiting_assessment, "matched notice")} not assessed yet.`
                : "New suggestions land here when a notice matches one of your watchlists."}
            </EmptyState>
          )}
        </Block>

        <Block className="max-lg:order-1" title={lastVisit ? "Since you were last here" : "Latest activity"} to="/o/$orgId/audit" link="Full audit log">
          {news?.length ? (
            <p className="mb-3 text-sm text-muted">{news.map((item) => `${item.count} ${item.label}`).join(", ")}.</p>
          ) : null}
          {activity.isPending ? (
            <SkeletonRows rows={4} />
          ) : activity.isLoadingError ? (
            <ErrorState error={activity.error} onRetry={() => void activity.refetch()} />
          ) : entries?.length ? (
            <AuditTimeline entries={entries} members={members.data ?? []} limit={5} />
          ) : (
            <EmptyState title="No activity yet" className="panel py-6" />
          )}
        </Block>

        </div>
        <div className="flex flex-col gap-8 max-lg:contents">
        <Block title="Coming up" to="/o/$orgId/deadlines" link="All deadlines">
          {deadlines.isPending ? (
            <SkeletonRows rows={3} />
          ) : deadlines.isLoadingError ? (
            <ErrorState error={deadlines.error} onRetry={() => void deadlines.refetch()} />
          ) : deadlines.data.length ? (
            <NextDeadlines deadlines={deadlines.data} now={now} orgId={org.id} />
          ) : (
            <EmptyState illustration={<EmptyCalendar />} title="No deadlines in the next 30 days" className="panel py-8">
              Track a tender to see its submission date here.
            </EmptyState>
          )}
        </Block>

        <Block className="max-lg:order-1" title="Your pipeline" to="/o/$orgId/opportunities" link="Open pipeline">
          {s ? <PipelineBars byStatus={s.opportunities_by_status} orgId={org.id} /> : <Skeleton className="h-36" />}
        </Block>
        </div>
      </div>

      {s?.last_ingestion ? (
        <p className="mt-10 text-xs text-muted">
          Notices come from TED and eTenders. Last check: {(RUN_STATUS[s.last_ingestion.status] ?? s.last_ingestion.status).toLowerCase()},{" "}
          <Ago at={s.last_ingestion.finished_at ?? s.last_ingestion.started_at} />, {plural(s.last_ingestion.notices_new, "new notice")}.
        </p>
      ) : null}
    </>
  );
}

const ACTION_ICON: Record<NextAction["kind"], ReactNode> = {
  deadline: <AlarmClock className="size-4" />,
  strong: <Sparkles className="size-4" />,
  decide: <Inbox className="size-4" />,
  changed: <PencilLine className="size-4" />,
  assessing: <Sparkles className="size-4" />,
  watchlist: <Bell className="size-4" />,
  clear: <CheckCheck className="size-4" />,
};

/**
 * The top of the page: your desk, with the one thing most worth doing now on it (chosen by simple rules, see
 * today.ts). When nothing is waiting, the night shift's picture shows the desk cleared.
 */
function Desk({ greeting, action, problem }: { greeting: string; action: NextAction | null; problem: ReactNode }) {
  const org = useOrg();
  const now = useNow();
  const night = useTheme() === "dark";
  const urgent = action?.kind === "deadline";
  const clear = action?.kind === "clear";
  return (
    <section
      data-wren-target="next-action"
      data-perch-x="120"
      className="relative isolate overflow-hidden rounded-3xl border border-hairline bg-bg-deep"
      aria-labelledby="next-title"
    >
      <div className="absolute inset-x-0 top-0 -z-10 h-44 md:h-full" aria-hidden>
        {clear && night ? <Scene name="office-dawn" widths={[1100, 1800]} ratio={21 / 9} focus={0.68} priority /> : <Office still wren={false} />}
        <div className="absolute inset-0 hidden bg-gradient-to-r from-bg via-bg/85 via-38% to-transparent to-66% md:block" />
        <div className="absolute inset-0 bg-gradient-to-t from-bg-deep to-transparent to-60% md:hidden" />
      </div>
      <div className="flex min-h-[19rem] flex-col p-5 pt-40 sm:p-8 md:max-w-[min(34rem,49%)] md:pt-8">
        <p className="text-sm text-muted">{new Intl.DateTimeFormat("en-IE", { weekday: "long", day: "numeric", month: "long" }).format(now)}</p>
        <h1 className="mt-1 text-[clamp(1.6rem,2.6vw,2.15rem)] leading-tight font-semibold tracking-[-0.025em] text-balance">{greeting}</h1>
        <div className="mt-auto pt-7">
          {problem ?? (action ? (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: EASE }}>
              <p className={cn("flex items-center gap-2 text-sm font-medium", urgent ? "text-soon" : "text-accent")}>
                {ACTION_ICON[action.kind]} {clear ? "All clear" : "Do this next"}
              </p>
              <h2 id="next-title" className="mt-1.5 line-clamp-3 text-xl leading-snug font-semibold">
                {action.title}
              </h2>
              <p className="mt-1 text-[0.9375rem] leading-relaxed">
                {action.body}
                {action.due ? <span className="tabular ml-1 font-medium text-soon">{countdown(action.due, now)} left.</span> : null}
              </p>
              {action.to ? (
                <Button asChild size="lg" variant={clear ? "secondary" : "primary"} className="mt-5">
                  <Link to={action.to} params={{ orgId: org.id, oppId: action.oppId ?? "" }} search={action.search ?? {}}>
                    {action.cta} <ArrowRight className="size-4" />
                  </Link>
                </Button>
              ) : null}
            </motion.div>
          ) : (
            <div className="flex flex-col gap-3" role="status" aria-label="Loading">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-6 w-64" />
              <Skeleton className="h-4 w-80 max-w-full" />
              <Skeleton className="mt-3 h-11 w-44 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

type Screen = "/o/$orgId/approvals" | "/o/$orgId/opportunities" | "/o/$orgId/deadlines" | "/o/$orgId/notices" | "/o/$orgId/audit";

function Kpi({ label, value, to, warn, hint }: { label: string; value: number | undefined; to: Screen; warn?: boolean; hint?: ReactNode }) {
  const org = useOrg();
  return (
    <Link to={to} params={{ orgId: org.id }} className="group flex flex-col gap-1 border-hairline px-5 py-4 transition-colors hover:bg-surface-2 focus-visible:-outline-offset-2">
      <span className="text-sm text-muted group-hover:text-text">{label}</span>
      <span className={cn("text-[1.75rem] leading-none font-semibold tracking-[-0.02em]", warn && "text-soon")}>
        {value === undefined ? <Skeleton className="h-7 w-12" /> : <Ticker value={value} />}
      </span>
      <span className="text-xs text-muted">{hint ?? " "}</span>
    </Link>
  );
}

/** A titled part of the page with a link to the full screen. Space separates the parts, not boxes in boxes. */
function Block({ title, to, link, className, children }: { title: string; to: Screen; link: string; className?: string; children: ReactNode }) {
  const org = useOrg();
  return (
    <section className={className}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>
        <Link to={to} params={{ orgId: org.id }} className="shrink-0 py-1 text-sm text-accent underline-offset-4 hover:underline">
          {link}
        </Link>
      </header>
      {children}
    </section>
  );
}
