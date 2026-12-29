import { describe, expect, it } from "vitest";
import { COPY_ORIGINAL_DENIED_CODE, COPY_PHOTOS_NOTE, COPY_SHARED_CONTENT_NOTE, copyFieldLabel, copyOriginalDenied } from "./copy-edit";
import { developmentResyncSchema, presentDevelopmentResync } from "./resync";
import { RESYNC_UNRESOLVED_DENIED, RESYNC_UNRESOLVED_DIFFERENT, resyncCanStart, resyncLines, resyncRows } from "./resync-view";
import { friendlyError } from "@/lib/errors";

const DENIED = "Anunțul nu a fost salvat. Este o copie, iar ce modifici pe ea se scrie și în anunțul original HB-910, pe care nu ai drept de modificare. Cere agentului responsabil al originalului sau administratorului agenției să facă modificarea.";

describe("refuzul „fără drept pe original”", () => {
  it("motivul scris de baza de date ajunge neschimbat la agent, pe site și pe telefon", () => {
    const error = { code: COPY_ORIGINAL_DENIED_CODE, message: DENIED };
    expect(copyOriginalDenied(error)).toBe(DENIED);
    expect(friendlyError(error)).toBe(DENIED);
  });

  it("alte erori nu sunt luate drept acest refuz", () => {
    expect(copyOriginalDenied({ code: "42501", message: "permission denied for table properties" })).toBeNull();
    expect(copyOriginalDenied({ code: COPY_ORIGINAL_DENIED_CODE, message: " " })).toBeNull();
    expect(copyOriginalDenied(new Error(DENIED))).toBeNull();
    expect(copyOriginalDenied(null)).toBeNull();
  });
});

describe("textul din pagina copiei", () => {
  it("este cel cerut, iar pozele sunt numite ca excepție", () => {
    expect(COPY_SHARED_CONTENT_NOTE).toBe("Conținutul, starea, pozele și textele per portal sunt comune cu originalul. Ce modifici aici se salvează și în original, și în celelalte copii ale lui.");
    expect(COPY_PHOTOS_NOTE).toContain("nu ajunge în original");
  });
});

describe("previzualizarea resincronizării", () => {
  const raw = (over: Record<string, unknown> = {}) => ({ started: false, developments: [{ id: "00000000-0000-4000-8000-000000000030", name: "Parcul Fictiv",
    align: { copies: 0, content: 0, texts: 0, images: 0 }, remove: 0, publish: {}, storiaRetried: 0, skipped: [], ...over }] });
  const present = (over: Record<string, unknown> = {}) => presentDevelopmentResync(developmentResyncSchema.parse(raw(over)), (key) => (key === "homezz" ? "HomeZZ" : key));

  it("răspunsul fără câmpurile noi (forma veche) rămâne valid", () => {
    const result = present();
    expect(result.developments[0]).toMatchObject({ toOriginal: [], unresolved: [] });
    expect(resyncRows(result)).toEqual([]);
  });

  it("arată ce trece din copie în original, cu denumirile câmpurilor și ale portalurilor", () => {
    const result = present({ align: { copies: 1, content: 1, texts: 1, images: 0 }, toOriginal: [
      { copy: "HB-901", original: "HB-900", fields: ["comfort", "balcony", "camp_nou"], texts: false },
      { copy: "HB-901", original: "HB-900", fields: ["homezz"], texts: true }] });
    expect(resyncLines(result.developments[0]!)).toEqual([
      { label: "Copii de aliniat", value: "1" },
      { label: "Trec din copie în original", value: "HB-901 → HB-900: confort, balcon, camp nou; HB-901 → HB-900: texte pe HomeZZ" },
    ]);
    expect(resyncCanStart(result)).toBe(true);
  });

  it("câmpurile nerezolvate apar cu motivul lor și nu dau nimic de pornit", () => {
    const result = present({ unresolved: [
      { copy: "HB-901", original: "HB-900", fields: ["comfort"], texts: false, denied: false },
      { copy: "HB-911", original: "HB-910", fields: ["utilities"], texts: false, denied: true }] });
    expect(resyncRows(result)).toHaveLength(1);
    expect(resyncCanStart(result)).toBe(false);
    expect(resyncLines(result.developments[0]!)).toEqual([{ label: "Nerezolvate, rămân neschimbate",
      value: `HB-901 → HB-900: confort (${RESYNC_UNRESOLVED_DIFFERENT}); HB-911 → HB-910: utilități (${RESYNC_UNRESOLVED_DENIED})` }]);
  });

  it("un câmp fără denumire apare cu numele lui, lizibil", () => {
    expect(copyFieldLabel("building_structure")).toBe("structură");
    expect(copyFieldLabel("alt_camp")).toBe("alt camp");
  });
});
