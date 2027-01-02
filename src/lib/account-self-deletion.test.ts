import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { agencyNameMatches, readAccessToken, SELF_DELETION_REAUTH_SECONDS, SELF_DELETION_TEXT, selfDeletionConfirmWith, selfDeletionConfirmEmail, selfDeletionFinalEmail, selfDeletionView } from "@/lib/account-self-deletion";
import {
  requestSelfDeletion,
  runSelfDeletionTick,
  SELF_DELETION_NO_HEIR,
  selfDeletionInfo,
  type SelfDeletionAccount,
  type SelfDeletionPorts,
  type SelfDeletionRequest,
  type SelfDeletionTickPorts,
} from "@/lib/account-self-deletion.server";

// Numai date inventate; niciun e-mail, nicio parolă reală și nicio bază de date.
const NOW = new Date("2026-12-31T08:00:00Z");
const AGENT = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const REQUEST = "33333333-3333-4333-8333-333333333333";

const account = (over: Partial<SelfDeletionAccount> = {}): SelfDeletionAccount => ({ email: "agent@agentie-exemplu.test", fullName: "Ana Exemplu", agencyName: "Agenția Exemplu", kind: "agent", hasAgency: true, heirId: ADMIN, ...over });

function ports(over: Partial<SelfDeletionPorts> & { account?: SelfDeletionPorts["account"] } = {}) {
  const calls: string[] = [];
  const mails: { to: string; subject: string; key: string }[] = [];
  const base: SelfDeletionPorts = {
    account: async () => account(),
    passwordTry: async () => true,
    verifyPassword: async (_email, password) => password === "parola-buna",
    // Cont obișnuit: are parolă Habitoo. Tokenurile de probă sunt cuvinte, nu tokenuri reale.
    signIn: async () => ({ password: true, google: false }),
    verifyReauth: async () => null,
    closeSession: async (token) => void calls.push(`close-session:${token}`),
    open: async (input) => {
      calls.push(`open:${input.userId}:${input.kind}:${input.executeDays}:${input.deadlineDays}`);
      return { id: input.id, user_id: input.userId, organization_id: "org", kind: input.kind, status: "pending", full_name: "Ana Exemplu", email: "agent@agentie-exemplu.test", agency_name: "Agenția Exemplu", deadline_at: "2027-01-30T08:00:00Z", job_id: null };
    },
    closeAccess: async (userId) => void calls.push(`close:${userId}`),
    sendEmail: async (to, mail, key) => {
      calls.push("email");
      mails.push({ to, subject: mail.subject, key });
      return true;
    },
    mark: async (_id, patch) => void calls.push(`mark:${Object.keys(patch).join(",")}`),
    now: () => NOW,
  };
  return { ports: { ...base, ...over }, calls, mails };
}

