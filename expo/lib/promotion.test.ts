// MB2 — „Promovare” pe telefon: alegerea fotografiilor, cererile de postare (numai cu confirmare), setările posterului
// și conversația cu pagina de desen a site-ului. Doar date inventate.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { actionGroups } from "./property-actions";
import {
  counter, createStudio, facebookMissing, facebookRequest, googleRequest, instagramMissing, instagramPhotoIds, instagramRequest, overLimit, posterAsk, posterHeight, posterStyle,
  promoSession, shareMessage, STUDIO_FAILED, STUDIO_SLOW, togglePhoto, withAvailableOptions, withSavedStyle, withTransaction,
} from "./promotion";
import type { Promotion } from "./promotion";
import type { PropertyActions } from "./property-actions";

const read = (...parts: string[]) => readFileSync(join(import.meta.dir, "..", ...parts), "utf8");
// O parte inventată a răspunsului CRM-ului, atât cât citesc regulile de aici.
const promo = {
  instagram: {
    kinds: [{ id: "ig_poster", label: "Poster în feed", needs: "poster" }, { id: "ig_album", label: "Poze ca album", needs: "photos" }, { id: "ig_photo", label: "O poză", needs: "photo" }, { id: "ig_story", label: "Story", needs: "poster" }],
    albumMin: 2, albumMax: 10, albumHint: "Selectează 2–10 poze în „Postare pe rețele sociale”.", photoHint: "Selectează o poză în „Postare pe rețele sociale”.",
  },
  poster: {
    photos: ["https://exemplu.invalid/a.jpg", "https://exemplu.invalid/b.jpg"], logoUrl: null, avatarUrl: null, listing: { title: "Apartament inventat" },
    settings: { template: "classic", format: "square", labelOn: true, overtitleOn: true, locationOn: true, priceOn: true, titleScale: 100, detailsOn: true, agentOn: false, bigPhotoOn: false, stampOn: false, stamp: "new", logoOn: false, transaction: "sale", photoIndex: 0, labelText: "De vânzare", title: "Apartament inventat", priceText: "100.000 €" },
    templates: [{ id: "classic", label: "Clasic" }, { id: "mosaic", label: "Mozaic" }],
    formats: [{ id: "square", label: "Pătrat (Feed)", width: 1080, height: 1080 }, { id: "story", label: "Story / Reel", width: 1080, height: 1920 }],
    stamps: [{ id: "new", label: "Nou" }],
    options: [{ key: "bigPhotoOn", label: "Poza mea (mare)", help: null, disabled: true }, { key: "logoOn", label: "Logo agenție", help: null, disabled: true }],
  },
} as unknown as Promotion;
const samplePropertyActions = { offer: { reason: null }, collaborator: { reason: null }, clone: true, archive: { can: true, archived: false }, remove: { can: true, question: "", text: "", confirm: "" }, agent: { name: "Agent Exemplu", canChange: true }, documents: 2, ownerReport: true, promotion: true } as PropertyActions;
const ID = "00000000-0000-4000-8000-000000000101";

test("rândul „Promovare” apare numai când CRM-ul îl știe; un server mai vechi nu îl arată", () => {
  const labels = (actions: typeof samplePropertyActions | null) => actionGroups(actions).flatMap((g) => g.rows.map((r) => r.label));
  expect(labels(samplePropertyActions)).toContain("Promovare");
  expect(labels({ ...samplePropertyActions, promotion: undefined as unknown as boolean })).not.toContain("Promovare");
  expect(labels(null)).toEqual(["Activitate nouă", "Comision nou"]);
  expect(read("app", "property", "[id].tsx")).toContain('pathname: "/property-promotion"');
  for (const screen of ["property-promotion", "property-poster", "property-post"]) expect(read("app", "_layout.tsx")).toContain(`<Stack.Screen name="${screen}"`);
});

test("fotografiile: ordinea bifării este ordinea postării, cu maximul CRM-ului", () => {
  expect(togglePhoto(["a"], "b", 10)).toEqual(["a", "b"]);
  expect(togglePhoto(["a", "b"], "a", 10)).toEqual(["b"]);
  expect(togglePhoto(["a", "b"], "c", 2)).toEqual(["a", "b"]);
});

