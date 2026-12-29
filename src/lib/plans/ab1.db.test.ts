// AB1 — abonamentele noi în baza de date, pe migrarea reală aplicată peste starea dinainte. Numai date inventate.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openAb1Db, type Ab1Db } from "./ab1-db";
import { PLAN_KEYS, SOLO_ANNUAL_ONLY_MESSAGE, planAgentLimit, planSeatLimitMessage } from "@/lib/plans";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SUPER = id(1);
const OLD_BASIC = id(100), OLD_BASIC_ADMIN = id(101);
const OLD_UNLIMITED = id(110);
const OLD_TRIAL = id(120), OLD_TRIAL_ADMIN = id(121);
const STARTS = "2027-01-10T00:00:00Z", MONTH = "2027-02-09T23:59:59Z", YEAR = "2028-01-10T23:59:59Z";

let db: Ab1Db;
let before: Record<string, unknown>[];
const ORG_FIELDS = "id, plan, subscription_term, is_trial, subscription_started_at, subscription_expires_at, updated_at, status";

beforeAll(async () => {
  db = await openAb1Db(async (pg) => {
    await pg.exec(`
      insert into user_roles (user_id, role) values ('${SUPER}','superadmin');
      insert into organizations (id, name, slug, plan, status, subscription_term, subscription_started_at, subscription_expires_at, is_trial, updated_at) values
        ('${OLD_BASIC}','Agenția Veche Basic','veche-basic','basic','active','30d','2026-12-01','2026-12-31',false,'2026-12-01'),
        ('${OLD_UNLIMITED}','Agenția Veche Unlimited','veche-unlimited','unlimited','active',null,null,null,false,'2026-11-01'),
        ('${OLD_TRIAL}','Agenția Veche Probă','veche-proba','basic','active','trial_90d','2026-12-10','2027-03-10',true,'2026-12-10');
      insert into profiles (id, organization_id, full_name, email) values ('${OLD_BASIC_ADMIN}','${OLD_BASIC}','Ana Inventată','ana@exemplu.test'), ('${OLD_TRIAL_ADMIN}','${OLD_TRIAL}','Dan Inventat','dan@exemplu.test');
      insert into user_roles (user_id, organization_id, role) values ('${OLD_BASIC_ADMIN}','${OLD_BASIC}','agency_admin'), ('${OLD_TRIAL_ADMIN}','${OLD_TRIAL}','agency_admin');
      create table public.ab1_before as select ${ORG_FIELDS} from organizations;`);
  });
  before = await db.server(`select ${ORG_FIELDS} from ab1_before order by id`);
}, 120_000);
afterAll(async () => { await db.close(); });

const org = async (orgId: string) => (await db.server<{ plan: string; subscription_term: string | null; is_trial: boolean; max_users: number; legacy_price_plan: string | null; status: string }>(
  "select plan, subscription_term, is_trial, max_users, legacy_price_plan, status from organizations where id = $1", [orgId]))[0]!;

/** O agenție nouă, creată după migrare de superadmin, cu administratorul ei. */
async function newAgency(n: number, plan: string, term = "trial_90d") {
  const admin = id(n);
  await db.server("insert into auth.users (id, email) values ($1, $2)", [admin, `admin${n}@exemplu.test`]);
  const rows = await db.as<{ id: string }>(SUPER, "select public.superadmin_create_agency($1,$2,$3,null,null,null,null,null,$4,$5,$6) id",
    [admin, `admin${n}@exemplu.test`, `Agenția Nouă ${n}`, `Administrator ${n}`, plan, term]);
  return { org: rows[0]!.id, admin };
}
const attach = (orgId: string, n: number) => db.server("select public.team_attach_agent($1,$2,$3,$4,null)", [orgId, id(n), `Agent ${n}`, `agent${n}@exemplu.test`]);
const request = (admin: string, plan: string, term: string) => db.as<{ id: string }>(admin, "select public.submit_subscription_request($1,$2,null,null) id", [plan, term]);
const approve = (requestId: string, expires: string) => db.as(SUPER, "select public.resolve_subscription_request($1,'approved',$2,$3,null)", [requestId, STARTS, expires]);

