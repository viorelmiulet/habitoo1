/**
 * CV0 — traducătorul simulat. Nu copiază textul românesc: scrie cuvinte din limba cerută și păstrează ce cere
 * instrucțiunea reală a traducerii (marcajele, cifrele, literele de punct, numeralele romane, forma rândului).
 *
 * - `literal`: păstrează orbește și „(a)” din „Domnul(a)”, ca verificarea să treacă (arată restul drumului).
 * - `sensible`: traduce „Domnul(a)” cum ar face-o un traducător („Mr./Ms.”, „M./Mme”, „Пан/пані”…).
 * - `garbage`: răspuns care nu este JSON. `down` se tratează în `mocks.ts` (fără furnizor).
 *
 * Mai jos, `REAL_LINES`: rânduri reale din contracte, traduse de mână, în forma cerută de instrucțiune (`strict`)
 * și în forma firească a limbii (`natural`), pentru a pune la încercare verificarea paragraf cu paragraf.
 */
import type { AiMode } from "./state";

export const CV0_LANGUAGES = ["en", "uk", "fr", "hu", "bg"] as const;
export type Cv0Language = (typeof CV0_LANGUAGES)[number];

/** Cuvinte juridice frecvente, traduse; restul cuvintelor iau un cuvânt din lista limbii. */
const WORDS: Record<Cv0Language, { known: Record<string, string>; filler: string[] }> = {
  en: {
    known: { contract: "contract", contractul: "the contract", contractului: "of the contract", partile: "the parties", parti: "parties", părțile: "the parties", proprietar: "landlord", proprietarul: "the landlord", proprietarului: "of the landlord", chirias: "tenant", chiriasul: "the tenant", chiriasului: "of the tenant", imobilul: "the property", imobilului: "of the property", comisionul: "the commission", comision: "commission", durata: "term", obligatiile: "obligations", drepturi: "rights", obligatii: "obligations", si: "and", și: "and", sau: "or", de: "of", la: "at", in: "in", în: "in", cu: "with", pentru: "for", prin: "by", zile: "days", luni: "months", data: "date", prestatorul: "the Provider", prestatorului: "of the Provider", beneficiarul: "the Beneficiary", beneficiarului: "of the Beneficiary", beneficiar: "beneficiary", clientul: "the client", intermediarul: "the intermediary", garantia: "the deposit", chiria: "the rent", semnarea: "signing", art: "art", pct: "pt", lit: "let", alin: "para", cap: "ch", nr: "no" },
    filler: ["hereby", "agreement", "shall", "provided", "pursuant", "thereof", "obligation", "written", "notice", "premises", "payment", "consent", "termination", "applicable", "accordance", "following", "respective", "undertakes", "liability", "amount"],
  },
  fr: {
    known: { contract: "contrat", contractul: "le contrat", contractului: "du contrat", partile: "les parties", parti: "parties", părțile: "les parties", proprietar: "propriétaire", proprietarul: "le propriétaire", proprietarului: "du propriétaire", chirias: "locataire", chiriasul: "le locataire", chiriasului: "du locataire", imobilul: "le bien", imobilului: "du bien", comisionul: "la commission", comision: "commission", durata: "durée", obligatiile: "obligations", drepturi: "droits", obligatii: "obligations", si: "et", și: "et", sau: "ou", de: "de", la: "à", in: "dans", în: "dans", cu: "avec", pentru: "pour", prin: "par", zile: "jours", luni: "mois", data: "date", prestatorul: "le Prestataire", prestatorului: "du Prestataire", beneficiarul: "le Bénéficiaire", beneficiarului: "du Bénéficiaire", beneficiar: "bénéficiaire", clientul: "le client", intermediarul: "l'intermédiaire", garantia: "le dépôt", chiria: "le loyer", semnarea: "signature", art: "art", pct: "pt", lit: "let", alin: "al", cap: "chap", nr: "n°" },
    filler: ["conformément", "présent", "accord", "obligation", "écrit", "préavis", "locaux", "paiement", "consentement", "résiliation", "applicable", "suivant", "respectif", "s'engage", "responsabilité", "montant", "dispositions", "exécution", "lesdites", "ainsi"],
  },
  uk: {
    known: { contract: "договір", contractul: "договір", contractului: "договору", partile: "сторони", parti: "сторін", părțile: "сторони", proprietar: "власник", proprietarul: "власник", proprietarului: "власника", chirias: "орендар", chiriasul: "орендар", chiriasului: "орендаря", imobilul: "нерухомість", imobilului: "нерухомості", comisionul: "комісія", comision: "комісії", durata: "строк", obligatiile: "обов'язки", drepturi: "права", obligatii: "обов'язки", si: "та", și: "та", sau: "або", de: "з", la: "до", in: "у", în: "у", cu: "із", pentru: "для", prin: "через", zile: "днів", luni: "місяців", data: "дата", prestatorul: "Виконавець", prestatorului: "Виконавця", beneficiarul: "Бенефіціар", beneficiarului: "Бенефіціара", beneficiar: "бенефіціар", clientul: "клієнт", intermediarul: "посередник", garantia: "застава", chiria: "орендна плата", semnarea: "підписання", art: "ст", pct: "п", lit: "літ", alin: "ч", cap: "розд", nr: "№" },
    filler: ["відповідно", "цього", "угоди", "зобов'язання", "письмово", "повідомлення", "приміщення", "оплата", "згода", "розірвання", "чинного", "наступного", "відповідного", "зобов'язується", "відповідальність", "сума", "положення", "виконання", "зазначених", "також"],
  },
  hu: {
    known: { contract: "szerződés", contractul: "a szerződés", contractului: "a szerződés", partile: "a felek", parti: "felek", părțile: "a felek", proprietar: "tulajdonos", proprietarul: "a tulajdonos", proprietarului: "a tulajdonos", chirias: "bérlő", chiriasul: "a bérlő", chiriasului: "a bérlő", imobilul: "az ingatlan", imobilului: "az ingatlan", comisionul: "a jutalék", comision: "jutalék", durata: "időtartam", obligatiile: "kötelezettségek", drepturi: "jogok", obligatii: "kötelezettségek", si: "és", și: "és", sau: "vagy", de: "által", la: "nál", in: "ban", în: "ban", cu: "val", pentru: "részére", prin: "útján", zile: "nap", luni: "hónap", data: "kelt", prestatorul: "a Szolgáltató", prestatorului: "a Szolgáltató", beneficiarul: "a Kedvezményezett", beneficiarului: "a Kedvezményezett", beneficiar: "kedvezményezett", clientul: "az ügyfél", intermediarul: "a közvetítő", garantia: "a kaució", chiria: "a bérleti díj", semnarea: "aláírás", art: "cikk", pct: "pont", lit: "betű", alin: "bek", cap: "fej", nr: "sz" },
    filler: ["jelen", "megállapodás", "kötelezettség", "írásbeli", "értesítés", "helyiség", "fizetés", "hozzájárulás", "felmondás", "hatályos", "következő", "megfelelő", "vállalja", "felelősség", "összeg", "rendelkezések", "teljesítés", "említett", "valamint", "szerint"],
  },
  bg: {
    known: { contract: "договор", contractul: "договорът", contractului: "на договора", partile: "страните", parti: "страни", părțile: "страните", proprietar: "собственик", proprietarul: "собственикът", proprietarului: "на собственика", chirias: "наемател", chiriasul: "наемателят", chiriasului: "на наемателя", imobilul: "имотът", imobilului: "на имота", comisionul: "комисионата", comision: "комисиона", durata: "срок", obligatiile: "задължения", drepturi: "права", obligatii: "задължения", si: "и", și: "и", sau: "или", de: "от", la: "при", in: "във", în: "във", cu: "със", pentru: "за", prin: "чрез", zile: "дни", luni: "месеца", data: "дата", prestatorul: "Изпълнителят", prestatorului: "на Изпълнителя", beneficiarul: "Бенефициентът", beneficiarului: "на Бенефициента", beneficiar: "бенефициент", clientul: "клиентът", intermediarul: "посредникът", garantia: "депозитът", chiria: "наемът", semnarea: "подписване", art: "чл", pct: "т", lit: "б", alin: "ал", cap: "гл", nr: "№" },
    filler: ["съгласно", "настоящия", "споразумение", "задължение", "писмено", "предизвестие", "помещение", "плащане", "съгласие", "прекратяване", "приложимото", "следващия", "съответния", "задължава", "отговорност", "сума", "разпоредби", "изпълнение", "посочените", "както"],
  },
};

