import { describe, expect, it } from "vitest";
import type { Tables } from "@/integrations/supabase/types";
import { buildDuplicatedProperty, duplicateStoragePath } from "@/lib/property-duplicate";
import { PROPERTY_DUPLICATE_COPIED_TABLES, PROPERTY_DUPLICATE_EXCLUDED_TABLES } from "@/lib/property-duplicate-inventory";

describe("property duplication", () => {
  it("păstrează toate câmpurile sursei, inclusiv statusurile, și schimbă doar identitatea și metadatele permise", () => {
    const source = {
      id: "source-id", organization_id: "org-id", title: "Apartament central", reference: "RF-1007",
      status: "active", publish_status: "published", published_at: "2026-09-10T10:00:00Z", external_id: "legacy-external",
      deleted_at: null, last_activity_at: "2026-09-10T11:00:00Z", created_at: "2026-09-01T10:00:00Z", updated_at: "2026-09-10T10:00:00Z",
      created_by: "old-user", updated_by: "old-user", utilities: ["electricitate", "apa"], wall_finishes: ["vopsea lavabila"], appliances: ["frigider"],
      lat: 44.4268, lng: 26.1025, location_precise: true, collaboration: true, collab_commission_percent: 2.5, collab_terms: "Comision împărțit egal",
      owner_contact_id: "owner-id", video_url: "https://cdn.example/video", virtual_tour_url: "https://cdn.example/tour", internal_notes: "Notă internă",
    } as unknown as Tables<"properties">;
    const result = buildDuplicatedProperty(source, { id: "new-id", organizationId: "org-id", actorId: "new-user", reference: "RF-1008", now: "2026-11-28T14:00:00Z" });
    expect(result).toEqual({
      ...source,
      id: "new-id", reference: "RF-1008", created_at: "2026-11-28T14:00:00Z", updated_at: "2026-11-28T14:00:00Z",
      created_by: "new-user", updated_by: "new-user", external_id: null, published_at: null,
    });
    expect(result.status).toBe("active");
    expect(result.publish_status).toBe("published");
    expect(result.last_activity_at).toBe(source.last_activity_at);
  });

  it("inventarul exclude explicit publicările și listările de portal", () => {
    expect(PROPERTY_DUPLICATE_COPIED_TABLES).toEqual(["properties", "property_images", "documents", "property_portal_texts", "owner_report_settings"]);
    expect(PROPERTY_DUPLICATE_EXCLUDED_TABLES).toEqual(expect.arrayContaining(["portal_publications", "portal_listings", "leads", "activities", "audit_logs"]));
    expect(PROPERTY_DUPLICATE_COPIED_TABLES).not.toContain("portal_publications");
    expect(PROPERTY_DUPLICATE_COPIED_TABLES).not.toContain("portal_listings");
  });

  it("creates independent paths under the destination property", () => {
    const first = duplicateStoragePath("org", "new-property", "org/old-property/photo.jpg", "photo.jpg");
    const second = duplicateStoragePath("org", "new-property", "org/old-property/photo.jpg", "photo.jpg");
    expect(first).toMatch(/^org\/new-property\/.+-photo\.jpg$/);
    expect(second).not.toBe(first);
  });
});
