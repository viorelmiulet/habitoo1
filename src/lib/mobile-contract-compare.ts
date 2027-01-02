// Compară două contracte ale operațiilor pentru aplicația de telefon (`expo/lib/api-contract.json`) și spune ce ar strica
// o versiune instalată. Adăugirile trec: operații noi, câmpuri noi în răspuns, câmpuri opționale noi în cerere.
type Schema = Record<string, unknown>;
export type ContractOp = { name: string; method: string; path: string; input?: unknown; output?: unknown; public?: boolean };

const isObj = (v: unknown): v is Schema => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

function schemaBreaks(before: unknown, now: unknown, side: "input" | "output", at: string): string[] {
  if (before === undefined) return [];
  if (!isObj(before) || !isObj(now)) return JSON.stringify(before) === JSON.stringify(now) ? [] : [`${at}: s-a schimbat`];
  const out: string[] = [];
  const beforeProps = isObj(before["properties"]) ? before["properties"] : {};
  const nowProps = isObj(now["properties"]) ? now["properties"] : {};
  for (const [key, value] of Object.entries(beforeProps)) {
    if (!(key in nowProps)) out.push(`${at}.${key}: a dispărut`);
    else out.push(...schemaBreaks(value, nowProps[key], side, `${at}.${key}`));
  }
  const beforeRequired = new Set(list(before["required"]));
  const nowRequired = new Set(list(now["required"]));
  // Răspuns: ce era mereu prezent rămâne mereu prezent. Cerere: nimic nou nu devine obligatoriu.
  if (side === "output") for (const key of beforeRequired) if (!nowRequired.has(key)) out.push(`${at}.${key}: nu mai este garantat`);
  if (side === "input") for (const key of nowRequired) if (!beforeRequired.has(key)) out.push(`${at}.${key}: a devenit obligatoriu`);
  const beforeEnum = list(before["enum"]);
  const nowEnum = list(now["enum"]);
  if (side === "output") for (const value of nowEnum) if (beforeEnum.length > 0 && !beforeEnum.includes(value)) out.push(`${at}: valoare nouă „${value}”`);
  if (side === "input") for (const value of beforeEnum) if (!nowEnum.includes(value)) out.push(`${at}: valoarea „${value}” nu mai este primită`);
  for (const key of ["items", "additionalProperties"]) if (key in before) out.push(...schemaBreaks(before[key], now[key], side, `${at}.${key}`));
  for (const key of ["anyOf", "oneOf", "allOf"]) {
    const a = Array.isArray(before[key]) ? (before[key] as unknown[]) : null;
    const b = Array.isArray(now[key]) ? (now[key] as unknown[]) : null;
    if (a && (!b || a.length !== b.length)) out.push(`${at}.${key}: s-a schimbat`);
    else if (a && b) a.forEach((part, i) => out.push(...schemaBreaks(part, b[i], side, `${at}.${key}[${i}]`)));
  }
  for (const key of ["type", "format", "const"]) if (JSON.stringify(before[key]) !== JSON.stringify(now[key])) out.push(`${at}.${key}: s-a schimbat`);
  return out;
}

/** Tot ce ar strica o versiune instalată; gol când noul contract doar adaugă. */
export function contractBreaks(before: { operations: ContractOp[] }, now: { operations: ContractOp[] }): string[] {
  const current = new Map(now.operations.map((op) => [op.name, op]));
  const out: string[] = [];
  for (const op of before.operations) {
    const next = current.get(op.name);
    if (!next) {
      out.push(`${op.name}: a dispărut`);
      continue;
    }
    if (next.method !== op.method || next.path !== op.path || next.public !== op.public) out.push(`${op.name}: adresa, metoda sau accesul s-au schimbat`);
    out.push(...schemaBreaks(op.input, next.input, "input", `${op.name}.input`), ...schemaBreaks(op.output, next.output, "output", `${op.name}.output`));
  }
  return out;
}
