/** Dicționarul imobiliar public: texte fixe, în ordine alfabetică. Browser-safe, fără citiri private. */
export const GLOSSARY_PATH = "/dictionar-imobiliar";
export const GLOSSARY_META_TITLE = "Dicționar imobiliar: termeni explicați | Habitoo CRM";
export const GLOSSARY_DESCRIPTION = "Termenii folosiți într-o agenție imobiliară, explicați pe scurt: ACP, antecontract, carte funciară, comision, exclusivitate, lead, MLS, releveu și alții.";
export const GLOSSARY_TITLE = "Dicționar imobiliar";
export const GLOSSARY_INTRO = "Termenii pe care îi întâlnești des într-o agenție imobiliară, explicați pe scurt, în ordine alfabetică.";
export const GLOSSARY_NOTE = "Definițiile sunt informative și nu înlocuiesc sfatul unui notar, avocat sau evaluator autorizat.";

export type GlossaryLinkPath =
  | `/functionalitati/${string}` | `/blog/${string}`
  | "/analiza-comparativa-de-piata" | "/comisioane-agenti-imobiliari" | "/dezvoltatori" | "/colaborare-intre-agentii" | "/integrari";
export type GlossaryTerm = { term: string; definition: string; link?: { to: GlossaryLinkPath; label: string } };

const contracts = { to: "/functionalitati/contracte", label: "Contracte" } as const;
const leads = { to: "/functionalitati/lead-uri", label: "Lead-uri" } as const;

export const GLOSSARY: GlossaryTerm[] = [
  { term: "Agent imobiliar", definition: "Persoana care reprezintă sau asistă clienții la vânzarea, cumpărarea ori închirierea unei proprietăți, de obicei în cadrul unei agenții. Se ocupă de evaluarea prețului cerut, promovare, vizionări și negociere, până la semnarea actelor.", link: { to: "/functionalitati/echipa-si-roluri", label: "Echipă și roluri" } },
  { term: "Analiză comparativă de piață (ACP)", definition: "Estimarea prețului potrivit pentru o proprietate prin comparație cu oferte asemănătoare din aceeași zonă. Diferențele de suprafață, etaj, stare sau dotări se ajustează, iar rezultatul este un interval de preț, nu o evaluare autorizată.", link: { to: "/analiza-comparativa-de-piata", label: "Analiză comparativă de piață" } },
  { term: "Ansamblu rezidențial", definition: "Unul sau mai multe imobile construite după un proiect comun, cu mai multe unități de vânzare. Agenția sau dezvoltatorul urmărește pentru fiecare unitate tipul, suprafața, prețul și disponibilitatea.", link: { to: "/functionalitati/ansambluri-rezidentiale", label: "Ansambluri rezidențiale" } },
  { term: "Antecontract (precontract)", definition: "Contractul prin care vânzătorul și cumpărătorul se obligă să încheie mai târziu contractul de vânzare. Nu transferă proprietatea; stabilește prețul, termenul și ce se întâmplă dacă una dintre părți renunță.", link: contracts },
  { term: "Arvună", definition: "Suma dată la încheierea unui contract ca garanție că va fi respectat. La arvuna confirmatorie, cumpărătorul care nu își respectă obligația o poate pierde, iar vânzătorul vinovat poate fi obligat să restituie dublul ei. Un avans simplu nu are automat aceste efecte." },
  { term: "Carte funciară", definition: "Registrul public în care se înscriu imobilele, proprietarii și sarcinile lor, de exemplu ipotecile. Cartea funciară este ținută de oficiile de cadastru și publicitate imobiliară." },
  { term: "Cerere imobiliară", definition: "Ce caută un client: tranzacția, tipul de proprietate, zona, bugetul, numărul de camere și alte criterii. Într-un CRM, cererea salvată se compară automat cu proprietățile din portofoliu.", link: { to: "/functionalitati/cereri", label: "Cereri" } },
  { term: "Certificat de performanță energetică", definition: "Documentul care arată clasa energetică a unei clădiri sau a unui apartament și consumul estimat. Proprietarul îl pune la dispoziția cumpărătorului sau a chiriașului la vânzare ori închiriere." },
  { term: "Comision imobiliar", definition: "Suma datorată agenției pentru intermedierea unei tranzacții, stabilită prin contract, procentual sau ca sumă fixă. În agenție, o parte revine agentului care a lucrat tranzacția.", link: { to: "/comisioane-agenti-imobiliari", label: "Evidența comisioanelor pentru agenții imobiliare" } },
  { term: "Contract de comodat", definition: "Contractul prin care un bun, de exemplu un apartament, este dat spre folosință gratuită, cu obligația de a fi restituit. Spre deosebire de închiriere, nu presupune chirie.", link: contracts },
  { term: "Contract de intermediere imobiliară", definition: "Contractul dintre agenție și client care stabilește serviciile agenției, durata colaborării, comisionul și momentul în care acesta se plătește.", link: { to: "/blog/ce-contine-contractul-de-intermediere-imobiliara", label: "Ce trebuie să conțină contractul de intermediere imobiliară" } },
  { term: "CRM imobiliar", definition: "Programul în care o agenție imobiliară își ține proprietățile, clienții, cererile, lead-urile și activitatea echipei. De obicei publică și anunțurile pe portaluri și adună solicitările primite de acolo.", link: { to: "/blog/crm-imobiliar-ghid-practic-pentru-agentii", label: "CRM imobiliar: ghid practic pentru agenții" } },
  { term: "Decomandat și semidecomandat", definition: "Într-un apartament decomandat, fiecare cameră are intrare din hol. La semidecomandat, cel puțin o cameră se accesează prin altă încăpere, de regulă prin living." },
  { term: "Extras de carte funciară", definition: "Documentul care redă situația înscrisă în cartea funciară. Extrasul de informare arată proprietarul și sarcinile; extrasul de autentificare este cerut de notar pentru semnarea actului." },
  { term: "Feed imobiliar", definition: "Fișierul sau adresa din care un portal citește automat anunțurile unei agenții. Când anunțul se schimbă în CRM, portalul preia modificarea la următoarea citire.", link: { to: "/dezvoltatori", label: "Documentație API" } },
  { term: "Fișă de vizionare", definition: "Documentul semnat de client la vizitarea unei proprietăți. Arată ce proprietate a văzut, când și prin ce agenție.", link: contracts },
  { term: "Lead imobiliar", definition: "O persoană care și-a arătat interesul, de exemplu a sunat, a scris de pe un portal sau a completat un formular, dar nu este încă un client calificat.", link: leads },
  { term: "MLS și colaborare între agenții", definition: "MLS (Multiple Listing Service) este un sistem în care agențiile își împart ofertele și colaborează la vânzare, cu împărțirea comisionului. O agenție aduce proprietatea, cealaltă aduce clientul.", link: { to: "/colaborare-intre-agentii", label: "Colaborare între agenții" } },
  { term: "Număr cadastral", definition: "Codul unic atribuit unui imobil, prin care acesta este identificat în evidențele de cadastru și în cartea funciară." },
  { term: "Pipeline de vânzări", definition: "Etapele prin care trece un lead, de la primul contact la vizionare, ofertă și semnare. Arată câte oportunități sunt în fiecare etapă și unde se blochează.", link: leads },
  { term: "Portal imobiliar", definition: "Site-ul pe care se publică anunțuri de vânzare și închiriere de la mai multe agenții, dezvoltatori sau proprietari. Agențiile publică de regulă același anunț pe mai multe portaluri.", link: { to: "/integrari", label: "Integrări" } },
  { term: "Potrivire automată", definition: "Compararea criteriilor unei cereri cu datele proprietăților din portofoliu, cu un scor pentru fiecare pereche. Agentul vede repede ce poate propune unui client.", link: { to: "/functionalitati/potriviri-automate", label: "Potriviri automate" } },
  { term: "Releveu", definition: "Desenul la scară al unei construcții existente, cu încăperile, dimensiunile și suprafețele lor. Ajută cumpărătorul să înțeleagă compartimentarea înainte de vizionare." },
  { term: "Reprezentare exclusivă", definition: "Înțelegerea prin care proprietarul lucrează cu o singură agenție pe o perioadă stabilită. Agenția investește mai mult în promovare, iar anunțul nu apare cu prețuri diferite la mai multe agenții.", link: contracts },
  { term: "Suprafață construită", definition: "Suprafața măsurată la exteriorul pereților, deci inclusiv zidurile. Suprafața construită desfășurată adună suprafețele tuturor nivelurilor." },
  { term: "Suprafață utilă", definition: "Suma suprafețelor încăperilor, măsurată în interiorul pereților. Balcoanele și logiile se menționează separat, de aceea anunțul trebuie să spună clar ce suprafață indică." },
];

