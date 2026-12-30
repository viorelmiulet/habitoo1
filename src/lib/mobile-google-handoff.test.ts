/**
 * GL2/GL3 — predarea sesiunii de la pagina de intrare către telefon. Baza de date este PostgreSQL local (PGlite)
 * cu migrarea reală; conturile, secretele și tokenurile sunt inventate. Nimic nu atinge baza reală sau Google.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  HANDOFF_ANDROID_PACKAGE,
  HANDOFF_APP_SCHEME,
  HANDOFF_EXPIRED,
  HANDOFF_LOCKED,
  HANDOFF_PAGE_PATH,
  HANDOFF_REFUSED,
  HANDOFF_WRONG_CODE,
  SHORT_CODE_ALPHABET,
  formatShortCode,
  handoffAppLink,
  handoffIntentLink,
  type HandoffDetail,
  type HandoffStep,
  isLinkCode,
  normalizeShortCode,
} from "./mobile-google-handoff";
import { depositHandoff, handoffAttemptId, readHandoffStep, recordHandoffStep, redeemHandoff, sha256Hex, type HandoffDeps, type HandoffStore } from "./mobile-google-handoff.server";
import { phoneLinkBaseFor, phonePageUrl } from "./mobile-links";

const MIGRATION = "drizzle/migrations/0455_gl2_mobile_sign_in_handoffs.sql";
const STEP_MIGRATION = "drizzle/migrations/0470_gl3_mobile_handoff_step_limit.sql";
const USER = "11111111-1111-4111-8111-111111111111";
const ACCESS = "inventat.acces.token";
const REFRESH = "inventat-reimprospatare";
const SECRET_A = "a".repeat(64);
const SECRET_B = "b".repeat(64);

let pg: PGlite;
let deps: HandoffDeps;
/** Ce a ajuns în jurnal în testul curent. */
let logged: Array<{ attempt: string; step: HandoffStep; detail: HandoffDetail | undefined }> = [];

async function rows(): Promise<Array<Record<string, unknown>>> {
  return (await pg.query<Record<string, unknown>>("select * from public.mobile_sign_in_handoffs")).rows;
}

const store: HandoffStore = {
  async deposit(row) {
    await pg.query("select public.mobile_handoff_deposit($1,$2,$3,$4,$5,$6)", [row.challenge, row.linkHash, row.shortHash, row.cipher, row.userId, row.ttlSeconds]);
  },
  async redeem(input) {
    const { rows: out } = await pg.query<{ r: { status: string; cipher?: string } }>("select public.mobile_handoff_redeem($1,$2,$3) as r", [input.challenge, input.codeHash, input.short]);
    const answer = out[0]?.r ?? { status: "missing" };
    if (answer.status === "ok" && answer.cipher) return { status: "ok", cipher: answer.cipher };
    return { status: answer.status === "locked" ? "locked" : answer.status === "wrong" ? "wrong" : "missing" };
  },
};

async function deposit(secret = SECRET_A) {
  const result = await depositHandoff(deps, { challenge: await sha256Hex(secret), accessToken: ACCESS, refreshToken: REFRESH });
  if (!result.ok) throw new Error("depunerea trebuia să reușească");
  return result;
}

/** Un cod scurt sigur greșit, cu forma bună. */
function otherShort(code: string): string {
  const first = code[0] === "A" ? "B" : "A";
  return first + code.slice(1);
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec("create role authenticated; create role anon; create role service_role;");
  await pg.exec(readFileSync(MIGRATION, "utf8").replaceAll("--> statement-breakpoint", ""));
  await pg.exec(readFileSync(STEP_MIGRATION, "utf8").replaceAll("--> statement-breakpoint", ""));
  deps = {
    key: "cheie-inventata-de-test",
    store,
    verify: async (token) => (token === ACCESS ? { userId: USER, email: "ana@agentie-inventata.ro" } : null),
    log: (attempt, step, detail) => void logged.push({ attempt, step, detail }),
  };
});

beforeEach(async () => {
  await pg.exec("delete from public.mobile_sign_in_handoffs; delete from public.mobile_sign_in_step_counts;");
  logged = [];
});

