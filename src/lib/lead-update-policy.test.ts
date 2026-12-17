/**
 * LS1 — politica `leads_upd`: un utilizator modifică doar lead-urile pe care le poate vedea.
 * Fără nicio bază de date reală.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const dir = "drizzle/migrations";
const read = (suffix: string) =>
  readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith(suffix))}`, "utf8");
const flat = (s: string) => s.replace(/public\./g, "").replace(/\s+/g, " ");

// Comentariile nu fac parte din regulă.
const sql = flat(read("_ls1_leads_update_visibility.sql").replace(/^--.*$/gm, ""));
const policy = sql.slice(sql.indexOf("CREATE POLICY leads_upd"));
const using = policy.slice(policy.indexOf("USING ("), policy.indexOf("WITH CHECK"));
const check = policy.slice(policy.indexOf("WITH CHECK"));

describe("leads_upd (LS1)", () => {
  it("înlocuiește politica veche, doar pentru UPDATE și utilizatori autentificați", () => {
    expect(sql).toContain("DROP POLICY IF EXISTS leads_upd ON leads;");
    expect(policy).toMatch(/^CREATE POLICY leads_upd ON leads FOR UPDATE TO authenticated USING \(/);
    expect(sql.match(/CREATE POLICY/g)).toHaveLength(1);
    expect(sql).not.toMatch(/leads_sel|leads_ins|leads_del|ALTER TABLE|UPDATE leads|DELETE FROM/);
  });
  it("USING: agenția curentă, lead neșters și vizibil utilizatorului", () => {
    expect(using).toContain("organization_id = current_org()");
    expect(using).toContain("deleted_at IS NULL");
    expect(using).toContain(
      "AND (is_org_admin() OR assigned_to = auth.uid() OR (assigned_to IS NULL AND created_by = auth.uid()))",
    );
  });
  it("vizibilitatea este aceeași ca în leads_sel", () => {
    const old = flat(read("_lead_soft_delete.sql"));
    const sel = old.slice(old.indexOf("CREATE POLICY leads_sel"), old.indexOf("DROP POLICY IF EXISTS leads_upd"));
    const visibility = "(is_org_admin() OR assigned_to = auth.uid() OR (assigned_to IS NULL AND created_by = auth.uid()))";
    expect(sel).toContain(visibility);
    expect(using).toContain(visibility);
  });
  it("WITH CHECK: rândul nou rămâne în agenție și neșters, fără condiție de vizibilitate", () => {
    expect(check).toMatch(/^WITH CHECK \(organization_id = current_org\(\) AND deleted_at IS NULL\);/);
    expect(check).not.toContain("assigned_to");
    expect(check).not.toContain("is_org_admin");
  });
});
