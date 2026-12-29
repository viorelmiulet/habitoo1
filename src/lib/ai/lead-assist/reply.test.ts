// HA3 — răspunsul la lead-uri: două apeluri, date publice, verificare care corectează, a doua încercare, reluare.
// Numai date inventate și un model simulat; niciun apel real.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { AiProviderError } from "@/lib/ai/providers/types";
import { LEAD_AI_INLINE_RETRY, LEAD_AI_RETRY_MINUTES, processLeadAiBatch, processLeadInsight, rescheduleLeadInsight, type LeadAiDeps } from "./process.server";
import { LEAD_EXTRACT_SYSTEM, LEAD_REPLY_SYSTEM, fallbackLeadReply, repairLeadReply, type LeadReplyInput, type LeadReplyProperty } from "./reply";
import { loadLeadAlternatives } from "./reply.server";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

/** Bază în memorie, cu filtrele folosite de procesor. */
function fakeDb(tables: Tables) {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let range: [number, number] | null = null;
    let limit: number | null = null;
    const run = () => {
      const hit = (tables[table] ??= []).filter((r) => filters.every((f) => f(r)));
      if (patch) hit.forEach((r) => Object.assign(r, patch));
      const cut = range ? hit.slice(range[0], range[1] + 1) : hit;
      return limit ? cut.slice(0, limit) : cut;
    };
    const q: Record<string, unknown> = {
      select: () => q,
      update: (p: Row) => { patch = p; return q; },
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
      neq: (k: string, v: unknown) => { filters.push((r) => r[k] !== v); return q; },
      is: (k: string, v: unknown) => { filters.push((r) => (r[k] ?? null) === v); return q; },
      gte: (k: string, v: number) => { filters.push((r) => Number(r[k]) >= v); return q; },
      lte: (k: string, v: number) => { filters.push((r) => Number(r[k]) <= v); return q; },
      order: () => q,
      limit: (n: number) => { limit = n; return q; },
      range: (a: number, b: number) => { range = [a, b]; return q; },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(res),
    };
    return q;
  };
  return { from, rpc: vi.fn(async () => ({ data: (tables["lead_ai_insights"] ?? []).filter((r) => r["status"] === "pending"), error: null })) };
}

const LINK = "https://www.habitoo.ro/oferta/apartament-2-camere-militari-hb-9001";
const published = { status: "active", publish_status: "published", deleted_at: null, archived_at: null, cloned_from_property_id: null, currency: "EUR", transaction_kind: "sale" };
const PROPERTY: Row = {
  ...published, id: "p1", organization_id: "org1", reference: "HB-9001", title: "Apartament 2 camere Militari", property_type: "apartment",
  price: 85000, negotiable: true, vat_included: false, commission: "2%", rooms: 2, bathrooms: 1, surface: 58, usable_surface: 52, floor: 3, building_floors: 8, build_year: 2019,
  furnishing: "Complet", heating: "Centrală proprie", utilities: ["Gaz", "Curent"], features: ["Aer condiționat"], parking: "Loc de parcare subteran", balcony: true, pet_friendly: false,
  city: "București", district: "Militari", street: "Strada Inventată", street_number: "17B", address: "Strada Inventată 17B, bl. Z9, ap. 44", location_precise: false,
  description: "Apartament luminos, aproape de metrou. Bloc din 2019.", public_slug: "apartament-2-camere-militari-hb-9001",
  // Date interne: nu au voie să ajungă la model.
  internal_notes: "Proprietarul acceptă 79.500, nu spune clientului", owner_contact_id: "owner-contact-1", collab_commission_percent: 45, collab_terms: "comision împărțit cu partenerii",
  owner_name: "Gheorghe Născocit", owner_phone: "0700111222", key_in_agency: true,
  organizations: { public_hidden_by_admin: false, default_commission_sale: "3%", default_commission_rent: null },
};

