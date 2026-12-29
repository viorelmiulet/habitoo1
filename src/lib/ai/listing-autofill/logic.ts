/**
 * Verificări de logică pentru „Completează cu AI” (HA4), în cod, înainte ca agentul să vadă propunerea.
 * O combinație imposibilă nu se propune: rămâne valoarea cu sursa mai bună (alegerea agentului > text > istoric >
 * poze > deducție), iar cealaltă trece la „De verificat”, cu motivul. Modul pur.
 */
import { isAutofillFieldEmpty } from "./empty";
import { plainRo } from "./facts";
import { autofillFieldAllowed, autofillTypeReason } from "./steps";
import type { AutofillConfidence, AutofillSource, AutofillValue } from "./schema";

export type AutofillLogicIssue = { key: string; value: AutofillValue; source: AutofillSource; reason: string };
export type AutofillLogicInput = {
  values: Record<string, AutofillValue>;
  confidence: Record<string, AutofillConfidence>;
  sources: Record<string, AutofillSource>;
  /** Valorile din formular (alegerea agentului). */
  current: Record<string, unknown>;
  /** Tot textul agentului: asistent, titlu și descriere. */
  text: string;
  labels: Record<string, string>;
  /** Anul curent, injectat pentru teste. */
  year?: number;
};

const RANK: Record<AutofillSource, number> = { spoken: 4, text: 3, history: 2, photos: 1, derived: 0 };
const AGENT = 5;
const EXCLUSIVE_HEATING = ["Termoficare", "Centrală proprie", "Centrală imobil"] as const;
const HEATING_WORDS: Record<(typeof EXCLUSIVE_HEATING)[number], RegExp> = {
  "Termoficare": /\b(?:termoficare|radet)\b/,
  "Centrală proprie": /\bcentrala (?:proprie|termica|de apartament|murala)\b/,
  "Centrală imobil": /\bcentrala (?:de |a |pe )?(?:bloc\w*|imobil\w*|scara|scarii)\b/,
};
const FUTURE_STAGES = ["În construcție", "Proiect"];
const DONE_STAGES = ["Finalizată", "La cheie"];
const NOTABLE_ON_TYPE = ["rooms", "bedrooms", "bathrooms", "kitchens", "floor", "floor_label", "heating_systems"];
const KITCHEN_FURNISHED = ["Mobilată", "Parțial mobilată"];

