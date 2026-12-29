// AB1b — Solo înseamnă un singur cont cu totul, în baza de date: migrările reale AB1 și AB1b peste starea dinainte.
// Numai date inventate.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openAb1Db, type Ab1Db } from "./ab1-db";
import { SOLO_SINGLE_ACCOUNT_MESSAGE, planSeatLimitMessage, soloSwitchRefusal } from "@/lib/plans";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SUPER = id(1);
const STARTS = "2027-01-10T00:00:00Z", YEAR = "2028-01-10T23:59:59Z";
const SOLO = "Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.";

let db: Ab1Db;
beforeAll(async () => {
  db = await openAb1Db(async (pg) => { await pg.exec(`insert into user_roles (user_id, role) values ('${SUPER}','superadmin');`); });
}, 120_000);
afterAll(async () => { await db.close(); });

async function newAgency(n: number, plan: string, term = "trial_90d") {
  const admin = id(n);
  await db.server("insert into auth.users (id, email) values ($1, $2)", [admin, `admin${n}@exemplu.test`]);
  const rows = await db.as<{ id: string }>(SUPER, "select public.superadmin_create_agency($1,$2,$3,null,null,null,null,null,$4,$5,$6) id",
    [admin, `admin${n}@exemplu.test`, `Agenția Nouă ${n}`, `Administrator ${n}`, plan, term]);
  return { org: rows[0]!.id, admin };
}
const attach = (orgId: string, n: number) => db.server("select public.team_attach_agent($1,$2,$3,$4,null)", [orgId, id(n), `Agent ${n}`, `agent${n}@exemplu.test`]);
const activate = (orgId: string, n: number) => db.server("select public.team_activate_agent($1,$2)", [orgId, id(n)]);
const request = (admin: string, plan: string, term: string) => db.as<{ id: string }>(admin, "select public.submit_subscription_request($1,$2,null,null) id", [plan, term]);
const approve = (requestId: string) => db.as(SUPER, "select public.resolve_subscription_request($1,'approved',$2,$3,null)", [requestId, STARTS, YEAR]);
const usage = async (orgId: string) => (await db.server<{ plan: string; seat_limit: number | null; used: number }>("select * from public.org_seat_usage($1)", [orgId]))[0]!;
const accounts = async (orgId: string) => (await db.server<{ n: number }>("select count(*)::int n from profiles where organization_id=$1 and is_active", [orgId]))[0]!.n;
const plan = async (orgId: string) => (await db.server<{ plan: string }>("select plan from organizations where id=$1", [orgId]))[0]!.plan;
/** Un cont inactiv în agenție, cu rolul dat. */
async function inactive(orgId: string, n: number, role = "agent") {
  await db.server("insert into profiles (id, organization_id, full_name, email, is_active) values ($1,$2,$3,$4,false)", [id(n), orgId, `Cont ${n}`, `cont${n}@exemplu.test`]);
  await db.server("insert into user_roles (user_id, organization_id, role) values ($1,$2,$3)", [id(n), orgId, role]);
}