test("contorul și limita de caractere; textul distribuit primește linkul numai la o ofertă publică", () => {
  expect([counter("abc", 2200), overLimit("abc", 2), overLimit("abc", 3)]).toEqual(["3 / 2200", true, false]);
  expect(shareMessage(" Text ", "https://exemplu.invalid/oferta/x")).toBe("Text\n\nhttps://exemplu.invalid/oferta/x");
  expect(shareMessage("Text", null)).toBe("Text");
});

test("nicio cerere de postare fără răspunsul agentului", () => {
  const fb = { pageId: "p1", kind: "photos" as const, message: "Text", photoIds: ["a", "b"], file: null };
  expect(facebookRequest(ID, fb, false)).toBeNull();
  expect(facebookRequest(ID, fb, true)).toEqual({ id: ID, pageId: "p1", kind: "photos", message: "Text", photoIds: ["a", "b"], confirmed: true });
  expect(facebookRequest(ID, { ...fb, kind: "link" }, true)?.photoIds).toEqual([]);
  expect(facebookRequest(ID, { ...fb, kind: "poster", file: "dosar/fisier.png" }, true)).toMatchObject({ photoIds: [], file: "dosar/fisier.png", confirmed: true });
  const ig = { accountId: "i1", kind: "ig_photo" as const, text: "Descriere", files: ["dosar/f.jpg"] };
  expect(instagramRequest(ID, ig, false)).toBeNull();
  expect(instagramRequest(ID, { ...ig, files: [] }, true)).toBeNull();
  expect(instagramRequest(ID, ig, true)).toEqual({ id: ID, accountId: "i1", kind: "ig_photo", text: "Descriere", files: ["dosar/f.jpg"], confirmed: true });
  expect(googleRequest(ID, { text: "T", cta: "learn_more", imageId: "f1", edit: false }, false)).toBeNull();
  expect(googleRequest(ID, { text: "T", cta: "learn_more", imageId: null, edit: false }, true)).toBeNull();
  expect(googleRequest(ID, { text: "T", cta: "altceva", imageId: "f1", edit: true }, true)).toEqual({ id: ID, text: "T", cta: "learn_more", imageId: "f1", edit: true, confirmed: true });
});

test("ce lipsește pentru o postare este spus înainte de buton", () => {
  expect(facebookMissing("photos", { photos: 0, poster: false }, "p1")).toBe("Selectează poze în „Postare pe rețele sociale”.");
  expect(facebookMissing("poster", { photos: 3, poster: false }, "p1")).toBe("Creează întâi posterul.");
  expect(facebookMissing("link", { photos: 0, poster: false }, "p1")).toBeNull();
  expect(facebookMissing("photos", { photos: 2, poster: false }, null)).toBe("Alege pagina.");
  expect(instagramMissing("ig_album", { photos: 1, poster: true }, promo.instagram, "i1")).toBe(promo.instagram.albumHint);
  expect(instagramMissing("ig_photo", { photos: 0, poster: true }, promo.instagram, "i1")).toBe(promo.instagram.photoHint);
  expect(instagramMissing("ig_story", { photos: 0, poster: false }, promo.instagram, "i1")).toBe("Creează întâi posterul.");
  expect(instagramMissing("ig_album", { photos: 2, poster: false }, promo.instagram, "i1")).toBeNull();
  expect(instagramPhotoIds("ig_album", ["a", "b", "c"], promo.instagram)).toEqual(["a", "b", "c"]);
  expect(instagramPhotoIds("ig_photo", ["a", "b"], promo.instagram)).toEqual(["a"]);
  expect(instagramPhotoIds("ig_poster", ["a", "b"], promo.instagram)).toEqual([]);
});

