import { describe, expect, it } from "vitest";
import { HOUSERA_DRAFT_SENTENCE, HOUSERA_PENDING_SENTENCE, houseraDraftWithoutPhotos, houseraPendingView } from "./status-view";

describe("Housera în moderare", () => {
  it("celula housera cu state syncing → „În moderare Housera”", () => {
    expect(houseraPendingView("housera", "syncing")).toEqual({ label: "În moderare Housera", pill: "pending" });
    expect(houseraPendingView("housera", "published")).toBeNull();
  });
});

describe("HS5b: ciornă Housera fără poze", () => {
  it("ofertă draft fără photos_hash: eticheta și propoziția pentru ciornă", () => {
    const offers = [{ status: "draft" }];
    const draft = houseraDraftWithoutPhotos(offers);
    expect(draft).toBe(true);
    expect(houseraPendingView("housera", "syncing", draft)).toEqual({ label: "Ciornă pe Housera", pill: "pending" });
    expect(draft ? HOUSERA_DRAFT_SENTENCE : HOUSERA_PENDING_SENTENCE).toBe("Housera trimite anunțul la moderare abia după prima poză. Adaugă cel puțin o poză publicabilă și salvează anunțul.");
  });

  it("ofertă draft cu photos_hash rămâne în moderare", () => {
    const draft = houseraDraftWithoutPhotos([{ status: "draft", photos_hash: "hash" }]);
    expect(draft).toBe(false);
    expect(houseraPendingView("housera", "syncing", draft)).toEqual({ label: "În moderare Housera", pill: "pending" });
  });

  it("ofertă pending rămâne în moderare", () => {
    const draft = houseraDraftWithoutPhotos([{ status: "pending" }]);
    expect(draft).toBe(false);
    expect(houseraPendingView("housera", "syncing", draft)).toEqual({ label: "În moderare Housera", pill: "pending" });
  });

  it("vânzare și închiriere, ambele draft fără poze: ciornă", () => {
    const draft = houseraDraftWithoutPhotos([{ status: "draft" }, { status: "draft" }]);
    expect(draft).toBe(true);
    expect(houseraPendingView("housera", "syncing", draft)).toEqual({ label: "Ciornă pe Housera", pill: "pending" });
  });
});
