/**
 * LH1 — funcția `handoff_lead`: structura migrației. Fără nicio bază de date reală.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const dir = "drizzle/migrations";
const read = (suffix: string) =>
  readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
const flat = (s: string) => s.replace(/public\./g, "").replace(/\s+/g, " ");
const sql = flat(read("_lh1_lead_handoff.sql").replace(/^\s*--.*$/gm, ""));
const VISIBILITY = "(is_org_admin() OR assigned_to = auth.uid() OR (assigned_to IS NULL AND created_by = auth.uid()))";

describe("handoff_lead (LH1)", () => {
  it("este SECURITY DEFINER, cu search_path fix și semnătura cerută", () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION handoff_lead\(p_lead_id uuid, p_to_user uuid\) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS/);
  });
  it("refuză fără utilizator sau agenție curentă", () => {
    expect(sql).toMatch(/IF v_uid IS NULL OR v_org IS NULL THEN RAISE EXCEPTION '[^']+' USING ERRCODE = '42501'/);
  });
  it("blochează lead-ul și îi verifică agenția, ștergerea și vizibilitatea cu aceeași clauză ca leads_sel", () => {
    const sel = flat(read("_lead_soft_delete.sql"));
    expect(sel.slice(sel.indexOf("CREATE POLICY leads_sel"), sel.indexOf("DROP POLICY IF EXISTS leads_upd"))).toContain(VISIBILITY);
    expect(sql).toContain(`WHERE id = p_lead_id AND organization_id = v_org AND deleted_at IS NULL AND ${VISIBILITY} FOR UPDATE;`);
    expect(sql).toContain("IF NOT FOUND THEN RAISE EXCEPTION 'Nu poți preda acest lead.' USING ERRCODE = '42501'");
  });
  it("colegul trebuie să fie activ și din agenția apelantului", () => {
    expect(sql).toContain("FROM profiles WHERE id = p_to_user AND organization_id = v_org AND is_active = true;");
    expect(sql).toContain("RAISE EXCEPTION 'Colegul ales nu este activ în agenție.' USING ERRCODE = '42501'");
  });
  it("execuția e retrasă de la PUBLIC și anon și dată doar utilizatorilor autentificați", () => {
    expect(sql).toContain("REVOKE ALL ON FUNCTION handoff_lead(uuid, uuid) FROM PUBLIC, anon;");
    expect(sql.match(/GRANT [^;]+;/g)).toEqual(["GRANT EXECUTE ON FUNCTION handoff_lead(uuid, uuid) TO authenticated;"]);
  });
  it("nu atinge politicile, alte funcții sau date existente", () => {
    expect(sql).not.toMatch(/POLICY|ALTER TABLE|DELETE FROM|CREATE TABLE|DROP /);
    expect(sql.match(/CREATE OR REPLACE FUNCTION/g)).toHaveLength(1);
    expect(sql.match(/UPDATE leads/g)).toHaveLength(1);
  });
});