describe("IP2 — „Șterge contul”: cererea", () => {
  it("agentul vede urmările, termenul de 30 de zile și că datele rămân la agenție", async () => {
    const view = await selfDeletionInfo(ports().ports, AGENT);
    expect(view).toMatchObject({ state: "agent", refusal: null, agency: null, deadline: "30 ianuarie 2027" });
    const said = view.points.join(" ");
    expect(said).toContain("Accesul se închide imediat pe toate dispozitivele");
    expect(said).toContain("în cel mult 30 de zile, până la 30 ianuarie 2027");
    expect(said).toContain("rămân la Agenția Exemplu și trec la administratorul ei. Nimic nu se șterge și nu se retrage de pe portaluri.");
    expect(said).toContain("Primești un e-mail acum și unul când ștergerea s-a încheiat.");
  });

  it("cu parola corectă și confirmarea, accesul se închide imediat, înaintea e-mailului", async () => {
    const { ports: p, calls, mails } = ports();
    const answer = await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "parola-buna", accessToken: "tok" });
    expect(answer).toMatchObject({ done: true, title: "Contul a fost închis" });
    expect(answer.message).toContain("până la 30 ianuarie 2027");
    expect(calls).toEqual([`open:${AGENT}:agent:29:30`, `close:${AGENT}`, "email", "mark:confirm_email_at"]);
    expect(mails).toEqual([{ to: "agent@agentie-exemplu.test", subject: "Cererea de ștergere a contului Habitoo", key: `account-self-deletion:${REQUEST}:confirm` }]);
  });

  it("accesul se închide și când e-mailul nu poate pleca", async () => {
    const { ports: p, calls } = ports({ sendEmail: async () => Promise.reject(new Error("serviciu oprit")) });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "parola-buna" })).toMatchObject({ done: true });
    expect(calls).toEqual([`open:${AGENT}:agent:29:30`, `close:${AGENT}`]);
  });

  it("parola greșită sau prea multe încercări nu deschid nimic", async () => {
    const wrong = ports();
    expect(await requestSelfDeletion(wrong.ports, AGENT, { requestId: REQUEST, password: "alta" })).toEqual({ done: false, message: SELF_DELETION_TEXT.wrongPassword });
    expect(wrong.calls).toEqual([]);
    const many = ports({ passwordTry: async () => false });
    expect(await requestSelfDeletion(many.ports, AGENT, { requestId: REQUEST, password: "parola-buna" })).toEqual({ done: false, message: SELF_DELETION_TEXT.tooManyTries });
    expect(many.calls).toEqual([]);
  });

  it("un agent nu poate șterge alt cont: contul este mereu al celui conectat", async () => {
    const seen: string[] = [];
    const { ports: p, calls } = ports({ account: async (userId) => (seen.push(userId), account()) });
    // Un câmp în plus care numește alt cont nu ajunge nicăieri.
    await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "parola-buna", ...({ userId: ADMIN, targetId: ADMIN } as object) });
    expect(seen).toEqual([AGENT]);
    expect(calls.filter((c) => c.includes(ADMIN))).toEqual([]);
    expect(calls[0]).toBe(`open:${AGENT}:agent:29:30`);
    // Operația telefonului nu are niciun câmp pentru alt utilizator și ia contul din sesiune.
    const route = readFileSync("src/routes/api/public/mobile/account-deletion.ts", "utf8");
    const input = route.slice(route.indexOf("input: z.object({"), route.indexOf("output: z.object({ done"));
    expect(input).not.toMatch(/userId|targetId|email|organization/);
    expect(route).toContain("requestSelfDeletion(realSelfDeletionPorts(supabaseAdmin), userId,");
  });

  it("un cont de administrator al platformei nu se poate șterge din aplicație", async () => {
    const { ports: p, calls } = ports({ account: async () => account({ kind: "platform_admin" }) });
    expect((await selfDeletionInfo(p, AGENT)).refusal).toBe(SELF_DELETION_TEXT.platformAdmin);
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "parola-buna" })).toEqual({ done: false, message: SELF_DELETION_TEXT.platformAdmin });
    expect(calls).toEqual([]);
  });

  it("un agent fără administrator activ care să preia datele este trimis la echipa Habitoo", async () => {
    const { ports: p, calls } = ports({ account: async () => account({ heirId: null }) });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "parola-buna" })).toEqual({ done: false, message: SELF_DELETION_TEXT.noAdmin });
    expect(calls).toEqual([]);
  });

  it("refuzul bazei de date ajunge la om ca propoziție", async () => {
    const { ports: p, calls } = ports({ open: async () => Promise.reject(new Error("SELF_DELETE:changed")) });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "parola-buna" })).toEqual({ done: false, message: SELF_DELETION_TEXT.changed });
    expect(calls).toEqual([]);
  });
});