describe("AB1: agențiile existente la migrare", () => {
  it("nu își schimbă planul, termenul, perioada gratuită, data expirării sau data ultimei modificări", async () => {
    expect(await db.server(`select ${ORG_FIELDS} from organizations where id in ($1,$2,$3) order by id`, [OLD_BASIC, OLD_UNLIMITED, OLD_TRIAL])).toEqual(before);
  });
  it("păstrează prețul vechi pe planul lor, iar Basic primește limita de 5 agenți", async () => {
    expect(await org(OLD_BASIC)).toMatchObject({ plan: "basic", legacy_price_plan: "basic", max_users: 5 });
    expect(await org(OLD_TRIAL)).toMatchObject({ plan: "basic", legacy_price_plan: "basic", max_users: 5, is_trial: true });
    expect(await org(OLD_UNLIMITED)).toMatchObject({ plan: "unlimited", legacy_price_plan: "unlimited", max_users: 1_000_000 });
  });
});

describe("AB1: limitele planurilor", () => {
  it("baza de date și aplicația dau aceeași limită; o valoare necunoscută se tratează ca Basic", async () => {
    for (const plan of [...PLAN_KEYS, "ceva-necunoscut", null]) {
      const rows = await db.server<{ n: number | null }>("select public.plan_agent_limit($1) n", [plan]);
      expect(rows[0]!.n, String(plan)).toBe(planAgentLimit(plan));
    }
    expect((await db.server<{ n: number }>("select public.plan_agent_limit('ceva-necunoscut') n"))[0]!.n).toBe(5);
  });
  it("mesajul de la limită este același în baza de date și în aplicație", async () => {
    for (const plan of ["solo", "basic", "pro"]) {
      const rows = await db.server<{ m: string }>("select public.plan_seat_limit_message($1) m", [plan]);
      expect(rows[0]!.m).toBe(planSeatLimitMessage(plan));
    }
  });
  it("creditele AI: Solo are 50 pe lună, celelalte rămân neschimbate", async () => {
    expect(await db.server("select plan, monthly_credits from ai_credit_plans order by monthly_credits")).toEqual([
      { plan: "solo", monthly_credits: 50 }, { plan: "basic", monthly_credits: 300 }, { plan: "pro", monthly_credits: 1500 }, { plan: "unlimited", monthly_credits: 6000 }]);
    const solo = await newAgency(200, "solo");
    expect((await db.server<{ n: number }>("select public.ai_credit_limit($1) n", [solo.org]))[0]!.n).toBe(50);
  });
});

describe("AB1: Solo are numai plată anuală", () => {
  it("cererea de abonament Solo lunar este refuzată; cea anuală trece", async () => {
    const a = await newAgency(210, "basic");
    expect(await db.refusal(() => request(a.admin, "solo", "30d"))).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    expect((await request(a.admin, "solo", "12m"))[0]!.id).toBeTruthy();
  });
  it("o cerere scrisă direct în tabel, pe lângă operația obișnuită, este tot refuzată", async () => {
    const a = await newAgency(211, "basic");
    expect(await db.refusal(() => db.as(a.admin, "insert into subscription_requests (organization_id, plan, term, requested_by) values ($1,'solo','30d',$2)", [a.org, a.admin]))).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    expect(await db.refusal(() => db.server("insert into subscription_requests (organization_id, plan, term, requested_by) values ($1,'solo','30d',$2)", [a.org, a.admin]))).not.toBe("");
  });
  it("înscrierea pe Solo lunar este refuzată", async () => {
    await db.server("insert into auth.users (id, email) values ($1,'nou212@exemplu.test')", [id(212)]);
    const submit = (term: string) => db.as(id(212), "select public.submit_agency_registration_request('Agenția Solo','x','14399840','', 'Ion Inventat','0700000212','solo',$1)", [term]);
    expect(await db.refusal(() => submit("30d"))).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    await submit("12m");
  });
  it("superadminul nu poate crea sau trece o agenție pe Solo lunar", async () => {
    expect(await db.refusal(() => newAgency(213, "solo", "30d"))).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    const solo = await newAgency(214, "solo", "12m");
    expect(await db.refusal(() => db.as(SUPER, "select public.set_organization_subscription($1,'30d')", [solo.org]))).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    const basic = await newAgency(215, "basic", "30d");
    expect(await db.refusal(() => db.as(SUPER, "update organizations set plan='solo' where id=$1", [basic.org]))).toBe(SOLO_ANNUAL_ONLY_MESSAGE);
    expect((await org(basic.org)).plan).toBe("basic");
  });
});