type Options = { property?: Row | null; messages?: Row[]; replies?: (string | Error)[]; extraction?: string; others?: Row[] };
function setup(opts: Options = {}) {
  const messages = opts.messages ?? [{ id: "m1", direction: "in", body: "Buna ziua, cat e pretul si se accepta animale?", sent_at: "2026-12-01T10:00:00Z" }];
  const property = opts.property === undefined ? PROPERTY : opts.property;
  const tables: Tables = {
    leads: [{ id: "lead1", organization_id: "org1", name: "Client Inventat", assigned_to: "agent1", request_id: null, property_id: property ? "p1" : null, deleted_at: null, notes: null }],
    properties: [...(property ? [property] : []), ...(opts.others ?? [])],
    developments: [],
    portal_messages: messages.map((m) => ({ organization_id: "org1", lead_id: "lead1", property_id: property ? "p1" : null, ...m })),
    lead_ai_insights: [{ id: "i1", organization_id: "org1", lead_id: "lead1", message_id: messages[messages.length - 1]!["id"], status: "pending", attempts: 1 }],
    requests: [],
  };
  const replies = [...(opts.replies ?? ["Bună ziua, apartamentul costă 85.000 €. Verificăm dacă se acceptă animale de companie și revenim. Când v-ar conveni o vizionare?"])];
  const requests: { system: string; messages: { role: string; content: string }[]; thinkingLevel?: string }[] = [];
  const extractCalls: unknown[] = [];
  const reply = vi.fn(async (req: (typeof requests)[number]) => {
    requests.push(req);
    const next = replies.length > 1 ? replies.shift()! : replies[0]!;
    if (next instanceof Error) throw next;
    return { text: next, toolCalls: [], inputTokens: 900, outputTokens: 80 };
  });
  const extract = vi.fn(async (req: { system: string }) => {
    extractCalls.push(req);
    return { text: opts.extraction ?? JSON.stringify({ request: {}, intent: "question", language: "ro" }), toolCalls: [], inputTokens: 200, outputTokens: 40 };
  });
  const settle = vi.fn();
  const db = fakeDb(tables);
  const deps: LeadAiDeps = {
    db,
    provider: { id: "gemini", model: "standard-inventat", supportsTools: false, generate: reply as never },
    extractProvider: { id: "gemini", model: "rapid-inventat", supportsTools: false, generate: extract as never },
    isFeatureEnabled: async () => true,
    withCredits: async (_actor, run, isSuccess) => {
      try { const r = await run(); settle(isSuccess(r)); return r; } catch (e) { settle(false); throw e; }
    },
  };
  const row = { id: "i1", organization_id: "org1", lead_id: "lead1", message_id: String(messages[messages.length - 1]!["id"]), attempts: 1 };
  const insight = () => tables["lead_ai_insights"]![0]!;
  return { tables, deps, row, reply, extract, requests, extractCalls, settle, insight };
}

const sent = (requests: { messages: { content: string }[] }[]) => requests.map((r) => r.messages.map((m) => m.content).join("\n")).join("\n");

describe("două apeluri separate", () => {
  it("extragerea merge la modelul rapid, răspunsul la cel standard, cu un singur credit", async () => {
    const t = setup();
    expect(await processLeadInsight(t.deps, t.row)).toBe("done");
    expect(t.extract).toHaveBeenCalledTimes(1);
    expect(t.reply).toHaveBeenCalledTimes(1);
    expect((t.extractCalls[0] as { system: string }).system).toBe(LEAD_EXTRACT_SYSTEM);
    expect(t.requests[0]!.system).toBe(LEAD_REPLY_SYSTEM);
    // Extragerea nu vede anunțul, deci nu poate deduce cererea din el.
    expect(JSON.stringify(t.extractCalls[0])).not.toContain("85.000");
    expect(t.settle).toHaveBeenCalledExactlyOnceWith(true);
    expect(t.insight()).toMatchObject({ status: "done", draft_meta: { source: "corrected", attempts: 1, fixes: ["link_added"], model: "standard-inventat" } });
  });
});

