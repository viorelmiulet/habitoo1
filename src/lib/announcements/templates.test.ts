/** NW2 — regulile editorului de newsletter: modele, secțiuni, texte de completat, comunicarea veche, salvarea automată. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announcementBodyText, isNewsCategory } from "./content";
import { announcementSectionErrors, type AnnouncementSection } from "./sections";
import {
  NEWSLETTER_PLACEHOLDERS, NEWSLETTER_TEMPLATES, addSection, agenciesPhrase, canMoveSection, draftPatch, isLegacyDraft, legacyToSections,
  moveSection, newSection, placeholderErrors, placeholderSections, removeSection, renderableSections, templateOf, templateSections,
  type NewsletterDraft,
} from "./templates";
import { createAutosaver, type SaveStatus } from "./autosave";

const ID = "11111111-1111-4111-8111-111111111111";
const base: NewsletterDraft = {
  category: "features", subject: "Exemplu", body: "", sections: [], buttonLabel: "", buttonUrl: "", coverPath: "", coverAlt: "", materials: [],
  audience: "admins", allAgencies: true, organizationIds: [], inApp: true,
};
const text = (t: string): AnnouncementSection => ({ type: "text", text: t });

describe("modelele", () => {
  it("sunt patru, cu felul cerut: trei noutăți și un mesaj de serviciu", () => {
    expect(NEWSLETTER_TEMPLATES.map((t) => [t.label, t.kind, isNewsCategory(t.category)])).toEqual([
      ["Versiune nouă", "noutate", true], ["Portal nou", "noutate", true], ["Sfat pentru agenți", "noutate", true], ["Anunț important", "serviciu", false],
    ]);
  });
  it("pun secțiuni valide, care se pot salva, dar numai cu texte de completat", () => {
    for (const t of NEWSLETTER_TEMPLATES) {
      const sections = templateSections(t.id);
      expect(announcementSectionErrors(sections), t.id).toEqual([]);
      expect(placeholderSections(sections).length, t.id).toBeGreaterThan(0);
      expect(placeholderErrors("Subiect", sections)[0], t.id).toMatch(/are încă un text de completat/);
      expect(templateOf(t.category, sections), t.id).toBe(t.id);
      // Fiecare text scris de model este fie de completat, fie o etichetă, un salut sau butonul spre platformă.
      const fixed = ["Funcții noi", "Portal nou", "Sfat pentru agenți", "Anunț important", "Bună, {prenume},", "Deschide Habitoo", ""];
      for (const s of sections) {
        const texts = s.type === "titlu" ? [s.label, s.title, s.subtitle] : s.type === "text" ? s.text.split("\n\n") : s.type === "lista" ? s.rows.flatMap((r) => [r.title, r.text]) : s.type === "buton" ? [s.label] : [];
        for (const x of texts) expect(fixed.includes(x) || NEWSLETTER_PLACEHOLDERS.includes(x), `${t.id}: „${x}”`).toBe(true);
      }
    }
  });
  it("nu se modifică atunci când ciorna făcută din ele este editată", () => {
    const first = templateSections("version");
    (first[0] as { title: string }).title = "Altceva";
    expect((templateSections("version")[0] as { title: string }).title).not.toBe("Altceva");
  });
});

describe("textele de completat", () => {
  it("dispar din erori abia când sunt toate înlocuite", () => {
    const sections = templateSections("important");
    expect(placeholderSections(sections)).toEqual([0, 1]);
    const done: AnnouncementSection[] = [
      { type: "titlu", label: "Anunț important", title: "Lucrări programate", subtitle: "Joi, între 22:00 și 23:00.", habi: false },
      text("Bună, {prenume},\n\nPlatforma nu va putea fi folosită o oră."),
    ];
    expect(placeholderErrors("Lucrări programate", done)).toEqual([]);
    expect(placeholderErrors("Lucrări", [done[0] as AnnouncementSection, sections[1] as AnnouncementSection])).toEqual(["Secțiunea 2 (Text) are încă un text de completat."]);
  });
  it("o secțiune adăugată de mână este validă, dar tot de completat", () => {
    for (const type of ["titlu", "text", "lista", "buton"] as const) {
      const s = newSection(type);
      expect(announcementSectionErrors([s])).toEqual([]);
      expect(placeholderSections([s])).toEqual([0]);
    }
  });
});

describe("lista de secțiuni", () => {
  const a = text("a"), b = text("b"), c = text("c");
  const titlu = newSection("titlu");
  it("adaugă la sfârșit, iar titlul mereu primul și o singură dată", () => {
    expect(addSection([a], b)).toEqual([a, b]);
    expect(addSection([a, b], titlu)).toEqual([titlu, a, b]);
    const withTitle = [titlu, a];
    expect(addSection(withTitle, newSection("titlu"))).toBe(withTitle);
    const full = Array.from({ length: 12 }, () => a);
    expect(addSection(full, b)).toBe(full);
  });
  it("mută în sus și în jos, fără să scoată titlul de pe primul loc", () => {
    expect(moveSection([a, b, c], 2, 0)).toEqual([c, a, b]);
    expect(moveSection([a, b, c], 0, 1)).toEqual([b, a, c]);
    const list = [titlu, a, b];
    expect(canMoveSection(list, 1, 0)).toBe(false);
    expect(canMoveSection(list, 0, 1)).toBe(false);
    expect(moveSection(list, 1, 0)).toBe(list);
    expect(moveSection(list, 1, 2)).toEqual([titlu, b, a]);
    expect(moveSection(list, 2, 3)).toBe(list);
  });
  it("șterge doar secțiunea aleasă", () => { expect(removeSection([a, b, c], 1)).toEqual([a, c]); });
  it("previzualizarea sare doar secțiunea scrisă pe jumătate", () => {
    expect(renderableSections([a, { type: "buton", label: "Vezi", url: "habitoo.ro" }, c])).toEqual([a, c]);
  });
});

describe("comunicarea veche", () => {
  const old = {
    ...base, subject: "Mentenanță joi seara", category: "maintenance" as const,
    body: `## Ce se întâmplă\n\nJoi, platforma se oprește o oră.\n\n![Graficul lucrărilor](${ID}/${"a".repeat(32)}-grafic.png)\n\n- primul pas\n- al doilea pas\n\nMulțumim, **echipa Habitoo**.`,
    buttonLabel: "Vezi detalii", buttonUrl: "https://www.habitoo.ro/blog",
    coverPath: `${ID}/${"b".repeat(32)}-coperta.jpg`, coverAlt: "Coperta anunțului",
    materials: [{ path: `${ID}/${"c".repeat(32)}-ghid.pdf`, name: "ghid.pdf", mime: "application/pdf", size: 1200 }],
  };
  it("este recunoscută și se salvează neschimbată cât timp nu are secțiuni", () => {
    expect(isLegacyDraft(old)).toBe(true);
    expect(isLegacyDraft(base)).toBe(false);
    const patch = draftPatch(old, ID);
    expect(patch.body).toBe(old.body);
    expect(patch.sections).toEqual([]);
    expect(patch.button_label).toBe("Vezi detalii");
  });
  it("trece la secțiuni fără să piardă text, imagini, materiale sau buton", () => {
    const r = legacyToSections(old);
    if ("error" in r) throw new Error(r.error);
    expect(r.sections.map((s) => s.type)).toEqual(["titlu", "imagine", "text", "imagine", "text", "fisiere", "buton"]);
    expect(announcementSectionErrors(r.sections, ID)).toEqual([]);
    const words = r.sections.map((s) => (s.type === "text" ? announcementBodyText(s.text) : s.type === "titlu" ? s.title : s.type === "imagine" ? s.alt : s.type === "buton" ? `${s.label} ${s.url}` : s.type === "fisiere" ? s.files.map((f) => f.name).join(" ") : "")).join("\n");
    for (const piece of ["Mentenanță joi seara", "Coperta anunțului", "Ce se întâmplă", "Joi, platforma se oprește o oră.", "Graficul lucrărilor", "primul pas", "al doilea pas", "echipa Habitoo", "ghid.pdf", "Vezi detalii", "https://www.habitoo.ro/blog"])
      expect(words, piece).toContain(piece);
    // Textul rămâne cu marcajele lui, ca titlurile, listele și textul îngroșat să arate la fel.
    expect(r.sections[2]).toEqual({ type: "text", text: "## Ce se întâmplă\n\nJoi, platforma se oprește o oră." });
    expect(r.sections[4]).toEqual({ type: "text", text: "- primul pas\n- al doilea pas\n\nMulțumim, **echipa Habitoo**." });
    const patch = draftPatch({ ...old, sections: r.sections, body: "", buttonLabel: "", buttonUrl: "", coverPath: "", coverAlt: "", materials: [] }, ID);
    expect(patch.body).toContain("Joi, platforma se oprește o oră.");
    expect(patch.sections).toHaveLength(7);
  });
  it("un text mai lung decât o secțiune se împarte la paragrafe, fără pierderi", () => {
    const paragraphs = Array.from({ length: 30 }, (_x, i) => `Paragraful ${i + 1}. ${"cuvânt ".repeat(40).trim()}`);
    const r = legacyToSections({ ...base, subject: "", body: paragraphs.join("\n\n") });
    if ("error" in r) throw new Error(r.error);
    expect(r.sections.length).toBeGreaterThan(1);
    expect(r.sections.map((s) => (s.type === "text" ? s.text : "")).join("\n\n")).toBe(paragraphs.join("\n\n"));
  });
  it("nu schimbă nimic când nu încape în reguli și spune de ce", () => {
    const r = legacyToSections({ ...old, buttonUrl: "http://exemplu.test" });
    expect(r).toEqual({ error: expect.stringContaining("https://") });
  });
  it("o ciornă cu o secțiune incompletă nu se salvează și spune motivul", () => {
    expect(() => draftPatch({ ...base, sections: [{ type: "buton", label: "", url: "https://www.habitoo.ro" }] }, ID)).toThrow(/textul butonului e obligatoriu/);
  });
});

it("numără agențiile corect în română", () => {
  expect([1, 13, 20, 100, 113].map(agenciesPhrase)).toEqual(["1 agenție", "13 agenții", "20 de agenții", "100 de agenții", "113 agenții"]);
});

describe("salvarea automată", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it("salvează singură ultima versiune, o singură dată, după ce scrisul se oprește", async () => {
    const save = vi.fn(async (_v: string) => undefined), states: SaveStatus["state"][] = [];
    const s = createAutosaver<string>({ save, delay: 800, onStatus: (x) => states.push(x.state) });
    s.change("a"); s.change("ab"); s.change("abc");
    expect(s.unsaved()).toBe(true);
    await vi.advanceTimersByTimeAsync(799);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save.mock.calls).toEqual([["abc"]]);
    expect(s.status().state).toBe("saved");
    expect(s.unsaved()).toBe(false);
    expect(states.at(0)).toBe("saving");
  });
  it("o modificare făcută în timpul salvării pleacă imediat după, iar `flush` așteaptă ultima versiune", async () => {
    let release = () => undefined as void;
    const save = vi.fn((_v: string) => new Promise<void>((r) => { release = r; }));
    const s = createAutosaver<string>({ save, delay: 10 });
    s.change("unu");
    await vi.advanceTimersByTimeAsync(10);
    s.change("doi");
    const done = s.flush();
    release(); await vi.advanceTimersByTimeAsync(0);
    release(); await vi.advanceTimersByTimeAsync(0);
    expect(await done).toBe(true);
    expect(save.mock.calls).toEqual([["unu"], ["doi"]]);
    expect(s.status().state).toBe("saved");
  });
  it("la eșec spune că nu s-a salvat, păstrează versiunea și o salvează la reîncercare", async () => {
    const save = vi.fn<(v: string) => Promise<void>>().mockRejectedValueOnce(new Error("Verifică legătura la internet și încearcă din nou.")).mockResolvedValue(undefined);
    const s = createAutosaver<string>({ save, delay: 10 });
    s.change("text");
    await vi.advanceTimersByTimeAsync(10);
    expect(s.status()).toEqual({ state: "error", error: "Verifică legătura la internet și încearcă din nou." });
    expect(s.unsaved()).toBe(true);
    expect(await s.flush()).toBe(true);
    expect(save.mock.calls).toEqual([["text"], ["text"]]);
    expect(s.status().state).toBe("saved");
  });
  it("`flush` întoarce fals cât timp salvarea eșuează, ca testul și trimiterea să nu plece cu o versiune veche", async () => {
    const s = createAutosaver<string>({ save: () => Promise.reject(new Error("x")), delay: 10 });
    s.change("text");
    expect(await s.flush()).toBe(false);
    expect(await s.flush()).toBe(false);
  });
});
