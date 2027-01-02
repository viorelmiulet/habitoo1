// Noutățile Habitoo de pe Acasă (SuperAdmin → Noutăți): regula de salvare, aceeași pe site și în aplicația de telefon.
export type NewsDraft = { title: string; body: string; link_url: string; /** Data publicării, `AAAA-LL-ZZ`, sau gol. */ published_at: string };
export const NEWS_TITLE_MAX = 160;
export const NEWS_BODY_MAX = 500;
export const NEWS_TEXT = {
  saved: "Noutatea a fost salvată.",
  published: "Noutatea e publicată.",
  retracted: "Noutatea a fost retrasă.",
  empty: "Nicio noutate încă.",
  description: "Cea mai nouă noutate publicată și necitită apare pe Acasă, la toate agențiile, ca un rând deasupra calculatorului.",
} as const;

/** Rândul scris în `habitoo_news`; aruncă propoziția regulii încălcate. */
export function newsRow(d: NewsDraft, now: Date = new Date()) {
  const title = d.title.trim();
  if (!title) throw new Error("Titlul e obligatoriu.");
  if (d.body.length > NEWS_BODY_MAX) throw new Error("Textul are maximum 500 de caractere.");
  const link = d.link_url.trim();
  if (link && !/^https?:\/\//.test(link)) throw new Error("Linkul trebuie să înceapă cu http:// sau https://.");
  return { title, body: d.body.trim(), link_url: link || null, published_at: d.published_at ? new Date(d.published_at).toISOString() : null, updated_at: now.toISOString() };
}

/** Ce se scrie la „Publică” / „Retrage”: data publicării se pune o singură dată și nu se șterge la retragere. */
export function newsToggle(row: { published: boolean; published_at: string | null }, now: Date = new Date()) {
  const publish = !row.published;
  return { published: publish, published_at: publish ? (row.published_at ?? now.toISOString()) : row.published_at };
}
