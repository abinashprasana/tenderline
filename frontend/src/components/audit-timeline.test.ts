import { describe, expect, it } from "vitest";

import type { AuditEntry } from "@/api/hooks";

import { foldAssistantRuns } from "./audit-timeline";

let id = 0;
const entry = (action: string, subject: string | null, actor_type = "agent"): AuditEntry => ({
  id: ++id, occurred_at: "2026-12-01T10:00:00Z", actor_type, actor_id: "qualifier-v1", action, entity_type: "match", entity_id: "x", before: null, after: null, trace_id: null, subject,
});

describe("folding the assistant's entries", () => {
  it("turns one reading and its suggestions into one row and counts them", () => {
    const rows = foldAssistantRuns([entry("match.qualified", "Roof"), entry("proposal.created", "Roof"), entry("proposal.created", "Roof")]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ suggestions: 2, entry: { action: "match.qualified" } });
  });

  it("keeps different notices, people's decisions and nameless entries apart", () => {
    const rows = foldAssistantRuns([
      entry("proposal.created", "Roof"),
      entry("proposal.created", "Cloud"),
      entry("proposal.approved", "Cloud", "human"),
      entry("proposal.created", null),
      entry("proposal.created", null),
      entry("match.qualified", "Cloud"),
      entry("match.qualified", "Cloud"),
    ]);
    expect(rows).toHaveLength(7);
  });
});
