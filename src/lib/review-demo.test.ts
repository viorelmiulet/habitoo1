import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/portals/publish-schedule.server", () => ({ cancelActiveSchedules: async () => undefined }));
vi.mock("@/lib/portals/slots.server", () => ({ ensurePortalSlotAvailable: async () => ({ ok: true }) }));

import { COLLAB_BLOCK_ADMIN_NOTE, COLLAB_NOT_PARTICIPATING, COLLAB_OFFER_UNAVAILABLE, collaborationModeration, collaborationPartnerVisible, requireCollaborationRing, requireParticipation } from "@/lib/collaboration";
import { MOBILE_COLLAB_NOT_PARTICIPATING, MOBILE_COLLAB_REVIEW_DEMO, toMobileCollabOverview } from "@/lib/mobile-collaboration";
import { enqueuePublishJobsForOrg } from "@/lib/portals/publish-enqueue.server";
import {
  REVIEW_DEMO_MESSAGES, REVIEW_DEMO_PHOTOS_MISSING, REVIEW_DEMO_READ_FAILED, REVIEW_DEMO_RESET_NO_AGENT, REVIEW_DEMO_RESET_NOT_MARKED, REVIEW_DEMO_RESET_PARTNER,
  countsAsDemoAgency, isReviewDemoRefusal, reviewDemoHidesNote, reviewDemoRefusalFor, reviewDemoResetSummary, reviewDemoRingAllows, reviewDemoTicketSubject, reviewDemoVisibleNote,
} from "@/lib/review-demo";
import { resetReviewDemoCore, type ReviewDemoResetDeps } from "@/lib/review-demo-reset.server";
import { REVIEW_DEMO_SIGNATURES, reviewDemoSignaturePath } from "@/lib/review-demo-signatures";
import { assertReviewDemoAllows, assertReviewDemoAllowsUser, isReviewDemoOrg, reviewDemoRefusal } from "@/lib/review-demo.server";

// IP4 — regulile agenției demonstrative în aplicație. Numai dubluri și date inventate: nicio bază reală, niciun portal, niciun e-mail.
const DEMO = "aaaaaaaa-0000-4000-8000-0000000000d1";
const REAL = "aaaaaaaa-0000-4000-8000-0000000000e1";

/** O bază inventată: agenția DEMO este marcată, REAL nu. */
function world(options: { fail?: boolean; saved?: Record<string, unknown>[] } = {}) {
  const jobs: Record<string, unknown>[] = [];
  const reads: string[] = [];
  const db = {
    from: (table: string) => {
      reads.push(table);
      let id: string | null = null;
      const chain = {
        select: () => chain,
        eq: (column: string, value: string) => { if (column === "id" || column === "organization_id") id = value; return chain; },
        maybeSingle: async () => {
          if (options.fail) return { data: null, error: { message: "bază indisponibilă" } };
          if (table === "profiles") return { data: { organization_id: id === "agent-demo" ? DEMO : REAL }, error: null };
          return { data: { review_demo: id === DEMO }, error: null };
        },
        then: (resolve: (result: unknown) => unknown) => resolve({ data: options.saved ?? [] }),
      };
      return chain;
    },
    rpc: async (_name: string, args: { _jobs: Record<string, unknown>[] }) => { jobs.push(...args._jobs); return { data: args._jobs.map((job) => job["portal_key"]), error: null }; },
  };
  return { db, jobs, reads };
}

const enqueue = (organizationId: string, w: ReturnType<typeof world>, selections: { portalId: string; enabled: boolean; promoted?: boolean }[]) =>
  enqueuePublishJobsForOrg({
    organizationId, actorId: "actor", superadmin: false,
    data: { propertyId: "anunt-inventat", selections, syncExisting: true },
    loadAdmin: async () => w.db, activatedPortalIds: async () => new Set(["imopedia", "romimo"]), checkPromotedLimit: async () => null,
  });