describe("AB1: prețul păstrat", () => {
  it("rămâne la reînnoire și la trecerea între lunar și anual", async () => {
    await approve((await request(OLD_BASIC_ADMIN, "basic", "30d"))[0]!.id, MONTH);
    expect(await org(OLD_BASIC)).toMatchObject({ plan: "basic", subscription_term: "30d", legacy_price_plan: "basic" });
    await approve((await request(OLD_BASIC_ADMIN, "basic", "12m"))[0]!.id, YEAR);
    expect(await org(OLD_BASIC)).toMatchObject({ plan: "basic", subscription_term: "12m", legacy_price_plan: "basic" });
    await approve((await request(OLD_BASIC_ADMIN, "basic", "30d"))[0]!.id, MONTH);
    expect(await org(OLD_BASIC)).toMatchObject({ subscription_term: "30d", legacy_price_plan: "basic" });
  });
  it("se pierde definitiv la schimbarea planului, chiar dacă agenția revine la planul vechi", async () => {
    await approve((await request(OLD_BASIC_ADMIN, "pro", "12m"))[0]!.id, YEAR);
    expect(await org(OLD_BASIC)).toMatchObject({ plan: "pro", legacy_price_plan: null, max_users: 10 });
    await approve((await request(OLD_BASIC_ADMIN, "basic", "12m"))[0]!.id, YEAR);
    expect(await org(OLD_BASIC)).toMatchObject({ plan: "basic", legacy_price_plan: null, max_users: 5 });
  });
  it("o agenție în perioada gratuită la migrare își păstrează prețul când își activează planul de atunci", async () => {
    await approve((await request(OLD_TRIAL_ADMIN, "basic", "12m"))[0]!.id, YEAR);
    expect(await org(OLD_TRIAL)).toMatchObject({ plan: "basic", subscription_term: "12m", is_trial: false, legacy_price_plan: "basic" });
  });
  it("o agenție nouă nu are preț păstrat, nici creată de superadmin, nici înscrisă", async () => {
    const a = await newAgency(220, "basic");
    expect((await org(a.org)).legacy_price_plan).toBeNull();
    await approve((await request(a.admin, "basic", "30d"))[0]!.id, MONTH);
    expect((await org(a.org)).legacy_price_plan).toBeNull();
  });
  it("agenția nu își poate schimba singură planul sau marcajul de preț; superadminul poate", async () => {
    const a = await newAgency(221, "basic");
    expect(await db.refusal(() => db.as(a.admin, "update organizations set plan='unlimited' where id=$1", [a.org]))).toBe("Planul agenției poate fi schimbat doar de un superadmin.");
    expect(await db.refusal(() => db.as(a.admin, "update organizations set legacy_price_plan='basic' where id=$1", [a.org]))).toBe("Prețul păstrat al agenției poate fi schimbat doar de un superadmin.");
    expect(await db.refusal(() => db.as(OLD_TRIAL_ADMIN, "update organizations set legacy_price_plan=null where id=$1", [OLD_TRIAL]))).toBe("Prețul păstrat al agenției poate fi schimbat doar de un superadmin.");
    // O schimbare obișnuită a agenției trece și nu atinge marcajul.
    await db.as(OLD_TRIAL_ADMIN, "update organizations set phone='0700000121' where id=$1", [OLD_TRIAL]);
    expect((await org(OLD_TRIAL)).legacy_price_plan).toBe("basic");
    await db.as(SUPER, "update organizations set legacy_price_plan='basic' where id=$1", [a.org]);
    expect((await org(a.org)).legacy_price_plan).toBe("basic");
    // Marcajul ține numai de planul curent: pentru alt plan nu se păstrează.
    await db.as(SUPER, "update organizations set legacy_price_plan='pro' where id=$1", [a.org]);
    expect((await org(a.org)).legacy_price_plan).toBeNull();
  });
});

