import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { friendlyError } from "./errors";

const MIGRATION = readFileSync(
  resolve(process.cwd(), "drizzle/migrations/0420_enr1_registration_requires_anaf_company.sql"),
  "utf8",
);

/** Mesajele regulilor a)–f) din `registration_company_check`, în ordinea aplicării. */
const MESSAGES = [
  "CUI invalid. Verifică cifrele.",
  "Există deja o agenție înregistrată cu acest CUI. Cere administratorului agenției o invitație în echipă.",
  "Există deja o cerere de înscriere în așteptare pentru această firmă. Dacă nu ai trimis-o tu, scrie-ne la contact@habitoo.ro.",
  "Firma nu este verificată la ANAF. Apasă „Caută firma” și trimite din nou cererea.",
  "Nu am găsit firma la ANAF. Verifică CUI-ul.",
  "Firma apare ca radiată la ANAF. Nu putem primi o cerere pentru o firmă radiată.",
] as const;

describe("ENR1 — cererea de înscriere doar pentru o firmă găsită la ANAF", () => {
  it("migrarea conține exact cele șase mesaje, în ordinea regulilor", () => {
    const found = [...MIGRATION.matchAll(/message := '([^']*)';/g)].map((m) => m[1]);
    expect(found).toEqual([...MESSAGES]);
  });

  it("verificarea este doar de citire și o poate executa numai service_role", () => {
    expect(MIGRATION).toMatch(
      /CREATE FUNCTION public\.registration_company_check\(_cui text, _user_id uuid\)[\s\S]*?LANGUAGE plpgsql\s+STABLE/,
    );
    expect(MIGRATION).toContain(
      "REVOKE ALL ON FUNCTION public.registration_company_check(text, uuid) FROM PUBLIC, anon, authenticated;",
    );
    expect(MIGRATION).toContain(
      "GRANT EXECUTE ON FUNCTION public.registration_company_check(text, uuid) TO service_role;",
    );
    expect(MIGRATION).toContain("interval '48 hours'");
  });

  it("trimiterea păstrează semnătura cu opt argumente și drepturile, iar mesajul pleacă fără cod de constrângere", () => {
    expect(MIGRATION).toContain(
      "CREATE OR REPLACE FUNCTION public.submit_agency_registration_request(_agency_name text, _legal_name text, _cui text, _trade_registry_number text, _full_name text, _phone text DEFAULT NULL::text, _requested_plan text DEFAULT 'basic'::text, _requested_term text DEFAULT '30d'::text)",
    );
    expect(MIGRATION).toMatch(/SECURITY DEFINER/);
    expect(MIGRATION).not.toMatch(/(REVOKE|GRANT)[^;]*submit_agency_registration_request/);
    expect(MIGRATION).toContain("public.registration_company_check(_cui, _uid)");
    expect(MIGRATION).toContain("RAISE EXCEPTION '%', _chk.message;");
    expect(MIGRATION).not.toContain("Numele legal este obligatoriu.");
    for (const column of ["anaf_status", "anaf_inactive_since", "anaf_verified_at"]) {
      // coloană nouă, UPDATE (retrimitere), INSERT (cerere nouă) și audit
      expect(MIGRATION.split(column).length - 1).toBeGreaterThanOrEqual(4);
    }
    expect(MIGRATION).not.toMatch(/ADD COLUMN anaf_[a-z_]+ [a-z]+ (DEFAULT|NOT NULL)/i);
  });

  it("închide celelalte două căi și nu șterge date", () => {
    expect(MIGRATION).toContain(
      "DROP FUNCTION public.submit_agency_registration_request(text, text, text, text, text, text);",
    );
    expect(MIGRATION).toContain('DROP POLICY "own request insert" ON public.agency_registration_requests;');
    expect(MIGRATION).not.toMatch(/DROP POLICY "own request select"/);
    expect(MIGRATION).not.toMatch(/DELETE FROM/i);
    expect(MIGRATION).not.toMatch(/TRUNCATE/i);
  });

  it.each(MESSAGES)("friendlyError lasă neschimbat mesajul: %s", (message) => {
    expect(friendlyError({ code: "P0001", message })).toBe(message);
  });
});
