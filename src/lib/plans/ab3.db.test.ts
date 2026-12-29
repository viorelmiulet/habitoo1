// AB3 — administratorul intră în numărul de conturi al planului, în baza de date: migrarea reală AB3 peste AB1 și AB1b.
// Numai date inventate.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openAb1Db, type Ab1Db } from "./ab1-db";
import { PLAN_KEYS, planSeatLimitMessage, planSwitchRefusal } from "@/lib/plans";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SUPER = id(1);
const OVER = id(900), OVER_ADMIN = id(901);
const STARTS = "2027-01-10T00:00:00Z", YEAR = "2028-01-10T23:59:59Z";
const SOLO = "Planul Solo are un singur cont. Pentru mai mulți agenți, alege planul Basic.";
const basicFull = (used: number) => `Planul Basic are 5 conturi, inclusiv administratorul, iar agenția folosește deja ${used}. Pentru mai multe conturi, alege planul Pro.`;
const proFull = (used: number) => `Planul Pro are 10 conturi, inclusiv administratorul, iar agenția folosește deja ${used}. Pentru mai multe conturi, alege planul Unlimited.`;

let db: Ab1Db;
beforeAll(async () => {
  db = await openAb1Db(
    async (pg) => { await pg.exec(`insert into user_roles (user_id, role) values ('${SUPER}','superadmin');`); },
    // Sub regula veche (numai agenții se numărau): o agenție Basic cu administrator și cinci agenți, deci șase conturi.
    async (pg) => {
      await pg.exec(`insert into organizations (id, name, slug, plan, status, subscription_term, subscription_started_at, subscription_expires_at, is_trial)
        values ('${OVER}','Agenția Peste Limită','peste-limita','basic','active','12m','2026-12-01','2027-12-01',false);
        insert into profiles (id, organization_id, full_name, email) values ('${OVER_ADMIN}','${OVER}','Administrator Inventat','admin900@exemplu.test');
        insert into user_roles (user_id, organization_id, role) values ('${OVER_ADMIN}','${OVER}','agency_admin');`);
      for (let n = 1; n <= 5; n += 1) await pg.query("select public.team_attach_agent($1,$2,$3,$4,null)", [OVER, id(9010 + n), `Agent ${n}`, `agent90${n}@exemplu.test`]);
    },
  );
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
const deactivate = (n: number) => db.server("update profiles set is_active = false where id = $1", [id(n)]);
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

describe("AB3: textele sunt aceleași în baza de date și în aplicație", () => {
  it("limita, refuzul unui cont nou și refuzul unui plan prea mic", async () => {
    for (const key of ["solo", "basic", "pro"]) {
      expect((await db.server<{ m: string }>("select public.plan_seat_limit_message($1) m", [key]))[0]!.m).toBe(planSeatLimitMessage(key));
      expect((await db.server<{ m: string }>("select public.plan_seat_refusal($1, 7) m", [key]))[0]!.m).toBe(planSeatLimitMessage(key, 7));
      expect((await db.server<{ m: string }>("select public.plan_switch_refusal($1, 12) m", [key]))[0]!.m).toBe(planSwitchRefusal(key, 12));
    }
    expect(planSeatLimitMessage("solo", 1)).toBe(SOLO);
    expect(planSeatLimitMessage("basic", 5)).toBe(basicFull(5));
    expect(planSeatLimitMessage("pro", 10)).toBe(proFull(10));
  });
  it("numărătoarea este aceeași pentru orice plan cerut", async () => {
    const a = await newAgency(1000, "pro");
    await attach(a.org, 10001);
    for (const key of PLAN_KEYS) expect((await db.server<{ n: number }>("select public.plan_seats_used($1,$2) n", [a.org, key]))[0]!.n, key).toBe(2);
  });
});

describe("AB3: limita numără toate conturile active, cu administratorul", () => {
  it("Basic: administratorul plus patru agenți; al șaselea cont este refuzat", async () => {
    const a = await newAgency(1100, "basic");
    expect(await usage(a.org)).toEqual({ plan: "basic", seat_limit: 5, used: 1 });
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 11000 + n);
    expect(await usage(a.org)).toEqual({ plan: "basic", seat_limit: 5, used: 5 });
    expect(await db.refusal(() => attach(a.org, 11006))).toBe(basicFull(5));
    expect(await db.server("select 1 from profiles where id=$1", [id(11006)])).toEqual([]);
    expect(await db.server("select 1 from user_roles where user_id=$1", [id(11006)])).toEqual([]);
  });
  it("doi administratori se numără amândoi", async () => {
    const a = await newAgency(1120, "basic");
    await inactive(a.org, 11201, "agency_admin");
    await activate(a.org, 11201);
    expect((await usage(a.org)).used).toBe(2);
    for (let n = 1; n <= 3; n += 1) await attach(a.org, 11210 + n);
    expect((await usage(a.org)).used).toBe(5);
    expect(await db.refusal(() => attach(a.org, 11219))).toBe(basicFull(5));
    // Al treilea administrator este refuzat la fel ca un agent.
    await inactive(a.org, 11202, "agency_admin");
    expect(await db.refusal(() => activate(a.org, 11202))).toBe(basicFull(5));
  });
  it("Pro: zece conturi intră, al unsprezecelea este refuzat", async () => {
    const a = await newAgency(1140, "pro");
    for (let n = 1; n <= 9; n += 1) await attach(a.org, 11400 + n);
    expect(await usage(a.org)).toEqual({ plan: "pro", seat_limit: 10, used: 10 });
    expect(await db.refusal(() => attach(a.org, 11411))).toBe(proFull(10));
    expect(await accounts(a.org)).toBe(10);
  });
  it("Unlimited nu are limită", async () => {
    const a = await newAgency(1160, "unlimited");
    for (let n = 1; n <= 14; n += 1) await attach(a.org, 11600 + n);
    expect(await usage(a.org)).toEqual({ plan: "unlimited", seat_limit: null, used: 15 });
  });
  it("Solo rămâne cu un singur cont și cu același mesaj", async () => {
    const a = await newAgency(1180, "solo");
    expect(await usage(a.org)).toEqual({ plan: "solo", seat_limit: 1, used: 1 });
    expect(await db.refusal(() => attach(a.org, 11801))).toBe(SOLO);
    await inactive(a.org, 11802, "agency_admin");
    expect(await db.refusal(() => activate(a.org, 11802))).toBe(SOLO);
  });
  it("invitația trimisă de administrator ocupă un loc și este refuzată la limită", async () => {
    const a = await newAgency(1200, "basic");
    for (let n = 1; n <= 3; n += 1) await attach(a.org, 12000 + n);
    for (const n of [12011, 12012]) await db.server("insert into auth.users (id, email) values ($1,$2)", [id(n), `invitat${n}@exemplu.test`]);
    await db.as(a.admin, "select public.team_invite_agent($1,'Invitat Inventat',$2)", [`invitat12011@exemplu.test`, id(12011)]);
    expect((await usage(a.org)).used).toBe(5);
    expect(await db.refusal(() => db.as(a.admin, "select public.team_invite_agent($1,'Alt Invitat',$2)", [`invitat12012@exemplu.test`, id(12012)]))).toBe(basicFull(5));
  });
});

describe("AB3: dezactivare, reactivare, rol și scrieri pornite împreună", () => {
  it("contul dezactivat nu se numără; reactivarea lui cere un loc liber", async () => {
    const a = await newAgency(1300, "basic");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 13000 + n);
    await deactivate(13001);
    expect((await usage(a.org)).used).toBe(4);
    await attach(a.org, 13005);
    expect((await usage(a.org)).used).toBe(5);
    expect(await db.refusal(() => activate(a.org, 13001))).toBe(basicFull(5));
    await deactivate(13002);
    await activate(a.org, 13001);
    expect((await usage(a.org)).used).toBe(5);
    // Un cont deja activ nu se numără de două ori.
    await activate(a.org, 13001);
    expect((await usage(a.org)).used).toBe(5);
  });
  it("administratorul dezactivat și reactivat de sistem nu este refuzat cât are locul lui", async () => {
    const a = await newAgency(1320, "basic");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 13200 + n);
    await db.server("update profiles set is_active = false where id = $1", [a.admin]);
    await db.server("update profiles set is_active = true where id = $1", [a.admin]);
    expect((await usage(a.org)).used).toBe(5);
  });
  it("schimbarea rolului nu eliberează și nu ocupă niciun loc", async () => {
    const a = await newAgency(1340, "basic");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 13400 + n);
    await db.server("update user_roles set role = 'agency_admin' where user_id = $1", [id(13401)]);
    expect((await usage(a.org)).used).toBe(5);
    expect(await db.refusal(() => attach(a.org, 13409))).toBe(basicFull(5));
    await db.server("update user_roles set role = 'agent' where user_id = $1", [id(13401)]);
    await db.server("delete from user_roles where user_id = $1", [id(13402)]);
    expect((await usage(a.org)).used).toBe(5);
    expect(await db.refusal(() => attach(a.org, 13409))).toBe(basicFull(5));
  });
  it("un singur loc liber, două activări pornite împreună: una singură trece", async () => {
    const a = await newAgency(1360, "basic");
    for (let n = 1; n <= 3; n += 1) await attach(a.org, 13600 + n);
    await inactive(a.org, 13611);
    await inactive(a.org, 13612, "agency_admin");
    const results = await Promise.allSettled([13611, 13612].map((n) => activate(a.org, n)));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message).toBe(basicFull(5));
    expect((await usage(a.org)).used).toBe(5);
  });
  it("scrierile directe în tabel sunt și ele refuzate: rând nou, activare și mutare din altă agenție", async () => {
    const a = await newAgency(1380, "basic");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 13800 + n);
    const other = await newAgency(1390, "pro");
    await attach(other.org, 13901);
    await inactive(a.org, 13811);
    expect(await db.refusal(() => db.server("insert into profiles (id, organization_id, full_name, email) values ($1,$2,'Cont Direct','direct1380@exemplu.test')", [id(13812), a.org]))).toBe(basicFull(5));
    expect(await db.refusal(() => db.server("update profiles set is_active = true where id = $1", [id(13811)]))).toBe(basicFull(5));
    expect(await db.refusal(() => db.server("update profiles set organization_id = $1 where id = $2", [a.org, id(13901)]))).toBe(basicFull(5));
    expect(await accounts(a.org)).toBe(5);
    expect(await accounts(other.org)).toBe(2);
    // Mutarea într-o agenție cu loc liber trece.
    await db.server("update profiles set organization_id = $1 where id = $2", [other.org, id(13801)]);
    expect([await accounts(a.org), await accounts(other.org)]).toEqual([4, 3]);
  });
});