describe("AB1b: al doilea cont pe Solo este refuzat", () => {
  it("textul este același în baza de date și în aplicație", async () => {
    expect((await db.server<{ m: string }>("select public.plan_seat_limit_message('solo') m"))[0]!.m).toBe(SOLO);
    expect([SOLO_SINGLE_ACCOUNT_MESSAGE, planSeatLimitMessage("solo")]).toEqual([SOLO, SOLO]);
    expect((await db.server<{ m: string }>("select public.plan_solo_switch_refusal(3) m"))[0]!.m).toBe(soloSwitchRefusal(3));
  });
  it("locul unic este folosit de administrator: 1 din 1", async () => {
    const a = await newAgency(400, "solo");
    expect(await usage(a.org)).toEqual({ plan: "solo", seat_limit: 1, used: 1 });
  });
  it("adăugarea unui agent de către server este refuzată și nu lasă nimic în urmă", async () => {
    const a = await newAgency(410, "solo");
    expect(await db.refusal(() => attach(a.org, 4101))).toBe(SOLO);
    expect(await db.server("select 1 from profiles where id=$1", [id(4101)])).toEqual([]);
    expect(await db.server("select 1 from user_roles where user_id=$1", [id(4101)])).toEqual([]);
  });
  it("invitația trimisă de administrator este refuzată", async () => {
    const a = await newAgency(420, "solo");
    await db.server("insert into auth.users (id, email) values ($1,'invitat420@exemplu.test')", [id(4201)]);
    expect(await db.refusal(() => db.as(a.admin, "select public.team_invite_agent('invitat420@exemplu.test','Invitat Inventat',$1)", [id(4201)]))).toBe(SOLO);
    expect(await accounts(a.org)).toBe(1);
  });
  it("activarea unui cont inactiv este refuzată, fie agent, fie al doilea administrator", async () => {
    const a = await newAgency(430, "solo");
    await inactive(a.org, 4301, "agent");
    await inactive(a.org, 4303, "agency_admin");
    for (const n of [4301, 4303]) expect(await db.refusal(() => activate(a.org, n)), String(n)).toBe(SOLO);
    expect(await accounts(a.org)).toBe(1);
  });
  it("scrierile directe în tabel sunt și ele refuzate: rând nou, activare și mutare din altă agenție", async () => {
    const a = await newAgency(440, "solo");
    const other = await newAgency(445, "basic");
    await attach(other.org, 4451);
    await inactive(a.org, 4401);
    expect(await db.refusal(() => db.server("insert into profiles (id, organization_id, full_name, email) values ($1,$2,'Cont Direct','direct440@exemplu.test')", [id(4402), a.org]))).toBe(SOLO);
    expect(await db.refusal(() => db.server("update profiles set is_active = true where id = $1", [id(4401)]))).toBe(SOLO);
    expect(await db.refusal(() => db.server("update profiles set organization_id = $1 where id = $2", [a.org, id(4451)]))).toBe(SOLO);
    expect(await accounts(a.org)).toBe(1);
    // Un cont inactiv și schimbările care nu țin de cont trec.
    await db.server("update profiles set full_name = 'Administrator Redenumit' where id = $1", [a.admin]);
    await db.server("update profiles set full_name = 'Cont Inactiv' where id = $1", [id(4401)]);
  });
  it("două activări pornite împreună pe Solo: niciuna nu trece", async () => {
    const a = await newAgency(450, "solo");
    await inactive(a.org, 4501);
    await inactive(a.org, 4502);
    const results = await Promise.allSettled([4501, 4502].map((n) => activate(a.org, n)));
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(results.map((r) => (r as PromiseRejectedResult).reason.message)).toEqual([SOLO, SOLO]);
    expect(await accounts(a.org)).toBe(1);
  });
  it("administratorul rămas singur poate fi dezactivat și reactivat de sistem fără refuz", async () => {
    const a = await newAgency(460, "solo");
    await db.server("update profiles set is_active = false where id = $1", [a.admin]);
    await db.server("update profiles set is_active = true where id = $1", [a.admin]);
    expect(await accounts(a.org)).toBe(1);
  });
});

