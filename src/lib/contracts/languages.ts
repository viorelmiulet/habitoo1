/**
 * BI1: limbile în care un contract poate avea, opțional, o a doua versiune.
 * Româna nu este în listă: este mereu limba principală a contractului.
 * Engleza este prima, restul sunt în ordine alfabetică după numele românesc.
 */
export const CONTRACT_LANGUAGES = [
  { code: "en", name: "Engleză", nativeName: "English" },
  { code: "sq", name: "Albaneză", nativeName: "Shqip" },
  { code: "bs", name: "Bosniacă", nativeName: "Bosanski" },
  { code: "bg", name: "Bulgară", nativeName: "Български" },
  { code: "cs", name: "Cehă", nativeName: "Čeština" },
  { code: "hr", name: "Croată", nativeName: "Hrvatski" },
  { code: "da", name: "Daneză", nativeName: "Dansk" },
  { code: "et", name: "Estonă", nativeName: "Eesti" },
  { code: "fi", name: "Finlandeză", nativeName: "Suomi" },
  { code: "fr", name: "Franceză", nativeName: "Français" },
  { code: "de", name: "Germană", nativeName: "Deutsch" },
  { code: "el", name: "Greacă", nativeName: "Ελληνικά" },
  { code: "ga", name: "Irlandeză", nativeName: "Gaeilge" },
  { code: "is", name: "Islandeză", nativeName: "Íslenska" },
  { code: "it", name: "Italiană", nativeName: "Italiano" },
  { code: "lv", name: "Letonă", nativeName: "Latviešu" },
  { code: "lt", name: "Lituaniană", nativeName: "Lietuvių" },
  { code: "mk", name: "Macedoneană", nativeName: "Македонски" },
  { code: "hu", name: "Maghiară", nativeName: "Magyar" },
  { code: "mt", name: "Malteză", nativeName: "Malti" },
  { code: "nl", name: "Neerlandeză", nativeName: "Nederlands" },
  { code: "no", name: "Norvegiană", nativeName: "Norsk" },
  { code: "pl", name: "Polonă", nativeName: "Polski" },
  { code: "pt", name: "Portugheză", nativeName: "Português" },
  { code: "ru", name: "Rusă", nativeName: "Русский" },
  { code: "sr", name: "Sârbă", nativeName: "Srpski" },
  { code: "sk", name: "Slovacă", nativeName: "Slovenčina" },
  { code: "sl", name: "Slovenă", nativeName: "Slovenščina" },
  { code: "es", name: "Spaniolă", nativeName: "Español" },
  { code: "sv", name: "Suedeză", nativeName: "Svenska" },
  { code: "tr", name: "Turcă", nativeName: "Türkçe" },
  { code: "uk", name: "Ucraineană", nativeName: "Українська" },
] as const;

export type ContractLanguage = (typeof CONTRACT_LANGUAGES)[number];
export type ContractLanguageCode = ContractLanguage["code"];

export const CONTRACT_LANGUAGE_CODES = CONTRACT_LANGUAGES.map((language) => language.code) as [
  ContractLanguageCode,
  ...ContractLanguageCode[],
];

export function isContractLanguageCode(value: unknown): value is ContractLanguageCode {
  return typeof value === "string" && CONTRACT_LANGUAGES.some((language) => language.code === value);
}

export function contractLanguage(code: string | null | undefined): ContractLanguage | null {
  return CONTRACT_LANGUAGES.find((language) => language.code === code) ?? null;
}
