import { describe, expect, it } from "vitest";
import { HOUSERA_DRAFT_SENTENCE, HOUSERA_PENDING_SENTENCE, houseraDraftWithoutPhotos, houseraPendingView } from "./status-view";
import { houseraEnv } from "./config";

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

describe("HS5d: ciorna ține cont doar de mediul Housera activ", () => {
  const offers = [
    { env: "staging", status: "paused", photos_hash: "old-photos" },
    { env: "production", status: "draft" },
  ];

  it("producție activă: oferta veche staging nu împiedică eticheta de ciornă", () => {
    const before = structuredClone(offers);
    const draft = houseraDraftWithoutPhotos(offers, houseraEnv({ HOUSERA_ENV: "production" }));
    expect(draft).toBe(true);
    expect(houseraPendingView("housera", "syncing", draft)?.label).toBe("Ciornă pe Housera");
    expect(offers).toEqual(before);
  });

  it("staging activ: ciorna de producție nu produce eticheta de ciornă", () => {
    const draft = houseraDraftWithoutPhotos(offers, houseraEnv({ HOUSERA_ENV: "staging" }));
    expect(draft).toBe(false);
    expect(houseraPendingView("housera", "syncing", draft)?.label).toBe("În moderare Housera");
  });

  it.each(["staging", "production"])("ofertele doar din mediul activ %s păstrează rezultatul anterior", (env) => {
    const activeEnv = houseraEnv({ HOUSERA_ENV: env });
    const drafts = [{ env, status: "draft" }, { env, status: "draft" }];
    const withPhotos = [{ env, status: "draft", photos_hash: "photos" }];
    expect(houseraDraftWithoutPhotos(drafts, activeEnv)).toBe(true);
    expect(houseraDraftWithoutPhotos(drafts, activeEnv)).toBe(houseraDraftWithoutPhotos(drafts));
    expect(houseraDraftWithoutPhotos(withPhotos, activeEnv)).toBe(false);
    expect(houseraDraftWithoutPhotos(withPhotos, activeEnv)).toBe(houseraDraftWithoutPhotos(withPhotos));
  });

  it("fără oferte din mediul activ nu afișează ciornă; ofertele fără mediu rămân staging", () => {
    expect(houseraDraftWithoutPhotos([{ env: "staging", status: "draft" }], "production")).toBe(false);
    expect(houseraDraftWithoutPhotos([{ status: "draft" }], "staging")).toBe(true);
    expect(houseraDraftWithoutPhotos([{ status: "draft" }], "production")).toBe(false);
  });
});
