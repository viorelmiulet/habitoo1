/**
 * Imaginile de distribuire (1200×630) ale paginilor publice și ale articolelor, legate de ce le-a făcut (SP6).
 * Fiecare imagine are o amprentă din trei lucruri: modelul imaginii, titlul paginii și coperta ei. Amprenta stă
 * în `share-images.manifest.json` (scris numai de `scripts/share-images`), în fișierul JPEG și în adresa imaginii
 * (`?v=`). Când se schimbă titlul, coperta sau modelul, amprenta nu mai corespunde, iar testul numește imaginea rămasă veche.
 */
import manifest from "./share-images.manifest.json";

/** Modelul imaginii: fundal bleumarin, sigla reală, titlul în Onest, Habi standard auriu lângă adresa site-ului, coperta în dreapta. Se schimbă la orice schimbare a desenului. */
export const SHARE_MODEL = "sp6";

/** `from`: articolul a cărui copertă a fost folosită (numai la imaginea blogului). */
export type ShareEntry = { title: string; print: string; from?: string };
export const SHARE_MANIFEST: Readonly<Record<string, ShareEntry>> = manifest;

const hash = (bytes: Uint8Array, basis: number) => {
  let h = basis;
  for (const byte of bytes) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
};

export const shareTitle = (title: string) => title.replace(/\s+/g, " ").trim();

/** Amprenta unei imagini; `scripts/share-images/shoot.py` o calculează la fel. */
export function sharePrint(title: string, cover: string, model: string = SHARE_MODEL): string {
  const bytes = new TextEncoder().encode(`${model}\n${shareTitle(title)}\n${cover}`);
  return hash(bytes, 0x811c9dc5) + hash(bytes, 0x5bd1e995);
}

/** Ce se pune în `?v=` la adresa imaginii `file` (de exemplu `page-og/preturi.jpg`): amprenta ei, ca rețelele să o reîncarce numai când s-a schimbat. */
export const shareImageStamp = (file: string) => SHARE_MANIFEST[file]?.print ?? SHARE_MODEL;

/** Imaginea gata făcută a unui articol se folosește numai cât timp titlul din ea este titlul articolului. */
export const shareImageMatches = (file: string, title: string) => SHARE_MANIFEST[file]?.title === shareTitle(title);

/** Textul pus în fișierul JPEG, ca un test să poată spune din ce a fost făcut. */
export const shareImageMark = (print: string) => `habitoo-share:${print}`;
