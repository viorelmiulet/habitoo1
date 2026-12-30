/**
 * HB3 — alegerea lui Habi între server și aplicația de telefon: câmpuri opționale, numai valori din listă,
 * numai pentru utilizatorul conectat, iar ce se alege pe site se vede pe telefon și invers. Numai date inventate.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { MobileProfile } from "@/lib/api-schemas/mobile";
import { MobileHabi, MobileHabiSave } from "@/lib/api-schemas/mobile-habi-look";
import { HABI_STANDARD } from "@/lib/habi/habi-look";
import { readHabiChoice, saveHabiChoice } from "@/lib/habi/habi-look.server";
import { mobileHabi, mobileHabiSave } from "@/lib/mobile-habi-look";

const ANA = "00000000-0000-4000-8000-000000000011";
const BOGDAN = "00000000-0000-4000-8000-000000000012";
type Row = { user_id: string; model: string | null; color: string | null; face: string | null; chosen_at: string };

/** Tabelul `user_habi_looks` în memorie, cu aceeași regulă ca în bază: fiecare vede și scrie doar rândul lui. */
function fakeDb(rows: Map<string, Row>, signedIn: string) {
  return {
    from: () => ({
      select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: async () => ({ data: id === signedIn ? (rows.get(id) ?? null) : null, error: null }) }) }),
      upsert: async (row: Row, options: { ignoreDuplicates: boolean }) => {
        if (row.user_id !== signedIn) return { error: { message: "row-level security" } };
        if (!(options.ignoreDuplicates && rows.has(row.user_id))) rows.set(row.user_id, row);
        return { error: null };
      },
    }),
  } as unknown as SupabaseClient<Database>;
}

/** Ce face operația telefonului `saveMobileHabiLook`, cu aceleași funcții. */
async function phoneSaves(db: SupabaseClient<Database>, userId: string, body: unknown) {
  const save = mobileHabiSave(MobileHabiSave.parse(body) as Parameters<typeof mobileHabiSave>[0]);
  if (!save) throw new Error("400");
  return mobileHabi(await saveHabiChoice(db, userId, save));
}

describe("ales pe web, apoi deschis pe telefon și invers", () => {
  it("alegerea de pe site ajunge la telefon odată cu profilul", async () => {
    const rows = new Map<string, Row>();
    const db = fakeDb(rows, ANA);
    await saveHabiChoice(db, ANA, { kind: "look", look: { m: "pis", c: "vio", f: "l" }, first: true });
    expect(mobileHabi(await readHabiChoice(db, ANA))).toEqual({ m: "pis", c: "vio", f: "l", asked: true });
  });

  it("alegerea de pe telefon se vede pe site", async () => {
    const rows = new Map<string, Row>();
    const db = fakeDb(rows, ANA);
    expect(mobileHabi(await readHabiChoice(db, ANA))).toEqual({ ...HABI_STANDARD, asked: false });
    expect(await phoneSaves(db, ANA, { kind: "look", m: "ast", c: "tur", f: "d", first: true })).toEqual({ m: "ast", c: "tur", f: "d", asked: true });
    const web = await readHabiChoice(db, ANA);
    expect(web.look).toEqual({ m: "ast", c: "tur", f: "d" });
    expect(web.asked).toBe(true);
  });

  it("prima alegere de pe telefon nu suprascrie un răspuns dat între timp pe site", async () => {
    const rows = new Map<string, Row>();
    const db = fakeDb(rows, ANA);
    await saveHabiChoice(db, ANA, { kind: "look", look: { m: "rot", c: "roz", f: "l" }, first: true });
    expect(await phoneSaves(db, ANA, { kind: "look", m: "blc", c: "alb", f: "d", first: true })).toEqual({ m: "rot", c: "roz", f: "l", asked: true });
    expect(await phoneSaves(db, ANA, { kind: "later" })).toEqual({ m: "rot", c: "roz", f: "l", asked: true });
    // „Salvează” din „Asistentul meu” schimbă alegerea.
    expect(await phoneSaves(db, ANA, { kind: "look", m: "blc", c: "alb", f: "d" })).toEqual({ m: "blc", c: "alb", f: "d", asked: true });
    expect(await phoneSaves(db, ANA, { kind: "standard" })).toEqual({ ...HABI_STANDARD, asked: true });
  });

  it("„Îl aleg mai târziu” de pe telefon: standard și fără altă întrebare, nici pe site", async () => {
    const db = fakeDb(new Map(), ANA);
    expect(await phoneSaves(db, ANA, { kind: "later" })).toEqual({ ...HABI_STANDARD, asked: true });
    expect((await readHabiChoice(db, ANA)).asked).toBe(true);
  });
});