describe("AB3: agenția care era deja peste limită", () => {
  it("își păstrează toate conturile active după migrare", async () => {
    expect(await usage(OVER)).toEqual({ plan: "basic", seat_limit: 5, used: 6 });
    expect(await accounts(OVER)).toBe(6);
    expect((await db.server<{ n: number }>("select count(*)::int n from user_roles where organization_id=$1", [OVER]))[0]!.n).toBe(6);
  });
  it("nu poate adăuga, invita sau reactiva alte conturi, iar mesajul spune câte folosește", async () => {
    expect(await db.refusal(() => attach(OVER, 9020))).toBe(basicFull(6));
    await inactive(OVER, 9021);
    expect(await db.refusal(() => activate(OVER, 9021))).toBe(basicFull(6));
    expect(await accounts(OVER)).toBe(6);
  });
  it("conturile existente pot fi modificate, iar schimbarea rolului nu este refuzată", async () => {
    await db.server("update profiles set full_name = 'Agent Redenumit' where id = $1", [id(9011)]);
    await db.server("update user_roles set role = 'agency_admin' where user_id = $1", [id(9012)]);
    expect(await accounts(OVER)).toBe(6);
  });
  it("își poate reînnoi planul pe care îl are și poate trece pe unul mai mare", async () => {
    await approve((await request(OVER_ADMIN, "basic", "12m"))[0]!.id);
    expect([await plan(OVER), await accounts(OVER)]).toEqual(["basic", 6]);
    expect(await db.refusal(() => request(OVER_ADMIN, "solo", "12m"))).toBe(planSwitchRefusal("solo", 6));
  });
  it("un cont dezactivat de agenție nu mai poate fi reactivat cât rămâne peste sau la limită", async () => {
    await deactivate(9015);
    expect(await accounts(OVER)).toBe(5);
    expect(await db.refusal(() => activate(OVER, 9015))).toBe(basicFull(5));
  });
});