test("setările posterului: aspectul salvat pe telefon, fără ce lipsește agenției", () => {
  const base = promo.poster.settings;
  const saved = withSavedStyle(base, { template: "mosaic", format: "story", logoOn: true, bigPhotoOn: true, title: "alt titlu", stampOn: "da" });
  expect([saved.template, saved.format, saved.title, saved.stampOn]).toEqual(["mosaic", "story", base.title, false]);
  const usable = withAvailableOptions({ ...saved, photoIndex: 9, template: "necunoscut" }, promo.poster);
  expect([usable.logoOn, usable.bigPhotoOn, usable.template, usable.photoIndex]).toEqual([false, false, "classic", promo.poster.photos.length - 1]);
  expect(Object.keys(posterStyle(base))).not.toContain("title");
  expect(withTransaction(base, { id: "rent", label: "Închiriere", labelText: "De închiriat", priceText: "500 €" })).toMatchObject({ transaction: "rent", labelText: "De închiriat", priceText: "500 €" });
  expect(posterHeight(promo.poster, "story", 270)).toBe(480);
  expect(posterAsk(promo.poster, base, 1080, "#152432")).toMatchObject({ type: "poster", maxWidth: 1080, media: { photos: promo.poster.photos, logoUrl: null } });
});

test("pagina de desen: cererile așteaptă „gata”, fiecare răspuns ajunge la cererea lui, refuzul vine ca propoziție", async () => {
  const sent: { id: string; type: string }[] = [];
  const studio = createStudio((text) => sent.push(JSON.parse(text)), 50);
  const first = studio.ask({ type: "poster" });
  const second = studio.ask({ type: "poster-file" });
  expect(sent).toEqual([]);
  studio.receive(JSON.stringify({ type: "ready" }));
  expect(sent.map((m) => m.type)).toEqual(["poster", "poster-file"]);
  studio.receive("nu este json");
  studio.receive(JSON.stringify({ id: "necunoscut", ok: true }));
  studio.receive(JSON.stringify({ id: sent[1]!.id, ok: false, error: "Creează întâi posterul." }));
  studio.receive(JSON.stringify({ id: sent[0]!.id, ok: true, width: 1080, height: 1080 }));
  expect(await first).toMatchObject({ ok: true, width: 1080 });
  expect(await second.then(() => "ok", (e: Error) => e.message)).toBe("Creează întâi posterul.");
  const silent = studio.ask({ type: "poster" });
  studio.receive(JSON.stringify({ id: sent[2]!.id, ok: false }));
  expect(await silent.then(() => "ok", (e: Error) => e.message)).toBe(STUDIO_FAILED);
  expect(await studio.ask({ type: "poster" }).then(() => "ok", (e: Error) => e.message)).toBe(STUDIO_SLOW);
  studio.close();
});

test("alegerile agentului țin cât aplicația e deschisă, pe proprietate", () => {
  const session = promoSession(ID);
  session.selected = ["a"];
  expect(promoSession(ID).selected).toEqual(["a"]);
  expect(promoSession("alt-anunt").selected).toBeNull();
});

test("părțile native noi se încarcă numai când există, iar posterul și distribuirea spun ce lipsește", () => {
  const files = read("lib", "share-files.ts");
  expect(files).toContain('TurboModuleRegistry?.get("RNShare")');
  expect(files).toContain('requireOptionalNativeModule("ExpoClipboard")');
  expect(files).not.toMatch(/^import .* from "(react-native-share|expo-clipboard|expo-file-system)"/m);
  const browser = read("components", "app", "PromoBrowser.tsx");
  expect(browser).toContain('TurboModuleRegistry?.get("RNCWebViewModule")');
  expect(browser).not.toMatch(/^import .* from "react-native-webview"/m);
  expect(read("app", "property-poster.tsx")).toContain("Actualizează aplicația ca să creezi postere.");
  // Nicio cerere de acces la fotografii: salvarea trece prin meniul de distribuire al telefonului.
  for (const file of [files, read("app", "property-promotion.tsx"), read("app", "property-poster.tsx")]) expect(file).not.toMatch(/media-library|requestPermission/);
});

test("exemplul pentru capturi nu numește nicio persoană, agenție sau pagină reală", () => {
  const sample = read("lib", "sample-promotion.ts");
  expect(sample).not.toMatch(/habitoo|imobiliare\.ro|storia|olx/i);
  expect(sample).toContain("Pagina Exemplu");
  expect(sample).toContain("Conectează pagina din Setări → Promovare");
});