describe("IP4 — marcajul citit pe server", () => {
  it("agenția marcată primește propoziția acțiunii, cea nemarcată nimic", async () => {
    const { db } = world();
    expect(await isReviewDemoOrg(DEMO, db)).toBe(true);
    expect(await isReviewDemoOrg(REAL, db)).toBe(false);
    expect(await isReviewDemoOrg(null, db)).toBe(false);
    for (const action of Object.keys(REVIEW_DEMO_MESSAGES) as (keyof typeof REVIEW_DEMO_MESSAGES)[]) {
      expect(await reviewDemoRefusal(DEMO, action, db)).toBe(REVIEW_DEMO_MESSAGES[action]);
      expect(await reviewDemoRefusal(REAL, action, db)).toBeNull();
      await expect(assertReviewDemoAllows(DEMO, action, db)).rejects.toThrow(REVIEW_DEMO_MESSAGES[action]);
      await expect(assertReviewDemoAllows(REAL, action, db)).resolves.toBeUndefined();
    }
    await expect(assertReviewDemoAllowsUser("agent-demo", "message", db)).rejects.toThrow(REVIEW_DEMO_MESSAGES.message);
    await expect(assertReviewDemoAllowsUser("agent-real", "message", db)).resolves.toBeUndefined();
  });

  it("o citire eșuată oprește acțiunea, pentru orice agenție", async () => {
    const { db } = world({ fail: true });
    await expect(isReviewDemoOrg(REAL, db)).rejects.toThrow(REVIEW_DEMO_READ_FAILED);
    await expect(assertReviewDemoAllows(DEMO, "publish", db)).rejects.toThrow(REVIEW_DEMO_READ_FAILED);
    await expect(assertReviewDemoAllowsUser("agent-demo", "message", db)).rejects.toThrow(REVIEW_DEMO_READ_FAILED);
  });

  it("propozițiile sunt recunoscute oriunde ar ajunge, iar alte texte nu", () => {
    for (const text of Object.values(REVIEW_DEMO_MESSAGES)) {
      expect(isReviewDemoRefusal(text)).toBe(true);
      expect(text.startsWith("Aceasta este o agenție demonstrativă.")).toBe(true);
    }
    expect(isReviewDemoRefusal("Contractul a fost anulat.")).toBe(false);
    expect(isReviewDemoRefusal(null)).toBe(false);
    expect(reviewDemoRefusalFor(true, "remote_sign")).toContain("Semnează pe loc");
    expect(reviewDemoRefusalFor(false, "remote_sign")).toBeNull();
  });
});

describe("IP4 — publicarea pe portaluri", () => {
  it("agenția marcată: nicio bifă, promovare sau retrimitere nu intră în coadă, pe niciun portal", async () => {
    const w = world({ saved: [{ portal_key: "romimo", enabled: true, promoted: false }] });
    const out = await enqueue(DEMO, w, [
      { portalId: "imopedia", enabled: true },
      { portalId: "romimo", enabled: true, promoted: true },
    ]);
    expect(out.results.map((row) => ({ portalId: row.portalId, queued: row.queued, message: row.message }))).toEqual([
      { portalId: "imopedia", queued: false, message: REVIEW_DEMO_MESSAGES.publish },
      { portalId: "romimo", queued: false, message: REVIEW_DEMO_MESSAGES.publish },
    ]);
    expect(w.jobs).toEqual([]);
  });

  it("agenția marcată: debifarea unui portal bifat dinainte intră în coadă, ca retragere", async () => {
    const w = world({ saved: [{ portal_key: "romimo", enabled: true, promoted: false }] });
    const out = await enqueue(DEMO, w, [{ portalId: "romimo", enabled: false }]);
    expect(out.results.map((row) => row.message)).not.toContain(REVIEW_DEMO_MESSAGES.publish);
    expect(w.jobs.map((job) => [job["portal_key"], job["enabled"]])).toEqual([["romimo", false]]);
  });

  it("agenția nemarcată: aceleași bife intră în coadă exact ca înainte", async () => {
    const w = world({ saved: [{ portal_key: "romimo", enabled: true, promoted: false }] });
    const out = await enqueue(REAL, w, [
      { portalId: "imopedia", enabled: true },
      { portalId: "romimo", enabled: true, promoted: true },
    ]);
    expect(out.results.every((row) => row.queued && row.message === null)).toBe(true);
    expect(w.jobs.map((job) => [job["portal_key"], job["enabled"]])).toEqual([["imopedia", true], ["romimo", true]]);
  });
});