const TOKEN = /\[\[[VT]\d+\]\]|\d+(?:[.,/]\d+)*|(?<![\p{L}\p{N}])[a-z]\)|(?<![\p{L}\p{N}])(?=[IVX]{2,})X{0,3}(?:IX|IV|V?I{0,3})(?![\p{L}\p{N}])|_{2,}|[\p{L}]+|[^\p{L}]/gu;
const hash = (text: string) => { let h = 7; for (const char of text) h = (h * 31 + char.codePointAt(0)!) >>> 0; return h; };
const isRoman = (token: string) => /^(?=[IVX]{2,})X{0,3}(?:IX|IV|V?I{0,3})$/.test(token);
const isWord = (token: string) => /^\p{L}+$/u.test(token) && !isRoman(token);

function word(token: string, language: Cv0Language): string {
  if (/^[IVX]$/.test(token)) return token; // numerotarea capitolelor
  const { known, filler } = WORDS[language];
  const lower = token.toLocaleLowerCase("ro");
  const found = known[lower] ?? filler[hash(lower) % filler.length]!;
  if (token === token.toLocaleUpperCase("ro") && token.length > 1) return found.toLocaleUpperCase(language);
  return token[0] === token[0]!.toLocaleUpperCase("ro") ? found[0]!.toLocaleUpperCase(language) + found.slice(1) : found;
}

