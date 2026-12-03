import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { failedPortalNames, newPropertySaveLabel, publishPropertyWithPortals, selectedPortalsMissingMessage } from "./property-publish-flow";

describe("butonul de salvare al proprietății noi", () => {
  it("fără portaluri bifate rămâne „Salvează proprietatea”", () => {
    expect(newPropertySaveLabel(0, false)).toBe("Salvează proprietatea");
  });
  it("cu cel puțin un portal bifat devine „Salvează și publică”", () => {
    expect(newPropertySaveLabel(1, false)).toBe("Salvează și publică");
    expect(newPropertySaveLabel(3, false)).toBe("Salvează și publică");
  });
});

describe("publicarea după salvare", () => {
  it("publică întâi proprietatea, apoi aplică portalurile", async () => {
    const order: string[] = [];
    const out = await publishPropertyWithPortals({
      publishChecked: async () => { order.push("publish"); },
      audit: async () => { order.push("audit"); },
      applyPortals: async () => { order.push("portals"); return { portalsQueued: 2 }; },
    });
    expect(order).toEqual(["publish", "audit", "portals"]);
    expect(out).toEqual({ portals: { portalsQueued: 2 }, portalsError: null });
  });
  it("câmpuri obligatorii lipsă → portalurile nu pornesc", async () => {
    const applyPortals = vi.fn(async () => ({ portalsQueued: 1 }));
    await expect(publishPropertyWithPortals({
      publishChecked: async () => { throw new Error("Lipsește coperta."); },
      audit: async () => undefined,
      applyPortals,
    })).rejects.toThrow("Lipsește coperta.");
    expect(applyPortals).not.toHaveBeenCalled();
  });
  it("eroarea de la portaluri nu anulează publicarea", async () => {
    const out = await publishPropertyWithPortals({
      publishChecked: async () => undefined,
      audit: async () => undefined,
      applyPortals: async () => { throw new Error("Coada nu răspunde."); },
    });
    expect(out).toEqual({ portals: null, portalsError: "Coada nu răspunde." });
  });
});

describe("cerințele portalurilor bifate", () => {
  const rows = [
    { portalId: "vrexa", portalName: "Vrexa.ro", missing: [{ label: "Încălzire" }, { label: "Mobilare" }] },
    { portalId: "storia", portalName: "Storia", missing: [] },
    { portalId: "homezz", portalName: "HomeZZ", missing: [{ label: "Telefon agent" }] },
  ];
  it("arată ce lipsește doar pe portalurile bifate", () => {
    expect(selectedPortalsMissingMessage(["vrexa", "storia"], rows)).toBe("Lipsesc — Vrexa.ro: Încălzire, Mobilare.");
  });
  it("nimic lipsă → publicarea poate porni", () => {
    expect(selectedPortalsMissingMessage(["storia"], rows)).toBeNull();
    expect(selectedPortalsMissingMessage([], rows)).toBeNull();
  });
  it("numele portalurilor eșuate apar o singură dată", () => {
    expect(failedPortalNames([{ portalName: "HomeZZ", message: "x" }, { portalName: "HomeZZ", message: "y" }, { portalName: "Storia", message: null }])).toEqual(["HomeZZ", "Storia"]);
  });
});

describe("formularul „Adaugă proprietate”", () => {
  const page = readFileSync("src/routes/_authenticated/app.properties.new.tsx", "utf8");
  const detail = readFileSync("src/routes/_authenticated/app.properties.$id.tsx", "utf8");
  it("refolosește cardul de portaluri și aceeași publicare ca pagina proprietății", () => {
    expect(page).toContain("<PropertyPortalsCard");
    expect(page).toContain("publishPropertyWithPortals(");
    expect(page).toContain("publishPropertyChecked");
    expect(detail).toContain("publishPropertyWithPortals(");
  });
  it("ordinea: inserare, poze, cod poștal, apoi publicare", () => {
    const at = (needle: string) => { const i = page.indexOf(needle); expect(i).toBeGreaterThan(-1); return i; };
    const insert = at('.from("properties")');
    const photos = at("uploadPropertyPhotos(");
    const postal = at("resolvePostalCode({");
    const publish = at("publishPropertyWithPortals(");
    expect(insert).toBeLessThan(photos);
    expect(photos).toBeLessThan(postal);
    expect(postal).toBeLessThan(publish);
  });
  it("validările existente rămân înaintea inserării", () => {
    const insert = page.indexOf('.from("properties")');
    for (const rule of ["hasTransactionSelection(tx)", "landRequiredMessage(", 'form.status === "active"']) {
      const i = page.indexOf(rule, page.indexOf("mutationFn"));
      expect(i).toBeGreaterThan(-1);
      expect(i).toBeLessThan(insert);
    }
  });
});
