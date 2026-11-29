import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), copy: vi.fn(), remove: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const fn = { middleware: () => fn, inputValidator: () => fn, handler: (handler: unknown) => handler }; return fn; } }));
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));
import { duplicateProperty } from "./property-duplicate.functions";

const SOURCE = "11111111-1111-4111-8111-111111111111";
const NEW_REFERENCE = "RF-9001";
const source = {
  id: SOURCE, organization_id: "org", reference: "RF-9000", title: "Anunț sursă", status: "sold", publish_status: "published",
  published_at: "2026-01-01T00:00:00Z", external_id: "external", created_at: "2025-01-01T00:00:00Z", updated_at: "2025-02-01T00:00:00Z",
  created_by: "old", updated_by: "old", deleted_at: null, last_activity_at: "2026-01-02T00:00:00Z", owner_contact_id: "owner",
  collaboration: false, collaboration_opted_out: false, video_url: "https://cdn.example/video", internal_notes: "Notă",
  // Coloane adăugate ulterior: clona le copiază fără listă explicită de câmpuri.
  property_type: "land", destination: "Agricol", street_frontage: 12.5, street_arrangement: ["Pietruite", "Iluminat stradal"], land_surface: 800,
};
const images = [
  { id: "img-1", organization_id: "org", property_id: SOURCE, url: "org/old/a.jpg", storage_path: "org/old/a.jpg", position: 0, is_primary: true, is_confidential: true, include_in_publish: false, is_floor_plan: true, source_url: "https://source.example/a", alt: "Copertă", width: 1200, height: 800, created_at: "2025-01-01", updated_at: "2025-01-01", created_by: "old", updated_by: "old" },
  { id: "img-2", organization_id: "org", property_id: SOURCE, url: "org/old/b.jpg", storage_path: "org/old/b.jpg", position: 1, is_primary: false, is_confidential: false, include_in_publish: true, is_floor_plan: false, source_url: null, alt: null, width: 1000, height: 700, created_at: "2025-01-01", updated_at: "2025-01-01", created_by: "old", updated_by: "old" },
];
const documents = [{ id: "doc-1", organization_id: "org", entity_type: "property", entity_id: SOURCE, name: "Contract.pdf", storage_path: "org/old/contract.pdf", mime_type: "application/pdf", size_bytes: 1234, created_at: "2025-01-01", updated_at: "2025-01-01", created_by: "old", updated_by: "old" }];
const portalTexts = [{ id: "text-1", organization_id: "org", property_id: SOURCE, portal_key: "homezz", title: "Titlu portal", description: "Descriere portal", created_at: "2025-01-01", updated_at: "2025-01-01", created_by: "old", updated_by: "old" }];
const ownerReport = { property_id: SOURCE, organization_id: "org", enabled: true, auto_send: true, updated_at: "2025-01-01", updated_by: "old" };

function client() {
  const supabase = { from: mocks.from, rpc: mocks.rpc, storage: { from: (bucket: string) => ({ copy: mocks.copy, remove: mocks.remove }) } };
  return { supabase, userId: "actor" };
}
const run = duplicateProperty as unknown as (input: { data: { propertyId: string }; context: ReturnType<typeof client> }) => Promise<{ id: string; reference: string }>;

describe("duplicateProperty server", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockImplementation((table: string) => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.order = () => Promise.resolve({ data: table === "property_images" ? images : table === "documents" ? documents : table === "property_portal_texts" ? portalTexts : [], error: null });
      chain.maybeSingle = () => Promise.resolve({ data: table === "properties" ? source : table === "owner_report_settings" ? ownerReport : null, error: null });
      return chain;
    });
    mocks.rpc.mockImplementation((name: string) => Promise.resolve({ data: name === "next_property_reference" ? NEW_REFERENCE : { reference: NEW_REFERENCE }, error: null }));
    mocks.copy.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
  });

  it("copiază toate atributele și datele legate printr-un singur apel tranzacțional, fără tabele de portal", async () => {
    const result = await run({ data: { propertyId: SOURCE }, context: client() });
    expect(result.reference).toBe(NEW_REFERENCE);
    const call = mocks.rpc.mock.calls.find(([name]) => name === "duplicate_property_exact");
    expect(call).toBeDefined();
    const payload = call?.[1] as Record<string, unknown>;
    const property = payload._property as Record<string, unknown>;
    expect(property).toMatchObject({ status: "sold", publish_status: "published", reference: NEW_REFERENCE, external_id: null, published_at: null, created_by: "actor", updated_by: "actor", owner_contact_id: "owner", collaboration: false, internal_notes: "Notă", video_url: "https://cdn.example/video" });
    expect(property.id).not.toBe(SOURCE);
    expect(property).toMatchObject({ property_type: "land", destination: "Agricol", street_frontage: 12.5, street_arrangement: ["Pietruite", "Iluminat stradal"], land_surface: 800 });
    // Copie exactă: nicio coloană a sursei nu lipsește din clonă.
    expect(Object.keys(property).sort()).toEqual(Object.keys(source).sort());
    const copiedImages = payload._images as Record<string, unknown>[];
    expect(copiedImages).toHaveLength(2);
    expect(copiedImages[0]).toMatchObject({ position: 0, is_primary: true, is_confidential: true, include_in_publish: false, is_floor_plan: true, source_url: "https://source.example/a", alt: "Copertă", width: 1200, height: 800 });
    expect(copiedImages[1]).toMatchObject({ position: 1, is_primary: false, include_in_publish: true });
    expect(copiedImages[0]?.property_id).toBe(property.id);
    expect(copiedImages[0]?.storage_path).not.toBe(images[0]?.storage_path);
    expect(payload._documents).toEqual([expect.objectContaining({ entity_id: property.id, name: "Contract.pdf", mime_type: "application/pdf", size_bytes: 1234 })]);
    expect(payload._portal_texts).toEqual([expect.objectContaining({ property_id: property.id, portal_key: "homezz", title: "Titlu portal", description: "Descriere portal" })]);
    expect(payload._owner_report_settings).toEqual(expect.objectContaining({ property_id: property.id, enabled: true, auto_send: true, updated_by: "actor" }));
    expect(mocks.from).not.toHaveBeenCalledWith("portal_publications");
    expect(mocks.from).not.toHaveBeenCalledWith("portal_listings");
    expect(mocks.copy).toHaveBeenCalledTimes(3);
  });

  it("la eroare de storage curăță toate fișierele deja copiate și nu apelează inserarea", async () => {
    mocks.copy.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "storage indisponibil" } });
    await expect(run({ data: { propertyId: SOURCE }, context: client() })).rejects.toThrow("Fotografia 2 nu a putut fi copiată: storage indisponibil");
    expect(mocks.rpc).not.toHaveBeenCalledWith("duplicate_property_exact", expect.anything());
    expect(mocks.remove).toHaveBeenCalledOnce();
    expect(mocks.remove.mock.calls[0]?.[0]).toEqual([expect.stringContaining("-a.jpg")]);
  });

  it("la eroare în tranzacție curăță pozele și documentele, iar mesajul rămâne exact", async () => {
    mocks.rpc.mockImplementation((name: string) => Promise.resolve(name === "next_property_reference" ? { data: NEW_REFERENCE, error: null } : { data: null, error: { message: "inserare refuzată" } }));
    await expect(run({ data: { propertyId: SOURCE }, context: client() })).rejects.toThrow("inserare refuzată");
    expect(mocks.remove).toHaveBeenCalledTimes(2);
    expect(mocks.remove.mock.calls.flatMap(call => call[0] as string[])).toHaveLength(3);
  });
});
