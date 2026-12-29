// CR3: nota GDPR rămâne anexă, pe pagina ei, cu semnăturile de primire pe pagina pe care se termină textul notei;
// semnele din șabloane există în toate fonturile. Date inventate.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import fontkit from "@pdf-lib/fontkit";
import { describe, expect, it } from "vitest";
import { expectClean, expectContractLastPage, expectNoticeLastPage, expectPageRules, placement } from "./cr3-checks";
import { KIND_LABEL } from "./cr3-fixture";
import { CONTRACT_FONT_BOLD_B64, CONTRACT_FONT_REGULAR_B64 } from "./fonts";
import { CONTRACT_FONT_EXTENDED_BOLD_B64, CONTRACT_FONT_EXTENDED_REGULAR_B64 } from "./fonts-extended.server";
import { GDPR_NOTICE_STANDARD_BODY } from "./gdpr-notice";
import { buildContractPdfWithLayout } from "./pdf.server";
import { STANDARD_CONTRACT_TEMPLATES } from "./standard-templates";
import { PAGES_BEFORE, SWEEP, both, built } from "./pdf-last-page.shared";

const NOTICE_LINES = 52;
const SWEEPS = [
  ["commission", 1], ["commission", 2], ["viewing", 1], ["exclusive_representation", 1],
] as const;

describe.each([false, true])("CR3: nota GDPR și semnăturile de primire (bilingv: %s)", (bilingual) => {
  for (const [kind, persons] of SWEEPS) {
    it(`${KIND_LABEL[kind]}, ${persons === 1 ? "o persoană" : "două persoane"} pe parte: semnăturile de primire pe pagina textului notei, la fiecare lungime`, async () => {
      const seen = { plain: 0, squeezed: 0, moved: 0 };
      for (let noticeExtra = 0; noticeExtra <= NOTICE_LINES; noticeExtra += 1) {
        const { unsigned, signed } = await both({ kind, persons, bilingual, noticeExtra });
        for (const { input, layout } of [unsigned, signed]) {
          expectContractLastPage(input, layout);
          expectNoticeLastPage(layout);
          expectClean(layout);
          expect(layout.notice!.slots).toHaveLength(persons);
          // CR7: aceleași reguli pentru notă: titluri, paragrafe despărțite, nicio pagină aproape goală.
          expectPageRules(input, layout);
        }
        expect(unsigned.layout.pageCount, `${noticeExtra} rânduri`).toBeLessThanOrEqual(PAGES_BEFORE.notice[`${kind}-${persons}-${bilingual ? "bi" : "ro"}`]![noticeExtra]!);
        expect(placement(signed.layout), `${noticeExtra} rânduri`).toEqual(placement(unsigned.layout));
        const closing = unsigned.layout.notice!.closing;
        seen[closing.moved ? "moved" : closing.squeezed ? "squeezed" : "plain"] += 1;
      }
      expect(seen.plain).toBeGreaterThan(0);
      expect(seen.squeezed).toBeGreaterThan(0);
      expect(seen.moved).toBeGreaterThan(0);
    }, SWEEP);
  }

  it("nota standard: o singură pagină de anexă în plus față de contract, cu semnătura clientului pe ea", async () => {
    const withNotice = await built({ kind: "commission", persons: 1, bilingual, signed: true });
    const without = await built({ kind: "commission", persons: 1, bilingual, signed: true, noNotice: true });
    expect(withNotice.layout.signatures).toEqual(without.layout.signatures);
    const notice = withNotice.layout.notice!;
    expect(notice.firstPage).toBe(without.layout.pageCount);
    expect(notice.receipt.page).toBe(withNotice.layout.pageCount - 1);
    // Sub confirmarea de primire: rolul, numele, semnătura și dovada ei.
    const under = withNotice.layout.texts.filter((item) => item.page === notice.receipt.page && item.y < notice.receipt.bottom).map((item) => item.text);
    expect(under).toContain("CLIENT");
    expect(under).toContain("Ana Exemplu");
    expect(under.some((text) => text.startsWith("Semnat electronic olograf la"))).toBe(true);
  });
});

/* ---------------- semnele din șabloane ---------------- */