describe("AB3: trecerea pe un plan mai mic cu prea multe conturi", () => {
  const tooMany = "Planul Basic are 5 conturi, inclusiv administratorul, dar agenția are 6 conturi active, cu tot cu invitațiile în așteptare.";
  it("cererea agenției este refuzată și nu lasă nimic în urmă", async () => {
    const a = await newAgency(1500, "pro");
    for (let n = 1; n <= 5; n += 1) await attach(a.org, 15000 + n);
    expect(await db.refusal(() => request(a.admin, "basic", "12m"))).toBe(tooMany);
    expect(planSwitchRefusal("basic", 6)).toBe(tooMany);
    expect(await db.server("select 1 from subscription_requests where organization_id=$1", [a.org])).toEqual([]);
  });
  it("cu exact cinci conturi cererea trece și se aprobă", async () => {
    const a = await newAgency(1520, "pro");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 15200 + n);
    await approve((await request(a.admin, "basic", "12m"))[0]!.id);
    expect(await usage(a.org)).toEqual({ plan: "basic", seat_limit: 5, used: 5 });
  });
  it("un cont adăugat după cerere oprește aprobarea, iar planul rămâne cel vechi", async () => {
    const a = await newAgency(1540, "pro");
    for (let n = 1; n <= 4; n += 1) await attach(a.org, 15400 + n);
    const sub = (await request(a.admin, "basic", "12m"))[0]!.id;
    await attach(a.org, 15409);
    expect(await db.refusal(() => approve(sub))).toBe(tooMany);
    expect(await plan(a.org)).toBe("pro");
  });
  it("nici superadminul și nici sistemul nu pot schimba direct planul sub numărul de conturi", async () => {
    const a = await newAgency(1560, "unlimited");
    for (let n = 1; n <= 10; n += 1) await attach(a.org, 15600 + n);
    const refused = "Planul Pro are 10 conturi, inclusiv administratorul, dar agenția are 11 conturi active, cu tot cu invitațiile în așteptare.";
    expect(await db.refusal(() => db.as(SUPER, "update organizations set plan='pro' where id=$1", [a.org]))).toBe(refused);
    expect(await db.refusal(() => db.server("update organizations set plan='basic' where id=$1", [a.org]))).toBe(planSwitchRefusal("basic", 11));
    expect(await plan(a.org)).toBe("unlimited");
    await deactivate(15601);
    await db.as(SUPER, "update organizations set plan='pro' where id=$1", [a.org]);
    expect(await usage(a.org)).toEqual({ plan: "pro", seat_limit: 10, used: 10 });
  });
  it("rezumatul paginii „Abonament” spune conturile active, cu administratorul", async () => {
    const a = await newAgency(1580, "basic");
    await attach(a.org, 15801);
    await inactive(a.org, 15802);
    const rows = await db.as<{ s: { activeAgents: number; activeAccounts: number } }>(a.admin, "select public.subscription_request_summary() s");
    expect(rows[0]!.s).toMatchObject({ activeAgents: 2, activeAccounts: 2 });
  });
});