/** Cum traduce un om „Domnul(a)”: fără litera din paranteză. */
export const MISTER: Record<Cv0Language, string> = { en: "Mr./Ms.", fr: "M./Mme", uk: "Пан/пані", hu: "Úr/Úrhölgy", bg: "Г-н/г-жа" };

/** Traducerea unui paragraf, cu regulile instrucțiunii respectate. */
export function translateLine(text: string, language: Cv0Language, mode: "sensible" | "literal"): string {
  const HOLD = "\u0000";
  const held = mode === "sensible" ? text.replaceAll("Domnul(a)", HOLD) : text;
  return (held.match(TOKEN) ?? []).map((token) => (token === HOLD ? MISTER[language] : isWord(token) ? word(token, language) : token)).join("");
}

export function simulatedTranslator(mode: AiMode, languageCode: string, user: string): string {
  if (mode === "garbage") return "Îmi pare rău, nu pot traduce acest text.";
  const language = (CV0_LANGUAGES as readonly string[]).includes(languageCode) ? (languageCode as Cv0Language) : "en";
  const input = JSON.parse(user) as Record<string, string>;
  return JSON.stringify(Object.fromEntries(Object.entries(input).map(([key, text]) => [key, translateLine(text, language, mode === "literal" ? "literal" : "sensible")])));
}

/* ------------------------------------------------------------------ */
/* Rânduri reale, traduse de mână                                      */
/* ------------------------------------------------------------------ */

export type RealLine = {
  id: string;
  /** Tipul de contract (sau nota GDPR) din care vine rândul. */
  from: "exclusive_representation" | "rent_agreement" | "gdpr";
  /** Rândul românesc, cu `§` în locul fiecărei valori din contract. */
  ro: string;
  /** `{1}`, `{2}`… = valorile, în ordinea din rândul românesc. */
  strict: Record<Cv0Language, string>;
  natural?: Partial<Record<Cv0Language, string>>;
};

