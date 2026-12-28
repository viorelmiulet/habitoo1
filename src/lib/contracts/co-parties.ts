/**
 * DP1: două persoane pe aceeași parte a unui contract. Modul pur.
 * Regulile serverului (cel mult două persoane pe o parte, niciun CNP repetat), denumirea comună a părții,
 * clauzele care apar numai când partea are două persoane și locul lor în șabloanele `{{grup.cheie}}`.
 * Cu o singură persoană pe fiecare parte nimic de aici nu schimbă textul contractului.
 */
export const MAX_PERSONS_PER_SIDE = 2;
export const TOO_MANY_PERSONS = "Pe aceeași parte a contractului pot fi cel mult două persoane.";
/** Fără CNP în mesaj. */
export const DUPLICATE_CNP = "Același CNP apare la două persoane din contract. Verifică datele părților.";
export const TEMPLATE_WITHOUT_PARTY_LINE = "Șablonul ales nu are rândul cu datele părții, deci nu poate primi a doua persoană.";

type RoleParty = { role: string; cnp?: string | null | undefined };

export function tooManyPersons(parties: readonly RoleParty[]): boolean {
  const counts = new Map<string, number>();
  for (const party of parties) counts.set(party.role, (counts.get(party.role) ?? 0) + 1);
  return [...counts.values()].some((count) => count > MAX_PERSONS_PER_SIDE);
}

export function repeatedCnp(parties: readonly RoleParty[]): boolean {
  const seen = new Set<string>();
  for (const party of parties) {
    const cnp = (party.cnp ?? "").replace(/\s+/g, "");
    if (!cnp) continue;
    if (seen.has(cnp)) return true;
    seen.add(cnp);
  }
  return false;
}

/** Propoziția cu care serverul (și fereastra) refuză părțile, sau `null`. */
export const coPartyRefusal = (parties: readonly RoleParty[]): string | null =>
  tooManyPersons(parties) ? TOO_MANY_PERSONS : repeatedCnp(parties) ? DUPLICATE_CNP : null;

/** A doua persoană cu rolul dat, în ordinea în care au fost trimise părțile. */
export const secondPerson = <P extends { role: string }>(parties: readonly P[], role: string): P | undefined =>
  parties.filter((party) => party.role === role)[1];

/** „Ana Pop și Ion Pop” */
export const joinedNames = (names: readonly (string | null | undefined)[]): string | null => {
  const list = names.map((name) => (name ?? "").trim()).filter(Boolean);
  return list.length ? list.join(" și ") : null;
};

/** Clauza de solidaritate a debitorilor; `plain` = fără diacritice, ca textul din jur. */
export function solidarityClause(quality: "chirias" | "beneficiar" | "client" | "comodatar", plain: boolean): string {
  return plain
    ? `Persoanele care semneaza in calitate de ${quality} raspund solidar pentru toate obligatiile ce le revin prin prezentul contract, potrivit art. 1443 si urmatoarele din Codul civil. Oricare dintre ele poate fi obligata la intreaga prestatie.`
    : `Persoanele care semnează în calitate de ${quality === "chirias" ? "chiriaș" : quality} răspund solidar pentru toate obligațiile ce le revin prin prezentul contract, potrivit art. 1443 și următoarele din Codul civil. Oricare dintre ele poate fi obligată la întreaga prestație.`;
}

/** Doi proprietari la închiriere (textul de închiriere este scris fără diacritice). */
export const LANDLORD_CREDITORS_CLAUSE =
  "Proprietarii sunt creditori solidari ai chiriei, potrivit art. 1434 si urmatoarele din Codul civil. Plata chiriei facuta oricaruia dintre ei este valabila fata de amandoi.";

export const jointNameSentence = (name: string) => `Persoanele de mai sus sunt denumite in continuare impreuna "${name}".`;

/* ------------------------------------------------------------------ */
/* Șabloanele `{{grup.cheie}}`: comision, vizionare, comodat          */
/* ------------------------------------------------------------------ */