describe("depunerea sesiunii de către pagină", () => {
  it("răspunde cu contul și codurile, niciodată cu sesiunea, și păstrează sesiunea numai criptată", async () => {
    const result = await deposit();
    expect(result.email).toBe("ana@agentie-inventata.ro");
    expect(isLinkCode(result.linkCode)).toBe(true);
    expect(normalizeShortCode(result.shortCode)).toBe(result.shortCode);
    expect([...result.shortCode].every((char) => SHORT_CODE_ALPHABET.includes(char))).toBe(true);
    expect(result.seconds).toBe(120);
    expect(JSON.stringify(result)).not.toContain(ACCESS);
    expect(JSON.stringify(result)).not.toContain(REFRESH);
    const [row] = await rows();
    const stored = JSON.stringify(row);
    for (const secret of [ACCESS, REFRESH, result.linkCode, result.shortCode, SECRET_A]) expect(stored).not.toContain(secret);
    const life = new Date(String(row?.["expires_at"])).getTime() - new Date(String(row?.["created_at"])).getTime();
    expect(life).toBeLessThanOrEqual(120_000);
    expect(life).toBeGreaterThan(110_000);
  });

  it("refuză o sesiune care nu e valabilă și o amprentă fără forma ei", async () => {
    const challenge = await sha256Hex(SECRET_A);
    expect(await depositHandoff(deps, { challenge, accessToken: "alt.token.inventat", refreshToken: REFRESH })).toEqual({ ok: false, status: 401 });
    expect(await depositHandoff(deps, { challenge, accessToken: "", refreshToken: REFRESH })).toEqual({ ok: false, status: 401 });
    expect(await depositHandoff(deps, { challenge: "nu-e-amprenta", accessToken: ACCESS, refreshToken: REFRESH })).toEqual({ ok: false, status: 400 });
    expect(await depositHandoff(deps, { challenge, accessToken: ACCESS, refreshToken: undefined })).toEqual({ ok: false, status: 400 });
    expect(await rows()).toHaveLength(0);
  });

  it("o a doua alegere de cont de pe același telefon înlocuiește cererea veche", async () => {
    const first = await deposit();
    const second = await deposit();
    expect(await rows()).toHaveLength(1);
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: first.linkCode })).accessToken).toBeNull();
    await deposit();
    expect(second.linkCode).not.toBe(first.linkCode);
  });
});