describe("IP2 — singurul administrator", () => {
  const sole = () => ports({ account: async () => account({ kind: "sole_admin", heirId: null }) });

  it("vede clar că cererea închide toată agenția și ce se păstrează prin lege", async () => {
    const view = await selfDeletionInfo(sole().ports, ADMIN);
    expect(view.state).toBe("sole_admin");
    expect(view.intro).toBe("Ești singurul administrator al agenției Agenția Exemplu. Cererea ta închide toată agenția, nu doar contul tău.");
    expect(view.agency).toEqual({ name: "Agenția Exemplu", label: "Numele agenției", hint: "Scrie „Agenția Exemplu” ca să confirmi că închizi agenția." });
    expect(view.points.join(" ")).toContain("Echipa Habitoo verifică cererea și șterge definitiv agenția și datele ei în cel mult 30 de zile");
    expect(view.kept).toContain("Documentele pe care legea ne obligă să le păstrăm");
    expect(view.button).toBe("Închide agenția și șterge contul");
  });

  it("confirmă separat, scriind numele agenției; fără el sau cu alt nume nu se deschide nimic", async () => {
    for (const agencyName of [undefined, "", "Altă Agenție"]) {
      const { ports: p, calls } = sole();
      expect(await requestSelfDeletion(p, ADMIN, { requestId: REQUEST, password: "parola-buna", agencyName })).toEqual({ done: false, message: SELF_DELETION_TEXT.agencyMismatch });
      expect(calls).toEqual([]);
    }
    const { ports: p, calls } = sole();
    const answer = await requestSelfDeletion(p, ADMIN, { requestId: REQUEST, password: "parola-buna", agencyName: " agenția  exemplu " });
    expect(answer).toMatchObject({ done: true });
    expect(answer.message).toContain("Accesul agenției a fost închis. Echipa Habitoo verifică cererea");
    expect(calls.slice(0, 2)).toEqual([`open:${ADMIN}:sole_admin:29:30`, `close:${ADMIN}`]);
    expect(agencyNameMatches("", "")).toBe(false);
  });
});

const request = (over: Partial<SelfDeletionRequest> = {}): SelfDeletionRequest => ({ id: REQUEST, user_id: AGENT, organization_id: "org", kind: "agent", status: "pending", full_name: "Ana Exemplu", email: "agent@agentie-exemplu.test", agency_name: "Agenția Exemplu", deadline_at: "2027-01-30T08:00:00Z", job_id: null, ...over });

function tick(over: Partial<SelfDeletionTickPorts> = {}) {
  const calls: string[] = [];
  const marks: Record<string, unknown>[] = [];
  const base: SelfDeletionTickPorts = {
    due: async () => [],
    open: async () => [],
    heir: async () => ADMIN,
    claim: async (id) => request({ id, status: "executing" }),
    startJob: async (userId, heirId) => (calls.push(`job:${userId}->${heirId}`), "job-1"),
    jobStatus: async () => "done",
    profileExists: async () => true,
    sendEmail: async (_to, mail) => (calls.push(`email:${mail.subject}`), true),
    mark: async (_id, patch) => void marks.push(patch),
    now: () => NOW,
  };
  return { ports: { ...base, ...over }, calls, marks };
}

describe("IP2 — ștergerea la termen", () => {
  it("o cerere de agent ajunsă la termen pornește jobul existent, cu datele predate administratorului", async () => {
    const t = tick({ due: async () => [request()] });
    expect(await runSelfDeletionTick(t.ports)).toEqual({ started: 1, finished: 0, failed: 0 });
    expect(t.calls).toEqual([`job:${AGENT}->${ADMIN}`]);
    expect(t.marks).toEqual([expect.objectContaining({ job_id: "job-1" })]);
  });

  it("cererea anulată nu se mai execută", async () => {
    // Anulată între citire și luarea în lucru: baza de date nu o mai dă.
    const t = tick({ due: async () => [request()], claim: async () => null });
    expect(await runSelfDeletionTick(t.ports)).toEqual({ started: 0, finished: 0, failed: 0 });
    expect(t.calls).toEqual([]);
    expect(t.marks).toEqual([]);
  });

  it("fără administrator activ, nimic nu se șterge și cererea rămâne la echipa Habitoo", async () => {
    const t = tick({ due: async () => [request()], heir: async () => null });
    expect(await runSelfDeletionTick(t.ports)).toEqual({ started: 0, finished: 0, failed: 1 });
    expect(t.calls).toEqual([]);
    expect(t.marks).toEqual([expect.objectContaining({ status: "failed", last_error: SELF_DELETION_NO_HEIR })]);
  });

  it("ștergerea automată folosește numai predarea către administrator, niciodată ștergerea datelor", () => {
    const source = readFileSync("src/lib/account-self-deletion.server.ts", "utf8");
    expect(source).toContain('kind: "user", targetId: userId, mode: "reassign", reassignToUserId: heirId');
    expect(source).not.toMatch(/mode: "delete"|kind: "organization"/);
    // Cererile luate automat: numai de agent, în așteptare, făcute din aplicație, ajunse la termen.
    expect(source).toContain('.eq("status", "pending").eq("kind", "agent").eq("source", "phone_app").lte("execute_after", now.toISOString())');
  });

  it("după ce contul a fost șters, omul primește e-mailul de final o singură dată, iar cererea nu-i mai păstrează numele și adresa", async () => {
    const t = tick({ open: async () => [request({ status: "executing", job_id: "job-1" })], profileExists: async () => false });
    expect(await runSelfDeletionTick(t.ports)).toEqual({ started: 0, finished: 1, failed: 0 });
    expect(t.calls).toEqual(["email:Contul tău Habitoo a fost șters"]);
    expect(t.marks).toEqual([expect.objectContaining({ status: "done", email: null, full_name: null, final_email_at: NOW.toISOString() })]);
  });

  it("cât timp contul există, cererea rămâne deschisă și nu pleacă niciun e-mail", async () => {
    const waiting = tick({ open: async () => [request({ kind: "sole_admin" }), request({ status: "executing", job_id: "job-1" })], jobStatus: async () => "running" });
    expect(await runSelfDeletionTick(waiting.ports)).toEqual({ started: 0, finished: 0, failed: 0 });
    expect(waiting.calls).toEqual([]);
    const broken = tick({ open: async () => [request({ status: "executing", job_id: "job-1" })], jobStatus: async () => "failed" });
    expect(await runSelfDeletionTick(broken.ports)).toEqual({ started: 0, finished: 0, failed: 1 });
    expect(broken.calls).toEqual([]);
  });
});

