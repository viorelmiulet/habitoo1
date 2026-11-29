import { describe, expect, it } from "vitest";
import { ACTION_GROUP_LABELS, ACTION_ORDER, buildHomeActions, groupHomeActions, ignoreRowsForKind, selectActions, type ActionKind, type HomeAction } from "./actions";

const action = (kind: ActionKind, at = "2026-11-14"): HomeAction => ({ id: kind, entityKey: kind, kind, title: kind, reason: "", to: "/app", button: "", at, agentId: null, source: null, propertyTitle: null, ageHours: 0 });
describe("current daily actions", () => {
  it("uses current priority without truncating the complete action list", () => {
    const result = selectActions([action("map"), action("required"), action("match"), action("viewing"), action("overdue"), action("new_lead")], [], new Date("2026-11-15T08:00:00Z"));
    expect(result.map(a => a.kind)).toEqual(["new_lead", "overdue", "viewing", "match", "required", "map"]);
  });
  it("keeps older actions first within each priority", () => {
    expect(selectActions([{ ...action("overdue", "2026-11-10"), id: "newer", entityKey: "newer" }, action("overdue", "2026-11-01")], [], new Date("2026-11-15"))[0]?.at).toBe("2026-11-01");
  });
  it("builds current links and deduplicates a lead's follow-up behind contact", () => {
    const now = new Date("2026-11-15T08:00:00Z");
    const rows = buildHomeActions({ now, scope: "agent", leads: [{ id: "lead", stage: "new", created_at: "2026-11-14T08:00:00Z", next_followup_at: "2026-11-14T12:00:00Z", last_interaction_at: null, assigned_to: "agent" }], activities: [{ id: "visit", title: "Vizionare apartament", kind: "viewing", starts_at: "2026-11-15T10:00:00Z", assigned_to: "agent" }], requests: [], events: [], properties: [], matches: [], checks: [], listings: [], contracts: [], proposals: [], map: [] });
    const result = selectActions(rows, [], now);
    expect(result.map(a => a.kind)).toEqual(["new_lead", "viewing"]);
    expect(result[0]).toMatchObject({ to: "/app/leads", search: { lead: "lead" } });
    expect(result[1]).toMatchObject({ to: "/app/activities", search: { q: "Vizionare apartament" } });
  });
});

describe("Top acțiuni grupat pe tip", () => {
  const item = (kind: ActionKind, n: number): HomeAction => ({ id: `${kind}:${n}`, entityKey: `${kind}:${n}`, kind, title: `${kind} ${n}`, reason: "", to: "/app", button: "Deschide", at: "2026-11-14", agentId: null, source: null, propertyTitle: null, ageHours: 0 });
  const list = [item("map", 2), item("new_lead", 1), item("map", 1), item("required", 1), item("map", 3), item("new_lead", 2)];

  it("grupează și numără acțiunile pe tip", () => {
    const groups = groupHomeActions(list);
    expect(groups.map(g => [g.label, g.actions.length])).toEqual([["Lead-uri necontactate", 2], ["Anunțuri cu date lipsă", 1], ["Anunțuri particulari noi", 3]]);
    expect(groups.reduce((sum, g) => sum + g.actions.length, 0)).toBe(list.length);
  });

  it("grupurile urmează prioritatea tipului, iar în grup se păstrează ordinea primită", () => {
    const groups = groupHomeActions(list);
    expect(groups.map(g => g.kind)).toEqual(["new_lead", "required", "map"]);
    expect(groups.at(-1)?.actions.map(a => a.id)).toEqual(["map:2", "map:1", "map:3"]);
    const every = groupHomeActions([...ACTION_ORDER].reverse().map(kind => item(kind, 1)));
    expect(every.map(g => g.kind)).toEqual([...ACTION_ORDER]);
  });

  it("fiecare tip are un nume, iar tipurile fără acțiuni nu apar", () => {
    for (const kind of ACTION_ORDER) expect(ACTION_GROUP_LABELS[kind].length).toBeGreaterThan(3);
    expect(groupHomeActions([])).toEqual([]);
  });

  it("„Ignoră toate” pregătește doar acțiunile grupului ales, pentru utilizatorul curent", () => {
    const rows = ignoreRowsForKind(list, "map", { userId: "user", organizationId: "org" });
    expect(rows).toEqual(["map:2", "map:1", "map:3"].map(action_key => ({ user_id: "user", organization_id: "org", action_key, ignored: true, snoozed_until: null })));
    expect(ignoreRowsForKind(list, "contract", { userId: "user", organizationId: "org" })).toEqual([]);
  });
});