describe("ridicarea sesiunii de către telefon", () => {
  it("codul din link, cu secretul telefonului, dă sesiunea o singură dată", async () => {
    const { linkCode } = await deposit();
    expect(await redeemHandoff(deps, { secret: SECRET_A, code: linkCode })).toEqual({ accessToken: ACCESS, refreshToken: REFRESH, message: null, canRetry: false });
    expect(await rows()).toHaveLength(0);
    expect(await redeemHandoff(deps, { secret: SECRET_A, code: linkCode })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_EXPIRED, canRetry: false });
  });

  it("codul scurt merge scris cu litere mici și cu liniuță, tot o singură dată", async () => {
    const { shortCode } = await deposit();
    const typed = formatShortCode(shortCode).toLowerCase();
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: ` ${typed} ` })).accessToken).toBe(ACCESS);
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: shortCode })).message).toBe(HANDOFF_EXPIRED);
  });

  it("un cod expirat nu mai dă nimic și rândul dispare", async () => {
    const { linkCode, shortCode } = await deposit();
    await pg.exec("update public.mobile_sign_in_handoffs set expires_at = now() - interval '1 second'");
    expect(await redeemHandoff(deps, { secret: SECRET_A, code: shortCode })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_EXPIRED, canRetry: false });
    expect(await rows()).toHaveLength(0);
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: linkCode })).accessToken).toBeNull();
  });

  it("curățarea șterge rândurile expirate și le lasă pe celelalte", async () => {
    await deposit(SECRET_A);
    await deposit(SECRET_B);
    await pg.query("update public.mobile_sign_in_handoffs set expires_at = now() - interval '1 second' where challenge = $1", [await sha256Hex(SECRET_A)]);
    await pg.exec("select public.mobile_handoff_sweep()");
    const left = await rows();
    expect(left).toHaveLength(1);
    expect(left[0]?.["challenge"]).toBe(await sha256Hex(SECRET_B));
  });

  it("de pe alt telefon nu merge nici codul din link, nici cel scurt", async () => {
    const { linkCode, shortCode } = await deposit(SECRET_A);
    expect(await redeemHandoff(deps, { secret: SECRET_B, code: linkCode })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_REFUSED, canRetry: false });
    expect(await redeemHandoff(deps, { secret: SECRET_B, code: shortCode })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_EXPIRED, canRetry: false });
    // Încercarea străină s-a numărat, iar telefonul care a pornit cererea intră în continuare.
    expect((await rows())[0]?.["attempts"]).toBe(1);
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: shortCode })).accessToken).toBe(ACCESS);
  });

  it("un secret fără forma lui este refuzat fără să atingă baza", async () => {
    const { shortCode } = await deposit();
    expect(await redeemHandoff(deps, { secret: "secret-gresit", code: shortCode })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_REFUSED, canRetry: false });
    expect((await rows())[0]?.["attempts"]).toBe(0);
  });

  it("a cincea încercare greșită închide cererea; codul bun nu mai merge după aceea", async () => {
    const { shortCode } = await deposit();
    const wrong = otherShort(shortCode);
    for (let i = 1; i <= 4; i++) {
      expect(await redeemHandoff(deps, { secret: SECRET_A, code: wrong })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_WRONG_CODE, canRetry: true });
      expect((await rows())[0]?.["attempts"]).toBe(i);
    }
    expect(await redeemHandoff(deps, { secret: SECRET_A, code: wrong })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_LOCKED, canRetry: false });
    expect(await rows()).toHaveLength(0);
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: shortCode })).message).toBe(HANDOFF_EXPIRED);
  });

  it("un text care nu are forma unui cod nu consumă încercări", async () => {
    await deposit();
    expect(await redeemHandoff(deps, { secret: SECRET_A, code: "abc" })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_WRONG_CODE, canRetry: true });
    expect((await rows())[0]?.["attempts"]).toBe(0);
  });

  it("o sesiune criptată cu altă cheie sau mutată la altă cerere nu se deschide", async () => {
    const { linkCode } = await deposit();
    expect(await redeemHandoff({ key: "alta-cheie", store }, { secret: SECRET_A, code: linkCode })).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_REFUSED, canRetry: false });
    const moved = await deposit(SECRET_A);
    await pg.query("update public.mobile_sign_in_handoffs set challenge = $1", [await sha256Hex(SECRET_B)]);
    expect((await redeemHandoff(deps, { secret: SECRET_B, code: moved.linkCode })).accessToken).toBeNull();
  });
});