type TemplateSide = {
  role: string;
  /** Grupul de variabile al primei persoane; a doua îl are cu „2” la sfârșit. */
  prefix: string;
  name: string;
  /** Clauza și articolul în care intră, pe tip de contract; fără intrare = nicio clauză. */
  clause?: Partial<Record<string, { quality: "client" | "comodatar"; article: RegExp }>>;
};
export const TEMPLATE_SIDES: readonly TemplateSide[] = [
  { role: "client", prefix: "client", name: "client", clause: {
    commission: { quality: "client", article: /obliga[tț]iile\s+clientului/i },
    viewing: { quality: "client", article: /comisionul/i },
  } },
  // La doi comodanți nu se adaugă nicio clauză de răspundere sau de plată.
  { role: "lender", prefix: "comodant", name: "comodant" },
  { role: "borrower", prefix: "comodatar", name: "comodatar", clause: {
    loan_for_use: { quality: "comodatar", article: /obliga[tț]iile\s+comodatarului/i },
  } },
];

const NUMBERING = /^\s*\d+(?:\.\d+)*\.\s+/;
const QUALITY = /,\s+[iî]n calitate de\s/i;

/** Pune clauza ca ultim punct al articolului potrivit; fără articol, ca rând propriu după părți. */
function insertClause(lines: string[], article: RegExp, clause: string, fallbackAfter: number) {
  const heading = lines.findIndex((line) => /^\s*Art\.\s*\d+\./i.test(line) && article.test(line));
  if (heading >= 0) {
    let end = heading;
    while (end + 1 < lines.length && lines[end + 1]!.trim() !== "") end += 1;
    const last = /^\s*(\d+)\.(\d+)\.\s/.exec(lines[end]!);
    if (end > heading && last) {
      lines.splice(end + 1, 0, `${last[1]}.${Number(last[2]) + 1}. ${clause}`);
      return;
    }
  }
  let end = fallbackAfter;
  while (end + 1 < lines.length && lines[end + 1]!.trim() !== "") end += 1;
  lines.splice(end + 1, 0, "", clause);
}

/**
 * Șablonul pentru un contract cu două persoane pe o parte: rândul părții le prezintă pe amândouă, cu aceleași
 * date (`{{client2.…}}` etc.), apoi le dă denumirea comună; clauza de solidaritate intră în articolul potrivit.
 * Fără a doua persoană întoarce exact șablonul primit.
 */
export function templateForSecondPersons(body: string, kind: string, parties: readonly { role: string }[]): string {
  const sides = TEMPLATE_SIDES.filter((side) => secondPerson(parties, side.role));
  if (!sides.length) return body;
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const plain = !/[ăâîșțĂÂÎȘȚ]/.test(body);
  for (const side of sides) {
    const first = new RegExp(`\\{\\{\\s*${side.prefix}\\.`, "gi");
    const index = lines.findIndex((line) => new RegExp(`\\{\\{\\s*${side.prefix}\\.nume\\s*\\}\\}`, "i").test(line));
    if (index < 0) throw new Error(TEMPLATE_WITHOUT_PARTY_LINE);
    const line = lines[index]!;
    const cut = line.search(QUALITY);
    const head = cut >= 0 ? line.slice(0, cut) : line.replace(/[,;.\s]+$/, "");
    const tail = cut >= 0 ? line.slice(cut) : line.slice(head.length);
    const second = head.replace(NUMBERING, "").replace(first, `{{${side.prefix}2.`);
    const joint = plain ? `denumiti in continuare impreuna "${side.name}"` : `denumiți în continuare împreună "${side.name}"`;
    lines[index] = `${head}, ${plain ? "si" : "și"} ${second}, ${joint}${tail}`;
    const clause = side.clause?.[kind];
    if (clause) insertClause(lines, clause.article, solidarityClause(clause.quality, plain), index);
  }
  return lines.join("\n");
}