describe("IP4 — Colaborarea", () => {
  const actor = { userId: "u", organizationId: REAL, collaborationEnabled: true, collaborationDefaultCommissionPercent: null };

  it("IP5: două agenții colaborează numai dacă sunt amândouă demonstrative sau niciuna", () => {
    expect(reviewDemoRingAllows(true, true)).toBe(true);
    expect(reviewDemoRingAllows(false, false)).toBe(true);
    expect(reviewDemoRingAllows(null, undefined)).toBe(true);
    expect(reviewDemoRingAllows(true, false)).toBe(false);
    expect(reviewDemoRingAllows(undefined, true)).toBe(false);
    // Agenția demonstrativă primește propoziția ei; cea obișnuită află doar că oferta nu este disponibilă.
    expect(() => requireCollaborationRing({ reviewDemo: true }, false)).toThrow(REVIEW_DEMO_MESSAGES.collaboration);
    expect(() => requireCollaborationRing({ reviewDemo: false }, true)).toThrow(COLLAB_OFFER_UNAVAILABLE);
    expect(() => requireCollaborationRing({}, true)).toThrow(COLLAB_OFFER_UNAVAILABLE);
    expect(() => requireCollaborationRing({ reviewDemo: true }, true)).not.toThrow();
    expect(() => requireCollaborationRing({ reviewDemo: false }, false)).not.toThrow();
  });

  it("IP5: fiecare agenție vede numai agențiile din cercul ei; setarea de participare contează doar între cele obișnuite", () => {
    const demo = { reviewDemo: true };
    const real = { reviewDemo: false };
    // Agențiile demonstrative au setarea oprită în baza de date și totuși se văd între ele.
    expect(collaborationPartnerVisible(demo, { review_demo: true, collaboration_enabled: false })).toBe(true);
    expect(collaborationPartnerVisible(demo, { review_demo: false, collaboration_enabled: true })).toBe(false);
    expect(collaborationPartnerVisible(real, { review_demo: true, collaboration_enabled: true })).toBe(false);
    expect(collaborationPartnerVisible(real, { review_demo: false, collaboration_enabled: true })).toBe(true);
    expect(collaborationPartnerVisible(real, { collaboration_enabled: null })).toBe(true);
    expect(collaborationPartnerVisible(real, { review_demo: false, collaboration_enabled: false })).toBe(false);
  });

  it("participarea: agenția demonstrativă nu mai este refuzată, iar cea obișnuită primește refuzul de dinainte", () => {
    expect(() => requireParticipation({ ...actor, organizationId: DEMO, collaborationEnabled: true, reviewDemo: true })).not.toThrow();
    expect(() => requireParticipation(actor)).not.toThrow();
    expect(() => requireParticipation({ ...actor, collaborationEnabled: false })).toThrow(COLLAB_NOT_PARTICIPATING);
  });

  it("IP5: agentul vede în meniu cine poate bloca; administratorul vede acțiunea, fără notă", () => {
    const agent = collaborationModeration({ mine: false, theirs: false, isAdmin: false, agencyName: "Agenția Model (demo)" });
    expect(agent).toMatchObject({ canBlock: false, canUnblock: false, blockNote: COLLAB_BLOCK_ADMIN_NOTE });
    expect(COLLAB_BLOCK_ADMIN_NOTE).toBe("Blochează agenția: doar administratorul");
    expect(collaborationModeration({ mine: false, theirs: false, isAdmin: true, agencyName: "Agenția Model (demo)" })).toMatchObject({ canBlock: true, blockNote: null });
    expect(collaborationModeration({ mine: true, theirs: false, isAdmin: true, agencyName: "Agenția Model (demo)" })).toMatchObject({ canUnblock: true, blockNote: null });
  });

  it("pe telefon, agenția marcată vede de ce nu are oferte, fără trimiterea la Setări", () => {
    const empty = { places: [], types: [], agencies: [] };
    expect(toMobileCollabOverview({ ...empty, participating: false, reviewDemo: true }).notice).toEqual(MOBILE_COLLAB_REVIEW_DEMO);
    expect(MOBILE_COLLAB_REVIEW_DEMO.text).not.toContain("Setări");
    expect(toMobileCollabOverview({ ...empty, participating: false }).notice).toEqual(MOBILE_COLLAB_NOT_PARTICIPATING);
    expect(toMobileCollabOverview({ ...empty, participating: true }).notice).toBeNull();
  });
});