describe("IP2 — textele", () => {
  it("e-mailurile spun termenul, ce rămâne la agenție și cum se anulează, fără date în plus", () => {
    const confirm = selfDeletionConfirmEmail({ name: "Ana Exemplu", kind: "agent", agencyName: "Agenția Exemplu", deadlineAt: "2027-01-30T08:00:00Z" });
    expect(confirm.text).toContain("Bună, Ana,");
    expect(confirm.text).toContain("în cel mult 30 de zile, până la 30 ianuarie 2027");
    expect(confirm.text).toContain("rămân la Agenția Exemplu și trec la administratorul ei");
    expect(confirm.text).toContain("o anulăm");
    const sole = selfDeletionConfirmEmail({ name: null, kind: "sole_admin", agencyName: "Agenția Exemplu", deadlineAt: "2027-01-30T08:00:00Z" });
    expect(sole.text).toContain("singurul administrator al agenției Agenția Exemplu, așa că cererea închide toată agenția");
    expect(sole.text).toContain("Documentele pe care legea ne obligă să le păstrăm");
    expect(selfDeletionFinalEmail({ name: "Ana Exemplu", kind: "agent", agencyName: "Agenția Exemplu" }).text).toContain("au rămas la Agenția Exemplu");
  });

  it("un cont fără agenție nu promite predarea unor date", () => {
    const view = selfDeletionView({ state: "agent", agencyName: null, now: NOW });
    expect(view.points.join(" ")).toContain("Contul tău nu ține de o agenție");
  });
});

// Nimic din teste nu trimite e-mailuri reale: serviciul de e-mail nu este importat de testele de mai sus.
vi.mock("@/lib/service-email.server", () => ({
  sendServiceEmail: () => {
    throw new Error("Testele nu trimit e-mailuri.");
  },
}));