describe("AB1: limita de conturi", () => {
  it("Solo: locul unic este al administratorului, deci primul agent este refuzat cu planul și cu propunerea Basic (AB1b)", async () => {
    const a = await newAgency(230, "solo");
    expect((await org(a.org)).max_users).toBe(1);
    const refusal = await db.refusal(() => attach(a.org, 2301));
    expect(refusal).toBe("Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.");
    expect((await db.server<{ used: number }>("select used from public.org_seat_usage($1)", [a.org]))[0]!.used).toBe(1);
    expect(await db.server("select 1 from profiles where id=$1", [id(2301)])).toEqual([]);
  });
  it("Basic: administratorul și patru agenți intră, al șaselea cont este refuzat și propune Pro (AB3)", async () => {
    const a = await newAgency(240, "basic");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 2400 + n);
    expect(await db.refusal(() => attach(a.org, 2406))).toBe("Planul Basic are 5 conturi, inclusiv administratorul, iar agenția folosește deja 5. Pentru mai multe conturi, alege planul Pro.");
  });
  it("Unlimited nu are limită", async () => {
    const a = await newAgency(250, "unlimited");
    for (let n = 1; n <= 12; n += 1) await attach(a.org, 2500 + n);
    expect((await db.server<{ used: number }>("select used from public.org_seat_usage($1)", [a.org]))[0]!.used).toBe(13);
  });
  it("Basic cu un singur loc liber: două activări pornite în același timp — una singură reușește", async () => {
    const a = await newAgency(260, "basic");
    for (let n = 1; n <= 3; n += 1) await attach(a.org, 2610 + n);
    for (const n of [2601, 2602]) {
      await db.server("insert into profiles (id, organization_id, full_name, email, is_active) values ($1,$2,$3,$4,false)", [id(n), a.org, `Agent ${n}`, `agent${n}@exemplu.test`]);
      await db.server("insert into user_roles (user_id, organization_id, role) values ($1,$2,'agent')", [id(n), a.org]);
    }
    const results = await Promise.allSettled([2601, 2602].map((n) => db.server("select public.team_activate_agent($1,$2)", [a.org, id(n)])));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message).toBe(planSeatLimitMessage("basic", 5));
    expect((await db.server<{ used: number }>("select used from public.org_seat_usage($1)", [a.org]))[0]!.used).toBe(5);
    // Reactivarea unui cont deja activ nu se numără de două ori.
    const active = (await db.server<{ id: string }>("select id from profiles where organization_id=$1 and is_active and id in ($2,$3)", [a.org, id(2601), id(2602)]))[0]!.id;
    await db.server("select public.team_activate_agent($1,$2)", [a.org, active]);
  });
  it("operațiile de echipă nu pot fi chemate de agenție direct", async () => {
    const a = await newAgency(270, "solo");
    expect(await db.refusal(() => db.as(a.admin, "select public.team_attach_agent($1,$2,'X','x@exemplu.test',null)", [a.org, id(2701)]))).toMatch(/permission denied/);
    expect(await db.refusal(() => db.as(a.admin, "select public.team_activate_agent($1,$2)", [a.org, id(2701)]))).toMatch(/permission denied/);
  });
  it("trecerea pe un plan mai mic decât numărul de conturi active este refuzată", async () => {
    const a = await newAgency(280, "pro");
    for (let n = 1; n <= 5; n += 1) await attach(a.org, 2800 + n);
    expect(await db.refusal(() => request(a.admin, "basic", "12m"))).toBe("Planul Basic are 5 conturi, inclusiv administratorul, dar agenția are 6 conturi active, cu tot cu invitațiile în așteptare.");
  });
});