describe("IP4 — „Refă datele demo” din SuperAdmin", () => {
  const deps = (over: Partial<ReviewDemoResetDeps> = {}) => {
    const calls: string[] = [];
    const base: ReviewDemoResetDeps = {
      isMarked: async (id) => id === DEMO,
      agent: async () => "agent-demo",
      reset: async (org, agent, actor) => { calls.push(`reset:${org}:${agent}:${actor}`); return { properties: 10, contacts: 8, requests: 5, leads: 12, viewings: 69, activities: 86, contracts: 2, signedContractId: "contract-semnat", cancelledDeletionUsers: [] }; },
      reopenAccount: async (user) => { calls.push(`reopen:${user}`); return null; },
      storeSignatures: async (org) => { calls.push(`signatures:${org}`); },
      finalize: async (contract) => { calls.push(`finalize:${contract}`); return true; },
    };
    return { calls, deps: { ...base, ...over } };
  };

  it("refuză agenția nemarcată înainte de orice scriere", async () => {
    const d = deps();
    await expect(resetReviewDemoCore(d.deps, { organizationId: REAL, actorId: "platforma" })).rejects.toThrow(REVIEW_DEMO_RESET_NOT_MARKED);
    expect(d.calls).toEqual([]);
  });

  it("fără cont de agent nu scrie nimic", async () => {
    const d = deps({ agent: async () => null });
    await expect(resetReviewDemoCore(d.deps, { organizationId: DEMO, actorId: "platforma" })).rejects.toThrow(REVIEW_DEMO_RESET_NO_AGENT);
    expect(d.calls).toEqual([]);
  });

  it("scrie datele pe agentul demo, apoi face documentul contractului semnat", async () => {
    const d = deps();
    const result = await resetReviewDemoCore(d.deps, { organizationId: DEMO, actorId: "platforma" });
    expect(d.calls).toEqual([`reset:${DEMO}:agent-demo:platforma`, `signatures:${DEMO}`, "finalize:contract-semnat"]);
    expect(result).toEqual({ properties: 10, contacts: 8, requests: 5, leads: 12, viewings: 69, activities: 86, contracts: 2, restoredAccounts: 0, warnings: [] });
    expect(reviewDemoResetSummary(result)).toBe("Datele demo au fost refăcute: 10 anunțuri pe agentul demo, 12 lead-uri, 8 contacte, 5 cereri, 69 de vizionări, 2 contracte.");
  });

  it("IP5: refuză agenția pereche înainte de orice scriere", async () => {
    const d = deps({ isPartner: async () => true });
    await expect(resetReviewDemoCore(d.deps, { organizationId: DEMO, actorId: "platforma" })).rejects.toThrow(REVIEW_DEMO_RESET_PARTNER);
    expect(d.calls).toEqual([]);
  });

  it("IP5: spune și ce s-a refăcut în Colaborare, iar fotografiile lipsă sunt spuse, nu ascunse", async () => {
    const collaboration = { partnerId: "agentia-pereche", offers: 4, proposals: 2, messages: 7, blocksRemoved: 1 };
    const asked: string[] = [];
    const ok = deps({
      reset: async () => ({ properties: 10, leads: 12, contacts: 8, requests: 5, viewings: 69, contracts: 2, signedContractId: null, cancelledDeletionUsers: [], collaboration }),
      isPartner: async () => false,
      offerPhotosPresent: async (partner) => { asked.push(partner); return true; },
    });
    const result = await resetReviewDemoCore(ok.deps, { organizationId: DEMO, actorId: "platforma" });
    expect(asked).toEqual(["agentia-pereche"]);
    expect(result.collaboration).toEqual({ offers: 4, proposals: 2, messages: 7, blocksRemoved: 1 });
    expect(result.warnings).toEqual([]);
    expect(reviewDemoResetSummary(result)).toBe("Datele demo au fost refăcute: 10 anunțuri pe agentul demo, 12 lead-uri, 8 contacte, 5 cereri, 69 de vizionări, 2 contracte. În Colaborare: 4 oferte ale agenției pereche, 2 propuneri cu 7 mesaje, blocarea dintre agenții ridicată.");

    const missing = deps({ reset: async () => ({ signedContractId: null, cancelledDeletionUsers: [], collaboration }), offerPhotosPresent: async () => false });
    expect((await resetReviewDemoCore(missing.deps, { organizationId: DEMO, actorId: "platforma" })).warnings).toEqual([REVIEW_DEMO_PHOTOS_MISSING]);
  });

  it("anulează cererea de ștergere: contul poate intra din nou, iar o problemă este spusă, nu ascunsă", async () => {
    const ok = deps({ reset: async () => ({ leads: 12, cancelledDeletionUsers: ["agent-demo"], signedContractId: null }) });
    const result = await resetReviewDemoCore(ok.deps, { organizationId: DEMO, actorId: "platforma" });
    expect(ok.calls).toEqual(["reopen:agent-demo"]);
    expect(result.restoredAccounts).toBe(1);
    expect(result.warnings).toEqual([]);
    expect(reviewDemoResetSummary(result)).toContain("Cererea de ștergere a contului a fost anulată.");

    const failing = deps({
      reset: async () => ({ cancelledDeletionUsers: ["agent-demo"], signedContractId: "contract-semnat" }),
      reopenAccount: async () => "refuzat",
      finalize: async () => false,
    });
    const partial = await resetReviewDemoCore(failing.deps, { organizationId: DEMO, actorId: "platforma" });
    expect(partial.warnings).toHaveLength(2);
    expect(partial.warnings[0]).toContain("intrarea în cont nu a putut fi repornită");
    expect(partial.warnings[1]).toContain("prima deschidere a contractului");
  });

  it("semnăturile de exemplu sunt două imagini PNG, puse în folderul agenției demonstrative", () => {
    expect(REVIEW_DEMO_SIGNATURES.map((s) => reviewDemoSignaturePath(DEMO, s.file))).toEqual([`${DEMO}/demo/semnatura-proprietar.png`, `${DEMO}/demo/semnatura-chirias.png`]);
    for (const signature of REVIEW_DEMO_SIGNATURES) expect(atob(signature.base64).slice(1, 4)).toBe("PNG");
  });
});

