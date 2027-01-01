// WB2 — regulile paginii Acasă din platforma web: cifre, „Te așteaptă”, vizionarea următoare, grafic, funcții pe roluri.
// Numai date inventate.
import { describe, expect, it } from "vitest";
import { agencyNavFor, superadminNav } from "@/components/app/AppSidebar";
import { filterAiNavigation } from "@/components/app/sidebar-navigation";
import { ageWords, callUrl, chartBars, chartSummary, dayBounds, homeSubLine, lastSignInsPerDay, nextViewing, oldestTasks, quickItems, routeUrl, soonLabel, tally, validDayBounds, viewingLine, waitingItems, type HomeViewing, type PlatformTask } from "./home-frame";
import { readHomeFrame, readPlatformHome } from "./home-frame.server";

const NOW = new Date(2026, 11, 29, 15, 45);
const at = (h: number, m = 0, day = 29) => new Date(2026, 11, day, h, m).toISOString();
const DAYS = dayBounds(NOW);

type Call = { table: string; steps: [string, ...unknown[]][] };
type Answer = { data?: unknown; count?: number | null; error?: unknown };

/** Client fals: ține minte fiecare citire (tabel + filtre) și răspunde după tabel. */
function fakeDb(answer: (call: Call) => Answer) {
  const calls: Call[] = [];
  const builder = (call: Call): unknown =>
    new Proxy({}, {
      get(_target, key: string) {
        if (key === "then") return (resolve: (value: Answer) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(answer(call)).then(resolve, reject);
        return (...args: unknown[]) => {
          call.steps.push([key, ...args]);
          return builder(call);
        };
      },
    });
  const db = {
    from: (table: string) => {
      const call: Call = { table, steps: [] };
      calls.push(call);
      return builder(call);
    },
    auth: { admin: { listUsers: async () => ({ data: { users: [] as { id: string; last_sign_in_at: string | null }[] }, error: null }) } },
  };
  return { db: db as never, calls, raw: db };
}
const has = (call: Call, name: string, ...args: unknown[]) => call.steps.some((step) => step[0] === name && args.every((arg, i) => JSON.stringify(step[i + 1]) === JSON.stringify(arg)));
const isHead = (call: Call) => call.steps.some((step) => step[0] === "select" && (step[2] as { head?: boolean } | undefined)?.head === true);

const agencyAnswer = (call: Call): Answer => {
  if (call.table === "leads" && has(call, "eq", "stage", "new")) return { data: [{ created_at: at(13, 40) }], count: 4 };
  if (call.table === "leads" && isHead(call)) return { count: 3 };
  if (call.table === "activities" && isHead(call)) return { count: 2 };
  if (call.table === "activities" && has(call, "eq", "kind", "viewing")) return { data: [{ id: "v1", title: "Vizionare", starts_at: at(16, 30), status: "planned", done: false, property_id: "p1", lead_id: "l1", contact_id: null }] };
  if (call.table === "activities") return { data: [{ id: "a1", title: "Apel", starts_at: at(10), description: " cu un client inventat " }] };
  if (call.table === "contracts") return { count: 1 };
  if (call.table === "active_match_alerts") return { count: 7 };
  if (call.table === "properties" && isHead(call)) return { count: 2 };
  if (call.table === "properties") return { data: [{ id: "p1", title: "Apartament inventat", district: "Zona Test", city: "Orașul Test", address: null, street: "Strada Exemplu", street_number: "1" }] };
  if (call.table === "leads") return { data: [{ id: "l1", name: "Client Fictiv", phone: "0700 000 000" }] };
  return { data: [] };
};

describe("WB2 — citirile agenției pe roluri", () => {
  it("administratorul vede toată agenția: nicio citire nu e restrânsă la un agent", async () => {
    const { db, calls } = fakeDb(agencyAnswer);
    const out = await readHomeFrame(db, { userId: "admin-1", org: "o1", days: DAYS, ownLeads: false, mine: false });
    expect(out).toMatchObject({ leads: 4, viewingsToday: 2, contracts: 1, matches: 7, noDescription: 2 });
    // AC1: graficul cu lead-uri a dispărut de pe Acasă, împreună cu citirea lui.
    expect("leadsPerDay" in out).toBe(false);
    expect(calls.filter((call) => call.table === "leads" && has(call, "eq", "organization_id", "o1"))).toHaveLength(1);
    expect(calls.some((call) => call.steps.some((step) => step[0] === "or" && String(step[1]).includes("assigned_to")))).toBe(false);
    expect(calls.some((call) => has(call, "eq", "assigned_to", "admin-1"))).toBe(false);
    expect(out.viewings?.[0]).toMatchObject({ propertyTitle: "Apartament inventat", zone: "Zona Test", address: "Strada Exemplu 1, Orașul Test", person: "Client Fictiv", phone: "0700 000 000" });
    expect(out.agenda).toEqual([{ id: "a1", at: at(10), title: "Apel", note: "cu un client inventat" }]);
  });

  it("agentul vede doar ce este al lui: lead-uri, vizionări, program și anunțuri filtrate pe el", async () => {
    const { db, calls } = fakeDb(agencyAnswer);
    await readHomeFrame(db, { userId: "agent-1", org: "o1", days: DAYS, ownLeads: false, mine: true });
    const own = "assigned_to.eq.agent-1,assigned_to.is.null";
    for (const call of calls.filter((entry) => (entry.table === "leads" && has(entry, "eq", "organization_id", "o1")) || (entry.table === "activities" && has(entry, "eq", "organization_id", "o1")))) expect(has(call, "or", own)).toBe(true);
    const noDescription = calls.find((call) => call.table === "properties" && isHead(call));
    expect(has(noDescription!, "eq", "assigned_to", "agent-1")).toBe(true);
    expect(has(noDescription!, "eq", "status", "active")).toBe(true);
  });

  it("administratorul cu „doar lead-urile mele” restrânge lead-urile, nu și programul", async () => {
    const { db, calls } = fakeDb(agencyAnswer);
    await readHomeFrame(db, { userId: "admin-1", org: "o1", days: DAYS, ownLeads: true, mine: false });
    const own = "assigned_to.eq.admin-1,assigned_to.is.null";
    expect(calls.filter((call) => call.table === "leads" && has(call, "eq", "organization_id", "o1")).every((call) => has(call, "or", own))).toBe(true);
    expect(calls.filter((call) => call.table === "activities").some((call) => has(call, "or", own))).toBe(false);
  });

  it("o citire eșuată lasă doar partea ei necunoscută, fără zero și fără să oprească restul", async () => {
    const { db } = fakeDb((call) => (call.table === "contracts" ? { count: null, error: { message: "eroare inventată" } } : call.table === "activities" && !isHead(call) && !has(call, "eq", "kind", "viewing") ? { error: { message: "x" } } : agencyAnswer(call)));
    const out = await readHomeFrame(db, { userId: "admin-1", org: "o1", days: DAYS, ownLeads: false, mine: false });
    expect("contracts" in out).toBe(false);
    expect("agenda" in out).toBe(false);
    expect(out.leads).toBe(4);
    expect(out.matches).toBe(7);
    expect(out.viewings).toHaveLength(1);
  });

  it("fără date: zero adevărat peste tot și liste goale", async () => {
    const { db } = fakeDb((call) => (isHead(call) || has(call, "eq", "stage", "new") ? { data: [], count: 0 } : { data: [] }));
    const out = await readHomeFrame(db, { userId: "admin-1", org: "o1", days: DAYS, ownLeads: false, mine: false });
    expect(out).toEqual({ leads: 0, oldestNewLeadAt: null, viewingsToday: 0, contracts: 0, matches: 0, noDescription: 0, viewings: [], agenda: [] });
  });
});

describe("WB2 — citirile platformei", () => {
  const answer = (call: Call): Answer => {
    if (call.table === "organizations") return { data: [{ id: "demo", name: "Demo", is_demo: true }, { id: "o1", name: "Agenția Inventată", is_demo: false }] };
    if (isHead(call)) return { count: { agency_registration_requests: 3, subscription_requests: 2, support_tickets: 5, portal_activation_requests: 4 }[call.table] ?? 0 };
    if (call.table === "agency_registration_requests") return { data: [{ id: "r1", agency_name: "Firma Test", anaf_verified_at: at(8), created_at: at(9), organization_id: null }] };
    if (call.table === "subscription_requests") return { data: [{ id: "s1", plan: "pro", requested_at: at(8), organization_id: "o1" }] };
    if (call.table === "support_tickets") return { data: [{ id: "t1", subject: "întrebare inventată", created_at: at(15), organization_id: "o1" }] };
    if (call.table === "portal_activation_requests") return { data: [{ id: "p1", portal: "portal_test", requested_at: at(7), organization_id: "o1" }] };
    if (call.table === "profiles") return { data: [{ id: "u1", organization_id: "o1" }, { id: "u2", organization_id: "o1" }, { id: "u3", organization_id: "demo" }] };
    return { data: [] };
  };

  it("cifrele, cele mai vechi cereri întâi, agențiile demo excluse și agenția numărată o singură dată în grafic", async () => {
    const fake = fakeDb(answer);
    fake.raw.auth.admin.listUsers = async () => ({ data: { users: [{ id: "u1", last_sign_in_at: at(9, 0, 27) }, { id: "u2", last_sign_in_at: at(11) }, { id: "u3", last_sign_in_at: at(12) }] }, error: null });
    const out = await readPlatformHome(fake.db, DAYS, (portal) => `Portalul ${portal}`);
    expect(out).toMatchObject({ registrations: 3, subscriptions: 2, tickets: 5, portals: 4 });
    expect(out.tasks?.map((task) => task.title)).toEqual(["Agenția Inventată cere activarea Portalul portal_test", "Agenția Inventată vrea planul Pro", "Firma Test cere înscrierea", "Tichet: întrebare inventată"]);
    expect(out.tasks?.find((task) => task.kind === "registration")?.note).toBe("Firma este verificată la ANAF");
    // O singură agenție reală, în ziua celei mai recente intrări (azi); utilizatorul agenției demo nu se numără.
    expect(out.lastSignIns).toEqual([0, 0, 0, 0, 0, 0, 1]);
    for (const call of fake.calls.filter((entry) => entry.table !== "organizations" && entry.table !== "profiles")) expect(has(call, "or", "organization_id.is.null,organization_id.not.in.(demo)")).toBe(true);
  });

  it("o citire eșuată lasă cifra ei necunoscută", async () => {
    const { db } = fakeDb((call) => (call.table === "support_tickets" ? { count: null, error: { message: "x" } } : answer(call)));
    const out = await readPlatformHome(db, DAYS, (portal) => portal);
    expect("tickets" in out).toBe(false);
    expect("tasks" in out).toBe(false);
    expect(out.registrations).toBe(3);
  });
});

describe("WB2 — reguli", () => {
  it("numără cu „de” de la 20", () => {
    expect([tally(1, "lead nou", "lead-uri noi"), tally(3, "lead nou", "lead-uri noi"), tally(20, "lead nou", "lead-uri noi"), tally(101, "lead nou", "lead-uri noi")]).toEqual(["1 lead nou", "3 lead-uri noi", "20 de lead-uri noi", "101 lead-uri noi"]);
  });

  it("marginile de zi sunt 8, crescătoare, cu azi pe penultimul loc", () => {
    expect(DAYS).toHaveLength(8);
    expect(validDayBounds(DAYS)).toBe(true);
    expect(new Date(DAYS[6]!).getDate()).toBe(29);
    expect(validDayBounds(DAYS.slice(1))).toBe(false);
    expect(validDayBounds([...DAYS].reverse())).toBe(false);
  });

  it("graficul are valorile scrise, litera zilei și descriere pentru cititorul de ecran; fără date nu inventează înălțimi", () => {
    const bars = chartBars([5, 8, 6, 11, 9, 4, 3], Array.from({ length: 7 }, (_, i) => new Date(2026, 11, 21 + i).toISOString()));
    expect(bars.map((bar) => bar.label)).toEqual(["L", "Ma", "Mi", "J", "V", "S", "D"]);
    expect(bars.map((bar) => bar.value)).toEqual([5, 8, 6, 11, 9, 4, 3]);
    expect(bars[3]?.height).toBe(105);
    expect(chartSummary("Lead-uri în ultimele 7 zile", bars)).toBe("Lead-uri în ultimele 7 zile: luni 5, marți 8, miercuri 6, joi 11, vineri 9, sâmbătă 4, duminică 3.");
    expect(chartBars([0, 0], DAYS).every((bar) => bar.height === 0)).toBe(true);
  });

  const viewing = (patch: Partial<HomeViewing>): HomeViewing => ({ id: "v", at: at(16, 30), title: "Vizionare", done: false, propertyId: null, propertyTitle: null, zone: null, address: null, person: null, phone: null, ...patch });

  it("următoarea vizionare e prima nefăcută de acum încolo; „Traseu” și „Sună” cer adresă, respectiv telefon", () => {
    const list = [viewing({ id: "a", at: at(9) }), viewing({ id: "b", at: at(16, 30), done: true }), viewing({ id: "c", at: at(18), zone: "Zona Test", person: "Client Fictiv" })];
    expect(nextViewing(list, NOW)?.id).toBe("c");
    expect(nextViewing([], NOW)).toBeUndefined();
    expect(nextViewing(undefined, NOW)).toBeUndefined();
    expect(viewingLine(list[2]!, NOW)).toBe("Zona Test, cu Client Fictiv, în 2 ore");
    expect(soonLabel(at(16, 30), NOW)).toBe("în 45 de minute");
    expect(soonLabel(at(10, 0, 30), NOW)).toBe("mâine");
    expect(routeUrl(" Strada Exemplu 1 ")).toBe("https://www.google.com/maps/search/?api=1&query=Strada%20Exemplu%201");
    expect([routeUrl(null), routeUrl("  "), callUrl(null), callUrl("-"), callUrl("0700 000 000")]).toEqual([null, null, null, null, "tel:0700000000"]);
  });

  it("„Te așteaptă”: lead-uri, contracte, potriviri, anunțuri fără descriere; zero sau necunoscut nu dă rând", () => {
    const rows = waitingItems({ leads: 4, oldestNewLeadAt: at(13, 40), contracts: 1, matches: 21, noDescription: 2 }, NOW, { habi: true });
    expect(rows.map((row) => [row.key, row.title, row.subtitle])).toEqual([
      ["leads", "4 lead-uri fără răspuns", "Cel mai vechi, de 2 ore"],
      ["contracts", "Un contract de semnat", "Așteaptă semnăturile părților"],
      ["matches", "21 de potriviri noi", "Pentru cererile clienților tăi"],
      ["descriptions", "2 anunțuri fără descriere", "Habi le poate completa"],
    ]);
    expect(waitingItems({ leads: 0, contracts: 0, matches: 0, noDescription: 0 }, NOW, { habi: true })).toEqual([]);
    expect(waitingItems({ leads: 2 }, NOW, { habi: false }).map((row) => row.key)).toEqual(["leads"]);
    expect(waitingItems({ noDescription: 1 }, NOW, { habi: false })[0]?.subtitle).toBe("Completează descrierea în anunț");
    expect(waitingItems(undefined, NOW, { habi: true })).toEqual([]);
    expect([ageWords(at(15, 30), NOW), ageWords(at(14, 30), NOW), ageWords(at(15, 0, 28), NOW), ageWords(at(15, 0, 20), NOW)]).toEqual(["de 15 minute", "de o oră", "de ieri", "de 9 zile"]);
  });

  it("rândul de sub salut: agenția și data", () => {
    expect(homeSubLine("Agenția Exemplu", NOW)).toBe("Agenția Exemplu, marți, 29 decembrie");
    expect(homeSubLine(null, NOW)).toBe("marți, 29 decembrie");
  });

  it("„Toate funcțiile” urmează meniul rolului: agentul fără Agenți, funcțiile AI oprite lipsesc, platforma are toate paginile ei", () => {
    const admin = quickItems(agencyNavFor(true));
    const agent = quickItems(agencyNavFor(false));
    expect(admin.map((item) => item.to)).not.toContain("/app");
    expect(admin.map((item) => item.to)).toContain("/app/team");
    expect(agent.map((item) => item.to)).not.toContain("/app/team");
    expect(agent.find((item) => item.to === "/app/settings")?.label).toBe("Profilul meu");
    const noAi = quickItems(filterAiNavigation(agencyNavFor(true), { ai_media: false, ai_floor_planner: false } as never));
    expect(noAi.map((item) => item.to)).not.toContain("/app/ai-media");
    expect(noAi.map((item) => item.to)).not.toContain("/app/floor-planner");
    const platform = quickItems(superadminNav);
    expect(platform).toHaveLength(superadminNav.slice(1).flatMap((group) => group.items).length);
    expect(new Set(platform.map((item) => item.key)).size).toBe(platform.length);
    expect(new Set(platform.map((item) => item.glyph)).size).toBe(platform.length);
  });

  it("cererile platformei: cea mai veche întâi, cel mult patru; agențiile se numără în ziua ultimei intrări", () => {
    const task = (id: string, when: string): PlatformTask => ({ kind: "ticket", id, title: id, note: null, at: when });
    expect(oldestTasks([task("c", at(12)), task("a", at(8)), task("x", "stricat"), task("b", at(9)), task("d", at(13)), task("e", at(14))]).map((entry) => entry.id)).toEqual(["a", "b", "c", "d"]);
    expect(lastSignInsPerDay([at(9), at(10), at(9, 0, 28), null, "stricat", at(9, 0, 1)], DAYS)).toEqual([0, 0, 0, 0, 0, 1, 2]);
  });
});