export const REAL_LINES: RealLine[] = [
  {
    id: "A-domnul(a)", from: "exclusive_representation",
    ro: "Domnul(a) §, posesor al C.I. seria § , nr. §, C.N.P. §, eliberat de § la data de §, avand domiciliul in §, in calitate de BENEFICIAR.",
    strict: {
      en: "Mr./Ms. {1}, holder of identity card series {2}, no. {3}, personal identification number {4}, issued by {5} on {6}, residing at {7}, as BENEFICIARY.",
      fr: "M./Mme {1}, titulaire de la carte d'identité série {2}, n° {3}, numéro personnel d'identification {4}, délivrée par {5} le {6}, domicilié à {7}, en qualité de BÉNÉFICIAIRE.",
      uk: "Пан/пані {1}, власник посвідчення особи серії {2}, № {3}, особистий ідентифікаційний номер {4}, виданого {5} {6}, що проживає за адресою {7}, як БЕНЕФІЦІАР.",
      hu: "{1} úr/úrhölgy, a {2} sorozatú, {3} számú személyazonosító igazolvány birtokosa, személyi azonosító száma {4}, kiállította: {5}, kelt: {6}, lakcíme: {7}, mint KEDVEZMÉNYEZETT.",
      bg: "Г-н/г-жа {1}, притежател на лична карта серия {2}, № {3}, ЕГН {4}, издадена от {5} на {6}, с адрес {7}, в качеството на БЕНЕФИЦИЕНТ.",
    },
  },
  {
    id: "B-litera-a)", from: "exclusive_representation",
    ro: "• a) instraineaza imobilul catre un client prezentat de Prestator, in mod direct sau printr-o persoana interpusa, fara ca Prestatorul sa fie informat despre intentia Beneficiarului de instrainare a imobilului;",
    strict: {
      en: "• a) transfers the property to a client introduced by the Provider, directly or through an intermediary, without the Provider being informed of the Beneficiary's intention to transfer the property;",
      fr: "• a) aliène le bien au profit d'un client présenté par le Prestataire, directement ou par personne interposée, sans que le Prestataire soit informé de l'intention du Bénéficiaire d'aliéner le bien ;",
      uk: "• a) відчужує нерухомість клієнту, представленому Виконавцем, безпосередньо або через підставну особу, без повідомлення Виконавця про намір Бенефіціара відчужити нерухомість;",
      hu: "• a) az ingatlant a Szolgáltató által bemutatott ügyfélnek idegeníti el, közvetlenül vagy közbeiktatott személy útján, anélkül, hogy a Szolgáltatót tájékoztatná a Kedvezményezett elidegenítési szándékáról;",
      bg: "• a) прехвърли имота на клиент, представен от Изпълнителя, пряко или чрез подставено лице, без Изпълнителят да бъде уведомен за намерението на Бенефициента да прехвърли имота;",
    },
    natural: {
      en: "• (a) transfers the property to a client introduced by the Provider, directly or through an intermediary, without the Provider being informed of the Beneficiary's intention to transfer the property;",
      uk: "• а) відчужує нерухомість клієнту, представленому Виконавцем, безпосередньо або через підставну особу, без повідомлення Виконавця про намір Бенефіціара відчужити нерухомість;",
      bg: "• а) прехвърли имота на клиент, представен от Изпълнителя, пряко или чрез подставено лице, без Изпълнителят да бъде уведомен за намерението на Бенефициента да прехвърли имота;",
    },
  },
  {
    id: "C-art-2-pct-V", from: "exclusive_representation",
    ro: "3. Prestatorul este indreptatit sa incaseze de la Beneficiar comisionul stabilit in prezentul contract inclusiv in situatia in care actul aditional prevazut la art. 2 de la pct. V nu este semnat din culpa exclusiva a Beneficiarului.",
    strict: {
      en: "3. The Provider is entitled to collect from the Beneficiary the commission set out in this contract, including where the addendum referred to in art. 2 of point V is not signed through the exclusive fault of the Beneficiary.",
      fr: "3. Le Prestataire est en droit de percevoir du Bénéficiaire la commission fixée au présent contrat, y compris lorsque l'avenant prévu à l'art. 2 du point V n'est pas signé par la faute exclusive du Bénéficiaire.",
      uk: "3. Виконавець має право отримати від Бенефіціара комісію, встановлену цим договором, зокрема у разі, якщо додаткову угоду, передбачену ст. 2 п. V, не підписано з виключної вини Бенефіціара.",
      hu: "3. A Szolgáltató jogosult a Kedvezményezettől beszedni a jelen szerződésben meghatározott jutalékot akkor is, ha az V. pont 2. cikkében előírt kiegészítő megállapodást kizárólag a Kedvezményezett hibájából nem írják alá.",
      bg: "3. Изпълнителят има право да получи от Бенефициента комисионата, определена в настоящия договор, включително когато допълнителното споразумение по чл. 2 от т. V не е подписано по изключителна вина на Бенефициента.",
    },
  },
  {
    id: "D-punctul-VI", from: "exclusive_representation",
    ro: "2. Prestatorul are dreptul sa considere ca prezentul contract a incetat de plin drept, in situatiile de la Punctul VI, art. 1, Beneficiarul avand si obligatia achitarii comisionului.",
    strict: {
      en: "2. The Provider may consider this contract terminated by operation of law in the situations under Point VI, art. 1, the Beneficiary also being obliged to pay the commission.",
      fr: "2. Le Prestataire a le droit de considérer le présent contrat comme résilié de plein droit dans les situations visées au Point VI, art. 1, le Bénéficiaire étant également tenu de payer la commission.",
      uk: "2. Виконавець має право вважати цей договір припиненим в силу закону у випадках, передбачених Пунктом VI, ст. 1, при цьому Бенефіціар також зобов'язаний сплатити комісію.",
      hu: "2. A Szolgáltató jogosult a jelen szerződést a törvény erejénél fogva megszűntnek tekinteni a VI. pont 1. cikkében foglalt esetekben, a Kedvezményezett pedig köteles a jutalékot megfizetni.",
      bg: "2. Изпълнителят има право да счита настоящия договор за прекратен по право в случаите по Точка VI, чл. 1, като Бенефициентът дължи и комисионата.",
    },
    natural: {
      en: "2. The Provider may consider this contract automatically terminated in the cases under Clause 6.1, and the Beneficiary must also pay the commission.",
    },
  },
  {
    id: "E-procent", from: "exclusive_representation",
    ro: "1. Comisionul perceput de catre Prestator pentru activitatile realizate este de §% din valoarea imobilului, fiind datorat de catre Beneficiar.",
    strict: {
      en: "1. The commission charged by the Provider for the activities performed is {1}% of the value of the property and is payable by the Beneficiary.",
      fr: "1. La commission perçue par le Prestataire pour les activités réalisées est de {1}% de la valeur du bien et est due par le Bénéficiaire.",
      uk: "1. Комісія, яку стягує Виконавець за виконану діяльність, становить {1}% від вартості нерухомості та сплачується Бенефіціаром.",
      hu: "1. A Szolgáltató által az elvégzett tevékenységekért felszámított jutalék az ingatlan értékének {1}%-a, amelyet a Kedvezményezett fizet meg.",
      bg: "1. Комисионата, начислявана от Изпълнителя за извършените дейности, е {1}% от стойността на имота и се дължи от Бенефициента.",
    },
    natural: { fr: "1. La commission perçue par le Prestataire pour les activités réalisées est de {1} % de la valeur du bien et est due par le Bénéficiaire." },
  },
  {
    id: "F-5-zile", from: "rent_agreement",
    ro: "Neplata chiriei in termen de 5 zile constituie o incalcare a contractului, proprietarul avand dreptul in acest caz sa rezilieze contractul de inchiriere fara nici o alta formalitate.",
    strict: {
      en: "Failure to pay the rent within 5 days constitutes a breach of the contract, in which case the landlord is entitled to terminate the lease without any further formality.",
      fr: "Le non-paiement du loyer dans un délai de 5 jours constitue une violation du contrat, le propriétaire ayant alors le droit de résilier le bail sans aucune autre formalité.",
      uk: "Несплата орендної плати протягом 5 днів є порушенням договору, і в такому разі власник має право розірвати договір оренди без будь-яких інших формальностей.",
      hu: "A bérleti díj 5 napon belüli meg nem fizetése szerződésszegésnek minősül, ebben az esetben a tulajdonos jogosult a bérleti szerződést minden további formaság nélkül felmondani.",
      bg: "Неплащането на наема в срок от 5 дни представлява нарушение на договора, като в този случай собственикът има право да развали договора за наем без каквато и да е друга формалност.",
    },
    natural: { en: "Failure to pay the rent within five days constitutes a breach of the contract, in which case the landlord is entitled to terminate the lease without any further formality." },
  },
  {
    id: "G-30-zile-plural", from: "rent_agreement",
    ro: "Cu 30 de zile inaintea expirarii contractului, chiriasul va putea prelungi acest contract pentru aceeasi perioada sau pentru o perioada mai mica, numai cu acordul scris al proprietarului.",
    strict: {
      en: "30 days before the expiry of the contract, the tenant may extend this contract for the same period or for a shorter period, only with the written consent of the landlord.",
      fr: "30 jours avant l'expiration du contrat, le locataire pourra prolonger le présent contrat pour la même durée ou pour une durée plus courte, uniquement avec l'accord écrit du propriétaire.",
      uk: "За 30 днів до закінчення строку дії договору орендар може продовжити цей договір на той самий або менший строк лише за письмовою згодою власника.",
      hu: "A szerződés lejárta előtt 30 nappal a bérlő a jelen szerződést ugyanarra vagy rövidebb időtartamra meghosszabbíthatja, kizárólag a tulajdonos írásbeli hozzájárulásával.",
      bg: "30 дни преди изтичането на договора наемателят може да продължи този договор за същия или за по-кратък срок само с писменото съгласие на собственика.",
    },
    natural: {
      en: "Thirty (30) days before the expiry of the contract, the tenant(s) may extend this contract for the same or a shorter period, only with the written consent of the landlord(s).",
      fr: "30 jours avant l'expiration du contrat, le(s) locataire(s) pourra(ont) prolonger le présent contrat pour la même durée ou pour une durée plus courte, uniquement avec l'accord écrit du (des) propriétaire(s).",
      uk: "За 30 днів до закінчення строку дії договору орендар(і) може(уть) продовжити цей договір на той самий або менший строк лише за письмовою згодою власника(ів).",
      hu: "A szerződés lejárta előtt 30 nappal a bérlő(k) a jelen szerződést ugyanarra vagy rövidebb időtartamra meghosszabbíthatja(ák), kizárólag a tulajdonos(ok) írásbeli hozzájárulásával.",
      bg: "30 дни преди изтичането на договора наемателят(ите) може(гат) да продължи(ат) този договор за същия или за по-кратък срок само с писменото съгласие на собственика(ците).",
    },
  },
  {
    id: "H-lit-b)-GDPR", from: "gdpr",
    ro: "a) încheierea și executarea contractului — art. 6 alin. (1) lit. b) din Regulamentul (UE) 2016/679 („GDPR”);",
    strict: {
      en: "a) conclusion and performance of the contract — art. 6 para. (1) letter b) of Regulation (EU) 2016/679 (“GDPR”);",
      fr: "a) la conclusion et l'exécution du contrat — art. 6, paragraphe (1), point b) du Règlement (UE) 2016/679 (« RGPD ») ;",
      uk: "a) укладення та виконання договору — ст. 6 ч. (1) п. b) Регламенту (ЄС) 2016/679 («GDPR»);",
      hu: "a) a szerződés megkötése és teljesítése — az (EU) 2016/679 rendelet („GDPR”) 6. cikke (1) bekezdésének b) pontja;",
      bg: "a) сключване и изпълнение на договора — чл. 6, ал. (1), буква b) от Регламент (ЕС) 2016/679 („GDPR“);",
    },
    natural: {
      en: "(a) entering into and performing the contract — Article 6(1)(b) of Regulation (EU) 2016/679 (“GDPR”);",
      uk: "а) укладення та виконання договору — пункт «b» частини 1 статті 6 Регламенту (ЄС) 2016/679 («GDPR»);",
      bg: "а) сключване и изпълнение на договора — чл. 6, параграф 1, буква „б“ от Регламент (ЕС) 2016/679 (ОРЗД);",
    },
  },
  {
    id: "I-60-zile", from: "rent_agreement",
    ro: "4. prin denuntare unilaterala de catre oricare dintre parti, cu o notificare scrisa prealabila de cel putin 60 de zile.",
    strict: {
      en: "4. by unilateral termination by either party, with prior written notice of at least 60 days.",
      fr: "4. par dénonciation unilatérale par l'une ou l'autre des parties, moyennant un préavis écrit d'au moins 60 jours.",
      uk: "4. шляхом односторонньої відмови будь-якої зі сторін із попереднім письмовим повідомленням не менш ніж за 60 днів.",
      hu: "4. bármelyik fél egyoldalú felmondásával, legalább 60 napos előzetes írásbeli értesítéssel.",
      bg: "4. чрез едностранно прекратяване от която и да е от страните, с предварително писмено предизвестие от най-малко 60 дни.",
    },
  },
];

/** Pune marcajele rândului românesc în traducere. */
export function fillRealLine(marked: string, template: string): string {
  const markers = marked.match(/\[\[[VT]\d+\]\]/g) ?? [];
  return template.replace(/\{(\d+)\}/g, (_all, index: string) => markers[Number(index) - 1] ?? "");
}
export const withoutValues = (marked: string) => marked.replace(/\[\[[VT]\d+\]\]/g, "§");