export function applyAutofillLogic(input: AutofillLogicInput): {
  values: Record<string, AutofillValue>; confidence: Record<string, AutofillConfidence>; sources: Record<string, AutofillSource>; issues: AutofillLogicIssue[];
} {
  const values = { ...input.values }, confidence = { ...input.confidence }, sources = { ...input.sources };
  const issues: AutofillLogicIssue[] = [];
  const year = input.year ?? new Date().getFullYear();
  const label = (key: string) => input.labels[key] ?? key;
  const proposed = (key: string) => key in values;
  const get = (key: string): unknown => (proposed(key) ? values[key] : isAutofillFieldEmpty(input.current, key) ? undefined : input.current[key]);
  const num = (key: string): number | null => { const v = get(key); return typeof v === "number" && Number.isFinite(v) ? v : null; };
  const rank = (key: string) => (proposed(key) ? RANK[sources[key] ?? "derived"] : AGENT);
  const drop = (key: string, reason: string) => {
    if (!proposed(key)) return;
    // Deducțiile nu sunt fapte: dispar fără să încarce lista de verificat.
    if (sources[key] !== "derived") issues.push({ key, value: values[key]!, source: sources[key] ?? "derived", reason });
    delete values[key]; delete confidence[key]; delete sources[key];
  };
  /** Dintre două valori care se exclud pleacă cea propusă cu sursa mai slabă; la egalitate, a doua. */
  const settle = (a: string, b: string, reason: string, alsoDrop: Record<string, string[]> = {}) => {
    if (!proposed(a) && !proposed(b)) return;
    const loser = !proposed(a) ? b : !proposed(b) ? a : rank(a) < rank(b) ? a : b;
    drop(loser, reason);
    for (const extra of alsoDrop[loser] ?? []) drop(extra, reason);
  };

  // Tipul de proprietate hotărăște ce câmpuri au sens.
  const type = get("property_type");
  // La teren, „1000 mp” fără alt cuvânt este suprafața terenului.
  if (type === "land" && proposed("usable_surface") && !proposed("land_surface") && isAutofillFieldEmpty(input.current, "land_surface")) {
    values["land_surface"] = values["usable_surface"]!; confidence["land_surface"] = confidence["usable_surface"] ?? "medium"; sources["land_surface"] = sources["usable_surface"] ?? "derived";
  }
  if (typeof type === "string") for (const key of Object.keys(values)) {
    if (autofillFieldAllowed(type, key)) continue;
    // La „De verificat” ajung numai faptele spuse de agent care contează; restul câmpurilor fără sens pe acest tip dispar.
    if (NOTABLE_ON_TYPE.includes(key) && (sources[key] === "spoken" || sources[key] === "text")) drop(key, autofillTypeReason(type, label(key)));
    else { delete values[key]; delete confidence[key]; delete sources[key]; }
  }

  const floor = num("floor"), floors = num("building_floors");
  if (floor !== null && floors !== null && floor > floors) settle("building_floors", "floor", `Etajul ${floor} depășește numărul de etaje al clădirii (${floors}).`, { floor: ["floor_label"] });

  let rooms = num("rooms"), bedrooms = num("bedrooms");
  if (type === "studio") {
    if (bedrooms !== null && bedrooms > 1) { drop("bedrooms", `Garsoniera nu are ${bedrooms} dormitoare.`); bedrooms = num("bedrooms"); }
    if (rooms !== null && rooms > 1) { settle("property_type", "rooms", `Garsoniera are o singură cameră, nu ${rooms}.`); rooms = num("rooms"); }
  }
  if (rooms !== null && bedrooms !== null && bedrooms > rooms) settle("rooms", "bedrooms", `Dormitoarele (${bedrooms}) nu pot fi mai multe decât camerele (${rooms}).`);

  const usable = num("usable_surface"), built = num("built_surface");
  if (usable !== null && built !== null && usable > built) settle("usable_surface", "built_surface", `Suprafața utilă (${usable} mp) nu poate depăși suprafața construită (${built} mp).`);

  const built_year = num("build_year"), stage = get("construction_stage");
  if (built_year !== null && typeof stage === "string") {
    if (built_year < year && FUTURE_STAGES.includes(stage)) settle("build_year", "construction_stage", `Stadiul „${stage}” nu se potrivește cu anul construcției ${built_year}.`);
    else if (built_year > year && DONE_STAGES.includes(stage)) settle("build_year", "construction_stage", `Stadiul „${stage}” nu se potrivește cu anul construcției ${built_year}, care este în viitor.`);
  }
  const renovated = num("renovation_year"), builtNow = num("build_year");
  if (renovated !== null && builtNow !== null && renovated < builtNow) settle("build_year", "renovation_year", `Anul renovării (${renovated}) este înaintea anului construcției (${builtNow}).`);

  // Nemobilat: fără listă de mobilier (bucătărie mobilată).
  const kitchen = get("kitchen_features");
  if (get("furnishing") === "Nemobilat" && Array.isArray(kitchen) && kitchen.some((v) => KITCHEN_FURNISHED.includes(String(v)))) {
    if (proposed("kitchen_features") && (!proposed("furnishing") || rank("furnishing") >= rank("kitchen_features"))) {
      const kept = (values["kitchen_features"] as string[]).filter((v) => !KITCHEN_FURNISHED.includes(v));
      const removed = (values["kitchen_features"] as string[]).filter((v) => KITCHEN_FURNISHED.includes(v));
      if (sources["kitchen_features"] !== "derived") issues.push({ key: "kitchen_features", value: removed, source: sources["kitchen_features"] ?? "derived", reason: "Proprietatea este nemobilată, deci bucătăria nu poate fi mobilată." });
      if (kept.length) values["kitchen_features"] = kept;
      else { delete values["kitchen_features"]; delete confidence["kitchen_features"]; delete sources["kitchen_features"]; }
    } else drop("furnishing", "„Nemobilat” nu se potrivește cu bucătăria mobilată.");
  }

  // Tranzacția se potrivește cu textul și cu prețul.
  const t = plainRo(input.text);
  const saleWords = /\b(?:vanzare|vand|vinde|de vanzare)\b/.test(t), rentWords = /\b(?:inchiriere|chirie|inchiriat|inchiriez|de inchiriat)\b/.test(t);
  let transaction = get("transaction");
  if (proposed("transaction") && saleWords !== rentWords && transaction !== (saleWords ? "sale" : "rent") && RANK[sources["transaction"] ?? "derived"] < AGENT) {
    drop("transaction", `Textul vorbește despre ${saleWords ? "vânzare" : "închiriere"}, nu despre ${saleWords ? "închiriere" : "vânzare"}.`);
    transaction = get("transaction");
  }
  // „65 euro/mp” este prețul pe metru pătrat, nu prețul proprietății.
  const perSqm = /(\d[\d.\s]*)\s*(?:euro|eur|€|lei|ron)\s*(?:\/|pe)\s*(?:mp|m2|m²|metru)/.exec(t);
  if (perSqm && proposed("price") && Number(perSqm[1]!.replace(/[.\s]/g, "")) === values["price"]) drop("price", `${values["price"]} este prețul pe metru pătrat, nu prețul proprietății.`);
  const price = num("price");
  if (price !== null && (transaction === "sale" || transaction === "rent")) {
    const eur = get("currency") === "RON" ? price / 5 : price;
    const odd = transaction === "rent" ? eur >= 20_000 : eur < 3_000 && type !== "land";
    if (odd) settle("price", "transaction", `Prețul ${price} nu se potrivește cu ${transaction === "rent" ? "închirierea" : "vânzarea"}.`);
  }

  // Moneda fără preț nu spune nimic.
  if (proposed("currency") && num("price") === null) { delete values["currency"]; delete confidence["currency"]; delete sources["currency"]; }

  // Încălziri care se exclud, fără ca textul să le numească pe fiecare.
  const heating = values["heating_systems"];
  if (Array.isArray(heating)) {
    const clash = EXCLUSIVE_HEATING.filter((v) => heating.includes(v));
    if (clash.length > 1) {
      const named = clash.filter((v) => HEATING_WORDS[v].test(t));
      if (named.length < clash.length) {
        const keep = named[0] ?? clash[0]!;
        const removed = clash.filter((v) => v !== keep && !named.includes(v));
        values["heating_systems"] = heating.filter((v) => !removed.includes(v as (typeof EXCLUSIVE_HEATING)[number]));
        issues.push({ key: "heating_systems", value: removed, source: sources["heating_systems"] ?? "derived", reason: `„${removed.join("”, „")}” și „${keep}” nu apar împreună fără ca textul să o spună.` });
      }
    }
  }
  return { values, confidence, sources, issues };
}