describe("accesul la tabel și ce pleacă spre telefon", () => {
  it("tabelul are protecția pe rânduri pornită, fără nicio politică, iar funcțiile sunt numai ale serverului", () => {
    const sql = readFileSync(MIGRATION, "utf8");
    expect(sql).toContain("alter table public.mobile_sign_in_handoffs enable row level security");
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/grant[^;]*mobile_sign_in_handoffs[^;]*(anon|authenticated)/i);
    expect(sql.match(/revoke all on function/g)).toHaveLength(3);
  });

  it("linkul butonului poartă numai codul și începutul amprentei cererii", async () => {
    const challenge = await sha256Hex(SECRET_A);
    const link = handoffAppLink("cod_de-unica.folosinta", challenge);
    expect(link).toBe(`${HANDOFF_APP_SCHEME}://google-return?code=cod_de-unica.folosinta&r=${challenge.slice(0, 16)}`);
    const app = JSON.parse(readFileSync("expo/app.json", "utf8")) as { expo: { scheme: string } };
    expect(HANDOFF_APP_SCHEME).toBe(app.expo.scheme);
  });

  it("aplicația primește adresa paginii pe domeniul CRM când site-ul e publicat și pe previzualizare altfel", () => {
    const published = phoneLinkBaseFor("https://project--0ed0592c-57ac-4230-b7c4-f4a2bb5746c5.lovable.app/api/public/mobile/links", "https://habitoocrm.lovable.app");
    expect(phonePageUrl(published, HANDOFF_PAGE_PATH)).toBe("https://crm.habitoo.ro/intrare-aplicatie");
    const preview = phoneLinkBaseFor("https://project--0ed0592c-57ac-4230-b7c4-f4a2bb5746c5-dev.lovable.app/x", "https://id-preview--0ed0592c-57ac-4230-b7c4-f4a2bb5746c5.lovable.app");
    expect(phonePageUrl(preview, HANDOFF_PAGE_PATH)).toBe("https://id-preview--0ed0592c-57ac-4230-b7c4-f4a2bb5746c5.lovable.app/intrare-aplicatie");
  });

  it("cererea trimisă de aplicație: operația de ridicare e publică, cu secret și cod, iar linkurile poartă adresa paginii", () => {
    const contract = JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { operations: unknown };
    const list = Array.isArray(contract.operations) ? contract.operations : Object.entries(contract.operations as Record<string, object>).map(([name, op]) => ({ name, ...op }));
    const redeem = JSON.stringify(list.find((op) => (op as { name?: string }).name === "redeemMobileGoogleSignIn"));
    for (const field of ["secret", "code", "accessToken", "refreshToken", "message", "canRetry"]) expect(redeem).toContain(field);
    expect(JSON.stringify(list.find((op) => (op as { name?: string }).name === "getMobileLinks"))).toContain("googleSignInUrl");
    expect(JSON.stringify(list.find((op) => (op as { name?: string }).name === "checkMobileSignIn"))).toContain("allowed");
  });

  it("serverul nu scrie în jurnal nimic din cerere și nu creează sesiuni", () => {
    const core = readFileSync("src/lib/mobile-google-handoff.server.ts", "utf8");
    // Singura scriere în jurnal este rândul pasului: identificatorul scurt, pasul și un cod din listă.
    expect(core.match(/console\.\w+\([^)]*\)\)?/g)).toEqual(["console.log(handoffStepLine(attempt, step, detail))"]);
    for (const file of ["src/routes/intrare-aplicatie.ts", "src/routes/api/mobile-google-handoff-step.ts", "src/lib/mobile-google-handoff.ts"]) {
      expect(readFileSync(file, "utf8")).not.toMatch(/console\./);
    }
    expect(core).not.toMatch(/auth\.admin|signInWith|refreshSession|setSession/);
    const route = readFileSync("src/routes/api/mobile-google-handoff.ts", "utf8");
    expect(route.match(/console\.\w+\([^)]*\)/g)).toEqual(['console.error("[mobile-google-handoff] deposit failed", error instanceof Error ? error.name : "error")']);
  });
});