/** Ancora stabilă a unui termen: numele fără diacritice, cu cratime. */
export function glossaryAnchor(term: string): string {
  return term.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Nodul DefinedTermSet, din aceeași listă pe care o afișează pagina. */
export function glossaryJsonLd(site: string) {
  const url = `${site}${GLOSSARY_PATH}`;
  const setId = `${url}#dictionar`;
  return {
    "@type": "DefinedTermSet", "@id": setId, name: GLOSSARY_TITLE, description: GLOSSARY_INTRO, url, inLanguage: "ro",
    isPartOf: { "@id": `${url}#webpage` },
    hasDefinedTerm: GLOSSARY.map(item => ({ "@type": "DefinedTerm", name: item.term, description: item.definition, url: `${url}#${glossaryAnchor(item.term)}`, inDefinedTermSet: { "@id": setId } })),
  };
}

/** Dicționarul ca Markdown, pentru llms-full.txt. */
export function glossaryMarkdown(): string {
  return [GLOSSARY_INTRO, ...GLOSSARY.map(item => `### ${item.term}\n\n${item.definition}`), GLOSSARY_NOTE].join("\n\n");
}

/** Aceeași cheie ca la căutarea de portaluri: fără diacritice, fără majuscule, fără spații. */
const glossarySearchKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Un termen se potrivește când numele sau definiția lui conține textul căutat, fără diacritice și fără majuscule. */
export function matchesGlossarySearch(item: { term: string; definition: string }, query: string): boolean {
  const key = glossarySearchKey(query);
  return !key || glossarySearchKey(item.term).includes(key) || glossarySearchKey(item.definition).includes(key);
}

