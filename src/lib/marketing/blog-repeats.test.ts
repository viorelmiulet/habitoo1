// TX2 — numărătoarea textelor repetate din articolele de blog. Numai texte inventate.
import { describe, expect, it } from "vitest";
import { LEGAL_NOTE, BLOG_ARTICLES_2026_11 } from "./blog-articles-2026-11";
import { BLOG_ARTICLES_2026_12 } from "./blog-articles-2026-12";
import { MIN_REPEAT_LENGTH, repeatedBlogTexts } from "./blog-repeats";

const LONG = "Acesta este un paragraf inventat, destul de lung ca să treacă de pragul de șaizeci de caractere. Are și a doua propoziție, la fel de lungă, pusă aici numai pentru verificare.";
const OTHER = "Un alt paragraf inventat, cu totul diferit de primul, scris doar ca articolul să aibă și text care nu se repetă.";
const LIST = "- primul rând inventat al listei;\n- al doilea rând inventat al listei;\n- al treilea rând inventat al listei.";
const texts = (posts: Parameters<typeof repeatedBlogTexts>[0], shared?: string[]) => repeatedBlogTexts(posts, shared).map((r) => `${r.count}× ${r.text.slice(0, 40)}`);

describe("TX2 — texte repetate în articolele de blog", () => {
  it("pragul este de 60 de caractere", () => {
    expect(MIN_REPEAT_LENGTH).toBe(60);
    const short = "Propoziție scurtă, repetată.";
    expect(repeatedBlogTexts([{ slug: "a", content: `${short}\n\n${short}` }])).toEqual([]);
  });

  it("găsește un paragraf repetat de trei ori la rând în același articol, cu propozițiile lui", () => {
    const found = repeatedBlogTexts([{ slug: "a", content: `## Titlu\n\n${OTHER}\n\n ${LONG}\n\n ${LONG}\n\n ${LONG}` }]);
    expect(found.map((r) => r.count)).toEqual([3, 3, 3]);
    expect(found.every((r) => r.slugs.join() === "a")).toBe(true);
    expect(found.map((r) => r.text)).toContain(LONG);
  });

  it("găsește același paragraf în articole diferite", () => {
    const found = repeatedBlogTexts([{ slug: "b", content: `${OTHER}\n\n${LONG}` }, { slug: "a", content: LONG }]);
    expect(found.find((r) => r.text === LONG)).toEqual({ text: LONG, count: 2, slugs: ["a", "b"] });
  });

  it("găsește o listă identică repetată, chiar dacă fiecare rând al ei e scurt", () => {
    const found = repeatedBlogTexts([{ slug: "a", content: `## Unu\n\n${OTHER}\n\n${LIST}\n\n## Doi\n\n${LIST}` }]);
    expect(found).toHaveLength(1);
    expect(found[0]?.count).toBe(2);
    expect(found[0]?.text).toContain("primul rând inventat al listei; al doilea");
  });

  it("găsește o propoziție repetată în două paragrafe diferite și între text și întrebările frecvente", () => {
    const sentence = "Această propoziție inventată apare în două locuri diferite ale aceluiași articol.";
    expect(texts([{ slug: "a", content: `${sentence} Urmează ceva scurt.\n\n${OTHER} ${sentence}` }])).toEqual([`2× ${sentence.slice(0, 40)}`]);
    expect(texts([{ slug: "a", content: `${OTHER} ${sentence}`, faq: [{ q: "O întrebare?", a: `Da. ${sentence}` }] }])).toEqual([`2× ${sentence.slice(0, 40)}`]);
  });

  it("nu numără titlurile de secțiune și nici un text care apare o singură dată", () => {
    const heading = "## Un titlu de secțiune inventat, foarte lung, care apare în două articole diferite";
    expect(repeatedBlogTexts([{ slug: "a", content: `${heading}\n\n${LONG}` }, { slug: "b", content: `${heading}\n\n${OTHER}` }])).toEqual([]);
  });

  it("nota juridică standard poate rămâne comună numai când e dată ca text permis", () => {
    const note = `---\n\n> **Notă:** ${LEGAL_NOTE}`;
    const posts = [{ slug: "a", content: `${LONG}\n\n${note}` }, { slug: "b", content: `${OTHER}\n\n${note}` }];
    expect(repeatedBlogTexts(posts).length).toBeGreaterThan(0);
    expect(repeatedBlogTexts(posts, [LEGAL_NOTE])).toEqual([]);
    // Textul permis nu ascunde alte repetări.
    expect(repeatedBlogTexts([...posts, { slug: "c", content: LONG }], [LEGAL_NOTE]).map((r) => r.text)).toContain(LONG);
  });

  it("articolele ținute în cod (noiembrie și decembrie 2026) nu au texte repetate", () => {
    const posts = [...BLOG_ARTICLES_2026_11, ...BLOG_ARTICLES_2026_12].map((a) => ({ slug: a.slug, content: a.content, faq: a.faq }));
    expect(posts).toHaveLength(8);
    expect(repeatedBlogTexts(posts, [LEGAL_NOTE])).toEqual([]);
  });
});