describe("GL3 — linkul sosit de două ori și cererea expirată", () => {
  it("al doilea link, după o intrare reușită, este refuzat fără să atingă altceva", async () => {
    const { linkCode, shortCode } = await deposit();
    const first = await redeemHandoff(deps, { secret: SECRET_A, code: linkCode });
    expect(first.accessToken).toBe(ACCESS);
    // Același link ajunge încă o dată (fereastra și ruta aplicației, sau deschiderea automată și butonul).
    const second = await redeemHandoff(deps, { secret: SECRET_A, code: linkCode });
    expect(second).toEqual({ accessToken: null, refreshToken: null, message: HANDOFF_EXPIRED, canRetry: false });
    // Nici codul scurt al aceleiași cereri nu mai dă sesiunea a doua oară.
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: shortCode })).accessToken).toBeNull();
    // Sesiunea primită prima dată rămâne a telefonului: serverul nu o revocă și nu păstrează nimic din ea.
    expect(first.refreshToken).toBe(REFRESH);
    expect(await rows()).toHaveLength(0);
    const attempt = await handoffAttemptId(await sha256Hex(SECRET_A));
    expect(logged).toEqual([
      { attempt, step: "deposited", detail: undefined },
      { attempt, step: "picked_link", detail: undefined },
      { attempt, step: "refused", detail: "missing" },
      { attempt, step: "refused", detail: "missing" },
    ]);
  });

  it("al doilea link nu strică o cerere nouă a aceluiași telefon, pornită între timp", async () => {
    const old = await deposit(SECRET_A);
    await redeemHandoff(deps, { secret: SECRET_A, code: old.linkCode });
    const fresh = await deposit(SECRET_A);
    // Linkul vechi sosește din nou: consumă cel mult o încercare, iar cererea nouă rămâne bună.
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: old.linkCode })).accessToken).toBeNull();
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: fresh.linkCode })).accessToken).toBe(ACCESS);
  });

  it("cerere expirată: după două minute nici linkul, nici codul nu mai dau nimic, iar jurnalul spune motivul", async () => {
    const { linkCode, shortCode } = await deposit();
    await pg.exec("update public.mobile_sign_in_handoffs set expires_at = now() - interval '1 second'");
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: linkCode })).message).toBe(HANDOFF_EXPIRED);
    expect((await redeemHandoff(deps, { secret: SECRET_A, code: shortCode })).message).toBe(HANDOFF_EXPIRED);
    expect(logged.slice(1).map((line) => `${line.step}:${line.detail}`)).toEqual(["refused:missing", "refused:missing"]);
  });

  it("linkul în forma intent duce la aplicație aceeași adresă ca linkul obișnuit, cu pachetul din app.json", async () => {
    const challenge = await sha256Hex(SECRET_A);
    const link = handoffIntentLink("L".repeat(43), challenge);
    const app = JSON.parse(readFileSync("expo/app.json", "utf8")) as { expo: { android: { package: string } } };
    expect(HANDOFF_ANDROID_PACKAGE).toBe(app.expo.android.package);
    expect(link.endsWith(`#Intent;scheme=${HANDOFF_APP_SCHEME};package=${HANDOFF_ANDROID_PACKAGE};end`)).toBe(true);
    expect(`${HANDOFF_APP_SCHEME}${(link.split("#")[0] ?? "").slice("intent".length)}`).toBe(handoffAppLink("L".repeat(43), challenge));
    // Aplicația instalată citește `code` și `r` din adresă și așteaptă linkul sub schema ei și ruta google-return.
    expect(readFileSync("expo/app/google-return.tsx", "utf8")).toContain("useLocalSearchParams<{ code?: string; r?: string }>()");
    expect(readFileSync("expo/lib/google-sign-in-phone.ts", "utf8")).toContain('export const GOOGLE_RETURN_ROUTE = "google-return"');
  });
});