describe("AB1: înscriere și cereri pe Solo", () => {
  it("înscriere pe Solo, aprobare: perioada gratuită ca până acum, cu un singur cont", async () => {
    const user = id(300);
    await db.server("insert into auth.users (id, email) values ($1,'nou300@exemplu.test')", [user]);
    const requestId = (await db.as<{ id: string }>(user, "select public.submit_agency_registration_request('Agenția Solo Nouă','x','14399840','', 'Ioana Inventată','0700000300','solo','12m') id"))[0]!.id;
    const created = (await db.as<{ id: string }>(SUPER, "select public.approve_registration_request($1) id", [requestId]))[0]!.id;
    expect(await org(created)).toMatchObject({ plan: "solo", subscription_term: "trial_90d", is_trial: true, max_users: 1, legacy_price_plan: null, status: "active" });
    expect(await db.refusal(() => attach(created, 3001))).toBe(planSeatLimitMessage("solo"));
    // Cererea de abonament Solo anual, aprobată.
    const sub = (await request(user, "solo", "12m"))[0]!.id;
    await approve(sub, YEAR);
    expect(await org(created)).toMatchObject({ plan: "solo", subscription_term: "12m", is_trial: false, max_users: 1 });
    const note = await db.server<{ title: string }>("select title from notifications where organization_id=$1 and type='subscription_resolved'", [created]);
    expect(note[0]!.title).toBe("Abonamentul Solo a fost activat până la 11.01.2028");
    // Superadminii au fost anunțați cu numele planului.
    expect((await db.server<{ title: string }>("select title from notifications where type='subscription_request' and title like '%Agenția Solo Nouă%'"))[0]!.title).toBe("Cerere abonament: Agenția Solo Nouă – Solo anual");
  });
  it("respingerea cere motiv și nu schimbă nimic la agenție", async () => {
    const a = await newAgency(310, "basic");
    const sub = (await request(a.admin, "solo", "12m"))[0]!.id;
    expect(await db.refusal(() => db.as(SUPER, "select public.resolve_subscription_request($1,'rejected',null,null,' ')", [sub]))).toBe("Completează motivul respingerii.");
    await db.as(SUPER, "select public.resolve_subscription_request($1,'rejected',null,null,'Date de facturare lipsă')", [sub]);
    expect(await org(a.org)).toMatchObject({ plan: "basic", subscription_term: "trial_90d", is_trial: true });
    expect((await db.server<{ body: string }>("select body from notifications where organization_id=$1 and type='subscription_resolved'", [a.org]))[0]!.body).toBe("Cererea de abonament Solo a fost respinsă: Date de facturare lipsă");
  });
  it("de la Solo anual la Basic lunar și înapoi la Solo anual, fără ca Solo să ajungă vreodată pe lunar", async () => {
    const a = await newAgency(320, "solo", "12m");
    await approve((await request(a.admin, "basic", "30d"))[0]!.id, MONTH);
    expect(await org(a.org)).toMatchObject({ plan: "basic", subscription_term: "30d", max_users: 5 });
    await approve((await request(a.admin, "solo", "12m"))[0]!.id, YEAR);
    expect(await org(a.org)).toMatchObject({ plan: "solo", subscription_term: "12m", max_users: 1 });
  });
  it("administratorul primește în rezumat planul și marcajul de preț", async () => {
    const rows = await db.as<{ s: { plan: string; legacyPricePlan: string | null } }>(OLD_TRIAL_ADMIN, "select public.subscription_request_summary() s");
    expect(rows[0]!.s).toMatchObject({ plan: "basic", legacyPricePlan: "basic" });
  });
  it("numai superadminul aprobă o cerere", async () => {
    const a = await newAgency(330, "basic");
    const sub = (await request(a.admin, "pro", "12m"))[0]!.id;
    expect(await db.refusal(() => db.as(a.admin, "select public.resolve_subscription_request($1,'approved',$2,$3,null)", [sub, STARTS, YEAR]))).toBe("Doar superadminul poate rezolva cererea.");
  });
});