describe("numai valori din listă, numai pentru utilizatorul conectat", () => {
  it("o valoare din afara listei este refuzată", () => {
    expect(MobileHabiSave.safeParse({ kind: "look", m: "dragon", c: "aur", f: "d" }).success).toBe(false);
    expect(MobileHabiSave.safeParse({ kind: "look", m: "cls", c: "curcubeu", f: "d" }).success).toBe(false);
    expect(MobileHabiSave.safeParse({ kind: "look", m: "cls", c: "aur", f: "x" }).success).toBe(false);
    expect(MobileHabiSave.safeParse({ kind: "altceva" }).success).toBe(false);
  });

  it("o alegere fără toate cele trei valori este refuzată", () => {
    expect(mobileHabiSave({ kind: "look", m: "cls", c: "aur" })).toBeNull();
    expect(mobileHabiSave({ kind: "look" })).toBeNull();
    expect(mobileHabiSave({ kind: "look", m: "cls", c: "aur", f: "d" })).toEqual({ kind: "look", look: HABI_STANDARD, first: false });
  });

  it("cererea nu poate numi alt utilizator", async () => {
    expect(MobileHabiSave.safeParse({ kind: "standard", userId: BOGDAN }).success).toBe(false);
    expect(MobileHabiSave.safeParse({ kind: "look", m: "cls", c: "aur", f: "d", user_id: BOGDAN }).success).toBe(false);
    const route = readFileSync("src/routes/api/public/mobile/habi-look.ts", "utf8");
    expect(route).toContain("saveHabiChoice(supabase, userId, save)");
    expect(route).not.toMatch(/supabaseAdmin|public: true/);
    // Clientul celui conectat nu poate scrie rândul altcuiva.
    const rows = new Map<string, Row>();
    await expect(saveHabiChoice(fakeDb(rows, ANA), BOGDAN, { kind: "standard" })).rejects.toThrow();
    expect(rows.size).toBe(0);
  });

  it("alegerea unui utilizator nu ajunge la altul", async () => {
    const rows = new Map<string, Row>();
    await saveHabiChoice(fakeDb(rows, ANA), ANA, { kind: "look", look: { m: "pis", c: "vio", f: "l" }, first: true });
    expect(mobileHabi(await readHabiChoice(fakeDb(rows, BOGDAN), BOGDAN))).toEqual({ ...HABI_STANDARD, asked: false });
  });
});

describe("câmpuri opționale: aplicațiile instalate merg neschimbat", () => {
  const old = { userId: ANA, name: "Ana Exemplu", email: "ana@example.com", agencyName: "Agenția Exemplu", isAdmin: false };

  it("profilul fără alegere rămâne valid, iar cel nou o poartă ca text simplu", () => {
    expect(MobileProfile.parse(old)).toEqual(old);
    expect(MobileProfile.parse({ ...old, habi: { m: "pis", c: "vio", f: "l", asked: true } }).habi).toEqual({ m: "pis", c: "vio", f: "l", asked: true });
    // Un model adăugat mai târziu nu strică răspunsul pentru o aplicație instalată.
    expect(MobileHabi.safeParse({ m: "dragon", c: "aur", f: "d", asked: true }).success).toBe(true);
  });

  it("când alegerea nu poate fi citită, profilul vine fără ea", () => {
    const me = readFileSync("src/routes/api/public/mobile/me.ts", "utf8");
    expect(me).toContain("readHabiChoice(supabase, userId).then(mobileHabi, () => undefined)");
    expect(me).toContain("...(habi ? { habi } : {})");
  });

  it("contractul telefonului are operația nouă și câmpul opțional", () => {
    const contract = readFileSync("expo/lib/api-contract.json", "utf8");
    expect(contract).toContain("saveMobileHabiLook");
    const client = readFileSync("expo/lib/api.gen.ts", "utf8");
    expect(client).toMatch(/habi\?: \{\s+m: string;\s+c: string;\s+f: string;\s+asked: boolean;\s+\};/);
  });
});
