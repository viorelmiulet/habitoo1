// CV0 — fundația suitei: baza de date de probă are aceeași structură de contracte ca aplicația.
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { STANDARD_CONTRACT_TEMPLATES } from "../standard-templates";
import { GDPR_NOTICE_STANDARD_BODY } from "../gdpr-notice";
import { REAL_MIGRATIONS } from "./db";
import { db } from "./state";
import { useWorld } from "./world";

useWorld("00-fundatie");
const md5 = (text: string) => createHash("md5").update(text).digest("hex");

it("migrările reale se aplică și dau indexurile și declanșatoarele bazei de date a aplicației", async () => {
  expect(REAL_MIGRATIONS).toHaveLength(19);
  const indexes = (await db().sql<{ indexname: string }>("select indexname from pg_indexes where schemaname = 'public' and tablename = 'contracts' order by 1")).map((r) => r.indexname);
  // Lista citită din catalogul bazei de date a aplicației la 28.12.2026 (doar structură), după CR1: fără indexul vechi pe agenție și număr.
  // CR6 adaugă indexul contractelor șterse.
  expect(indexes).toEqual([
    "contracts_c1_number_uidx", "contracts_c2_document_number_uidx", "contracts_contact_idx", "contracts_create_request_uidx",
    "contracts_deleted_idx", "contracts_org_idx", "contracts_pkey", "contracts_property_idx",
  ]);
  const triggers = (await db().sql<{ tgname: string }>("select tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid where not tgisinternal and c.relname = 'contracts' order by 1")).map((r) => r.tgname);
  expect(triggers).toEqual(["contracts_c1_guard", "contracts_c1_number", "contracts_c2_document_guard", "contracts_c2_document_number", "contracts_c3_combined_number", "contracts_cr6_deletion_guard", "contracts_touch"]);
});

it("șabloanele de platformă din migrări sunt cele din baza de date a aplicației și din cod", async () => {
  const rows = await db().sql<{ kind: string; body: string }>("select kind, body from contract_templates where organization_id is null and kind <> 'rent_agreement' order by kind");
  // Amprentele textelor din baza de date a aplicației, citite la 28.12.2026.
  expect(Object.fromEntries(rows.map((row) => [row.kind, md5(row.body)]))).toEqual({
    commission: "d833595bb5ba07bbb6ac144f33bce87c", exclusive_representation: "0f1c67121ab91d32392431bdbd5d43ec",
    gdpr_notice: "a4ef6c49b49c9d305f8f1e6888d2995b", loan_for_use: "d1b82d7bc0c103d1250b72e8065eddf5", viewing: "018eb7a292f6a1e041e09ed58c5ac095",
  });
  for (const template of STANDARD_CONTRACT_TEMPLATES) expect(rows.find((row) => row.kind === template.kind)?.body).toBe(template.body);
  expect(rows.find((row) => row.kind === "gdpr_notice")?.body).toBe(GDPR_NOTICE_STANDARD_BODY);
});

it("nicio migrare nu creează șablonul de platformă pentru închiriere, deși aplicația îl are", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const creating = readdirSync("drizzle/migrations").filter((file) => file.endsWith(".sql") && /insert into public\.contract_templates[\s\S]*'rent_agreement'/i.test(readFileSync(`drizzle/migrations/${file}`, "utf8")));
  expect(creating).toEqual([]);
});
