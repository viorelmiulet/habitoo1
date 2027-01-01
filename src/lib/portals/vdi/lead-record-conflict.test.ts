// PF1 — cazul găsit: de ce sarcina „vdi-leads” răspunde cu 500. Doar reproducerea cauzei, cu date inventate; nimic nu este reparat aici.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

describe("VDI — înregistrarea unui lead nou", () => {
  it("regula de unicitate este parțială, deci o scriere „la conflict pe portal și identificator” este refuzată de baza de date", async () => {
    const db = new PGlite();
    try {
      await db.exec("CREATE SCHEMA IF NOT EXISTS public; CREATE TABLE public.portal_webhook_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), portal text NOT NULL);");
      // Regula reală, din migrarea care a adăugat-o.
      const rule = readFileSync("drizzle/migrations/0126_vdi_leads.sql", "utf8").split("\n").slice(1, 4).join("\n");
      expect(rule).toContain("WHERE external_event_id IS NOT NULL");
      await db.exec(rule);
      // Așa scrie `recordVdiLeadEvent` (upsert cu `onConflict: "portal,external_event_id"`): fără condiția regulii.
      await expect(db.query("INSERT INTO public.portal_webhook_events(portal, external_event_id) VALUES('vdi', 'lead-inventat-1') ON CONFLICT (portal, external_event_id) DO NOTHING"))
        .rejects.toThrow(/no unique or exclusion constraint matching the ON CONFLICT specification/);
      expect((await db.query("SELECT 1 FROM public.portal_webhook_events")).rows).toHaveLength(0);
      // Cu o scriere simplă, regula parțială oprește dublura cu eroarea obișnuită de unicitate.
      await db.query("INSERT INTO public.portal_webhook_events(portal, external_event_id) VALUES('vdi', 'lead-inventat-1')");
      await expect(db.query("INSERT INTO public.portal_webhook_events(portal, external_event_id) VALUES('vdi', 'lead-inventat-1')")).rejects.toThrow(/duplicate key/);
      expect(readFileSync("src/lib/portals/vdi/leads.server.ts", "utf8")).toContain('onConflict: "portal,external_event_id"');
    } finally { await db.close(); }
  });
});
