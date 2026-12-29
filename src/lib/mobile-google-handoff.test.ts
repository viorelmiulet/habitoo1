/**
 * GL2 — predarea sesiunii de la pagina de intrare către telefon. Baza de date este PostgreSQL local (PGlite)
 * cu migrarea reală; conturile, secretele și tokenurile sunt inventate. Nimic nu atinge baza reală sau Google.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  HANDOFF_APP_SCHEME,
  HANDOFF_EXPIRED,
  HANDOFF_LOCKED,
  HANDOFF_PAGE_PATH,
  HANDOFF_REFUSED,
  HANDOFF_WRONG_CODE,
  SHORT_CODE_ALPHABET,
  formatShortCode,
  handoffAppLink,
  isLinkCode,
  normalizeShortCode,
} from "./mobile-google-handoff";
import { depositHandoff, redeemHandoff, sha256Hex, type HandoffDeps, type HandoffStore } from "./mobile-google-handoff.server";
import { phoneLinkBaseFor, phonePageUrl } from "./mobile-links";

const MIGRATION = "drizzle/migrations/0455_gl2_mobile_sign_in_handoffs.sql";
const USER = "11111111-1111-4111-8111-111111111111";
const ACCESS = "inventat.acces.token";
const REFRESH = "inventat-reimprospatare";
const SECRET_A = "a".repeat(64);
const SECRET_B = "b".repeat(64);

let pg: PGlite;
let deps: HandoffDeps;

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
  deps = { key: "cheie-inventata-de-test", store, verify: async (token) => (token === ACCESS ? { userId: USER, email: "ana@agentie-inventata.ro" } : null) };
});

beforeEach(async () => {
  await pg.exec("delete from public.mobile_sign_in_handoffs");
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
    expect(core).not.toMatch(/console\./);
    expect(core).not.toMatch(/auth\.admin|signInWith|refreshSession|setSession/);
    const route = readFileSync("src/routes/api/mobile-google-handoff.ts", "utf8");
    expect(route.match(/console\.\w+\([^)]*\)/g)).toEqual(['console.error("[mobile-google-handoff] deposit failed", error instanceof Error ? error.name : "error")']);
  });
});
