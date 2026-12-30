// RB1 — „asistent oprit” și „starea nu a putut fi citită” sunt răspunsuri diferite pentru afișare;
// pentru drepturi, o citire eșuată rămâne „oprit”. Date inventate.
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted((): { org: Org; rows: Rows } => ({
  org: { data: { ai_enabled: true, status: "active" }, error: null },
  rows: { data: [], error: null },
}));
type Rows = { data: { feature_key: string; enabled: boolean }[] | null; error: unknown };
type Org = { data: Record<string, unknown> | null; error: unknown };
type Chain = { select: () => Chain; eq: () => Chain | Promise<Rows>; maybeSingle: () => Promise<Org> };
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string): Chain => {
      const chain: Chain = {
        select: () => chain,
        eq: () => (table === "organizations" ? chain : Promise.resolve(db.rows)),
        maybeSingle: () => Promise.resolve(db.org),
      };
      return chain;
    },
  },
}));

import { AiFeaturesReadError, loadAiFeatures, readAiFeatures } from "./features.server";

const ORG = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  db.org = { data: { ai_enabled: true, status: "active" }, error: null };
  db.rows = { data: [], error: null };
});

describe("citirea funcțiilor AI pentru afișare", () => {
  it("pornit implicit, oprit doar explicit", async () => {
    db.rows = { data: [{ feature_key: "ai_assistant", enabled: false }], error: null };
    const map = await readAiFeatures(ORG);
    expect(map.ai_assistant).toBe(false);
    expect(map.ai_media).toBe(true);
  });

  it.each([
    ["fără agenție", null, (): void => undefined],
    ["AI oprit pe agenție", ORG, (): void => { db.org = { data: { ai_enabled: false, status: "active" }, error: null }; }],
    ["agenție suspendată", ORG, (): void => { db.org = { data: { ai_enabled: true, status: "suspended" }, error: null }; }],
    ["agenție negăsită", ORG, (): void => { db.org = { data: null, error: null }; }],
  ])("%s înseamnă oprit, nu eroare", async (_name, org, arrange) => {
    arrange();
    expect((await readAiFeatures(org)).ai_assistant).toBe(false);
  });

  it.each([
    ["agenția", (): void => { db.org = { data: null, error: { message: "timeout" } }; }],
    ["comutatoarele", (): void => { db.rows = { data: null, error: { message: "timeout" } }; }],
  ])("o citire eșuată (%s) este eroare la afișare, dar rămâne „oprit” pentru drepturi", async (_name, arrange) => {
    arrange();
    await expect(readAiFeatures(ORG)).rejects.toBeInstanceOf(AiFeaturesReadError);
    expect((await loadAiFeatures(ORG)).ai_assistant).toBe(false);
  });

  it("operația pentru browser folosește citirea care deosebește eroarea", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/lib/ai/features/features.functions.ts", "utf8");
    const mine = source.slice(source.indexOf("export const listMyAiFeatures"), source.indexOf("export type OrganizationAiFeatures"));
    expect(mine).toContain("if (error) throw new AiFeaturesReadError();");
    expect(mine).toContain("return readAiFeatures(profile?.organization_id ?? null);");
  });
});