const SIGNS = "„”«»–—…•€²ăâîșțĂÂÎȘȚ";
const FONTS = [
  ["obișnuit, normal", CONTRACT_FONT_REGULAR_B64], ["obișnuit, îngroșat", CONTRACT_FONT_BOLD_B64],
  ["extins, normal", CONTRACT_FONT_EXTENDED_REGULAR_B64], ["extins, îngroșat", CONTRACT_FONT_EXTENDED_BOLD_B64],
] as const;
type Font = { hasGlyphForCodePoint(code: number): boolean; glyphForCodePoint(code: number): { id: number; advanceWidth: number; path: { commands: unknown[] } } };
const load = (b64: string) => (fontkit as unknown as { create(bytes: Buffer): Font }).create(Buffer.from(b64, "base64"));

describe("CR3: semnele folosite în contracte există în toate fonturile", () => {
  it.each(FONTS)("fontul %s are „ ” « » – — … • € ² și diacriticele românești, fiecare cu desenul lui", (_name, b64) => {
    const font = load(b64);
    for (const sign of SIGNS) {
      expect(font.hasGlyphForCodePoint(sign.codePointAt(0)!), sign).toBe(true);
      const glyph = font.glyphForCodePoint(sign.codePointAt(0)!);
      expect(glyph.id, sign).toBeGreaterThan(0);
      expect(glyph.advanceWidth, sign).toBeGreaterThan(0);
      expect(glyph.path.commands.length, sign).toBeGreaterThan(3);
    }
  });

  it.each(FONTS)("fontul %s are fiecare semn din șabloanele standard și din nota GDPR", (_name, b64) => {
    const font = load(b64);
    const used = new Set([...STANDARD_CONTRACT_TEMPLATES.map((item) => item.body).join(""), ...GDPR_NOTICE_STANDARD_BODY].filter((sign) => sign.trim() !== ""));
    for (const sign of used) expect(font.hasGlyphForCodePoint(sign.codePointAt(0)!), sign).toBe(true);
  });

  it("fontul obișnuit păstrează lățimile fontului extins, deci textul românesc se așază la fel", () => {
    for (const [plain, extended] of [[CONTRACT_FONT_REGULAR_B64, CONTRACT_FONT_EXTENDED_REGULAR_B64], [CONTRACT_FONT_BOLD_B64, CONTRACT_FONT_EXTENDED_BOLD_B64]] as const) {
      const a = load(plain);
      const b = load(extended);
      for (let code = 0x20; code < 0x2200; code += 1) {
        if (!a.hasGlyphForCodePoint(code)) continue;
        expect(b.hasGlyphForCodePoint(code)).toBe(true);
        expect(a.glyphForCodePoint(code).advanceWidth, String.fromCodePoint(code)).toBe(b.glyphForCodePoint(code).advanceWidth);
      }
    }
  });

  it.each([[false, "fontul obișnuit"], [true, "fontul extins"]] as const)("în PDF, semnele se citesc înapoi din text și din titlul îngroșat (%s, %s)", async (extended, _name) => {
    const line = "Semne: „ghilimele” «unghiulare» – linie — pauza … • 100 € 54 m² ăâîșț ĂÂÎȘȚ";
    const { bytes } = await buildContractPdfWithLayout({
      title: "Titlu „îngroșat” «cu» – — … • € ² ăâîșț", body: `${line}\nAl doilea rand.`, agency: { name: "Agentia Demo" },
      parties: [{ role: "agent", roleLabel: "Agent", fullName: "Ion Fictiv", details: [] }, { role: "client", roleLabel: "Client", fullName: "Ana Exemplu", details: [] }],
      ...(extended ? { secondLanguage: "en" as const } : {}),
    });
    const folder = mkdtempSync(`${tmpdir()}/cr3-`);
    writeFileSync(`${folder}/semne.pdf`, bytes);
    const text = execFileSync("pdftotext", ["-layout", `${folder}/semne.pdf`, "-"], { encoding: "utf8" }).replace(/\s+/g, " ");
    expect(text).toContain(line);
    expect(text).toContain("TITLU „ÎNGROȘAT” «CU» – — … • € ² ĂÂÎȘȚ");
  });
});
