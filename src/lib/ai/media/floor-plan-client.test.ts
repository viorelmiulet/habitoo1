import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ upload: vi.fn(), cost: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  storage: { from: (bucket: string) => ({ upload: (...args: unknown[]) => mocks.upload(bucket, ...args) }) },
  from: (table: string) => ({ select: (columns: string) => ({ eq: (key: string, value: string) => ({ maybeSingle: () => mocks.cost(table, columns, key, value) }) }) }),
} }));

import { copyFloorPlanSketch, floorPlanDownloadUrl, readFloorPlanCost, uploadFloorPlanSketch } from "./floor-plan-client";
import { floorPlanFileError } from "./floor-plan";

const owner = { organizationId: "org-1", userId: "user-1" };
beforeEach(() => { vi.clearAllMocks(); mocks.upload.mockResolvedValue({ error: null }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("Floor Planner în browser", () => {
  it("verifică tipul și mărimea înainte de încărcare", () => {
    expect(floorPlanFileError({ type: "image/jpeg", name: "a.jpg", size: 10 * 1024 * 1024 })).toBeNull();
    expect(floorPlanFileError({ type: "", name: "A.WEBP", size: 10 })).toBeNull();
    expect(floorPlanFileError({ type: "image/heic", name: "a.heic", size: 10 })).toBe("Schița trebuie să fie o imagine JPG, PNG sau WebP.");
    expect(floorPlanFileError({ type: "application/pdf", name: "a.pdf", size: 10 })).toBe("Schița trebuie să fie o imagine JPG, PNG sau WebP.");
    expect(floorPlanFileError({ type: "image/png", name: "a.png", size: 10 * 1024 * 1024 + 1 })).toBe("Schița depășește 10 MB. Încarcă un fișier mai mic.");
  });
  it("urcă schița în bucketul privat, în folderul agenției și al utilizatorului", async () => {
    const file = new File([new Uint8Array(10)], "releveu.png", { type: "image/png" });
    const path = await uploadFloorPlanSketch(file, owner);
    expect(path).toMatch(/^org-1\/user-1\/schita-\d+-[a-z0-9]+\.png$/);
    expect(mocks.upload).toHaveBeenCalledWith("ai-media", path, file, { contentType: "image/png", upsert: false });
  });
  it("nu urcă un fișier nevalid", async () => {
    await expect(uploadFloorPlanSketch(new File(["x"], "a.gif", { type: "image/gif" }), owner)).rejects.toThrow("JPG, PNG sau WebP");
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("regenerarea copiază schița într-un fișier nou, diferit la fiecare copie", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob([new Uint8Array(20)], { type: "image/jpeg" }))));
    const first = await copyFloorPlanSketch("https://storage.test/schita.jpg?token=a", owner);
    const second = await copyFloorPlanSketch("https://storage.test/schita.jpg?token=a", owner);
    expect(first).toMatch(/^org-1\/user-1\/schita-.+\.jpg$/);
    expect(second).not.toBe(first);
    expect(mocks.upload).toHaveBeenCalledTimes(2);
  });
  it("o schiță care nu mai poate fi citită oprește regenerarea cu un mesaj clar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("gone", { status: 400 })));
    await expect(copyFloorPlanSketch("https://storage.test/x", owner)).rejects.toThrow("Schița acestui plan nu mai poate fi citită. Încarc-o din nou.");
    expect(mocks.upload).not.toHaveBeenCalled();
  });
  it("citește costul din tabela de costuri, pentru acțiunea planului 3D", async () => {
    mocks.cost.mockResolvedValue({ data: { credits: 20 }, error: null });
    expect(await readFloorPlanCost()).toBe(20);
    expect(mocks.cost).toHaveBeenCalledWith("ai_credit_costs", "credits", "action", "floor_plan_3d");
    mocks.cost.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await readFloorPlanCost()).toBeNull();
  });
  it("linkul de descărcare păstrează semnătura și adaugă numele fișierului", () => {
    expect(floorPlanDownloadUrl("https://s.test/o/sign/ai-media/org/u/row.jpg?token=abc", "2026-12-09T10:00:00Z")).toBe("https://s.test/o/sign/ai-media/org/u/row.jpg?token=abc&download=plan-3d-2026-12-09.jpg");
  });
});
