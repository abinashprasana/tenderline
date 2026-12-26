import type { Proposal } from "@/api/hooks";

/** Everything the assistant suggested for one notice: people decide notices, not single actions. */
export interface NoticeGroup {
  noticeId: string;
  title: string;
  deadline: string | null | undefined;
  fit: number | null;
  /** The notice has been corrected by the buyer at least once. */
  changed: boolean;
  proposals: Proposal[];
}

/** Best fit first, then the nearest deadline. */
export function groupByNotice(proposals: Proposal[]): NoticeGroup[] {
  const groups = new Map<string, NoticeGroup>();
  for (const proposal of proposals) {
    const group = groups.get(proposal.notice_id) ?? {
      noticeId: proposal.notice_id,
      title: proposal.notice_title,
      deadline: proposal.notice_deadline_at,
      fit: proposal.fit_score,
      changed: proposal.notice_version > 1,
      proposals: [],
    };
    group.proposals.push(proposal);
    group.fit = Math.max(group.fit ?? -1, proposal.fit_score ?? -1);
    groups.set(proposal.notice_id, group);
  }
  const deadlineOf = (g: NoticeGroup) => (g.deadline ? new Date(g.deadline).getTime() : Infinity);
  return [...groups.values()].sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1) || deadlineOf(a) - deadlineOf(b));
}
