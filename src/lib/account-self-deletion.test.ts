import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { agencyNameMatches, SELF_DELETION_TEXT, selfDeletionConfirmEmail, selfDeletionFinalEmail, selfDeletionView } from "@/lib/account-self-deletion";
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