describe("ce primește modelul despre anunț", () => {
  it("primește datele publice ale anunțului", async () => {
    const t = setup();
    await processLeadInsight(t.deps, t.row);
    const text = sent(t.requests);
    for (const value of ["85.000 €", "pret_negociabil", "\"comision_pentru_client\":\"2%\"", "52 mp", "\"bai\":1", "\"etaje_cladire\":8", "2019", "Complet", "Centrală proprie", "Gaz", "Aer condiționat", "Loc de parcare subteran", "\"balcon\":\"da\"", "Militari", "aproape de metrou", "\"stare_oferta\":\"activă\""]) {
      expect(text).toContain(value);
    }
    // Animalele nu sunt marcate ca acceptate, deci câmpul lipsește și modelul are de verificat, nu de afirmat.
    expect(text).not.toContain("animale_de_companie");
  });

  it("datele interne nu ajung la model: proprietar, note, comision de colaborare, adresa exactă la locație aproximativă", async () => {
    const t = setup();
    await processLeadInsight(t.deps, t.row);
    const text = sent(t.requests) + JSON.stringify(t.extractCalls);
    for (const secret of ["79.500", "nu spune clientului", "Gheorghe Născocit", "0700111222", "owner-contact-1", "comision împărțit", "\"45\"", ":45", "Strada Inventată", "17B", "Z9", "ap. 44", "key_in_agency", "internal_notes"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("strada apare numai la locație exactă, iar numărul niciodată; comisionul agenției când anunțul nu are unul", async () => {
    const t = setup({ property: { ...PROPERTY, location_precise: true, commission: null } });
    await processLeadInsight(t.deps, t.row);
    const text = sent(t.requests);
    expect(text).toContain("\"strada\":\"Strada Inventată\"");
    expect(text).not.toContain("17B");
    expect(text).toContain("\"comision_pentru_client\":\"3%\"");
  });
});

const property: LeadReplyProperty = {
  title: "Apartament 2 camere Militari", transaction_kind: "sale", property_type: "apartment", price: 85000, currency: "EUR", rooms: 2, surface: 58, usable_surface: 52, floor: 3,
  city: "București", district: "Militari", balcony: true, parking: null, description: "Bloc din 2019.", status: "active", public_link: LINK,
};
const input = (over: Partial<LeadReplyInput> = {}): LeadReplyInput => ({ message: "Cât costă și la ce etaj este?", property, history: [], alternatives: [], ...over });

describe("verificarea corectează în loc să arunce", () => {
  it("linkul lipsă este adăugat, o singură dată", () => {
    const check = repairLeadReply("Bună ziua, apartamentul costă 85.000 € și este la etajul 3. Când v-ar conveni o vizionare?", input());
    expect(check.problems).toEqual([]);
    expect(check.fixes).toEqual(["link_added"]);
    expect(check.text).toBe(`Bună ziua, apartamentul costă 85.000 € și este la etajul 3. Când v-ar conveni o vizionare?\n${LINK}`);
  });

  it("marcajul devine linkul real; al doilea marcaj și orice altă adresă dispar", () => {
    const check = repairLeadReply("Bună ziua, vă mulțumim pentru interesul față de oferta {LINK}. Detalii și pe www.alt-site.ro/anunt. Apartamentul este la etajul 3, vezi {LINK}.", input());
    expect(check.text!.split(LINK).length - 1).toBe(1);
    expect(check.text).not.toContain("alt-site");
    expect(check.text).not.toContain("{LINK}");
    expect(check.fixes).toEqual(expect.arrayContaining(["url_removed", "link_deduplicated"]));
  });

  it("propoziția cu o cifră inventată este scoasă, restul rămâne", () => {
    const check = repairLeadReply("Bună ziua, apartamentul din oferta {LINK} costă 85.000 €. Întreținerea este de 350 de lei pe lună. Este la etajul 3. Când v-ar conveni o vizionare?", input());
    expect(check.problems).toEqual([]);
    expect(check.removed.map((r) => r.code)).toEqual(["number"]);
    expect(check.text).toBe(`Bună ziua, apartamentul din oferta ${LINK} costă 85.000 €. Este la etajul 3. Când v-ar conveni o vizionare?`);
  });

  it("o zi, o oră, o adresă sau un termen de mutare care nu apar în date sunt scoase; cele din conversație rămân", () => {
    const base = "Bună ziua, apartamentul din oferta {LINK} este la etajul 3.";
    for (const [sentence, code] of [["Vă așteptăm mâine la vizionare.", "date"], ["Ne vedem la ora 17.", "date"], ["Se află pe Strada Florilor.", "address"], ["Este liber imediat.", "move_in"], ["Mai multe găsiți în Habitoo.", "brand"]] as const) {
      const check = repairLeadReply(`${base} ${sentence} Când v-ar conveni o vizionare?`, input());
      expect(check.removed.map((r) => r.code)).toEqual([code]);
      expect(check.text).not.toContain(sentence);
    }
    const asked = repairLeadReply(`${base} Sâmbătă putem face vizionarea.`, input({ message: "Se poate sâmbătă?" }));
    expect(asked.removed).toEqual([]);
    // „pe o stradă liniștită” și „12 luni” nu sunt adresă, respectiv zi.
    const plain = repairLeadReply(`${base} Blocul este pe o stradă liniștită. Când v-ar conveni o vizionare?`, input());
    expect(plain.removed).toEqual([]);
  });

  it("nu mai cere semnul întrebării la final și nu respinge „oferta este activă”", () => {
    const check = repairLeadReply("Bună ziua, oferta {LINK} este activă. Apartamentul este la etajul 3.", input());
    expect(check.problems).toEqual([]);
    expect(check.removed).toEqual([]);
  });

  it("la o ofertă vândută, propoziția care o dă drept disponibilă este scoasă", () => {
    const sold = input({ property: { ...property, status: "sold" } });
    const check = repairLeadReply("Bună ziua, apartamentul este încă disponibil. Între timp, apartamentul a fost vândut. Ce căutați exact, ca să vă trimitem oferte asemănătoare?", sold);
    expect(check.removed.map((r) => r.code)).toEqual(["still_offered"]);
    expect(check.text).not.toContain(LINK);
    expect(check.text).toContain("a fost vândut");
  });
});

describe("a doua încercare și textul general", () => {
  const bad = "Bună ziua, întreținerea este de 350 de lei. Vă așteptăm mâine la ora 17.";
  it("o ciornă nepotrivită trimite modelului motivul și se folosește a doua încercare", async () => {
    const t = setup({ replies: [bad, "Bună ziua, apartamentul din oferta {LINK} costă 85.000 €. Verificăm dacă se acceptă animale de companie și revenim."] });
    expect(await processLeadInsight(t.deps, t.row)).toBe("done");
    expect(t.reply).toHaveBeenCalledTimes(2);
    const retry = t.requests[1]!.messages;
    expect(retry.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(retry[1]!.content).toBe(bad);
    expect(retry[2]!.content).toContain("conține o cifră care nu apare în datele anunțului");
    expect(retry[2]!.content).toContain("conține o zi, o dată sau o oră");
    expect(t.insight()["draft"]).toBe(`Bună ziua, apartamentul din oferta ${LINK} costă 85.000 €. Verificăm dacă se acceptă animale de companie și revenim.`);
    expect(t.insight()["draft_meta"]).toMatchObject({ source: "retry", attempts: 2 });
  });

  it("textul general apare numai când nici a doua încercare nu este bună, iar motivul se înregistrează", async () => {
    const t = setup({ replies: [bad, bad] });
    expect(await processLeadInsight(t.deps, t.row)).toBe("done");
    expect(t.reply).toHaveBeenCalledTimes(2);
    expect(t.insight()["draft"]).toBe(`Bună ziua, ne-ați contactat pentru această ofertă ${LINK}. Cu ce informații vă putem ajuta?`);
    expect(t.insight()["draft_meta"]).toMatchObject({ source: "fallback", attempts: 2, reason: "empty,number,date" });
    expect(t.settle).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("o ciornă bună din prima nu mai cheamă modelul a doua oară", async () => {
    const t = setup();
    await processLeadInsight(t.deps, t.row);
    expect(t.reply).toHaveBeenCalledTimes(1);
    expect(t.insight()["draft"]).not.toContain("Cu ce informații vă putem ajuta");
  });
});

describe("reluarea după un eșec temporar", () => {
  const busy = () => new AiProviderError("supraîncărcat", 503, true);
  it("cererea agentului se reia de cel mult trei ori, cu pauze crescătoare, apoi reușește", async () => {
    const t = setup({ replies: [busy(), busy(), busy(), "Bună ziua, apartamentul din oferta {LINK} costă 85.000 €. Când v-ar conveni o vizionare?"] });
    const pauses: number[] = [];
    expect(await processLeadInsight(t.deps, t.row, { retry: { ...LEAD_AI_INLINE_RETRY, sleep: async (ms) => { pauses.push(ms); } } })).toBe("done");
    expect(t.reply).toHaveBeenCalledTimes(4);
    expect(pauses).toEqual([1500, 3000, 6000]);
    expect(t.extract).toHaveBeenCalledTimes(1);
    expect(t.insight()).toMatchObject({ status: "done" });
  });

  it("după a treia reluare nereușită, cererea agentului se oprește și creditul se întoarce", async () => {
    const t = setup({ replies: [busy()] });
    await expect(processLeadInsight(t.deps, t.row, { retry: { ...LEAD_AI_INLINE_RETRY, sleep: async () => undefined } })).rejects.toThrow("supraîncărcat");
    expect(t.reply).toHaveBeenCalledTimes(4);
    expect(t.settle).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("în coadă: reluare după 1, 5 și 15 minute, apoi „failed” cu motiv", async () => {
    const t = setup({ replies: [busy()] });
    const now = Date.parse("2026-12-01T10:00:00Z");
    for (const [attempt, minutes] of LEAD_AI_RETRY_MINUTES.entries()) {
      expect(await rescheduleLeadInsight(t.deps.db, { ...t.row, attempts: attempt + 1 }, busy(), now)).toBe("retry");
      expect(t.insight()).toMatchObject({ status: "pending", skip_reason: "provider_retry", locked_until: new Date(now + minutes * 60_000).toISOString() });
    }
    expect(await rescheduleLeadInsight(t.deps.db, { ...t.row, attempts: 4 }, busy(), now)).toBe("failed");
    expect(t.insight()).toMatchObject({ status: "failed", skip_reason: "provider_unavailable", locked_until: null });
  });

  it("un refuz definitiv al furnizorului nu se reia", async () => {
    const t = setup();
    expect(await rescheduleLeadInsight(t.deps.db, t.row, new AiProviderError("cerere refuzată", 400, false))).toBe("failed");
    expect(t.insight()).toMatchObject({ status: "failed", skip_reason: "provider_rejected" });
  });

  it("lotul din coadă amână rândul eșuat și nu scrie nicio ciornă", async () => {
    const t = setup({ replies: [busy()] });
    const counts = await processLeadAiBatch(t.deps);
    expect(counts).toEqual({ done: 0, skipped: 0, failed: 1 });
    expect(t.insight()).toMatchObject({ status: "pending", skip_reason: "provider_retry" });
    expect(t.insight()["draft"]).toBeUndefined();
  });
});

describe("coada din baza de date", () => {
  let pg: PGlite;
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  beforeEach(async () => {
    pg = new PGlite();
    await pg.exec(`create table lead_ai_insights(id uuid primary key, organization_id uuid, lead_id uuid, message_id uuid, status text not null default 'pending', attempts int not null default 0,
      locked_until timestamptz, skip_reason text, intent text, extracted jsonb, proposed_changes jsonb, request_id uuid, request_created boolean default false, changes_applied_at timestamptz,
      draft text, draft_language text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), source_text text, source_kind text, score int, score_reason text);`);
    await pg.exec(readFileSync("drizzle/migrations/0453_ha3_lead_reply_retry.sql", "utf8"));
  });
  afterEach(async () => { await pg.close(); });
  const claimed = async () => (await pg.query<{ id: string }>("select id from lead_ai_claim(10)")).rows.map((r) => r.id);

  it("un rând amânat așteaptă termenul; după a patra încercare rămâne eșuat, cu motiv", async () => {
    await pg.query("insert into lead_ai_insights(id,status,attempts,locked_until,skip_reason) values($1,'pending',1,now() + interval '4 minutes','provider_retry'),($2,'pending',0,null,null)", [id(1), id(2)]);
    expect(await claimed()).toEqual([id(2)]);
    await pg.query("update lead_ai_insights set locked_until = now() - interval '1 second' where id = $1", [id(1)]);
    expect(await claimed()).toEqual([id(1)]);
    await pg.query("update lead_ai_insights set status = 'pending', attempts = 3, locked_until = now() - interval '1 second' where id = $1", [id(1)]);
    expect(await claimed()).toEqual([id(1)]);
    await pg.query("update lead_ai_insights set status = 'pending', skip_reason = 'provider_retry', locked_until = now() - interval '1 second' where id = $1", [id(1)]);
    expect(await claimed()).toEqual([]);
    const row = (await pg.query<{ status: string; skip_reason: string; attempts: number }>("select status, skip_reason, attempts from lead_ai_insights where id = $1", [id(1)])).rows[0];
    expect(row).toEqual({ status: "failed", skip_reason: "provider_unavailable", attempts: 4 });
  });
});

describe("anunț vândut", () => {
  const alt = (n: number, over: Row = {}): Row => ({ ...published, id: `a${n}`, organization_id: "org1", title: `Apartament ${n}`, property_type: "apartment", rooms: 2, price: 80000 + n * 1000, surface: 50 + n, usable_surface: 50 + n,
    city: "București", district: "Militari", public_slug: `apartament-militari-hb-91${n}`, ...over });
  const others = [
    alt(1), alt(2), alt(3), alt(4),
    alt(5, { organization_id: "org2", public_slug: "alta-agentie-hb-777" }),
    alt(6, { publish_status: "unpublished", public_slug: "nepublicat-hb-778" }),
    alt(7, { rooms: 4, public_slug: "patru-camere-hb-779" }),
    alt(8, { city: "Cluj-Napoca", public_slug: "cluj-hb-780" }),
    alt(9, { transaction_kind: "rent", price: 500, public_slug: "chirie-hb-781" }),
    alt(10, { status: "reserved", public_slug: "rezervat-hb-782" }),
  ];
  const sold = { ...PROPERTY, status: "sold" };

  it("alternativele vin numai din ofertele publicate ale aceleiași agenții, cel mult trei, potrivite cu cererea", async () => {
    const t = setup({ property: sold, others });
    const found = await loadLeadAlternatives(t.deps.db, "org1", (await import("./reply.server")).toLeadReplyProperty(sold as never, null), null);
    expect(found).toHaveLength(3);
    for (const a of found) expect(a.link).toMatch(/apartament-militari-hb-91[1-4]$/);
    // Clientul a spus 3 camere: nimic din agenție nu se potrivește, deci nu se propune nimic.
    const three = await loadLeadAlternatives(t.deps.db, "org1", (await import("./reply.server")).toLeadReplyProperty(sold as never, null),
      { kind: null, budget_min: null, budget_max: null, currency: null, cities: [], areas: [], rooms_min: 3, rooms_max: 3, surface_min: null, property_type: null, wants_parking: null, wants_balcony: null, furnished: null, pets_allowed: null, term: null });
    expect(three).toEqual([]);
  });

  it("răspunsul spune starea reală și pune linkurile alternativelor, nu pe al ofertei vândute", async () => {
    const t = setup({ property: sold, others, messages: [{ id: "m1", direction: "in", body: "Mai e valabil?", sent_at: "2026-12-01T10:00:00Z" }],
      replies: ["Bună ziua, între timp apartamentul a fost vândut. Avem oferte asemănătoare:\n• Apartament cu 2 camere în Militari – 84.000 € – {ALT1}\n• Apartament cu 2 camere în Militari – 83.000 € – {ALT2}\n• Altă ofertă – {ALT7}\nVă interesează vreuna?"] });
    expect(await processLeadInsight(t.deps, t.row)).toBe("done");
    const text = sent(t.requests);
    expect(text).toContain("\"stare_oferta\":\"vândută\"");
    expect(text).toContain("{ALT3}");
    expect(text).not.toContain("{ALT4}");
    for (const hidden of ["alta-agentie", "nepublicat", "patru-camere", "cluj-hb", "chirie-hb", "rezervat-hb", LINK]) expect(text).not.toContain(hidden);
    const draft = String(t.insight()["draft"]);
    expect(draft).toContain("a fost vândut");
    expect(draft.match(/https:\/\/www\.habitoo\.ro\/oferta\/apartament-militari-hb-91\d/g)).toHaveLength(2);
    expect(draft).not.toContain("{ALT");
    expect(draft).not.toContain("Altă ofertă");
    expect(draft).not.toContain(LINK);
    expect(t.insight()["draft_meta"]).toMatchObject({ alternatives: 3 });
  });

  it("textul general al unei oferte vândute spune starea reală", () => {
    expect(fallbackLeadReply({ ...property, status: "sold" })).toBe("Bună ziua, ne-ați contactat pentru apartamentul cu 2 camere din Militari. Între timp, oferta a fost vândută, dar vă putem trimite oferte asemănătoare. Ce căutați exact?");
  });
});

describe("al doilea mesaj", () => {
  const conversation = [
    { id: "m1", direction: "in", body: "Buna ziua, cat costa?", sent_at: "2026-12-01T10:00:00Z" },
    { id: "m2", direction: "out", body: `Bună ziua, apartamentul din oferta ${LINK} costă 85.000 €. Când v-ar conveni o vizionare?`, sent_at: "2026-12-01T10:05:00Z" },
    { id: "m3", direction: "in", body: "si la ce etaj e?", sent_at: "2026-12-01T10:09:00Z" },
  ];
  it("fără salut și fără link repetat, cu conversația de dinainte în cerere", async () => {
    const t = setup({ messages: conversation, replies: ["Bună ziua, apartamentul din oferta {LINK} este la etajul 3 din 8."] });
    expect(await processLeadInsight(t.deps, t.row)).toBe("done");
    const text = sent(t.requests);
    expect(text).toContain("agenția a răspuns deja");
    expect(text).toContain("a fost deja trimis, nu îl repeta");
    expect(text).toContain("Clientul: Buna ziua, cat costa?");
    // Mesajul la care se răspunde apare o singură dată, ca mesaj nou, nu și în conversație.
    expect(text.split("si la ce etaj e?").length - 1).toBe(1);
    expect(t.insight()["draft"]).toBe("Apartamentul din oferta este la etajul 3 din 8.");
    expect(t.insight()["draft_meta"]).toMatchObject({ fixes: expect.arrayContaining(["link_removed", "greeting_removed"]) });
  });

  it("la primul mesaj salutul și linkul rămân", async () => {
    const t = setup({ messages: conversation.slice(0, 1), replies: ["Bună ziua, apartamentul din oferta {LINK} costă 85.000 €."] });
    await processLeadInsight(t.deps, t.row);
    expect(t.insight()["draft"]).toBe(`Bună ziua, apartamentul din oferta ${LINK} costă 85.000 €.`);
  });

  it("nu se trimite nimic: niciun mesaj de ieșire nou", async () => {
    const t = setup({ messages: conversation });
    await processLeadInsight(t.deps, t.row);
    expect(t.tables["portal_messages"]!.filter((m) => m["direction"] === "out")).toHaveLength(1);
  });
});
