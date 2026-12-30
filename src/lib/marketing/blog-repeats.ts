/**
 * TX2 — texte repetate în articolele de blog: orice paragraf, rând de listă sau propoziție de peste
 * `MIN_REPEAT_LENGTH` caractere care apare de două ori, în același articol sau în articole diferite.
 * Titlurile de secțiune nu se numără. Textele din `shared` (nota juridică standard) pot rămâne comune.
 * Funcție pură: primește textele, nu citește nimic.
 */
import { splitSentences } from "./sentences";

export const MIN_REPEAT_LENGTH = 60;

export type BlogRepeatInput = { slug: string; content: string; faq?: { q?: string; a?: string }[] | null };
export type BlogRepeat = { text: string; count: number; slugs: string[] };

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** Bucățile unui bloc: blocul întreg, fiecare rând (fără marcajul de listă) și fiecare propoziție, fiecare text o dată pe bloc cu numărul lui real. */
function blockTexts(block: string): Map<string, number> {
  const found = new Map<string, number>();
  const lines = block.split("\n").map((line) => tidy(line.replace(/^\s*(?:[-*>]|\d+\.)\s+/, ""))).filter((line) => line && !line.startsWith("#"));
  for (const line of lines) for (const sentence of splitSentences(line)) found.set(sentence, (found.get(sentence) ?? 0) + 1);
  for (const line of lines) if (!found.has(line)) found.set(line, lines.filter((other) => other === line).length);
  const whole = lines.join(" ");
  if (whole && !found.has(whole)) found.set(whole, 1);
  return found;
}

/** Un text face parte dintr-o notă comună permisă (cu sau fără eticheta îngroșată din față, de pildă „**Notă:**”). */
const isShared = (text: string, shared: readonly string[]) => {
  const bare = text.replace(/^\*\*[^*]+\*\*\s*/, "");
  return shared.some((note) => note.includes(bare));
};

export function repeatedBlogTexts(posts: BlogRepeatInput[], shared: readonly string[] = []): BlogRepeat[] {
  const seen = new Map<string, { count: number; slugs: Set<string> }>();
  for (const post of posts) {
    const blocks = [...post.content.split(/\n\s*\n/), ...(post.faq ?? []).flatMap((item) => [item.q ?? "", item.a ?? ""])];
    for (const block of blocks) {
      for (const [text, count] of blockTexts(block)) {
        if (text.length <= MIN_REPEAT_LENGTH || isShared(text, shared)) continue;
        const entry = seen.get(text) ?? { count: 0, slugs: new Set<string>() };
        entry.count += count;
        entry.slugs.add(post.slug);
        seen.set(text, entry);
      }
    }
  }
  return [...seen].filter(([, entry]) => entry.count > 1).map(([text, entry]) => ({ text, count: entry.count, slugs: [...entry.slugs].sort() })).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "ro"));
}
