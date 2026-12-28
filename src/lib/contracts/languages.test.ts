// BI1: lista limbilor pentru contracte bilingve și fontul extins al PDF-ului.
// Toate textele și datele sunt fictive.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { CONTRACT_FONT_BOLD_B64, CONTRACT_FONT_REGULAR_B64 } from "./fonts";
import {
  CONTRACT_LANGUAGES, CONTRACT_LANGUAGE_CODES, contractLanguage, isContractLanguageCode, type ContractLanguageCode,
} from "./languages";
import { buildContractPdfWithLayout, type ContractPdfInput } from "./pdf.server";
import { renderRentalAgreement } from "./templates";

const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock("./fonts-extended.server", async (original) => {
  loads.count += 1;
  return await original<typeof import("./fonts-extended.server")>();
});

const OUT = process.env["BI1_OUT"];

/** Literele specifice fiecărei limbi, mici și mari. */
const LETTERS: Record<ContractLanguageCode, string> = {
  en: "abcdefghijklmnopqrstuvwxyz",
  sq: "çëÇË",
  bs: "čćđšžČĆĐŠŽ",
  bg: "абвгдежзийклмнопрстуфхцчшщъьюяЩЪЬЮЯ",
  cs: "áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ",
  hr: "čćđšžČĆĐŠŽ",
  da: "æøåÆØÅ",
  et: "äõöüšžÄÕÖÜŠŽ",
  fi: "äöåšžÄÖÅŠŽ",
  fr: "àâæçéèêëîïôœùûüÿÀÂÆÇÉÈÊËÎÏÔŒÙÛÜŸ«»",
  de: "äöüßÄÖÜẞ„“".replace("ẞ", ""),
  el: "αβγδεζηθικλμνξοπρσςτυφχψωάέήίόύώϊϋΐΰΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩΆΈΉΊΌΎΏ",
  ga: "áéíóúÁÉÍÓÚ",
  is: "áðéíóúýþæöÁÐÉÍÓÚÝÞÆÖ",
  it: "àèéìíîòóùúÀÈÉÌÒÙ",
  lv: "āčēģīķļņšūžĀČĒĢĪĶĻŅŠŪŽ",
  lt: "ąčęėįšųūžĄČĘĖĮŠŲŪŽ",
  mk: "абвгдѓежзѕијклљмнњопрстќуфхцчџшЃЅЈЉЊЌЏ",
  hu: "áéíóöőúüűÁÉÍÓÖŐÚÜŰ",
  mt: "ċġħżàèìòùĊĠĦŻ",
  nl: "áéëïóöüĳÁÉËÏÓÖÜĲ",
  no: "æøåéòôÆØÅ",
  pl: "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ",
  pt: "áâãàçéêíóôõúÁÂÃÀÇÉÊÍÓÔÕÚ",
  ru: "абвгдеёжзийклмнопрстуфхцчшщъыьэюяЁЫЭ№",
  sr: "абвгдђежзијклљмнњопрстћуфхцчџшЂЉЊЋЏčćđšžČĆĐŠŽ",
  sk: "áäčďéíĺľňóôŕšťúýžÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ",
  sl: "čšžČŠŽ",
  es: "áéíñóúü¿¡ÁÉÍÑÓÚÜ",
  sv: "åäöÅÄÖ",
  tr: "çğıİöşüÇĞÖŞÜ",
  uk: "абвгґдеєжзиіїйклмнопрстуфхцчшщьюяҐЄІЇ’",
};
const COMMON = "ăâîșțĂÂÎȘȚ „”“‘’«»–—•€0123456789.,;:!?()/%";

const SAMPLES: Partial<Record<ContractLanguageCode, string>> = {
  hu: "A bérlő köteles a bérleti díjat időben megfizetni. Őrző űr.",
  pl: "Najemca zobowiązuje się płacić czynsz w terminie. Żółć, gęślą jaźń.",
  tr: "Kiracı, kira bedelini zamanında ödemekle yükümlüdür. Işık, ağaç, İstanbul.",
  el: "Ο μισθωτής υποχρεούται να καταβάλλει το μίσθωμα εγκαίρως.",
  uk: "Орендар зобов’язаний вчасно сплачувати орендну плату. Її ґанок, є їжа.",
};

