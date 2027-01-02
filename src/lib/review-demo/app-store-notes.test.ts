import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// IP5 — notele pentru verificatorul Apple din `docs/app-store-trimitere.md`. Câmpul „Notes” din App Store Connect
// acceptă 4.000 de caractere; aici limita este 3.600, cu spații cu tot.
const LIMIT = 3600;

function reviewNotes(): string {
  const doc = readFileSync("docs/app-store-trimitere.md", "utf8");
  const start = doc.indexOf("### Notes (în engleză, de lipit ca atare)");
  expect(start, "titlul secțiunii de note").toBeGreaterThan(-1);
  const open = doc.indexOf("```text\n", start);
  const close = doc.indexOf("\n```", open + 8);
  expect(open, "începutul blocului de note").toBeGreaterThan(-1);
  expect(close, "sfârșitul blocului de note").toBeGreaterThan(open);
  return doc.slice(open + 8, close);
}

describe("IP5 — notele pentru verificatorul Apple", () => {
  const notes = reviewNotes();

  it("au cel mult 3.600 de caractere, cu spații cu tot, și încap și numărate pe octeți în câmpul de 4.000", () => {
    expect(notes.length).toBeLessThanOrEqual(LIMIT);
    expect(new TextEncoder().encode(notes).length).toBeLessThanOrEqual(4000);
    // Nu sunt nici golite din greșeală.
    expect(notes.length).toBeGreaterThan(2500);
    expect(notes).toBe(notes.trim());
  });

  it("documentul spune numărul real de caractere", () => {
    const doc = readFileSync("docs/app-store-trimitere.md", "utf8");
    expect(doc).toContain(`Textul de mai jos are ${notes.length} de caractere`);
  });

  it("păstrează fiecare subiect cerut", () => {
    for (const part of [
      "Habitoo is a CRM for real estate agencies in Romania",
      "DEMO ACCOUNT", "the server refuses for this agency",
      "WHAT TO TRY",
      "MESSAGES, REPORTING AND BLOCKING", "\"Raportează\" (Report)", "\"Blochează agenția\" (Block agency)", "Agenția Model (demo)",
      "THIRD-PARTY AI AND CONSENT", "Google (Gemini), Mistral AI and fal",
      "ACCOUNT DELETION", "\"Șterge contul\"",
      "PERMISSIONS", "Camera and Photos",
    ]) expect(notes, part).toContain(part);
  });

  it("anunțurile sunt „sample listings”, nu „fictional”, și nu se mai oferă o înregistrare video", () => {
    expect(notes).toContain("sample listings");
    expect(notes).not.toMatch(/fictional[^.]*\b(listings|properties)\b/i);
    expect(notes).not.toMatch(/recording|video/i);
  });

  // GP4: din HM2 Habi se deschide din bula din colț, nu din grila de pe Acasă; notele sunt pentru versiunea 2.0.4.
  it("spun că Habi se deschide din bula din colțul din dreapta jos, nu din grila de pe Acasă", () => {
    expect(notes).toContain("bubble in the bottom-right corner");
    expect(notes).not.toMatch(/"Habi" \(Home grid\)/);
    const doc = readFileSync("docs/app-store-trimitere.md", "utf8");
    expect(doc).toContain("Numai pentru versiunea 2.0.4");
  });

  it("nu conține parole, adrese de cont sau locuri de completat", () => {
    expect(notes).not.toMatch(/DE COMPLETAT|password\s*:|@habitoo\.ro/i);
  });
});