describe("AB1b: trecerea pe Solo", () => {
  it("cu un singur cont activ: cererea trece și se aprobă", async () => {
    const a = await newAgency(500, "basic");
    await inactive(a.org, 5001);
    await approve((await request(a.admin, "solo", "12m"))[0]!.id);
    expect(await plan(a.org)).toBe("solo");
    expect(await usage(a.org)).toEqual({ plan: "solo", seat_limit: 1, used: 1 });
    // După trecere, contul inactiv nu mai poate fi reactivat.
    expect(await db.refusal(() => activate(a.org, 5001))).toBe(SOLO);
  });
  it("cu două conturi active: cererea este refuzată și spune câte conturi are agenția", async () => {
    const a = await newAgency(510, "basic");
    await attach(a.org, 5101);
    expect(await db.refusal(() => request(a.admin, "solo", "12m"))).toBe("Planul Solo are un singur cont, dar agenția are 2 conturi active, cu tot cu invitațiile în așteptare.");
    expect(await db.server("select 1 from subscription_requests where organization_id=$1", [a.org])).toEqual([]);
  });
  it("cu o invitație în așteptare (agent invitat care nu a intrat încă): cererea este refuzată", async () => {
    const a = await newAgency(520, "basic");
    await db.server("insert into auth.users (id, email) values ($1,'invitat520@exemplu.test')", [id(5201)]);
    await db.as(a.admin, "select public.team_invite_agent('invitat520@exemplu.test','Invitat Inventat',$1)", [id(5201)]);
    expect(await db.refusal(() => request(a.admin, "solo", "12m"))).toBe(soloSwitchRefusal(2));
  });
  it("un al doilea administrator activ, fără niciun agent, tot oprește trecerea", async () => {
    const a = await newAgency(530, "basic");
    await inactive(a.org, 5301, "agency_admin");
    await db.server("update profiles set is_active = true where id = $1", [id(5301)]);
    expect((await usage(a.org)).used).toBe(0);
    expect(await db.refusal(() => request(a.admin, "solo", "12m"))).toBe(soloSwitchRefusal(2));
  });
  it("un cont adăugat după cerere oprește aprobarea, iar planul rămâne cel vechi", async () => {
    const a = await newAgency(540, "basic");
    const sub = (await request(a.admin, "solo", "12m"))[0]!.id;
    await attach(a.org, 5401);
    expect(await db.refusal(() => approve(sub))).toBe(soloSwitchRefusal(2));
    expect(await plan(a.org)).toBe("basic");
  });
  it("nici superadminul nu poate trece direct pe Solo o agenție cu mai multe conturi", async () => {
    const a = await newAgency(550, "pro");
    await attach(a.org, 5501);
    await attach(a.org, 5502);
    expect(await db.refusal(() => db.as(SUPER, "update organizations set plan='solo', subscription_term='12m' where id=$1", [a.org]))).toBe(soloSwitchRefusal(3));
    expect(await db.refusal(() => db.server("update organizations set plan='solo', subscription_term='12m' where id=$1", [a.org]))).toBe(soloSwitchRefusal(3));
    expect(await plan(a.org)).toBe("pro");
  });
  it("rezumatul paginii „Abonament” spune agenții activi și conturile active", async () => {
    const a = await newAgency(560, "basic");
    await attach(a.org, 5601);
    const rows = await db.as<{ s: { activeAgents: number; activeAccounts: number } }>(a.admin, "select public.subscription_request_summary() s");
    expect(rows[0]!.s).toMatchObject({ activeAgents: 1, activeAccounts: 2 });
  });
});

describe("AB1b: Basic, Pro și Unlimited numără ca până acum", () => {
  it("Basic: administratorul plus cinci agenți; al șaselea este refuzat", async () => {
    const a = await newAgency(600, "basic");
    for (let n = 1; n <= 5; n += 1) await attach(a.org, 6000 + n);
    expect(await usage(a.org)).toEqual({ plan: "basic", seat_limit: 5, used: 5 });
    expect(await accounts(a.org)).toBe(6);
    expect(await db.refusal(() => attach(a.org, 6006))).toBe("Ai atins limita planului Basic de 5 agenți — treci la Pro pentru mai mulți.");
  });
  it("Pro: administratorul plus zece agenți; al unsprezecelea este refuzat", async () => {
    const a = await newAgency(620, "pro");
    for (let n = 1; n <= 10; n += 1) await attach(a.org, 6200 + n);
    expect(await usage(a.org)).toEqual({ plan: "pro", seat_limit: 10, used: 10 });
    expect(await db.refusal(() => attach(a.org, 6211))).toBe("Ai atins limita planului Pro de 10 agenți — treci la Unlimited pentru mai mulți.");
  });
  it("Unlimited nu are limită, iar al doilea administrator nu ocupă loc la Basic", async () => {
    const u = await newAgency(640, "unlimited");
    for (let n = 1; n <= 12; n += 1) await attach(u.org, 6400 + n);
    expect(await usage(u.org)).toEqual({ plan: "unlimited", seat_limit: null, used: 12 });
    const b = await newAgency(660, "basic");
    await inactive(b.org, 6601, "agency_admin");
    await activate(b.org, 6601);
    expect(await usage(b.org)).toEqual({ plan: "basic", seat_limit: 5, used: 0 });
  });
  it("Basic cu un singur loc liber: două activări pornite împreună — una singură trece", async () => {
    const a = await newAgency(680, "basic");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 6800 + n);
    await inactive(a.org, 6811);
    await inactive(a.org, 6812);
    const results = await Promise.allSettled([6811, 6812].map((n) => activate(a.org, n)));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await usage(a.org)).used).toBe(5);
  });
  it("de la Pro la Basic se numără tot agenții, nu conturile", async () => {
    const a = await newAgency(700, "pro");
    for (let n = 1; n <= 5; n += 1) await attach(a.org, 7000 + n);
    await request(a.admin, "basic", "12m");
  });
});