async function fonts() {
  const { CONTRACT_FONT_EXTENDED_REGULAR_B64, CONTRACT_FONT_EXTENDED_BOLD_B64 } = await vi.importActual<
    typeof import("./fonts-extended.server")
  >("./fonts-extended.server");
  return [CONTRACT_FONT_EXTENDED_REGULAR_B64, CONTRACT_FONT_EXTENDED_BOLD_B64].map((b64) =>
    fontkit.create(Buffer.from(b64, "base64")),
  );
}
const missing = (font: { hasGlyphForCodePoint(code: number): boolean }, text: string) =>
  [...text].filter((char) => !font.hasGlyphForCodePoint(char.codePointAt(0)!));

/** Caracterele pe care PDF-ul le poate reda ca text (din tabelele ToUnicode ale fonturilor încorporate). */
async function pdfCharacters(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const found = new Set<string>();
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    let content: string;
    try {
      content = object.dict.get(PDFName.of("Filter"))
        ? inflateSync(Buffer.from(object.contents)).toString("latin1")
        : Buffer.from(object.contents).toString("latin1");
    } catch { continue; }
    if (!content.includes("beginbfrange") && !content.includes("beginbfchar")) continue;
    for (const match of content.matchAll(/^<[0-9A-Fa-f]{4}>[ \t]+<([0-9A-Fa-f]{4,})>[ \t]*$/gm)) {
      const hex = match[1]!;
      for (let i = 0; i + 4 <= hex.length; i += 4) found.add(String.fromCharCode(parseInt(hex.slice(i, i + 4), 16)));
    }
  }
  return found;
}

const party = (role: string, roleLabel: string, fullName: string) => ({ role, roleLabel, fullName, details: [], signature: null });
const agency = { name: "Agenție demonstrativă", phone: "0700 000 000", email: "contact@exemplu.test" };
const parties = [party("landlord", "Proprietar", "Ana Exemplu"), party("tenant", "Chiriaș", "Ion Fictiv")];
const rentalBody = renderRentalAgreement({
  signingDate: "15.01.2026", landlord: { fullName: "Ana Exemplu" }, tenant: { fullName: "Ion Fictiv" },
  rooms: 2, propertyAddress: "Str. Exemplu nr. 1", destination: "locuinta", durationMonths: 12,
  startDate: "01.02.2026", rent: 500, deposit: 500, currency: "EUR",
} as never);
const rental: ContractPdfInput = { title: "", body: rentalBody, agency, parties, rentalAgreement: true };

describe("BI1: lista limbilor", () => {
  it("are cele 32 de limbi, fără română, cu engleza prima și restul alfabetic", () => {
    expect(CONTRACT_LANGUAGES).toHaveLength(32);
    expect(new Set(CONTRACT_LANGUAGE_CODES).size).toBe(32);
    expect(CONTRACT_LANGUAGE_CODES).not.toContain("ro");
    expect(CONTRACT_LANGUAGES[0]).toEqual({ code: "en", name: "Engleză", nativeName: "English" });
    const rest = CONTRACT_LANGUAGES.slice(1).map((language) => language.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, "ro")));
    expect(CONTRACT_LANGUAGES.map((language) => language.name).sort()).toEqual([
      "Albaneză", "Bosniacă", "Bulgară", "Cehă", "Croată", "Daneză", "Engleză", "Estonă", "Finlandeză", "Franceză",
      "Germană", "Greacă", "Irlandeză", "Islandeză", "Italiană", "Letonă", "Lituaniană", "Macedoneană", "Maghiară",
      "Malteză", "Neerlandeză", "Norvegiană", "Polonă", "Portugheză", "Rusă", "Slovacă", "Slovenă", "Spaniolă",
      "Suedeză", "Sârbă", "Turcă", "Ucraineană",
    ].sort());
    for (const language of CONTRACT_LANGUAGES) {
      expect(language.code).toMatch(/^[a-z]{2}$/);
      expect(language.nativeName.trim()).not.toBe("");
    }
  });

  it("recunoaște numai codurile din listă", () => {
    expect(isContractLanguageCode("hu")).toBe(true);
    expect(isContractLanguageCode("ro")).toBe(false);
    expect(isContractLanguageCode(null)).toBe(false);
    expect(contractLanguage("el")?.name).toBe("Greacă");
    expect(contractLanguage("ro")).toBeNull();
  });
});

