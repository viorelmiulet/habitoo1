/**
 * Împărțirea în propoziții pentru textele publice. Un punct încheie propoziția numai când e
 * urmat de spațiu și de un început de propoziție (majusculă, cifră, ghilimele) sau de finalul
 * textului. „Imobli.ro”, „Vumsi.com”, „2.5”, „nr. 35” și „S.R.L. are” rămân întregi.
 */
const ABBREVIATIONS = new Set([
  "nr", "str", "bd", "bl", "sc", "ap", "et", "art", "alin", "lit", "pct", "cap", "tel", "ex", "cca", "max", "min",
  "dl", "dna", "dr", "prof", "ing", "jud", "com", "mun", "sect", "pag", "vol", "ed", "etc", "aprox", "cf", "vs",
]);
const START = /[\p{Lu}\d„“"«(]/u;

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  const end = /[.!?…]+[”"’»)\]]*/gu;
  for (let m = end.exec(text); m; m = end.exec(text)) {
    const after = m.index + m[0].length;
    const gap = /^\s+/.exec(text.slice(after));
    const next = gap ? text[after + gap[0].length] : undefined;
    const atEnd = after >= text.length || (gap !== null && next === undefined);
    if (!atEnd) {
      if (!gap || !next || !START.test(next)) continue;
      if (m[0].startsWith(".")) {
        const word = /[\p{L}\d.]+$/u.exec(text.slice(from, m.index))?.[0] ?? "";
        // „nr. 35”, „str. Florilor”: prescurtarea continuă propoziția și înainte de majusculă sau cifră.
        if (ABBREVIATIONS.has(word.toLocaleLowerCase("ro")) && !/^\d/.test(word)) continue;
      }
    }
    const sentence = text.slice(from, after).trim();
    if (sentence) out.push(sentence);
    from = after;
  }
  const tail = text.slice(from).trim();
  if (tail) out.push(tail);
  return out;
}