describe("IP5 — notele interne, tichetele și statisticile agențiilor demonstrative", () => {
  it("nota internă cu linkul anunțului de origine nu se vede într-un cont demonstrativ; restul notelor și celelalte agenții rămân neschimbate", () => {
    const withLink = "Preluat din https://portal-inventat.example/anunt/123\nProprietarul preferă seara.";
    expect(reviewDemoHidesNote(true, withLink)).toBe(true);
    expect(reviewDemoHidesNote(true, "vezi www.portal-inventat.example/anunt")).toBe(true);
    expect(reviewDemoVisibleNote(true, withLink)).toBe("");
    expect(reviewDemoVisibleNote(true, "Proprietarul preferă seara.")).toBe("Proprietarul preferă seara.");
    expect(reviewDemoVisibleNote(true, null)).toBe("");
    // O agenție obișnuită își vede nota întreagă.
    expect(reviewDemoHidesNote(false, withLink)).toBe(false);
    expect(reviewDemoVisibleNote(false, withLink)).toBe(withLink);
    expect(reviewDemoVisibleNote(undefined, withLink)).toBe(withLink);
  });

  it("raportarea dintr-un cont demonstrativ poartă marcajul „[demo]”; a unei agenții obișnuite rămâne cum era", () => {
    expect(reviewDemoTicketSubject(true, "Raportare în Colaborare: Alt motiv")).toBe("[demo] Raportare în Colaborare: Alt motiv");
    expect(reviewDemoTicketSubject(false, "Raportare în Colaborare: Alt motiv")).toBe("Raportare în Colaborare: Alt motiv");
    expect(reviewDemoTicketSubject(true, "x".repeat(200))).toHaveLength(160);
  });

  it("în statistici, agenția demonstrativă se numără ca una de probă", () => {
    expect(countsAsDemoAgency({ is_demo: false, review_demo: true })).toBe(true);
    expect(countsAsDemoAgency({ is_demo: true })).toBe(true);
    expect(countsAsDemoAgency({ is_demo: false, review_demo: false })).toBe(false);
    expect(countsAsDemoAgency({})).toBe(false);
  });
});