describe("BI1: fontul extins", () => {
  it("are, în Regular și Bold, literele specifice fiecărei limbi și numele ei propriu", async () => {
    const [regular, bold] = await fonts();
    for (const language of CONTRACT_LANGUAGES) {
      const text = LETTERS[language.code] + language.nativeName + language.name + COMMON;
      expect(LETTERS[language.code].length).toBeGreaterThan(0);
      expect({ code: language.code, missing: missing(regular!, text) }).toEqual({ code: language.code, missing: [] });
      expect({ code: language.code, missing: missing(bold!, text) }).toEqual({ code: language.code, missing: [] });
    }
  });

  it("păstrează toate caracterele și lățimile fontului de până acum", async () => {
    const extended = await fonts();
    const current = [CONTRACT_FONT_REGULAR_B64, CONTRACT_FONT_BOLD_B64].map((b64) => fontkit.create(Buffer.from(b64, "base64")));
    for (const [index, font] of current.entries()) {
      const next = extended[index]!;
      expect(next.unitsPerEm).toBe(font.unitsPerEm);
      expect(next.ascent).toBe(font.ascent);
      expect(next.descent).toBe(font.descent);
      expect(font.characterSet.length).toBeGreaterThan(200);
      for (const code of font.characterSet) {
        // U+FFFF este marcajul de sfârșit al tabelului de caractere, nu un caracter.
        if (code === 0xffff) continue;
        expect(next.hasGlyphForCodePoint(code)).toBe(true);
        expect(next.glyphForCodePoint(code).advanceWidth).toBe(font.glyphForCodePoint(code).advanceWidth);
      }
    }
  });

  it("este un fișier doar pentru server, încărcat numai prin import() din generatorul PDF", () => {
    const source = readFileSync(new URL("./pdf.server.ts", import.meta.url), "utf8");
    expect(source).toContain('await import("./fonts-extended.server")');
    expect(source).not.toMatch(/^import .*fonts-extended/m);
    expect(readFileSync(new URL("./languages.ts", import.meta.url), "utf8")).not.toMatch(/^import /m);
  });
});

describe("BI1: PDF-ul contractului", () => {
  // Rulează primul: până aici fontul extins nu a fost cerut de nimeni.
  it("fără a doua limbă nu încarcă fontul extins și păstrează așezarea de până acum", async () => {
    const result = await buildContractPdfWithLayout(rental);
    const explicit = await buildContractPdfWithLayout({ ...rental, secondLanguage: null });
    expect(loads.count).toBe(0);
    // Așezarea pe același contract fictiv. CR3: cu semnăturile trece pe ultima pagină ultimul articol întreg, nu doar
    // ultimul paragraf, deci ele încep mai jos decât înainte; numărul de pagini este același.
    expect(result.layout).toEqual({
      pageCount: 3,
      tail: { page: 2, top: 612.64, bottom: 584.89 },
      signatures: { page: 2, top: 584.89, bottom: 377.39 },
      slots: [
        { page: 2, x: 56, top: 527.39, bottom: 377.39, width: 225.64 },
        { page: 2, x: 313.64, top: 527.39, bottom: 377.39, width: 225.64 },
      ],
      floor: 80,
    });
    expect(explicit.layout).toEqual(result.layout);
    // Fontul obișnuit nu are litere grecești sau chirilice.
    const characters = await pdfCharacters(result.bytes);
    expect(characters.has("ț")).toBe(true);
    expect([...characters].some((char) => char >= "\u0370" && char <= "\u04ff")).toBe(false);
  });

  it("cu a doua limbă încarcă fontul extins și conține textele în maghiară, polonă, turcă, greacă și ucraineană", async () => {
    const body = Object.entries(SAMPLES).map(([code, text]) => `${contractLanguage(code)!.nativeName}: ${text}`).join("\n");
    const result = await buildContractPdfWithLayout({
      title: "Contract de închiriere / Lease agreement", body, agency, parties, secondLanguage: "uk",
    });
    expect(loads.count).toBe(1);
    if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/bilingv.pdf`, result.bytes); }
    expect(result.layout.pageCount).toBe(1);
    const characters = await pdfCharacters(result.bytes);
    for (const [code, text] of Object.entries(SAMPLES)) {
      const absent = [...text].filter((char) => char !== " " && !characters.has(char));
      expect({ code, absent }).toEqual({ code, absent: [] });
    }
  });

  it("textul românesc se așază la fel cu fontul extins", async () => {
    const plain = await buildContractPdfWithLayout(rental);
    const bilingual = await buildContractPdfWithLayout({ ...rental, secondLanguage: "en" });
    expect(bilingual.layout).toEqual(plain.layout);
  });
});