describe("GL3 — jurnalul pașilor", () => {
  const allowed = async (attempt: string) => (await pg.query<{ ok: boolean }>("select public.mobile_handoff_step_allow($1) as ok", [attempt])).rows[0]?.ok === true;
  const lines: string[] = [];
  const stepDeps = { allowed, log: (attempt: string, step: HandoffStep, detail?: HandoffDetail) => void lines.push(`${attempt} ${step} ${detail ?? ""}`.trim()) };

  beforeEach(() => {
    lines.length = 0;
  });

  it("identificatorul încercării este scurt, același pentru pagină și telefon, și nu este o parte a cererii", async () => {
    const challenge = await sha256Hex(SECRET_A);
    const attempt = await handoffAttemptId(challenge);
    expect(attempt).toMatch(/^[0-9a-f]{8}$/);
    expect(challenge).not.toContain(attempt);
    expect(SECRET_A).not.toContain(attempt);
    expect(await handoffAttemptId(await sha256Hex(SECRET_B))).not.toBe(attempt);
  });

  it("fiecare pas al serverului scrie numai identificatorul, pasul și motivul, niciodată date din cerere", async () => {
    const { linkCode, shortCode } = await deposit();
    await redeemHandoff(deps, { secret: SECRET_A, code: otherShort(shortCode) });
    await redeemHandoff(deps, { secret: SECRET_A, code: "ana@agentie-inventata.ro" });
    await redeemHandoff(deps, { secret: "ana@agentie-inventata.ro", code: linkCode });
    await redeemHandoff(deps, { secret: SECRET_A, code: shortCode });
    await depositHandoff(deps, { challenge: await sha256Hex(SECRET_A), accessToken: "alt.token.inventat", refreshToken: REFRESH });
    await depositHandoff(deps, { challenge: "ana@agentie-inventata.ro", accessToken: ACCESS, refreshToken: REFRESH });
    const attempt = await handoffAttemptId(await sha256Hex(SECRET_A));
    expect(logged.map((line) => `${line.attempt} ${line.step} ${line.detail ?? ""}`.trim())).toEqual([
      `${attempt} deposited`,
      `${attempt} refused wrong`,
      `${attempt} refused bad_code`,
      "-------- refused bad_secret",
      `${attempt} picked_code`,
      `${attempt} refused bad_session`,
      "-------- refused bad_request",
    ]);
    const everything = JSON.stringify(logged);
    for (const secret of [ACCESS, REFRESH, linkCode, shortCode, SECRET_A, await sha256Hex(SECRET_A), USER, "ana@", "agentie-inventata"]) expect(everything).not.toContain(secret);
  });

  it("punctul care primește pașii acceptă numai valori din lista fixă", async () => {
    expect(readHandoffStep(JSON.stringify({ t: "ab12cd34", step: "auto_tried" }))).toEqual({ attempt: "ab12cd34", step: "auto_tried", code: null });
    expect(readHandoffStep(JSON.stringify({ t: "ab12cd34", step: "return_error", code: "access_denied" }))).toEqual({ attempt: "ab12cd34", step: "return_error", code: "access_denied" });
    // Un cod necunoscut devine „other”; un cod la alt pas este aruncat.
    expect(readHandoffStep(JSON.stringify({ t: "ab12cd34", step: "return_error", code: "ana@agentie-inventata.ro" }))?.code).toBe("other");
    expect(readHandoffStep(JSON.stringify({ t: "ab12cd34", step: "button", code: "access_denied", email: "ana@agentie-inventata.ro" }))).toEqual({ attempt: "ab12cd34", step: "button", code: null });
    for (const bad of [
      "",
      "nu e json",
      "[]",
      JSON.stringify({ t: "ab12cd34", step: "picked_link" }),
      JSON.stringify({ t: "ab12cd34", step: "deposited" }),
      JSON.stringify({ t: "ana@agentie-inventata.ro", step: "button" }),
      JSON.stringify({ t: "AB12CD34", step: "button" }),
      JSON.stringify({ t: "ab12cd34", step: "button", umplutura: "x".repeat(300) }),
    ]) {
      expect(readHandoffStep(bad)).toBeNull();
      expect(await recordHandoffStep(bad, stepDeps)).toBe(false);
    }
    expect(await recordHandoffStep(JSON.stringify({ t: "ab12cd34", step: "return_error", code: "ana@agentie-inventata.ro" }), stepDeps)).toBe(true);
    expect(lines).toEqual(["ab12cd34 return_error other"]);
  });

  it("limita de cereri: cel mult 40 de pași pe încercare și 300 pe minut în total", async () => {
    const body = JSON.stringify({ t: "ab12cd34", step: "button" });
    for (let i = 0; i < 40; i++) expect(await recordHandoffStep(body, stepDeps)).toBe(true);
    expect(await recordHandoffStep(body, stepDeps)).toBe(false);
    expect(lines).toHaveLength(40);
    // Altă încercare mai are loc, până la limita totală pe minut.
    expect(await recordHandoffStep(JSON.stringify({ t: "ab12cd35", step: "button" }), stepDeps)).toBe(true);
    await pg.exec("update public.mobile_sign_in_step_counts set hits = 300 where bucket like 'all:%'");
    expect(await recordHandoffStep(JSON.stringify({ t: "ab12cd36", step: "button" }), stepDeps)).toBe(false);
    // O eroare a bazei nu lasă pasul să treacă.
    expect(await recordHandoffStep(body, { ...stepDeps, allowed: async () => Promise.reject(new Error("fără bază")) })).toBe(false);
    expect(await allowed("ana@agentie-inventata.ro")).toBe(false);
  });

  it("numărătorile sunt numai ale serverului și dispar singure", async () => {
    const sql = readFileSync(STEP_MIGRATION, "utf8");
    expect(sql).toMatch(/alter table public\.mobile_sign_in_step_counts enable row level security/);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).toMatch(/revoke all on function public\.mobile_handoff_step_allow\(text\) from public, anon, authenticated/);
    await allowed("ab12cd34");
    await pg.exec("update public.mobile_sign_in_step_counts set expires_at = now() - interval '1 second'");
    await allowed("ab12cd35");
    const left = (await pg.query<{ bucket: string }>("select bucket from public.mobile_sign_in_step_counts order by bucket")).rows.map((row) => row.bucket.split(":")[0]);
    expect(left).toEqual(["all", "t"]);
  });
});