describe("DA6 — „Șterge contul” pe Android, cont cu parolă și cont numai cu Google", () => {
  const googleOnly = { signIn: async () => ({ password: false, google: true }) };
  const fresh = (userId = AGENT, secondsAgo = 30, sessionId = "sesiune-noua") => async () => ({ userId, authenticatedAt: new Date(NOW.getTime() - secondsAgo * 1000), sessionId });

  it("contul cu parolă vede pe Android același ecran ca pe iPhone și confirmă cu parola", async () => {
    const { ports: p, calls } = ports();
    const onIphone = await selfDeletionInfo(p, AGENT, { platform: "ios" });
    const onAndroid = await selfDeletionInfo(p, AGENT, { platform: "android" });
    expect(onAndroid).toEqual({ ...onIphone, confirmWith: "password" });
    expect(onIphone.confirmWith).toBeUndefined();
    expect(onAndroid.points.join(" ")).toContain("în cel mult 30 de zile");
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "parola-buna" })).toMatchObject({ done: true });
    expect(calls.slice(0, 2)).toEqual([`open:${AGENT}:agent:29:30`, `close:${AGENT}`]);
  });

  it("parola greșită sau lipsă nu deschide nimic; confirmarea cu Google nu ține loc de parolă la contul cu parolă", async () => {
    const { ports: p, calls } = ports({ verifyReauth: fresh() });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "alta" })).toEqual({ done: false, message: SELF_DELETION_TEXT.wrongPassword });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST })).toEqual({ done: false, message: SELF_DELETION_TEXT.passwordMissing });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, reauthToken: "dovada" })).toEqual({ done: false, message: SELF_DELETION_TEXT.passwordMissing });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, password: "alta", reauthToken: "dovada" })).toEqual({ done: false, message: SELF_DELETION_TEXT.wrongPassword });
    expect(calls).toEqual([]);
  });

  it("contul numai cu Google vede pe Android confirmarea cu Google, cu aceleași urmări; pe iPhone ecranul nu se schimbă", async () => {
    const { ports: p } = ports(googleOnly);
    const view = await selfDeletionInfo(p, AGENT, { platform: "android" });
    expect(view.confirmWith).toBe("google");
    expect(view.google).toEqual({ label: "Confirmă că ești tu", hint: SELF_DELETION_TEXT.googleHint, button: "Continuă cu Google", done: SELF_DELETION_TEXT.googleDone });
    expect(view.intro).toBe("De aici îți ștergi contul Habitoo. Citește ce se întâmplă, apoi confirmă cu contul Google.");
    const plain = await selfDeletionInfo(p, AGENT, { platform: "ios" });
    expect(view.points).toEqual(plain.points);
    expect(view.kept).toBe(plain.kept);
    expect(plain.confirmWith).toBeUndefined();
    expect(plain.google).toBeUndefined();
    expect(selfDeletionConfirmWith({ password: false, google: true }, "ios")).toBe("password");
    expect(selfDeletionConfirmWith({ password: true, google: true }, "android")).toBe("password");
    expect(selfDeletionConfirmWith(null, "android")).toBe("password");
    // Dacă felul contului nu se poate citi, ecranul rămâne cel cu parolă.
    const broken = ports({ signIn: async () => Promise.reject(new Error("x")) });
    expect((await selfDeletionInfo(broken.ports, AGENT, { platform: "android" })).confirmWith).toBe("password");
  });

  it("contul numai cu Google, cu intrarea făcută din nou acum: accesul se închide pe loc, ca la parolă", async () => {
    const { ports: p, calls, mails } = ports({ ...googleOnly, verifyReauth: fresh() });
    const answer = await requestSelfDeletion(p, AGENT, { requestId: REQUEST, reauthToken: "dovada", accessToken: "sesiunea-mea" });
    expect(answer).toMatchObject({ done: true, title: "Contul a fost închis" });
    expect(calls.slice(0, 3)).toEqual([`open:${AGENT}:agent:29:30`, `close:${AGENT}`, "email"]);
    expect(calls.some((call) => call.startsWith("close-session"))).toBe(false);
    expect(mails).toHaveLength(1);
  });

  it("reautentificarea expirată, fără dată sau nevalidă este refuzată și sesiunea ei se închide", async () => {
    const old = ports({ ...googleOnly, verifyReauth: fresh(AGENT, SELF_DELETION_REAUTH_SECONDS + 1) });
    expect(await requestSelfDeletion(old.ports, AGENT, { requestId: REQUEST, reauthToken: "veche", accessToken: "sesiunea-mea" })).toEqual({ done: false, message: SELF_DELETION_TEXT.reauthExpired });
    expect(old.calls).toEqual(["close-session:veche"]);
    const edge = ports({ ...googleOnly, verifyReauth: fresh(AGENT, SELF_DELETION_REAUTH_SECONDS) });
    expect(await requestSelfDeletion(edge.ports, AGENT, { requestId: REQUEST, reauthToken: "la-limita" })).toMatchObject({ done: true });
    const undated = ports({ ...googleOnly, verifyReauth: async () => ({ userId: AGENT, authenticatedAt: null, sessionId: "s" }) });
    expect(await requestSelfDeletion(undated.ports, AGENT, { requestId: REQUEST, reauthToken: "fara-data" })).toEqual({ done: false, message: SELF_DELETION_TEXT.reauthExpired });
    const bad = ports({ ...googleOnly, verifyReauth: async () => null });
    expect(await requestSelfDeletion(bad.ports, AGENT, { requestId: REQUEST, reauthToken: "stricata" })).toEqual({ done: false, message: SELF_DELETION_TEXT.reauthFailed });
    expect(bad.calls).toEqual([]);
    // Sesiunea veche a celui conectat, trimisă drept dovadă, este refuzată fără să fie închisă.
    const own = ports({ ...googleOnly, verifyReauth: fresh(AGENT, 3600) });
    expect(await requestSelfDeletion(own.ports, AGENT, { requestId: REQUEST, reauthToken: "sesiunea-mea", accessToken: "sesiunea-mea" })).toEqual({ done: false, message: SELF_DELETION_TEXT.reauthExpired });
    expect(own.calls).toEqual([]);
  });

  it("reautentificarea făcută cu alt cont Google este refuzată, oricât de proaspătă", async () => {
    const { ports: p, calls } = ports({ ...googleOnly, verifyReauth: fresh(ADMIN, 5) });
    expect(await requestSelfDeletion(p, AGENT, { requestId: REQUEST, reauthToken: "alt-cont", accessToken: "sesiunea-mea" })).toEqual({ done: false, message: SELF_DELETION_TEXT.reauthOtherAccount });
    expect(calls).toEqual(["close-session:alt-cont"]);
  });

  it("fără nicio dovadă, contul numai cu Google este trimis să confirme; prea multe încercări opresc și confirmarea cu Google", async () => {
    const none = ports(googleOnly);
    expect(await requestSelfDeletion(none.ports, AGENT, { requestId: REQUEST })).toEqual({ done: false, message: SELF_DELETION_TEXT.passwordMissing });
    const many = ports({ ...googleOnly, passwordTry: async () => false, verifyReauth: fresh() });
    expect(await requestSelfDeletion(many.ports, AGENT, { requestId: REQUEST, reauthToken: "dovada" })).toEqual({ done: false, message: SELF_DELETION_TEXT.tooManyTries });
    expect(many.calls).toEqual([]);
  });

  it("singurul administrator cu cont numai Google scrie tot numele agenției; administratorul platformei rămâne refuzat", async () => {
    const sole = () => ports({ ...googleOnly, verifyReauth: fresh(ADMIN), account: async () => account({ kind: "sole_admin", heirId: null }) });
    const view = await selfDeletionInfo(sole().ports, ADMIN, { platform: "android" });
    expect(view).toMatchObject({ state: "sole_admin", confirmWith: "google", button: "Închide agenția și șterge contul" });
    expect(view.intro).toContain("Ești singurul administrator al agenției Agenția Exemplu.");
    expect(view.agency?.name).toBe("Agenția Exemplu");
    const wrong = sole();
    expect(await requestSelfDeletion(wrong.ports, ADMIN, { requestId: REQUEST, reauthToken: "dovada", agencyName: "Altă Agenție" })).toEqual({ done: false, message: SELF_DELETION_TEXT.agencyMismatch });
    expect(wrong.calls).toEqual([]);
    const right = sole();
    expect(await requestSelfDeletion(right.ports, ADMIN, { requestId: REQUEST, reauthToken: "dovada", agencyName: "Agenția Exemplu" })).toMatchObject({ done: true });
    expect(right.calls.slice(0, 2)).toEqual([`open:${ADMIN}:sole_admin:29:30`, `close:${ADMIN}`]);
    const platform = ports({ ...googleOnly, verifyReauth: fresh(), account: async () => account({ kind: "platform_admin" }) });
    const refused = await selfDeletionInfo(platform.ports, AGENT, { platform: "android" });
    expect(refused).toMatchObject({ refusal: SELF_DELETION_TEXT.platformAdmin });
    expect(refused.confirmWith).toBeUndefined();
    expect(await requestSelfDeletion(platform.ports, AGENT, { requestId: REQUEST, reauthToken: "dovada" })).toEqual({ done: false, message: SELF_DELETION_TEXT.platformAdmin });
    expect(platform.calls).toEqual([]);
  });

  it("momentul intrării se citește din token: reînnoirea sesiunii nu este o intrare", () => {
    const token = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;
    expect(readAccessToken(token({ session_id: "s1", amr: [{ method: "oauth", timestamp: 1000 }, { method: "token_refresh", timestamp: 9000 }] }))).toEqual({ sessionId: "s1", authenticatedAt: 1000 });
    expect(readAccessToken(token({ amr: [{ method: "anonymous", timestamp: 5 }] }))).toEqual({ sessionId: null, authenticatedAt: null });
    expect(readAccessToken("nu-este-token")).toEqual({ sessionId: null, authenticatedAt: null });
    expect(readAccessToken(null)).toEqual({ sessionId: null, authenticatedAt: null });
    // Serverul verifică tokenul la serverul de autentificare înainte de a citi ceva din el.
    const server = readFileSync("src/lib/account-self-deletion.server.ts", "utf8");
    const verify = server.slice(server.indexOf("verifyReauth: async (token)"), server.indexOf("closeSession: async"));
    expect(verify.indexOf("admin.auth.getUser(token)")).toBeLessThan(verify.indexOf("readAccessToken(token)"));
    expect(verify).toContain("if (found.error || !found.data?.user?.id) return null;");
  });

  it("operația telefonului: numai câmpuri adăugate, parola a rămas acceptată, contul vine tot din sesiune", () => {
    const contract = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { operations: { name: string; input?: { required?: string[]; properties: Record<string, unknown> }; output: { required?: string[]; properties: Record<string, unknown> } }[] };
    const ask = contract.operations.find((operation) => operation.name === "requestMobileAccountDeletion")!;
    expect(Object.keys(ask.input!.properties).sort()).toEqual(["agencyName", "confirmed", "password", "reauthToken", "requestId"]);
    expect(ask.input!.required?.sort()).toEqual(["confirmed", "requestId"]);
    const view = contract.operations.find((operation) => operation.name === "getMobileAccountDeletion")!;
    expect(view.output.required).not.toContain("confirmWith");
    expect(view.output.required).not.toContain("google");
    for (const field of ["state", "title", "refusal", "intro", "points", "kept", "deadline", "passwordLabel", "passwordHint", "agency", "confirm", "button", "cancel"]) expect(view.output.required).toContain(field);
  });

  it("politica de confidențialitate: ancoră stabilă, iPhone și Android, ce se șterge și calea prin e-mail; documentul Google Play dă linkul", () => {
    const policy = readFileSync("src/routes/politica-de-confidentialitate.tsx", "utf8");
    const section = policy.slice(policy.indexOf('id: "stergerea-contului"'), policy.indexOf('title: "Localizarea datelor"'));
    expect(section).toContain('title: "Ștergerea contului din aplicație"');
    const text = section.replace(/\s+/g, " ");
    expect(text).toContain("pentru iPhone și pentru Android");
    expect(text).toContain("(nume, e-mail, telefon, fotografie) se șterg în cel mult 30 de zile");
    expect(text).toContain("rămân la ea și trec la administratorul ei");
    expect(text).toContain("Fără aplicație.");
    expect(text).toContain("mailto:contact@habitoo.ro");
    expect(text).not.toContain("Dacă nu folosești aplicația pentru iPhone");
    expect(readFileSync("src/components/marketing/LegalPage.tsx", "utf8")).toContain("id={s.id ??");
    const doc = readFileSync("docs/google-play-siguranta-datelor.md", "utf8");
    expect(doc).toContain("| Do you provide a way for users to request that their data is deleted? | **Yes**");
    expect(doc).toContain("https://www.habitoo.ro/politica-de-confidentialitate#stergerea-contului");
    expect(doc).not.toContain("rândul există numai pe iPhone");
  });
});
