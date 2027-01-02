/**
 * Paginile publice /integrari/<slug>: o pagină per integrare disponibilă din registru.
 * Textele sunt scrise pentru agenți, fără termeni tehnici, și descriu doar ce face codul.
 */
import { getPortalDefinition, isPortalCovered, PORTAL_GROUPS, PORTALS, PROMOTION_CATALOGS, portalIntegrationOwner, type PortalDefinition } from "./registry";
import { isKeyRequestPortal } from "./imospot-key-request";

export const INTEGRATION_PAGES_LASTMOD = "2026-12-13";

/** Portaluri unde Habitoo preia efectiv mesajele ca lead-uri (webhook/parser în cod). */
const LEAD_PORTALS = new Set(["storia", "vdi", "vrexa", "properstar", "housera", "homezz"]);

type Content = {
  slug: string;
  /** Numele folosit în titlu și H1. */
  name: string;
  description: string;
  intro: string[];
  activation?: string;
  notes: string[];
  faq: { q: string; a: string }[];
  /** Mențiune vizibilă sub titlu (ex. lansare în curând). */
  announcement?: string;
  /** Link vizibil către site-ul portalului. */
  website?: { href: string; label: string };
};

const CONTENT: Record<string, Content> = {
  locuit: {
    slug: "locuit",
    name: "Locuit.ro",
    description: "Ofertele agenției ajung pe Locuit.ro din Habitoo CRM: activezi singur portalul, bifezi anunțurile, iar cele debifate se retrag automat, fără cheie.",
    intro: [
      "Locuit.ro preia automat ofertele agenției din Habitoo. Administratorul activează integrarea, iar agenții aleg proprietățile pe care vor să le afișeze prin bifarea portalului. Datele anunțului rămân în Habitoo, fără să copiezi separat textele și pozele pentru această publicare.",
      "Activarea nu cere nicio cheie și nu depinde de aprobarea echipei Habitoo. După activare, Locuit.ro poate prelua ofertele pe care le-ai selectat. Agenția decide ce proprietăți include: simpla activare a portalului nu înseamnă publicarea întregului portofoliu.",
      "Când modifici o ofertă bifată, Locuit.ro preia varianta actualizată la următoarea citire. Dacă debifezi oferta, aceasta nu mai este disponibilă pentru portal și se retrage la următoarea preluare. Afișarea, actualizarea și retragerea nu sunt instantanee și nu au un termen numeric promis prin integrare.",
    ],
    activation: "Administratorul agenției intră în Setări → Portaluri și activează singur Locuit.ro, fără intervenția echipei Habitoo. Nu trebuie să aștepte aprobare și nu completează nicio cheie sau parolă. După activare, agenții bifează Locuit.ro la ofertele pe care vor să le afișeze.",
    notes: [
      "Nu ai nevoie de nicio cheie pentru activarea Locuit.ro în Habitoo.",
      "Locuit.ro preia doar ofertele selectate pentru el, nu toate proprietățile agenției.",
      "Ofertele noi, modificările și retragerile apar la următoarea preluare făcută de portal.",
    ],
    faq: [
      { q: "Cine poate activa Locuit.ro?", a: "Administratorul agenției activează singur portalul din Setări → Portaluri. Nu trebuie să solicite aprobarea echipei Habitoo și nu are nevoie de nicio cheie. După activare, agenții aleg ofertele prin bifarea Locuit.ro în fișa proprietății." },
      { q: "Cum ajung ofertele pe Locuit.ro?", a: "Locuit.ro preia automat ofertele bifate pentru acest portal în Habitoo. Ofertele noi și modificările de preț, descriere sau poze sunt disponibile la următoarea preluare. Nu trebuie să copiezi din nou anunțul, iar integrarea nu promite afișare instantanee." },
      { q: "Cum scot o ofertă de pe Locuit.ro?", a: "Debifezi Locuit.ro pentru oferta respectivă în Habitoo. Aceasta nu mai este inclusă în lista disponibilă portalului și se retrage la următoarea citire. Proprietatea poate rămâne în portofoliul agenției; nu trebuie să o ștergi pentru a opri afișarea pe Locuit.ro." },
    ],
  },
  bazaruldecase: {
    slug: "bazaruldecase",
    name: "BazarulDeCase.ro",
    description: "Ofertele agenției ajung pe BazarulDeCase.ro din Habitoo CRM: activezi singur portalul, bifezi anunțurile, iar cele debifate se retrag automat, fără cheie.",
    intro: [
      "BazarulDeCase.ro preia automat ofertele agenției din Habitoo, printr-o listă de oferte citită periodic de portal. Administratorul activează integrarea, iar agenții aleg proprietățile pe care vor să le afișeze prin bifarea portalului. Textele, prețurile și pozele rămân în Habitoo, fără să le copiezi separat pe portal.",
      "Activarea nu cere nicio cheie și nu depinde de aprobarea echipei Habitoo. După activare, agenția apare în lista citită de BazarulDeCase.ro, iar portalul poate prelua ofertele selectate. Simpla activare nu înseamnă publicarea întregului portofoliu: agenția decide ce proprietăți include.",
      "Când modifici o ofertă bifată, BazarulDeCase.ro preia varianta actualizată la următoarea citire, de obicei o dată pe zi. Dacă debifezi oferta, aceasta dispare din lista pentru portal și portalul o retrage la următoarea preluare. Afișarea, actualizarea și retragerea nu sunt instantanee.",
    ],
    activation: "Administratorul agenției intră în Setări → Portaluri și activează singur BazarulDeCase.ro, fără intervenția echipei Habitoo. Nu trebuie să aștepte aprobare și nu completează nicio cheie sau parolă. După activare, agenții bifează BazarulDeCase.ro la ofertele pe care vor să le afișeze.",
    notes: [
      "Nu ai nevoie de nicio cheie pentru activarea BazarulDeCase.ro în Habitoo.",
      "BazarulDeCase.ro preia doar ofertele selectate pentru el, nu toate proprietățile agenției.",
      "Ofertele noi, modificările și retragerile apar la următoarea citire făcută de portal.",
    ],
    faq: [
      { q: "Cine poate activa BazarulDeCase.ro?", a: "Administratorul agenției activează singur portalul din Setări → Portaluri. Nu trebuie să solicite aprobarea echipei Habitoo și nu are nevoie de nicio cheie. După activare, agenții aleg ofertele prin bifarea BazarulDeCase.ro în fișa proprietății." },
      { q: "Cum ajung ofertele pe BazarulDeCase.ro?", a: "Portalul citește periodic lista de oferte a agenției din Habitoo, de obicei zilnic, și importă ofertele bifate. Ofertele noi și modificările de preț, descriere sau poze sunt preluate la următoarea citire. Nu trebuie să copiezi din nou anunțul." },
      { q: "Cum scot o ofertă de pe BazarulDeCase.ro?", a: "Debifezi BazarulDeCase.ro pentru oferta respectivă în Habitoo. Oferta dispare din lista pentru portal și portalul o retrage la următoarea citire. Proprietatea poate rămâne în portofoliul agenției; nu trebuie să o ștergi." },
    ],
    website: { href: "https://bazaruldecase.ro", label: "bazaruldecase.ro" },
  },
  vumsi: {
    slug: "vumsi",
    name: "Vumsi.com",
    description: "Publici anunțurile agenției pe Vumsi.com direct din Habitoo CRM: activare dintr-un clic, fără aprobare și fără chei, cu poze, actualizări și retragere.",
    intro: [
      "Habitoo trimite anunțurile agenției direct pe Vumsi.com, prin contul de partener Habitoo. Nu ai de creat sau de completat chei ori parole: după activare, publici din fișa proprietății, cu aceleași date pe care le folosești și pentru celelalte portaluri.",
      "O proprietate disponibilă atât pentru vânzare, cât și pentru închiriere devine două anunțuri separate pe Vumsi.com, unul pentru fiecare tranzacție. Fiecare anunț poate avea până la 20 de poze, în ordinea din Habitoo. Anunțurile conturilor noi trec mai întâi prin verificarea făcută de Vumsi.",
      "Modificările de preț, descriere sau poze se trimit când salvezi și publici din nou. Dacă debifezi Vumsi.com, anunțul se retrage, iar mai târziu îl poți republica. Integrarea nu trimite promovări plătite și nu preia mesajele clienților de pe Vumsi.com.",
    ],
    activation: "Administratorul agenției activează singur Vumsi.com din Setări → Portaluri, fără aprobarea echipei Habitoo. Nu completează nicio cheie sau parolă, pentru că Habitoo folosește contul său de partener. După activare, agenții bifează Vumsi.com la anunțurile pe care vor să le publice.",
    notes: [
      "Nu ai nevoie de chei sau parole pentru Vumsi.com.",
      "Vânzarea și închirierea devin două anunțuri separate, cu până la 20 de poze fiecare.",
      "Promovările plătite și mesajele clienților nu trec prin această integrare.",
    ],
    faq: [
      { q: "Cine activează Vumsi.com?", a: "Administratorul agenției activează singur portalul din Setări → Portaluri, fără să aștepte aprobare. Nu trebuie să introduci nicio cheie sau parolă. După activare, agenții aleg anunțurile prin bifarea Vumsi.com în fila Publicare a proprietății." },
      { q: "Cum ajung anunțurile pe Vumsi.com?", a: "Bifezi Vumsi.com și apeși Publică, iar Habitoo trimite anunțul direct, cu textul, prețul și pozele din fișa proprietății. Anunțurile conturilor noi pot trece mai întâi prin verificarea Vumsi. Modificările se trimit la următoarea salvare." },
      { q: "Cum retrag un anunț de pe Vumsi.com?", a: "Debifezi Vumsi.com pentru proprietatea respectivă, iar Habitoo retrage anunțul. Proprietatea rămâne în portofoliul agenției, iar anunțul poate fi republicat oricând bifezi din nou portalul și apeși Publică." },
    ],
    website: { href: "https://vumsi.com", label: "vumsi.com" },
  },
  housera: {
    slug: "housera",
    name: "Housera.ro",
    description: "Conectezi contul Housera.ro la Habitoo CRM dintr-un click: publici, actualizezi și retragi anunțuri, iar cererile clienților ajung ca lead-uri, cu mesaje.",
    intro: [
      "Agenția își conectează contul Housera.ro cu un singur clic, din Setări → Portaluri, aprobând accesul direct în Housera. Conectarea o face titularul sau administratorul agenției. După aceea, Habitoo publică, actualizează și retrage anunțurile, fără să le introduci din nou pe portal.",
      "O proprietate de vânzare și de închiriere devine două anunțuri separate, cu până la 100 de poze fiecare. Anunțurile noi trec prin moderarea Housera, iar rezultatul apare în Habitoo, pe fiecare proprietate. Disponibilitatea anunțurilor active se confirmă automat, iar Vândut sau Închiriat se transmite și pe Housera.",
      "Cererile clienților de pe Housera.ro, adică mesajele, cererile de apel și cele de vizionare, ajung ca lead-uri în Habitoo, împreună cu mesajele lor. Agenții primesc anunțurile pe contul lor de pe Housera dacă folosesc acolo același email ca în Habitoo.",
    ],
    activation: "Titularul sau administratorul agenției intră în Setări → Portaluri, apasă butonul de conectare și aprobă accesul în contul Housera.ro. Nu copiezi nicio cheie sau parolă în Habitoo. După conectare, agenții bifează Housera.ro la anunțurile pe care vor să le publice.",
    notes: [
      "Conectarea o face titularul sau administratorul contului Housera al agenției.",
      "Anunțurile noi trec prin moderarea Housera, iar rezultatul apare în Habitoo.",
      "Agenții cu același email în Housera și în Habitoo primesc anunțurile pe contul lor.",
    ],
    faq: [
      { q: "Cine conectează Housera.ro?", a: "Titularul sau administratorul agenției, din Setări → Portaluri, cu un singur clic și aprobarea accesului în Housera. Nu trebuie copiate chei sau parole. După conectare, agenții publică din fila Publicare a fiecărei proprietăți." },
      { q: "Ce se întâmplă la moderare?", a: "Anunțurile noi sunt verificate de Housera înainte să apară public. În Habitoo vezi pe proprietate că anunțul este în moderare, apoi că a fost publicat sau, dacă a fost respins, motivul primit de la Housera." },
      { q: "Cum ajung cererile clienților?", a: "Mesajele, cererile de apel și cererile de vizionare de pe Housera.ro devin lead-uri în Habitoo, legate de proprietatea potrivită, iar mesajele noi se adaugă pe același lead. Agentul responsabil primește o notificare." },
      { q: "Cum retrag un anunț de pe Housera.ro?", a: "Debifezi Housera.ro pentru proprietate, iar Habitoo retrage anunțul. Când marchezi proprietatea Vândut sau Închiriat, starea se transmite automat pe Housera." },
    ],
    website: { href: "https://housera.ro", label: "housera.ro" },
  },
  imobli: {
    slug: "imobli",
    name: "Imobli.ro",
    description: "Ofertele agenției ajung pe Imobli.ro din Habitoo CRM: activezi singur portalul, bifezi anunțurile, iar cele debifate se retrag automat, fără cheie.",
    intro: [
      "Imobli.ro preia automat ofertele agenției din Habitoo. Administratorul activează portalul, apoi agenții bifează ofertele pe care vor să le afișeze. Nu trebuie să copiezi separat anunțurile pe portal și nu ai nevoie de nicio cheie pentru această integrare.",
      "Tu alegi ce proprietăți ajung pe Imobli.ro. Portalul preia periodic ofertele selectate în Habitoo, împreună cu modificările lor. Când schimbi prețul, descrierea sau pozele unei oferte bifate, varianta nouă devine disponibilă pentru următoarea preluare făcută de Imobli.",
      "Dacă nu mai vrei să afișezi o ofertă pe Imobli.ro, o debifezi în Habitoo. Oferta nu mai este inclusă în lista pentru portal și se retrage la următoarea preluare. Integrarea nu promite afișare sau retragere instantanee: acestea depind de preluarea făcută de Imobli.",
    ],
    activation: "Administratorul agenției activează singur Imobli.ro din Setări → Portaluri, fără intervenția echipei Habitoo și fără aprobare. Nu completează chei sau parole. După activare, agenții pot bifa Imobli.ro la ofertele pe care vor să le publice.",
    notes: [
      "Nu ai nevoie de nicio cheie pentru activarea Imobli.ro în Habitoo.",
      "Portalul preia doar ofertele selectate pentru Imobli.ro, nu întregul portofoliu al agenției.",
      "Ofertele noi, modificările și retragerile apar la următoarea preluare făcută de portal.",
    ],
    faq: [
      { q: "Cum activez Imobli.ro?", a: "Administratorul agenției intră în Setări → Portaluri și activează singur Imobli.ro. Nu trebuie să aștepte aprobarea echipei Habitoo și nu are de introdus nicio cheie. După activare, alegi ofertele prin bifarea portalului în fișa proprietății." },
      { q: "Când apare o ofertă pe Imobli.ro?", a: "După ce activezi portalul și bifezi oferta, Imobli.ro o preia automat la următoarea citire a ofertelor selectate. La fel sunt preluate modificările din Habitoo. Integrarea nu stabilește un termen de afișare instantanee." },
      { q: "Cum retrag o ofertă de pe Imobli.ro?", a: "Debifezi Imobli.ro pentru oferta respectivă în Habitoo. Aceasta nu mai este disponibilă pentru preluare și se retrage de pe portal la următoarea citire. Nu trebuie să ștergi proprietatea din portofoliul agenției pentru a o scoate de pe Imobli." },
    ],
  },
  imobiliaremilitari: {
    slug: "imobiliaremilitari",
    name: "Imobiliare Militari",
    description: "Ofertele agenției ajung pe Imobiliare Militari din Habitoo CRM: activezi singur portalul, bifezi anunțurile, iar cele debifate se retrag automat, fără cheie.",
    intro: [
      "Imobiliare Militari preia automat ofertele agenției din Habitoo. Administratorul activează portalul, apoi agenții bifează ofertele pe care vor să le afișeze. Nu trebuie să copiezi separat anunțurile pe portal și nu ai nevoie de nicio cheie pentru această integrare.",
      "Tu alegi ce proprietăți ajung pe Imobiliare Militari. Portalul preia periodic ofertele selectate în Habitoo, împreună cu modificările lor. Când schimbi prețul, descrierea sau pozele unei oferte bifate, varianta nouă devine disponibilă pentru următoarea preluare făcută de Imobiliare Militari.",
      "Dacă nu mai vrei să afișezi o ofertă pe Imobiliare Militari, o debifezi în Habitoo. Oferta nu mai este inclusă în lista pentru portal și se retrage la următoarea preluare. Integrarea nu promite afișare sau retragere instantanee: acestea depind de preluarea făcută de Imobiliare Militari.",
    ],
    activation: "Administratorul agenției activează singur Imobiliare Militari din Setări → Portaluri, fără intervenția echipei Habitoo și fără aprobare. Nu completează chei sau parole. După activare, agenții pot bifa Imobiliare Militari la ofertele pe care vor să le publice.",
    notes: [
      "Nu ai nevoie de nicio cheie pentru activarea Imobiliare Militari în Habitoo.",
      "Portalul preia doar ofertele selectate pentru Imobiliare Militari, nu întregul portofoliu al agenției.",
      "Ofertele noi, modificările și retragerile apar la următoarea preluare făcută de portal.",
    ],
    faq: [
      { q: "Cum activez Imobiliare Militari?", a: "Administratorul agenției intră în Setări → Portaluri și activează singur Imobiliare Militari. Nu trebuie să aștepte aprobarea echipei Habitoo și nu are de introdus nicio cheie. După activare, alegi ofertele prin bifarea portalului în fișa proprietății." },
      { q: "Când apare o ofertă pe Imobiliare Militari?", a: "După ce activezi portalul și bifezi oferta, Imobiliare Militari o preia automat la următoarea citire a ofertelor selectate. La fel sunt preluate modificările din Habitoo. Integrarea nu stabilește un termen de afișare instantanee." },
      { q: "Cum retrag o ofertă de pe Imobiliare Militari?", a: "Debifezi Imobiliare Militari pentru oferta respectivă în Habitoo. Aceasta nu mai este disponibilă pentru preluare și se retrage de pe portal la următoarea citire. Nu trebuie să ștergi proprietatea din portofoliul agenției pentru a o scoate de pe Imobiliare Militari." },
    ],
    website: { href: "https://imobiliaremilitari.ro", label: "imobiliaremilitari.ro" },
  },
  imobiliareplus: {
    slug: "imobiliareplus",
    name: "Imobiliare+",
    description: "Ofertele agenției ajung pe Imobiliare+ din Habitoo CRM: activezi singur portalul, bifezi anunțurile, iar cele debifate se retrag automat, fără cheie.",
    website: { href: "https://www.imobiliareplus.ro", label: "www.imobiliareplus.ro" },
    intro: [
      "Imobiliare+ este un portal imobiliar din România pe care agențiile își pot prezenta ofertele de vânzare și închiriere. Prin integrarea cu Habitoo, ofertele alese de agenție sunt preluate automat de Imobiliare+, fără să le introduci din nou pe portal.",
      "Administratorul agenției activează Imobiliare+ din Habitoo, apoi agenții bifează ofertele pe care vor să le afișeze. Imobiliare+ preia automat ofertele bifate din Habitoo. Nu ai de introdus nicio cheie, iar Habitoo nu percepe niciun cost suplimentar pentru această integrare.",
      "Când modifici prețul, descrierea sau pozele unei oferte bifate, Imobiliare+ preia varianta nouă la următoarea citire. Dacă debifezi oferta sau o retragi, aceasta dispare de pe portal la următoarea citire. Afișarea și retragerea nu sunt instantanee.",
    ],
    activation: "Administratorul agenției intră în Setări → Portaluri și activează singur Imobiliare+, fără aprobarea echipei Habitoo. Nu completează nicio cheie sau parolă. După activare, agenții bifează Imobiliare+ la ofertele pe care vor să le afișeze.",
    notes: [
      "Nu ai nevoie de nicio cheie pentru activarea Imobiliare+ în Habitoo.",
      "Habitoo nu percepe niciun cost pentru integrarea cu Imobiliare+. Publicarea pe Imobiliare+ este gratuită în primele 6 luni; după aceea, Imobiliare+ le propune agențiilor un abonament.",
      "Imobiliare+ preia doar ofertele bifate, nu întregul portofoliu al agenției.",
      "Ofertele noi, modificările și retragerile ajung la următoarea citire făcută de portal.",
    ],
    faq: [
      { q: "Cum activez Imobiliare+?", a: "Administratorul agenției activează singur Imobiliare+ din Setări → Portaluri. Nu are de introdus nicio cheie și nu așteaptă aprobare. După activare, agenții aleg ofertele prin bifarea portalului în fișa proprietății." },
      { q: "Când apar modificările pe Imobiliare+?", a: "Imobiliare+ preia automat ofertele bifate și modificările lor la următoarea citire. Nu trebuie să apeși nimic în plus după ce salvezi oferta în Habitoo." },
      { q: "Cum retrag o ofertă de pe Imobiliare+?", a: "Debifezi Imobiliare+ pentru oferta respectivă sau o marchezi vândută ori închiriată. Oferta nu mai este disponibilă portalului și se retrage la următoarea citire." },
      { q: "Costă publicarea pe Imobiliare+?", a: "Habitoo nu percepe niciun cost pentru integrarea cu Imobiliare+. Publicarea pe Imobiliare+ este gratuită în primele 6 luni; după aceea, Imobiliare+ le propune agențiilor un abonament. Dacă agenția nu continuă, Imobiliare+ oprește preluarea și retrage anunțurile; ele pot fi preluate din nou oricând." },
    ],
  },
  homezz: {
    slug: "homezz",
    name: "HomeZZ.ro + Lajumate.ro",
    description: "Publici anunțurile pe HomeZZ.ro din Habitoo CRM, cu apariție automată și pe Lajumate.ro, promovări din pachetul agenției, lead-uri din mesaje și statistici.",
    intro: [
      "Prin integrarea HomeZZ.ro publici anunțurile agenției direct din Habitoo, iar ele apar automat și pe Lajumate.ro. Adaugi, actualizezi, retragi și reactivezi anunțurile din CRM, fără să introduci din nou oferta pe portal. O proprietate oferită la vânzare și la închiriere devine două anunțuri separate, cu până la 18 fotografii fiecare.",
      "Promovările din pachetul HomeZZ al agenției se aplică din Habitoo: Premium, Prima Pagină, Top Listă și reînnoire instant. În fișa proprietății vezi promovarea activă și câte promovări mai are disponibile agentul. Pentru fiecare anunț publicat vezi și statisticile: mesaje, afișări ale numărului de telefon și adăugări la favorite.",
      "Mesajele clienților de pe HomeZZ.ro ajung în Habitoo ca lead-uri, legate de proprietatea potrivită și atribuite agentului responsabil, iar agentul poate răspunde direct din Habitoo. Dacă HomeZZ respinge un anunț sau cere modificări, primești o notificare, cu motivul transmis de portal.",
    ],
    activation: "Agenția are contract cu HomeZZ.ro și primește de la HomeZZ cheia de acces. Administratorul cere activarea din Setări → Portaluri, iar echipa Habitoo configurează cheia. După aceea, administratorul agenției activează individual agenții care publică pe HomeZZ.ro.",
    notes: [
      "Integrarea cere un contract al agenției cu HomeZZ.ro și cheia de acces primită de la HomeZZ.",
      "Anunțurile publicate pe HomeZZ.ro apar automat și pe Lajumate.ro.",
      "Promovările folosesc doar pachetul HomeZZ existent al agenției; Habitoo nu cumpără promovări.",
    ],
    faq: [
      { q: "Cum activez HomeZZ.ro?", a: "Agenția are nevoie de un contract cu HomeZZ.ro, care îi dă cheia de acces. Administratorul cere activarea din Setări → Portaluri, echipa Habitoo configurează cheia, apoi administratorul activează individual agenții care publică pe HomeZZ.ro." },
      { q: "Anunțurile apar și pe Lajumate.ro?", a: "Da. Anunțurile publicate pe HomeZZ.ro din Habitoo apar automat și pe Lajumate.ro, fără nicio altă setare." },
      { q: "Pot promova anunțurile din Habitoo?", a: "Da, din pachetul HomeZZ al agenției: Premium, Prima Pagină, Top Listă și reînnoire instant. Fiecare promovare se aplică după confirmare și consumă una din pachet." },
      { q: "Cum ajung mesajele clienților?", a: "Mesajele de pe HomeZZ.ro devin lead-uri în Habitoo, legate de proprietate și atribuite agentului responsabil. Agentul răspunde clientului direct din fișa lead-ului." },
      { q: "Ce statistici văd pentru un anunț?", a: "Pentru fiecare anunț publicat vezi numărul de mesaje, de afișări ale numărului de telefon și de adăugări la favorite." },
    ],
    website: { href: "https://homezz.ro", label: "homezz.ro" },
  },
  imo24: {
    slug: "imo24",
    name: "imo24.ro",
    description: "Publici, actualizezi și retragi anunțurile pe imo24.ro din Habitoo CRM, cu poze și agent responsabil trimise automat, fără credite sau promovări.",
    intro: [
      "Prin integrarea imo24.ro, publici anunțurile agenției din Habitoo și trimiți modificările fără să introduci din nou oferta pe portal. Publicarea, actualizarea și retragerea rămân legate de proprietatea cu care lucrezi în CRM.",
      "Pozele proprietății și agentul responsabil se trimit automat împreună cu anunțul. Astfel, pentru oferta publicată pe imo24.ro se folosește agentul care se ocupă de proprietate în Habitoo, fără să completezi separat aceste informații la fiecare trimitere.",
      "Dacă aceeași proprietate este oferită atât la vânzare, cât și la închiriere, pe imo24.ro se trimit două anunțuri: unul pentru fiecare tranzacție. Integrarea nu folosește creditele și nici promovările imo24 din Habitoo.",
    ],
    activation: "Administratorul agenției generează cheia în panoul imo24.ro, cu drept de scriere, o introduce în Habitoo, la Setări → Portaluri, și activează singur portalul. Nu trebuie să aștepte aprobarea echipei Habitoo.",
    notes: [
      "Cheia trebuie generată în panoul imo24.ro cu drept de scriere, pentru a putea trimite anunțurile.",
      "Pozele și agentul responsabil se trimit automat la publicarea ofertei.",
      "Creditele și promovările imo24 nu se folosesc din Habitoo.",
    ],
    faq: [
      { q: "Cine introduce cheia imo24.ro?", a: "Administratorul agenției. O generează în panoul imo24.ro, cu drept de scriere, o introduce în Setări → Portaluri, poate testa conexiunea și activează singur portalul, fără aprobarea echipei Habitoo." },
      { q: "Cum apare o proprietate oferită și la vânzare, și la închiriere?", a: "Se trimit două anunțuri pe imo24.ro, unul pentru vânzare și unul pentru închiriere. Pozele și agentul responsabil sunt trimise automat împreună cu oferta." },
      { q: "Pot folosi creditele sau promovările imo24 din Habitoo?", a: "Nu. Integrarea acoperă publicarea, actualizarea și retragerea anunțurilor, dar nu folosește creditele și promovările imo24 din Habitoo." },
    ],
  },
  vrexa: {
    slug: "vrexa",
    name: "Vrexa.ro",
    description: "Publici, actualizezi și retragi anunțurile pe Vrexa.ro din Habitoo CRM: vezi rezultatul verificării, iar mesajele clienților ajung ca lead-uri în CRM.",
    intro: [
      "Habitoo trimite anunțurile agenției direct pe Vrexa.ro, din fișa proprietății, fără să le introduci din nou pe portal. O proprietate oferită și la vânzare, și la închiriere devine două anunțuri separate, cu până la 20 de poze fiecare.",
      "Fiecare anunț trimis trece prin verificarea făcută de Vrexa. În Habitoo vezi, pe cardul portalului, dacă anunțul este în verificare, publicat, cu linkul lui, sau respins, cu motivul primit de la Vrexa. La o respingere, agentul responsabil primește o notificare. Și modificările trimise ulterior trec din nou prin verificare.",
      "Mesajele pe care clienții le scriu pe Vrexa.ro ajung în Habitoo ca lead-uri, legate de proprietate și de agentul ei, iar agentul poate răspunde din Habitoo. Mesajele sosesc numai dacă sunt pornite în contul Vrexa al agenției.",
    ],
    activation: "Administratorul agenției generează datele de acces în contul Vrexa al agenției, la Configurare agenție, în secțiunea de integrare: un identificator și un cod secret, afișat o singură dată. Le introduce în Habitoo, la Setări → Portaluri, testează conexiunea și activează singur portalul. Codul secret se păstrează criptat.",
    notes: [
      "Datele de acces le generează agenția în contul Vrexa; codul secret se afișează acolo o singură dată.",
      "Anunțul are nevoie de poziția pe hartă, de un titlu de cel puțin 10 caractere și de o descriere de cel puțin 50.",
      "Retragerea scoate anunțul de pe Vrexa.ro; îl poți publica din nou oricând.",
    ],
    faq: [
      { q: "De unde iau datele de acces Vrexa?", a: "Administratorul agenției le generează în contul Vrexa, la Configurare agenție, în secțiunea de integrare, apoi le introduce în Habitoo, la Setări → Portaluri." },
      { q: "De ce anunțul apare în verificare?", a: "Vrexa verifică fiecare anunț înainte să îl afișeze, inclusiv după o modificare. Habitoo arată rezultatul primit: în verificare, publicat, cu linkul anunțului, sau respins, cu motivul. La respingere, agentul responsabil primește o notificare." },
      { q: "Unde văd mesajele clienților de pe Vrexa.ro?", a: "Mesajele ajung în Habitoo ca lead-uri, la agentul proprietății, care poate răspunde din Habitoo. Dacă mesajele sunt oprite în contul Vrexa al agenției, le pornești de acolo, din secțiunea de integrare." },
    ],
    website: { href: "https://vrexa.ro", label: "vrexa.ro" },
  },
  zonata: {
    slug: "zonata",
    name: "ZonaTa.ro",
    description: "Publici anunțurile pe ZonaTa.ro din Habitoo CRM, cu până la 10 poze, vezi rezultatul verificării și poți retrage sau republica oferta din același loc.",
    intro: [
      "Integrarea ZonaTa.ro îți permite să trimiți anunțurile din Habitoo și să urmărești rezultatul în fișa proprietății. Pentru publicarea reală, agenția are nevoie de pachetul Enterprise ZonaTa cu acces pentru conectarea programelor, plătit de agenție direct la ZonaTa.",
      "Anunțul trimis trece prin verificarea automată ZonaTa. În Habitoo vezi dacă este În verificare, Publicat sau Respins, iar în cazul respingerii vezi și motivul. La fiecare anunț se trimit cel mult 10 poze.",
      "Retragerea lasă anunțul inactiv în contul ZonaTa al agenției și permite republicarea lui. Dacă proprietatea este oferită și la vânzare, și la închiriere, se trimit două anunțuri separate, câte unul pentru fiecare tranzacție.",
    ],
    activation: "Administratorul agenției creează cheia în contul ZonaTa, din Contul meu, în secțiunea cheilor de conectare, o introduce în Habitoo, la Setări → Portaluri, și activează singur portalul. Nu trebuie să aștepte aprobarea echipei Habitoo.",
    notes: [
      "Publicarea reală cere pachetul Enterprise cu acces pentru conectare, plătit de agenție la ZonaTa.",
      "ZonaTa verifică automat anunțul; rezultatul și motivul unei respingeri se văd în Habitoo.",
      "Se trimit maximum 10 poze; o proprietate oferită la vânzare și închiriere devine două anunțuri.",
    ],
    faq: [
      { q: "De unde iau cheia ZonaTa?", a: "Agenția creează cheia în contul ZonaTa, din Contul meu, în secțiunea cheilor de conectare. Administratorul agenției o introduce în Setări → Portaluri, poate testa conexiunea și activează singur portalul." },
      { q: "De ce anunțul apare În verificare sau Respins?", a: "ZonaTa verifică automat anunțul înainte de publicare. Habitoo afișează rezultatul primit: În verificare, Publicat sau Respins. Dacă anunțul este respins, vezi și motivul transmis de ZonaTa." },
      { q: "Pot republica un anunț retras?", a: "Da. Retragerea îl lasă inactiv în contul ZonaTa, fără să-l elimine definitiv. Îl poți republica; pentru publicarea reală agenția trebuie să aibă pachetul Enterprise cu acces pentru conectare." },
    ],
  },
  homedirect: {
    slug: "homedirect",
    name: "HomeDirect.ro",
    description: "Publici pe HomeDirect.ro din Habitoo CRM fără nicio cheie de introdus; conturile se creează la primul anunț, iar retragerea ofertei rămâne reversibilă.",
    intro: [
      "HomeDirect.ro se conectează cu Habitoo fără ca agenția să introducă o cheie. Administratorul agenției activează singur portalul din Setări → Portaluri, fără aprobarea echipei Habitoo, iar agenții pot folosi apoi integrarea pentru ofertele lor.",
      "La primul anunț, HomeDirect creează automat contul agenției și contul agentului și trimite un email de activare. Dacă agenția are deja un cont HomeDirect creat pe același email, legarea acestuia la Habitoo nu se poate face automat.",
      "Retragerea unui anunț este reversibilă. Când proprietatea este marcată Vândut sau Închiriat în Habitoo, anunțul primește marcajul corespunzător pe HomeDirect. Prețurile introduse în lei se trimit în euro, folosind cursul BNR al zilei.",
    ],
    activation: "Administratorul agenției activează singur HomeDirect.ro din Setări → Portaluri, fără aprobarea echipei Habitoo. Agenția nu introduce nicio cheie. HomeDirect creează conturile agenției și agentului la primul anunț și trimite emailurile de activare.",
    notes: [
      "Contul agenției și cel al agentului se creează la primul anunț, cu email de activare trimis de HomeDirect.",
      "Un cont HomeDirect existent pe același email al agenției nu se poate lega automat la Habitoo.",
      "Retragerea este reversibilă; prețurile în lei sunt trimise în euro la cursul BNR al zilei.",
    ],
    faq: [
      { q: "Trebuie să introduc o cheie HomeDirect?", a: "Nu. Agenția nu introduce nicio cheie. Administratorul activează singur portalul din Setări → Portaluri, iar HomeDirect creează conturile agenției și agentului la primul anunț." },
      { q: "Ce se întâmplă dacă agenția are deja cont HomeDirect?", a: "Dacă acel cont folosește același email al agenției, legarea lui la Habitoo nu se poate face automat. Crearea automată a contului la primul anunț nu înlocuiește această legare." },
      { q: "Cum sunt trimise prețurile în lei?", a: "Prețul în lei este convertit și trimis în euro, la cursul BNR al zilei. Când marchezi proprietatea Vândut sau Închiriat, anunțul HomeDirect este marcat corespunzător; retragerea obișnuită rămâne reversibilă." },
    ],
  },
  imopedia: {
    slug: "imopedia",
    name: "Imopedia.ro",
    description: "Publici, actualizezi și retragi anunțurile pe Imopedia.ro din Habitoo CRM, cu poze încărcate automat și opțiunea Gold prin bifa Promovat a ofertei.",
    intro: [
      "Integrarea Imopedia.ro îți permite să publici anunțurile din Habitoo, să trimiți actualizările și să retragi ofertele de pe portal. Lucrezi cu proprietatea din CRM, iar aceste acțiuni se fac din același loc, fără să rescrii anunțul separat.",
      "Pozele proprietății se încarcă automat pe Imopedia odată cu trimiterea anunțului. Când actualizezi oferta, folosești integrarea pentru a trimite modificările, iar când nu mai vrei anunțul pe portal îl poți retrage din Habitoo.",
      "Dacă bifezi Promovat pentru ofertă, Habitoo trimite anunțul ca Gold pe Imopedia. Datele de acces pentru conectare sunt emise de Imopedia, iar administratorul agenției le introduce în Habitoo și activează singur portalul.",
    ],
    activation: "Imopedia emite utilizatorul, parola și ID-ul agenției; le soliciți la support@imopedia.ro. Administratorul agenției le introduce în Habitoo, la Setări → Portaluri, și activează singur portalul, fără aprobarea echipei Habitoo.",
    notes: [
      "Utilizatorul, parola și ID-ul agenției sunt emise de Imopedia și introduse de administratorul agenției.",
      "Integrarea acoperă publicarea, actualizarea și retragerea; pozele se încarcă automat pe portal.",
      "Bifa Promovat trimite anunțul ca Gold pe Imopedia.",
    ],
    faq: [
      { q: "De unde primesc datele de acces Imopedia?", a: "Imopedia le emite pentru agenție: utilizator, parolă și ID agenție. Le soliciți la support@imopedia.ro, apoi administratorul agenției le introduce în Setări → Portaluri și activează singur portalul." },
      { q: "Pozele se încarcă separat pe Imopedia?", a: "Nu trebuie să le încarci separat pentru anunțul trimis prin integrare. Habitoo încarcă automat pozele proprietății pe Imopedia, împreună cu publicarea ofertei din CRM." },
      { q: "Cum trimit un anunț ca Gold?", a: "Bifezi Promovat pentru ofertă în Habitoo. La trimitere, anunțul este trimis ca Gold pe Imopedia. Publicarea, actualizarea și retragerea rămân disponibile din fișa proprietății." },
    ],
  },
  ofera: {
    slug: "ofera",
    name: "Ofera.ro",
    description: "Publici anunțurile pe Ofera.ro direct din Habitoo CRM: anunțul se activează după creare, retragerea îl dezactivează, iar bifa Promovat e disponibilă.",
    intro: [
      "Integrarea Ofera.ro îți permite să publici anunțurile agenției direct din Habitoo, să trimiți actualizările și să retragi ofertele de pe portal. Lucrezi cu proprietatea din CRM, iar aceste acțiuni se fac din fișa ei, fără să rescrii anunțul separat pe Ofera.",
      "După ce anunțul este creat pe Ofera.ro, Habitoo îl activează, astfel încât să poată apărea pe portal. Când retragi oferta, anunțul este dezactivat pe Ofera, nu șters. Dacă proprietatea este oferită și la vânzare, și la închiriere, se trimite câte un anunț pentru fiecare tranzacție.",
      "Pentru ofertele pe care vrei să le scoți în evidență poți folosi bifa Promovat, care se transmite odată cu anunțul. Activarea integrării o face echipa Habitoo, pe baza ID-ului de furnizor pe care agenția îl primește de la Ofera.",
    ],
    activation: "Activarea o face echipa Habitoo, cu ID-ul de furnizor pe care agenția îl primește de la Ofera.ro. Agenția nu introduce chei sau parole.",
    notes: [
      "Activarea cere ID-ul de furnizor primit de la Ofera; îl introduce echipa Habitoo.",
      "Anunțul se activează după creare, iar retragerea îl dezactivează pe Ofera.",
      "Bifa Promovat este disponibilă pentru oferte.",
    ],
    faq: [
      { q: "Cum activez Ofera.ro?", a: "Soliciți ID-ul de furnizor de la Ofera.ro și îl transmiți echipei Habitoo. Echipa îl introduce și activează integrarea pentru agenția ta; nu ai chei sau parole de completat." },
      { q: "Ce se întâmplă când retrag un anunț?", a: "Anunțul este dezactivat pe Ofera.ro, nu șters. Publicarea, actualizarea și retragerea se fac din fișa proprietății în Habitoo." },
      { q: "Pot promova un anunț pe Ofera.ro?", a: "Da. Bifa Promovat este disponibilă pentru oferte și se transmite odată cu anunțul." },
    ],
  },
  zup: {
    slug: "zup",
    name: "ZUP.ro",
    description: "Publici, actualizezi și retragi anunțurile pe ZUP.ro din Habitoo CRM: conectezi contul agenției, iar retragerea dezactivează anunțul fără să-l șteargă.",
    intro: [
      "Integrarea ZUP.ro îți permite să publici anunțurile agenției direct din Habitoo, să trimiți modificările și să retragi ofertele de pe portal. Lucrezi cu proprietatea din CRM, iar aceste acțiuni se fac din fișa ei, fără să rescrii anunțul separat pe ZUP.",
      "Contul agenției de pe ZUP.ro se conectează o singură dată, din Setări → Portaluri, fără chei sau parole de introdus în Habitoo. La trimitere, anunțul este încadrat în categoria potrivită din lista ZUP, primește locația aleasă din lista portalului și cel puțin o fotografie, iar datele de contact ale agentului responsabil pleacă odată cu el.",
      "Retragerea dezactivează anunțul pe ZUP, nu îl șterge, deci îl poți republica. Dacă proprietatea este oferită și la vânzare, și la închiriere, se trimite câte un anunț pentru fiecare tranzacție. Habitoo nu cumpără promovări și nu face nicio plată către ZUP.",
    ],
    activation: "Administratorul agenției intră în Setări → Portaluri și își conectează singur contul agenției de pe ZUP.ro. Nu este nevoie de aprobare și nu ai chei de introdus.",
    notes: [
      "Anunțul se publică în contul agenției de pe ZUP.ro, după conectarea lui din Habitoo.",
      "Retragerea dezactivează anunțul; îl poți republica din Habitoo.",
      "O proprietate scoasă și la vânzare, și la închiriere devine două anunțuri separate.",
      "Habitoo nu cumpără promovări și nu face plăți către ZUP.",
    ],
    faq: [
      { q: "Cum conectez ZUP.ro?", a: "Administratorul agenției intră în Setări → Portaluri și își conectează contul agenției de pe ZUP.ro. Nu ai chei sau parole de completat în Habitoo." },
      { q: "Ce se întâmplă când retrag un anunț?", a: "Anunțul este dezactivat pe ZUP.ro, nu șters. Îl poți republica din Habitoo; publicarea, actualizarea și retragerea se fac din fișa proprietății." },
      { q: "Pot promova un anunț pe ZUP.ro?", a: "Habitoo nu cumpără promovări și nu face plăți către ZUP. Dacă dorești promovare, o gestionezi din contul agenției pe portal." },
    ],
  },
  storia: {
    slug: "storia",
    name: "Storia.ro + OLX.ro",
    description: "Publici anunțurile pe Storia.ro și OLX.ro din Habitoo CRM: conectezi contul agenției, alegi prelungirea automată și retragi oferta dintr-un clic.",
    intro: [
      "Storia.ro și OLX.ro sunt printre cele mai vizitate locuri unde românii caută locuințe. Prin integrarea cu Habitoo, anunțul pe care îl introduci o singură dată în CRM ajunge pe Storia, iar de acolo apare și pe OLX.ro, fără o a doua publicare.",
      "Lucrezi în fișa proprietății din Habitoo: bifezi portalul și apeși Publică. Anunțul trece prin verificarea Storia, iar starea reală — în validare, publicat sau respins de moderare — se vede în Habitoo. Se publică doar categoriile rezidențiale și comerciale acceptate de Storia, iar mesajele primite de la clienți pe portal intră în CRM ca lead-uri, la agentul care se ocupă de proprietate.",
      "Pentru fiecare anunț alegi dacă se prelungește automat la expirare, cu bifa „Prelungire automată”; dacă nu alegi, se folosește setarea agenției. Habitoo doar transmite opțiunea către Storia. Când marchezi proprietatea Vândut, Închiriat sau Arhivat, anunțul se retrage automat.",
    ],
    activation: "Administratorul agenției intră în Setări → Portaluri, apasă „Conectează contul Storia” și se autentifică în contul agenției de pe Storia.ro. După aprobare, conexiunea rămâne activă și se reînnoiește singură.",
    notes: [
      "Anunțul trece prin verificarea Storia înainte să apară public; statusul îl vezi în Habitoo.",
      "Bifa „Prelungire automată” se alege pe fiecare anunț; implicit se folosește setarea agenției.",
      "Pentru anunțurile din contul de agenție, promovările plătite se fac din contul tău de pe portal, nu din Habitoo.",
      "Pentru unitățile din ansambluri publicate prin contul de dezvoltator Storia, administratorul agenției poate porni promovările din Habitoo; ele se plătesc din contul Storia al agenției.",
    ],
    faq: [
      { q: "Anunțul apare și pe OLX.ro?", a: "Da. Ce publici pe Storia prin Habitoo apare automat și pe OLX.ro, fără o a doua publicare." },
      { q: "Cum funcționează prelungirea automată?", a: "Pentru fiecare anunț bifezi dacă Storia îl prelungește automat la expirare; dacă nu alegi, se folosește setarea agenției. Habitoo doar transmite opțiunea către Storia." },
      { q: "Ce se întâmplă când vând proprietatea?", a: "Când marchezi proprietatea Vândut, Închiriat sau Arhivat, anunțul este retras automat de pe portal." },
    ],
  },
  olx_direct: {
    slug: "olx",
    name: "OLX.ro",
    description: "Publici anunțurile pe OLX.ro din pachetul agenției, direct din Habitoo CRM: conectezi contul OLX, actualizezi anunțul și îl retragi dintr-un clic.",
    intro: [
      "Integrarea OLX.ro este pentru agențiile care publică din propriul pachet OLX, cu contul OLX al agenției. Habitoo trimite anunțul în contul tău, iar costul îl acoperă pachetul pe care îl ai deja; Habitoo nu cumpără pachete și nici promovări.",
      "Anunțul îl scrii o singură dată în fișa proprietății. Când modifici prețul, descrierea sau pozele, apeși Publică și OLX primește varianta nouă. Anunțul apare ca publicat în Habitoo abia după ce OLX confirmă că este activ.",
      "Înainte de fiecare publicare, Habitoo verifică dacă anunțul există deja în contul tău și îl refolosește, ca să nu apară dubluri. Dacă folosești deja integrarea Storia.ro + OLX.ro, nu ai nevoie și de aceasta; o poți folosi însă alături de ea, dacă ai un pachet OLX separat.",
    ],
    activation: "Administratorul agenției intră în Setări → Portaluri, apasă butonul de conectare la OLX.ro și se autentifică în contul OLX al agenției. Conexiunea se reînnoiește singură.",
    notes: [
      "Habitoo nu cumpără pachete și nici promovări OLX; asta rămâne decizia agenției, din contul OLX.",
      "Dacă pachetul nu mai are anunțuri disponibile, vezi mesajul „Necesită pachet OLX” și anunțul așteaptă.",
      "Republicarea folosește același anunț OLX, nu creează unul nou.",
    ],
    faq: [
      { q: "Pot crea dubluri pe OLX?", a: "Nu. Înainte de fiecare publicare, Habitoo verifică dacă anunțul există deja în contul tău și îl refolosește." },
      { q: "Ce înseamnă „Necesită pachet OLX”?", a: "Anunțul a ajuns la OLX, dar pentru afișare ai nevoie de un pachet cu locuri libere în contul agenției." },
      { q: "Cum retrag un anunț?", a: "Debifezi OLX.ro în fișa proprietății sau marchezi proprietatea Vândut, Închiriat ori Arhivat." },
    ],
  },
  imobiliare_ro: {
    slug: "imobiliare-ro",
    name: "Imobiliare.ro",
    description: "Publici anunțurile pe Imobiliare.ro direct din Habitoo CRM: agenții se sincronizează automat, modificările ajung pe portal și retragi dintr-un clic.",
    intro: [
      "Imobiliare.ro este unul dintre cele mai cunoscute portaluri imobiliare din România. Prin Habitoo îți publici anunțurile acolo direct din fișa proprietății, fără să le introduci a doua oară în contul de pe portal.",
      "Conectezi contul agenției o singură dată. De atunci, apeși Publică în Habitoo, iar anunțul ajunge online pe Imobiliare.ro, cu poze, cu watermark-ul agenției dacă l-ai activat. Agenții echipei se sincronizează automat la prima publicare.",
      "Când modifici proprietatea, trimiți varianta nouă tot cu Publică, iar dacă renunți la anunț îl retragi dintr-un clic.",
    ],
    activation: "Administratorul agenției intră în Setări → Portaluri, conectează contul agenției de pe Imobiliare.ro cu utilizatorul și parola lui și activează singur portalul, fără aprobarea echipei Habitoo. Parola se folosește doar o dată, la conectare.",
    notes: [
      "Locația anunțului trebuie aleasă până la nivel de zonă, din lista portalului.",
      "Retragerea trece anunțul în ciornă pe portal, deci îl poți republica oricând.",
      "Din Habitoo, pe cardul Imobiliare.ro al proprietății, bifezi promovările pe care abonamentul agenției de pe portal le are disponibile: Promovat, Top Listing, Top Listing S, Bonus, Pole Position, promovarea pe imoradar24 și punctele Energy. Pe un anunț deja publicat, bifele se aplică imediat; punctele Energy și promovările alese înainte de publicare pleacă odată cu Publică.",
      "Habitoo nu cumpără nimic: abonamentul și locurile de promovare se cumpără din contul de pe portal, unde rămân și open house-ul și celelalte servicii ale portalului.",
    ],
    faq: [
      { q: "Trebuie să-mi dau parola de fiecare dată?", a: "Nu. Parola se folosește o singură dată, la conectare; conexiunea se reînnoiește apoi singură." },
      { q: "Agenții mei apar pe Imobiliare.ro?", a: "Da. Agentul responsabil este sincronizat automat cu contul agenției la prima publicare." },
      { q: "Ce se întâmplă la vânzare?", a: "Când marchezi proprietatea Vândut, Închiriat sau Arhivat, anunțul este retras automat." },
    ],
  },
  romimo: {
    slug: "publi24-romimo",
    activation: "Administratorul agenției introduce în Habitoo, la Setări → Portaluri, cheia de acces primită de la Romimo și emailul contului agenției, apoi activează singur portalul. Nu trebuie să aștepte aprobarea echipei Habitoo.",
    name: "Publi24.ro + Romimo.ro",
    description: "Publici anunțurile pe Romimo.ro și Publi24.ro direct din Habitoo CRM, dintr-o singură conexiune: actualizezi anunțul și îl retragi dintr-un clic.",
    intro: [
      "Romimo.ro și Publi24.ro aduc anunțurile tale în fața multor cumpărători și chiriași. Printr-o singură conexiune, anunțul publicat din Habitoo apare pe ambele site-uri.",
      "Lucrezi doar în fișa proprietății din Habitoo: bifezi portalul, apeși Publică, iar anunțul pleacă spre Romimo. Modificările de preț, text sau poze le trimiți la fel, cu Publică.",
      "Dacă renunți la anunț, îl retragi dintr-un clic, de pe ambele site-uri deodată.",
    ],
    notes: [
      "Contul Romimo al agenției trebuie să aibă un pachet activ.",
      "Ai nevoie de cheia de acces primită de la Romimo și de emailul contului agenției.",
      "O singură publicare acoperă ambele site-uri; nu le configurezi separat.",
    ],
    faq: [
      { q: "Trebuie să public separat pe Publi24?", a: "Nu. Anunțul publicat pe Romimo prin Habitoo apare automat și pe Publi24.ro." },
      { q: "De unde iau cheia de acces?", a: "O primești de la Romimo pentru contul agenției. O introduci o dată, apoi se păstrează în siguranță." },
      { q: "Ce se întâmplă la vânzare?", a: "Când marchezi proprietatea Vândut, Închiriat sau Arhivat, anunțul este retras automat." },
    ],
  },
  imospot: {
    slug: "imospot",
    name: "Imospot.ro",
    description: "Publici anunțurile pe Imospot.ro direct din Habitoo CRM: soliciți cheia din Setări, actualizezi anunțurile și le retragi dintr-un clic, fără dubluri.",
    intro: [
      "Imospot.ro este un portal imobiliar cu care Habitoo lucrează direct. Anunțul introdus în CRM ajunge pe Imospot când apeși Publică, fără să-l rescrii în alt cont.",
      "Habitoo verifică anunțul înainte să-l trimită, ca să nu fie respins: titlul, descrierea, prețul, telefonul de contact, locația și cel puțin o poză. Dacă lipsește ceva, vezi exact ce trebuie completat.",
      "Modificările le trimiți tot cu Publică, iar retragerea se face dintr-un clic.",
    ],
    notes: [
      "Titlul are cel puțin 8 caractere, descrierea cel puțin 60, iar telefonul de contact este obligatoriu.",
      "Retragerea arhivează anunțul pe Imospot; la o nouă publicare revine online.",
      "O proprietate scoasă și la vânzare, și la închiriere devine două anunțuri separate.",
    ],
    faq: [
      { q: "Cât durează până primesc cheia?", a: "De obicei în aceeași zi lucrătoare. Imospot o trimite pe emailul administratorului agenției." },
      { q: "Pot crea dubluri?", a: "Nu. O nouă trimitere a aceleiași proprietăți actualizează anunțul existent." },
      { q: "Ce date ale firmei îmi trebuie?", a: "Datele agenției din Setări → Agenție trebuie completate înainte de a solicita cheia." },
    ],
  },
  vdi: {
    slug: "vdi",
    name: "VDI.ro",
    description: "Publici anunțurile pe VDI.ro direct din Habitoo CRM: agentul responsabil se trimite automat, iar mesajele clienților ajung ca lead-uri în CRM.",
    intro: [
      "VDI.ro este un portal imobiliar românesc cu care Habitoo lucrează direct. Anunțul pe care îl ai deja în CRM ajunge pe VDI.ro când apeși Publică.",
      "Înaintea anunțului, Habitoo trimite automat și agentul responsabil, ca pe portal să apară persoana potrivită pentru contact. Modificările le trimiți tot cu Publică, iar retragerea se face dintr-un clic.",
      "Mesajele lăsate de clienți pe VDI.ro intră în Habitoo ca lead-uri, la agentul proprietății.",
    ],
    notes: [
      "Agentul responsabil trebuie să aibă un email în profil.",
      "Dotările nu se trimit deocamdată către VDI.ro.",
      "O ofertă scoasă și la vânzare, și la închiriere se publică pe VDI.ro ca vânzare.",
    ],
    faq: [
      { q: "Cine îmi dă cheia VDI.ro?", a: "VDI.ro o emite după cererea trimisă din Habitoo; echipa Habitoo o introduce și conexiunea devine activă." },
      { q: "Unde văd mesajele clienților?", a: "În Habitoo, ca lead-uri la agentul proprietății. Dacă anunțul nu e recunoscut, echipa Habitoo îl atribuie manual." },
      { q: "Ce se întâmplă la vânzare?", a: "Când marchezi proprietatea Vândut, Închiriat sau Arhivat, anunțul este retras automat." },
    ],
  },
  lacheie: {
    slug: "la-cheie",
    name: "La Cheie",
    description: "Publici anunțurile pe La Cheie direct din Habitoo CRM: activezi portalul singur din Setări, actualizezi anunțurile și le retragi dintr-un clic.",
    intro: [
      "La Cheie este un portal imobiliar pe care îl poți activa singur, fără cereri și fără chei de introdus. Habitoo se ocupă de conexiune, folosind datele reale ale agenției tale.",
      "După activare, anunțurile se publică din fișa proprietății cu Publică. Când schimbi ceva, trimiți varianta completă din nou, iar portalul o înlocuiește pe cea veche. Retragerea se face dintr-un clic.",
      "Dacă o trimitere nu reușește din cauza unei probleme temporare, Habitoo o reia singur.",
    ],
    notes: [
      "Se trimit cel mult 30 de poze pentru un anunț.",
      "Mesajele clienților nu se preiau din La Cheie în Habitoo.",
      "Dacă portalul suspendă contul agenției, situația se rezolvă cu La Cheie, nu din CRM.",
    ],
    faq: [
      { q: "Am nevoie de o cheie de la La Cheie?", a: "Nu. Activezi portalul din Setări → Portaluri, iar Habitoo înregistrează agenția." },
      { q: "Ce date ale agenției se trimit?", a: "Numele, emailul, telefonul și adresa agenției, așa cum le ai în Habitoo." },
      { q: "Ce se întâmplă la vânzare?", a: "Când marchezi proprietatea Vândut, Închiriat sau Arhivat, anunțul este retras automat." },
    ],
  },
  primulanunt: {
    slug: "primulanunt",
    activation: "Administratorul agenției generează cheia în contul PrimulAnunț.ro, în secțiunea „Integrare CRM”, o introduce în Habitoo, la Setări → Portaluri, și activează singur portalul. Nu trebuie să aștepte aprobarea echipei Habitoo.",
    name: "PrimulAnunț.ro",
    description: "Publici anunțurile pe PrimulAnunț.ro direct din Habitoo CRM: pozele se încarcă automat, actualizezi anunțul și îl retragi dintr-un clic, fără dubluri.",
    intro: [
      "PrimulAnunț.ro este un portal imobiliar cu care Habitoo lucrează direct. Anunțul pe care îl ai în CRM ajunge pe portal când apeși Publică, împreună cu pozele, încărcate automat.",
      "Prima poză devine coperta anunțului. Modificările le trimiți tot cu Publică și se actualizează același anunț, fără dubluri. Retragerea îl arhivează pe portal, nu îl șterge definitiv.",
      "După publicare, Habitoo păstrează linkul public al anunțului de pe PrimulAnunț.ro.",
    ],
    notes: [
      "Se trimit cel mult 20 de poze, de maximum 10 MB fiecare.",
      "Conturile de agenție neverificate trec prin moderare înainte ca anunțul să apară public.",
      "Promovarea plătită se face din contul de pe portal, nu din Habitoo.",
    ],
    faq: [
      { q: "De unde iau cheia?", a: "Din contul tău PrimulAnunț.ro, secțiunea „Integrare CRM”. O poți revoca oricând de acolo." },
      { q: "De ce nu apare anunțul imediat?", a: "Dacă contul agenției nu este încă verificat, portalul verifică anunțul înainte de afișare." },
      { q: "Ce se întâmplă la vânzare?", a: "Când marchezi proprietatea Vândut, Închiriat sau Arhivat, anunțul este retras automat." },
    ],
  },
  homepitch: {
    slug: "homepitch",
    name: "HomePitch.ro",
    description: "Trimiți anunțurile pe HomePitch.ro din Habitoo CRM: alegi ofertele, portalul le preia automat, iar cheia Habitoo acoperă toți agenții agenției.",
    intro: [
      "HomePitch.ro preia anunțurile direct din Habitoo. Tu alegi ce oferte apar pe HomePitch, iar portalul le citește singur, periodic, fără să le introduci a doua oară.",
      "Habitoo îți dă o cheie pe care o introduci o singură dată în contul HomePitch, în secțiunea de setări CRM. Cheia acoperă toți agenții agenției.",
      "Dacă vrei ca oferta să apară mai repede, poți activa importul instant: la bifarea ofertei, HomePitch este anunțat imediat.",
    ],
    activation: "Administratorul agenției activează singur HomePitch.ro din Setări → Portaluri, fără aprobarea echipei Habitoo. Tot acolo generează cheia, pe care o copiază și o introduce în contul HomePitch, la setările CRM.",
    notes: [
      "Oferta are nevoie de locație pe hartă, agent cu email, titlu, descriere și preț în euro.",
      "Ofertele cu preț în altă monedă decât euro nu se trimit.",
      "O proprietate scoasă și la vânzare, și la închiriere apare o singură dată, ca vânzare.",
    ],
    faq: [
      { q: "Trebuie câte o cheie pentru fiecare agent?", a: "Nu. O singură cheie acoperă toți agenții agenției." },
      { q: "Cum scot o ofertă de pe HomePitch?", a: "O debifezi în Habitoo sau marchezi proprietatea Vândut, Închiriat ori Arhivat; dispare la următoarea preluare." },
      { q: "Importul instant e obligatoriu?", a: "Nu. Fără el, HomePitch preia ofertele la citirea periodică." },
    ],
  },
  imove: {
    slug: "imove",
    activation: "Administratorul agenției ia cheia din contul agenției de pe iMove.ro, o introduce în Habitoo, la Setări → Portaluri, și activează singur portalul. Nu trebuie să aștepte aprobarea echipei Habitoo.",
    name: "iMove.ro",
    description: "Trimiți anunțurile pe iMove.ro din Habitoo CRM: alegi ofertele, iMove le preia automat, iar cele debifate dispar de pe portal la următoarea preluare.",
    intro: [
      "iMove.ro preia anunțurile agenției direct din Habitoo. Tu alegi ce oferte apar pe iMove, iar portalul le importă singur, la fiecare preluare periodică.",
      "Nu mai copiezi texte și poze. Când modifici o ofertă în Habitoo, varianta nouă ajunge pe iMove la următoarea preluare.",
      "Când nu mai vrei oferta pe portal, o debifezi, iar iMove o arhivează.",
    ],
    notes: [
      "Ofertele apar și se schimbă pe iMove la următoarea preluare, nu instantaneu.",
      "Cheia de acces o emite iMove pentru contul agenției, nu Habitoo.",
      "Publicarea se face doar prin preluarea ofertelor alese; nu există o trimitere separată.",
    ],
    faq: [
      { q: "De unde iau cheia?", a: "Din contul agenției pe iMove.ro. O introduci o dată în Habitoo și se păstrează în siguranță." },
      { q: "Cât de repede apare o ofertă?", a: "La următoarea preluare făcută de iMove." },
      { q: "Ce se întâmplă la vânzare?", a: "Oferta vândută, închiriată sau arhivată nu mai este trimisă, iar iMove o scoate la următoarea preluare." },
    ],
  },
  properstar: {
    slug: "properstar",
    name: "Properstar",
    description: "Arăți anunțurile agenției pe Properstar din Habitoo CRM: activezi singur portalul, alegi ofertele, iar mesajele clienților ajung ca lead-uri în CRM.",
    intro: [
      "Properstar este un portal imobiliar internațional, util când vrei ca proprietățile tale să fie văzute și de cumpărători din afara țării. Prin Habitoo, ofertele alese ajung pe Properstar fără să le introduci din nou.",
      "Activezi portalul singur. Apoi bifezi Properstar la ofertele pe care vrei să le arăți, iar portalul le preia periodic. Când debifezi o ofertă, Properstar este anunțat și oferta dispare.",
      "Mesajele trimise de clienți pe Properstar ajung în Habitoo ca lead-uri, la agentul potrivit.",
    ],
    notes: [
      "Fiecare ofertă bifată ocupă un loc de publicare din abonament.",
      "Ofertele apar și se schimbă la următoarea preluare făcută de Properstar.",
      "Nu ai nicio cheie de introdus; agenția intră automat după activare.",
    ],
    faq: [
      { q: "Am nevoie de un cont Properstar?", a: "Nu pentru conexiune. Activezi portalul din Habitoo, iar agenția intră automat." },
      { q: "Unde văd mesajele clienților?", a: "În Habitoo, ca lead-uri la agentul ofertei sau la agentul căruia i-a scris clientul." },
      { q: "Ce se întâmplă la vânzare?", a: "Oferta vândută, închiriată sau arhivată iese de pe Properstar la următoarea preluare." },
    ],
  },
  clickimob: {
    slug: "clickimob",
    name: "ClickImob",
    description: "Ofertele agenției ajung pe ClickImob din Habitoo CRM: activezi singur portalul, iar modificările apar pe portal în cel mult 15 minute, fără chei de introdus.",
    intro: [
      "ClickImob preia ofertele agenției direct din Habitoo. Agențiile noi îl au activ de la început, iar celelalte îl pot activa singure, dintr-un clic.",
      "Bifezi ClickImob la ofertele pe care vrei să le arăți. Modificările de preț, text sau poze ajung pe portal în cel mult 15 minute, fără să faci nimic în plus.",
      "Când debifezi o ofertă sau o marchezi vândută, iese de pe ClickImob la următoarea preluare. Astfel, ce vede clientul pe portal rămâne mereu la fel cu ce ai în CRM, fără verificări manuale.",
    ],
    notes: [
      "Nu există chei sau parole de introdus; conexiunea se face prin Habitoo.",
      "Schimbările apar pe ClickImob în cel mult 15 minute, nu instantaneu.",
      "Fiecare ofertă bifată ocupă un loc de publicare din abonament.",
    ],
    faq: [
      { q: "Trebuie să cer activarea?", a: "Nu. Agențiile noi îl au activ, iar celelalte îl activează singure din Setări → Portaluri." },
      { q: "Cât durează până apare o modificare?", a: "Cel mult 15 minute." },
      { q: "Am nevoie de un cont ClickImob?", a: "Nu pentru conexiune; ofertele ajung pe portal prin Habitoo." },
    ],
  },
  facebook_catalog: {
    slug: "catalog-facebook",
    name: "Catalog Facebook",
    description: "Pui anunțurile agenției în catalogul din Meta Commerce Manager, direct din Habitoo CRM, ca să le folosești în reclamele tale pe Facebook și Instagram.",
    intro: [
      "Catalogul Facebook te ajută să-ți folosești anunțurile în reclamele de pe Facebook și Instagram. Habitoo pregătește lista anunțurilor alese de tine, iar Meta Commerce Manager o citește periodic.",
      "Tu alegi ce anunțuri intră în catalog. Prețul, pozele și descrierea vin din fișa proprietății, așa că nu le mai introduci separat la Meta.",
      "Reclamele le creezi și le plătești tu, din contul tău Meta; Habitoo nu publică postări și nu pornește campanii.",
    ],
    activation: "Administratorul agenției deschide Setări → Portaluri, cardul Catalog Facebook, și copiază linkul catalogului. Linkul se adaugă o singură dată în Meta Commerce Manager, ca sursă de date a catalogului.",
    notes: [
      "Un anunț dezactivat sau vândut iese din catalog la următoarea citire făcută de Meta.",
      "Agenții pot alege singuri anunțurile lor doar dacă administratorul permite asta.",
      "Habitoo nu creează reclame și nu publică pe pagina agenției.",
    ],
    faq: [
      { q: "Habitoo face reclamele în locul meu?", a: "Nu. Habitoo ține catalogul la zi; reclamele le creezi tu în contul Meta." },
      { q: "Cât de des se actualizează catalogul?", a: "La fiecare citire programată în Meta Commerce Manager." },
      { q: "Cine alege anunțurile?", a: "Administratorul agenției; agenții doar pentru anunțurile lor, dacă setarea agenției permite." },
    ],
  },
};

export type IntegrationPage = Content & {
  portalId: string;
  definition: PortalDefinition;
  canDo: string[];
  dailyWork: string[];
  whyHabitoo: string;
  activationText: string;
  /** IM1: pașii scriși în setările portalului, în ordine; lipsă = propozițiile din `activationText`. */
  activationSteps?: string[];
  related: { slug: string; name: string }[];
  title: string;
};

function canDo(def: PortalDefinition, name: string): string[] {
  const c = new Set(def.capabilities);
  const out: string[] = [];
  const direct = c.has("publish_listing") && !c.has("feed_pull");
  if (def.id === "facebook_catalog") {
    out.push("Alegi din Habitoo ce anunțuri intră în catalogul tău Meta.");
    out.push("Prețul, pozele și descrierea se iau din fișa proprietății.");
  } else if (direct) {
    out.push(`Publici anunțul pe ${name} direct din fișa proprietății, fără să-l introduci din nou.`);
  } else {
    out.push(`Alegi din Habitoo ce oferte apar pe ${name}; portalul le preia singur.`);
  }
  if (c.has("update_listing") || c.has("feed_pull")) {
    out.push(direct ? "Trimiți modificările de preț, text sau poze cu un singur clic pe Publică." : "Modificările din Habitoo ajung pe portal automat, la următoarea preluare.");
  }
  if (c.has("withdraw_listing")) out.push(def.id === "homedirect" ? "Retragi anunțul reversibil; la Vândut sau Închiriat, HomeDirect îl marchează corespunzător." : "Retragi anunțul dintr-un clic; la Vândut, Închiriat sau Arhivat se retrage automat.");
  else if (c.has("feed_pull")) out.push("Dacă debifezi oferta, aceasta iese de pe portal la următoarea preluare.");
  if (c.has("manage_media")) out.push("Pozele se încarcă automat odată cu anunțul.");
  if (c.has("fetch_agents") || def.id === "vdi") out.push("Agentul responsabil se sincronizează automat cu portalul.");
  if (LEAD_PORTALS.has(def.id)) out.push("Primești mesajele clienților ca lead-uri în CRM, la agentul potrivit.");
  return out;
}

function dailyWork(def: PortalDefinition, name: string): string[] {
  const c = new Set(def.capabilities);
  const start = "Introduci proprietatea o singură dată în Habitoo: datele, pozele, descrierea și agentul responsabil.";
  if (def.id === "facebook_catalog") {
    return [start, "Alegi apoi anunțurile care intră în catalog. Meta citește lista la intervalele stabilite în Commerce Manager și preia singură anunțurile noi, modificările și pe cele scoase. Tu te ocupi doar de reclame, în contul tău Meta, unde poți folosi anunțurile din catalog ca să ajungi la oameni care caută o locuință."];
  }
  if (c.has("publish_listing") && !c.has("feed_pull")) {
    return [
      start,
      `În fila Publicare a proprietății bifezi ${name}, alături de celelalte portaluri pe care vrei să apară anunțul, și apeși Publică. Trimiterea continuă și dacă închizi pagina. Rezultatul îl vezi pe cardul portalului, iar dacă ceva nu merge primești o notificare cu motivul exact. Când schimbi prețul sau pozele, apeși din nou Publică.`,
      ...(c.has("withdraw_listing") ? [def.id === "homedirect" ? "Când proprietatea se vinde sau se închiriază, schimbi statusul în Habitoo, iar HomeDirect marchează anunțul Vândut sau Închiriat." : "Când proprietatea se vinde sau se închiriază, schimbi doar statusul în Habitoo, iar anunțul se retrage singur."] : []),
    ];
  }
  return [
    start,
    `În fila Publicare a proprietății bifezi ${name}. Portalul citește periodic lista ofertelor alese de tine în Habitoo și preia singur ofertele noi, modificările și pe cele scoase. După o modificare nu trebuie să apeși nimic în plus: varianta nouă apare la următoarea preluare. Pe cardul portalului vezi dacă oferta este inclusă.`,
  ];
}

function whyHabitoo(name: string): string {
  return `Când lucrezi cu mai multe portaluri, cel mai mult timp se pierde cu aceleași date scrise de mai multe ori și cu anunțurile uitate online după vânzare. Cu ${name} legat de Habitoo, proprietatea, clientul și anunțul stau în același loc, iar echipa vede pe fiecare proprietate unde este publicată și ce s-a întâmplat cu ea.`;
}

const SHARED_FAQ = [
  { q: "Pot publica același anunț pe mai multe portaluri?", a: "Da. În fila Publicare bifezi toate portalurile active ale agenției și le trimiți deodată, din același loc." },
  { q: "Cine poate activa integrarea?", a: "Doar administratorul agenției, din Setări → Portaluri. Agenții folosesc apoi portalurile active pentru anunțurile lor." },
];

function activationText(def: PortalDefinition, custom?: string): string {
  if (custom) return custom;
  if (isKeyRequestPortal(def.id)) {
    return `Administratorul agenției solicită activarea din Setări → Portaluri. Habitoo trimite cererea, iar cheia o emite ${def.display_name} și ajunge pe emailul administratorului; echipa Habitoo finalizează apoi conexiunea.`;
  }
  if (def.activation === "self_service") return "Administratorul agenției activează portalul singur, dintr-un clic, din Setări → Portaluri. Nu trebuie să aștepți aprobare.";
  if (def.activation === "oauth") return `Administratorul agenției intră în Setări → Portaluri și își conectează contul de pe ${def.display_name}.`;
  // IN2: portalul cu date de acces proprii se activează de administrator, după ce le introduce; nimeni nu aprobă.
  return `Administratorul agenției introduce în Habitoo, la Setări → Portaluri, datele de acces primite de la ${def.display_name} și activează singur portalul. Nu trebuie să aștepte aprobarea echipei Habitoo.`;
}

const DEFINITIONS = [...PORTALS, ...PROMOTION_CATALOGS].filter((d) => d.status === "available" && CONTENT[d.id]);

const BASE = DEFINITIONS.map((d) => ({ d, c: CONTENT[d.id] }));

export const INTEGRATION_PAGES: IntegrationPage[] = BASE.map(({ d, c }, i) => ({
  ...c,
  portalId: d.id,
  definition: d,
  faq: [...c.faq.slice(0, 3), SHARED_FAQ[0]],
  canDo: canDo(d, c.name),
  dailyWork: dailyWork(d, c.name),
  activationText: `${activationText(d, c.activation)} ${SHARED_FAQ[1].a.replace("Doar administratorul agenției, din Setări → Portaluri. ", "")}`,
  whyHabitoo: whyHabitoo(c.name),
  related: [1, 2, 3].map((k) => BASE[(i + k) % BASE.length].c).map((r) => ({ slug: r.slug, name: r.name })),
  title: `Integrare ${c.name} cu CRM imobiliar | Habitoo`,
}));

/**
 * Pagini publice pentru portaluri adăugate din SuperAdmin (dynamic_feed_portals).
 * Apar doar când portalul e activ și are show_public; nu intră în numărătoarea statică.
 */
const DYNAMIC_CONTENT: Record<string, Content & { canDo: string[]; dailyWork: string[]; activationText: string }> = {
  mvaimobiliare: {
    slug: "mvaimobiliare",
    name: "mvaimobiliare.ro",
    description: "Publici gratuit anunțurile agenției pe mvaimobiliare.ro direct din Habitoo CRM: bifezi portalul în fișa anunțului, iar mesajele clienților ajung la agent.",
    intro: [
      "mvaimobiliare.ro este un site imobiliar din București, cu experiență pe ansambluri rezidențiale noi din zona de vest (Militari, Chiajna) și ofertă din tot Bucureștiul. Agențiile din Habitoo își pot publica anunțurile pe el direct din CRM.",
      "Publicarea pe mvaimobiliare.ro este gratuită pentru agențiile Habitoo.",
    ],
    canDo: [
      "Publici anunțurile pe mvaimobiliare.ro din fișa anunțului, ca pe orice portal, gratuit.",
      "Anunțul apare cu „Oferit de <agenția ta>”, cu logo-ul agenției și cu agentul responsabil.",
      "Mesajele și cererile de vizionare ajung direct în Habitoo, la agentul anunțului.",
      "Vezi vizualizările anunțurilor.",
    ],
    dailyWork: [
      "Bifezi sau debifezi mvaimobiliare.ro în lista de portaluri a anunțului.",
      "Modificările ajung pe site în cel mult 15 minute.",
      "Un anunț retras sau dezactivat dispare de pe site.",
    ],
    activationText: "Administratorul agenției solicită activarea din Setări → Portaluri; mvaimobiliare.ro emite cheia API, iar echipa Habitoo o introduce în contul agenției.",
    notes: [
      "Publicarea este gratuită.",
      "Strada apare doar dacă anunțul are bifată „locație precisă”.",
      "Pe site se folosesc pozele și datele din Habitoo.",
      "Un anunț care e și de vânzare, și de închiriere apare cu varianta de vânzare.",
    ],
    faq: [
      { q: "Cine poate activa mvaimobiliare.ro?", a: "Administratorul agenției solicită activarea din Setări → Portaluri. După aprobare, portalul apare în lista de portaluri a fiecărui anunț, iar agenții îl pot bifa." },
      { q: "Costă ceva publicarea pe mvaimobiliare.ro?", a: "Nu, publicarea este gratuită pentru agențiile Habitoo." },
      { q: "Cum ajung anunțurile pe mvaimobiliare.ro?", a: "Bifezi mvaimobiliare.ro în lista de portaluri a anunțului. Site-ul preia anunțul cu pozele și datele din Habitoo, iar modificările ajung pe site în cel mult 15 minute." },
      { q: "Cum scot un anunț de pe mvaimobiliare.ro?", a: "Debifezi mvaimobiliare.ro în lista de portaluri a anunțului. Un anunț retras sau dezactivat dispare de pe site." },
      { q: "Cine primește mesajele clienților?", a: "Mesajele și cererile de vizionare ajung direct în Habitoo, la agentul responsabil de anunț." },
    ],
    website: { href: "https://www.mvaimobiliare.ro/", label: "mvaimobiliare.ro" },
  },
  "propertybook-ro": {
    slug: "propertybook-ro",
    name: "PropertyBook.ro",
    description: "Ofertele agenției ajung pe PropertyBook.ro din Habitoo CRM: soliciți activarea, bifezi anunțurile, iar cererile clienților intră ca lead-uri la agent.",
    intro: [
      "PropertyBook.ro este un portal de anunțuri imobiliare din România, cu apartamente, case, terenuri și spații comerciale, de vânzare și de închiriat. Pe portal apar anunțuri de la agenți imobiliari și de la dezvoltatori.",
      "După activare, PropertyBook.ro preia automat ofertele pe care agenția le alege în Habitoo, cu pozele, agentul responsabil și modificările făcute ulterior. Nu copiezi anunțul separat pe portal: textul, prețul și pozele rămân în Habitoo.",
      "Cererile pe care clienții le trimit de pe PropertyBook.ro ajung în Habitoo ca lead-uri, la agentul anunțului, iar starea publicării o vezi tot în Habitoo.",
    ],
    canDo: [
      "Alegi din Habitoo ce oferte apar pe PropertyBook.ro; portalul le preia singur, cu pozele și agentul responsabil.",
      "Modificările de preț, descriere sau poze ajung pe portal automat, la următoarea preluare.",
      "Cererile clienților trimise de PropertyBook.ro intră în Habitoo ca lead-uri, la agentul anunțului.",
      "Vezi în Habitoo starea publicării pentru fiecare ofertă.",
      "Dacă debifezi sau retragi oferta, aceasta iese de pe portal la următoarea preluare.",
    ],
    dailyWork: [
      "Introduci proprietatea o singură dată în Habitoo: datele, pozele, descrierea și agentul responsabil.",
      "În fila Publicare a proprietății bifezi PropertyBook.ro. Portalul preia oferta și, mai târziu, modificările ei, fără să apeși nimic în plus.",
      "Când proprietatea nu mai este de actualitate, debifezi portalul sau retragi oferta, iar aceasta iese de pe PropertyBook.ro la următoarea preluare.",
    ],
    activationText: "Administratorul agenției apasă „Solicită activarea” la PropertyBook.ro, în Setări → Portaluri. Habitoo trimite cererea către PropertyBook.ro, care confirmă condițiile comerciale direct cu agenția. Ofertele devin vizibile pentru portal abia după activarea făcută de echipa Habitoo. Retragerea rămâne posibilă oricând.",
    notes: [
      "Un anunț care este și de vânzare, și de închiriere apare pe PropertyBook.ro ca două anunțuri separate.",
      "Numerele de telefon și adresele de email scrise în descriere nu se trimit către portal.",
      "PropertyBook.ro preia doar ofertele bifate pentru el, nu toate proprietățile agenției.",
      "Condițiile comerciale le stabilești direct cu PropertyBook.ro.",
    ],
    faq: [
      { q: "Cum activez PropertyBook.ro?", a: "Administratorul agenției apasă „Solicită activarea” la PropertyBook.ro, în Setări → Portaluri. După activare, agenții bifează portalul la ofertele pe care vor să le afișeze." },
      { q: "De ce activarea nu este imediată?", a: "Habitoo trimite cererea către PropertyBook.ro, care confirmă condițiile comerciale direct cu agenția. Ofertele devin vizibile pentru portal abia după ce echipa Habitoo face activarea." },
      { q: "Cum ajung modificările pe PropertyBook.ro?", a: "Modifici oferta în Habitoo, iar PropertyBook.ro preia varianta nouă, cu pozele ei, la următoarea preluare. Nu trebuie să trimiți nimic separat." },
      { q: "Cum scot un anunț de pe PropertyBook.ro?", a: "Debifezi PropertyBook.ro la oferta respectivă sau retragi oferta în Habitoo. Aceasta iese de pe portal la următoarea preluare, iar proprietatea rămâne în portofoliul agenției." },
      { q: "Cine primește cererile clienților?", a: "Cererile trimise de PropertyBook.ro ajung în Habitoo ca lead-uri, la agentul responsabil de anunț." },
    ],
    website: { href: "https://propertybook.ro", label: "propertybook.ro" },
  },
};

export const DYNAMIC_INTEGRATION_PAGES: IntegrationPage[] = Object.values(DYNAMIC_CONTENT).map((c) => ({
  ...c,
  portalId: c.slug,
  definition: getPortalDefinition(c.slug) ?? {
    id: c.slug, display_name: c.name, description: c.description, logo: c.name.slice(0, 2).toUpperCase(), status: "available",
    activation: "approval", directions: ["habitoo_to_portal"], authentication: ["none"],
    capabilities: ["feed_pull", "update_listing", "withdraw_listing"], receives_leads: true, withdraws_via_feed: true,
    configuration_schema: { fields: [] }, website: c.website?.href, dynamic_feed: true, show_public: true,
  } as PortalDefinition,
  whyHabitoo: whyHabitoo(c.name),
  related: BASE.slice(0, 3).map((r) => ({ slug: r.c.slug, name: r.c.name })),
  title: `Integrare ${c.name} cu CRM imobiliar | Habitoo`,
}));

// Keep the curated MVA page unchanged when its registry definition becomes static.
const mvaPage = DYNAMIC_INTEGRATION_PAGES.find((p) => p.slug === "mvaimobiliare");
if (mvaPage) INTEGRATION_PAGES.push(mvaPage);

/**
 * IN2: ce spun blocurile comune despre starea și linkul anunțului. Se promit numai la portalul care le-a trimis
 * (`feedback`, citit din răspunsurile primite); fără această informație nu se promite nimic.
 */
export function portalFeedbackTexts(name: string, feedback?: { status: boolean; link: boolean }) {
  if (feedback?.status && feedback.link) return {
    intro: `${name} raportează înapoi în Habitoo starea publicării: publicat, cu linkul anunțului, sau respins, cu motivul.`,
    canDo: "Vezi în Habitoo dacă anunțul a fost publicat, cu linkul lui, sau respins, cu motivul.",
    daily: `După activare, ${name} preia anunțurile și actualizările lor, iar starea publicării apare în Habitoo.`,
    answer: `${name} raportează înapoi starea: publicat, cu linkul anunțului, sau respins, cu motivul. Le vezi în Habitoo.`,
    description: ", primește actualizările și raportează starea publicării",
  };
  if (feedback?.status) return {
    intro: `${name} trimite înapoi în Habitoo starea anunțului: publicat sau respins, cu motivul. Linkul anunțului nu îl trimite.`,
    canDo: "Vezi în Habitoo starea trimisă de portal: publicat sau respins, cu motivul. Linkul anunțului nu ajunge în Habitoo.",
    daily: `După activare, ${name} preia anunțurile și actualizările lor, iar starea trimisă de portal apare în Habitoo.`,
    answer: `${name} trimite înapoi starea: publicat sau respins, cu motivul. O vezi în Habitoo. Linkul anunțului nu îl trimite, așa că anunțul îl cauți pe ${name}.`,
    description: ", primește actualizările și trimite înapoi starea publicării",
  };
  return {
    intro: `${name} nu trimite înapoi în Habitoo starea sau linkul anunțului. Dacă anunțul a apărut verifici pe ${name}.`,
    canDo: `Verifici pe ${name} dacă anunțul a apărut: portalul nu trimite înapoi în Habitoo starea sau linkul.`,
    daily: `După activare, ${name} preia anunțurile și actualizările lor. Dacă anunțul a apărut verifici pe ${name}.`,
    answer: `${name} nu trimite înapoi în Habitoo starea sau linkul anunțului. Verifici pe ${name} dacă anunțul a apărut.`,
    description: " și primește actualizările lor",
  };
}

/** Text generat din datele portalului din SuperAdmin; descrierea proprie (dacă există) înlocuiește introducerea. */
export function buildDynamicIntegrationPage(def: PortalDefinition): IntegrationPage {
  const curated = DYNAMIC_INTEGRATION_PAGES.find((p) => p.slug === def.id);
  const custom = def.public_description?.trim();
  if (curated && !custom) return curated;
  const name = def.display_name;
  const api = def.integration_mode === "api";
  const website = def.website ? { href: def.website, label: new URL(def.website).hostname.replace(/^www\./, "") } : undefined;
  const sent = portalFeedbackTexts(name, def.feedback);
  const generatedIntro = api
    ? [`${name} preia anunțurile agențiilor care îl activează din Habitoo, la Setări → Portaluri. Actualizările anunțurilor ajung automat pe portal, fără să le introduci din nou.`,
       `${sent.intro} Când retragi anunțul din Habitoo, acesta este scos de pe ${name}.`]
    : [`${name} preia automat anunțurile selectate de agenție în Habitoo, după ce agenția activează portalul la Setări → Portaluri. Modificările ajung pe portal la următoarea preluare.`,
       `Când debifezi sau retragi anunțul în Habitoo, acesta este scos de pe ${name} la următoarea preluare.`];
  const intro = custom ? custom.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean) : generatedIntro;
  const canDo = api
    ? [`Activezi ${name} din Setări → Portaluri, iar portalul preia anunțurile agenției.`, "Actualizările anunțurilor ajung automat pe portal.", sent.canDo, `La retragerea anunțului din Habitoo, anunțul este scos de pe ${name}.`]
    : [`Alegi din Habitoo ce oferte apar pe ${name}; portalul le preia singur.`, "Modificările din Habitoo ajung pe portal automat, la următoarea preluare.", "Dacă debifezi oferta, aceasta iese de pe portal la următoarea preluare."];
  const dailyWork = ["Introduci proprietatea o singură dată în Habitoo: datele, pozele, descrierea și agentul responsabil.",
    api ? sent.daily : `În fila Publicare a proprietății bifezi ${name}, iar portalul preia oferta și modificările ei.`];
  // IM1: pașii și notele din setările portalului; fără ele, textele generate rămân cele de până acum.
  const steps = def.confirmation?.steps ?? [];
  const activation = steps.length ? steps.join(" ") : `Administratorul agenției activează ${name} din Setări → Portaluri.`;
  const faq = [
    { q: `Cum activez ${name}?`, a: steps.length ? activation : `${activation} După activare, ${api ? "portalul preia anunțurile agenției" : "alegi ofertele prin bifarea portalului în fișa proprietății"}.` },
    { q: `Cum ajung modificările pe ${name}?`, a: api ? "Actualizările anunțurilor ajung automat pe portal, fără să le trimiți separat." : "Modificările din Habitoo ajung pe portal automat, la următoarea preluare." },
    api ? { q: "Cum aflu dacă anunțul a fost publicat?", a: sent.answer }
        : { q: `Cum scot un anunț de pe ${name}?`, a: "Debifezi portalul pentru oferta respectivă în Habitoo, iar oferta iese de pe portal la următoarea preluare." },
    ...(api ? [{ q: `Cum scot un anunț de pe ${name}?`, a: `Retragi anunțul din Habitoo, iar acesta este scos de pe ${name}.` }] : []),
  ];
  const description = (custom ? intro[0] : api
    ? `Integrare Habitoo CRM cu ${name}: portalul preia anunțurile agențiilor care îl activează${sent.description}.`
    : `Integrare Habitoo CRM cu ${name}: portalul preia automat ofertele selectate de agenție, cu modificările lor.`).slice(0, 300);
  return {
    slug: def.id, name, description, intro, notes: [api ? "Agenția decide activarea; fără activare, portalul nu preia anunțuri." : "Portalul preia doar ofertele selectate pentru el, nu toate proprietățile agenției.", ...(def.confirmation?.notes ?? [])],
    faq, website, portalId: def.id,
    definition: { ...def, logo_url: undefined, receives_leads: false, capabilities: ["feed_pull", "update_listing", "withdraw_listing"], withdraws_via_feed: true },
    canDo, dailyWork, whyHabitoo: whyHabitoo(name), activationText: activation, ...(steps.length ? { activationSteps: steps } : {}),
    related: BASE.slice(0, 3).map((r) => ({ slug: r.c.slug, name: r.c.name })),
    title: `Integrare ${name} cu CRM imobiliar | Habitoo`,
  };
}

/** Paginile tuturor portalurilor din SuperAdmin active și publice. */
export function dynamicIntegrationPages(defs: PortalDefinition[]): IntegrationPage[] {
  return defs.filter((d) => d.dynamic_feed && d.status === "available" && d.show_public).map(buildDynamicIntegrationPage);
}

/** Preserve existing links; registry pages also rotate through the loaded public dynamic portals. */
export function integrationRelatedLinks(page: IntegrationPage, defs: PortalDefinition[]): IntegrationPage["related"] {
  const related = page.related.slice(0, 3);
  const position = INTEGRATION_PAGES.findIndex((p) => p.slug === page.slug);
  if (position < 0) return related;
  const excluded = new Set([page.slug, ...related.map((p) => p.slug)]);
  const candidates = dynamicIntegrationPages(defs).filter((p) => !excluded.has(p.slug));
  const extra = candidates[position % candidates.length];
  return extra ? [...related, { slug: extra.slug, name: extra.name }] : related;
}

export function dynamicIntegrationPageBySlug(slug: string): IntegrationPage | null {
  return DYNAMIC_INTEGRATION_PAGES.find((p) => p.slug === slug) ?? null;
}

export function integrationPageBySlug(slug: string): IntegrationPage | null {
  return INTEGRATION_PAGES.find((p) => p.slug === slug) ?? null;
}

/**
 * Adrese alternative pentru paginile de integrare: duc 301 spre pagina canonică.
 * Aceasta e singura listă; aliasurile nu au pagini proprii și nu apar în sitemap.
 */
const INTEGRATION_PAGE_ALIASES: Record<string, string> = {
  "storia-olx": "storia",
  "storia-ro": "storia",
  "olx-storia": "storia",
  "storia-olx-ro": "storia",
  imobiliare: "imobiliare-ro",
  "imobiliare.ro": "imobiliare-ro",
  lacheie: "la-cheie",
  "lacheie-ro": "la-cheie",
  publi24: "publi24-romimo",
  romimo: "publi24-romimo",
  "romimo-publi24": "publi24-romimo",
  facebook: "catalog-facebook",
  "facebook-catalog": "catalog-facebook",
  meta: "catalog-facebook",
  "imobiliare-plus": "imobiliareplus",
  "imobiliareplus-ro": "imobiliareplus",
  // Portal din SuperAdmin cu pagină curatoriată: pagina există doar cât timp e afișat public.
  propertybook: "propertybook-ro",
};

// „imospot-ro", „vdi-ro" etc. → pagina fără sufix, pentru fiecare portal cu pagină proprie.
for (const page of INTEGRATION_PAGES) {
  if (!page.slug.endsWith("-ro")) INTEGRATION_PAGE_ALIASES[`${page.slug}-ro`] ??= page.slug;
}

/** Pagina canonică pentru o adresă alternativă; null dacă adresa nu e alias cunoscut. */
export function integrationPageAliasTarget(slug: string): string | null {
  const key = slug.trim().toLowerCase();
  return key && Object.prototype.hasOwnProperty.call(INTEGRATION_PAGE_ALIASES, key)
    ? INTEGRATION_PAGE_ALIASES[key]
    : null;
}

/** Toate adresele alternative, pentru teste și verificare sitemap. */
export function integrationPageAliases(): { alias: string; slug: string }[] {
  return Object.entries(INTEGRATION_PAGE_ALIASES).map(([alias, slug]) => ({ alias, slug }));
}

/** Slug-ul paginii pentru un portal (inclusiv portaluri acoperite de un grup, ex. olx → storia). */
export function integrationSlugFor(portalId: string): string | null {
  return (
    CONTENT[portalIntegrationOwner(portalId)]?.slug ??
    CONTENT[portalId]?.slug ??
    // Pagini statice cu text curatoriat în afara CONTENT (ex. mvaimobiliare.ro).
    INTEGRATION_PAGES.find((page) => page.portalId === portalId)?.slug ??
    null
  );
}

export const RELATED_CTA_TEXT = "Creează agenția în câteva minute sau cere o demonstrație, ca să vezi integrarea pe anunțurile tale.";

/** Toate textele vizibile ale paginii (pentru numărarea cuvintelor). */
export function integrationPageText(p: IntegrationPage): string {
  return [
    `Integrare Habitoo CRM cu ${p.name}`,
    ...p.intro,
    p.whyHabitoo,
    "Ce poți face",
    ...p.canDo,
    "Cum lucrezi în fiecare zi",
    ...p.dailyWork,
    "Cum activezi",
    p.activationText,
    "Bine de știut",
    ...p.notes,
    "Întrebări frecvente",
    ...p.faq.flatMap((f) => [f.q, f.a]),
    RELATED_CTA_TEXT,
    "Alte integrări",
    ...p.related.map((r) => r.name),
    "Toate integrările Funcționalități",
  ].join(" ");
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/**
 * Portalurile prezentate pe homepage: doar cele cu pagină publică în /integrari,
 * în ordinea din registru, inclusiv brandurile acoperite și cataloagele disponibile.
 */
export function homepagePortals(): { portal: PortalDefinition; label: string }[] {
  const coveredIds = new Set(PORTAL_GROUPS
    .filter((group) => PORTALS.some((portal) => portal.id === group.primary && portal.status === "available"))
    .flatMap((group) => group.covers));
  return [...PORTALS, ...PROMOTION_CATALOGS].filter(
    (portal) =>
      (portal.status === "available" || coveredIds.has(portal.id)) &&
      integrationSlugFor(portal.id) !== null,
  ).map((portal) => ({
    portal,
    label: PORTAL_GROUPS.find((g) => g.primary === portal.id)?.label ?? portal.display_name,
  }));
}

/** Pagini de integrare care nu sunt portaluri imobiliare: nu intră în număr și se menționează separat, cu acest nume. */
const NON_PORTAL_PAGES: Readonly<Record<string, string>> = { facebook_catalog: "Catalogul Facebook (Meta)" };
/** Portalurile care rămân primele în textele publice (OLX imediat după Storia, ca pereche). */
const LEADING_PORTAL_IDS = ["imobiliare_ro", "storia", "olx"];

/** Portaluri numărate public: Catalogul Facebook exclus; grupurile (Storia+OLX, Romimo+Publi24) contează separat; OLX o singură dată. */
export function publicPortalIds(dynamic: PortalDefinition[] = PORTALS.filter(p => p.dynamic_feed)): string[] {
  const ids = new Set<string>();
  for (const p of INTEGRATION_PAGES) {
    if (Object.hasOwn(NON_PORTAL_PAGES, p.portalId)) continue;
    for (const id of [p.portalId, ...(PORTAL_GROUPS.find((g) => g.primary === p.portalId)?.covers ?? [])]) {
      ids.add(id === "olx_direct" ? "olx" : id);
    }
  }
  for (const p of dynamic) if (p.dynamic_feed && p.status === "available" && p.show_public) ids.add(p.id);
  return [...ids];
}

export function publicPortalCount(dynamic?: PortalDefinition[]): number {
  return publicPortalIds(dynamic).length;
}

/** Portalurile publice, câte unul pentru fiecare portal numărat de `publicPortalCount`, cu pagina lor de integrare (dacă au); Imobiliare.ro și Storia primele. */
export function publicPortalEntries(dynamic?: PortalDefinition[]): { id: string; name: string; slug: string | null }[] {
  const ids = publicPortalIds(dynamic);
  const lead = LEADING_PORTAL_IDS.filter((id) => ids.includes(id));
  const dynamicNames = new Map((dynamic ?? PORTALS.filter((p) => p.dynamic_feed)).map((p) => [p.id, p.display_name]));
  return [...lead, ...ids.filter((id) => !lead.includes(id))].map((id) => ({
    id, name: getPortalDefinition(id)?.display_name ?? dynamicNames.get(id) ?? id, slug: integrationSlugFor(id),
  }));
}

/** Numele portalurilor publice, în aceeași ordine și din aceeași listă. */
export function publicPortalNames(dynamic?: PortalDefinition[]): string[] {
  return publicPortalEntries(dynamic).map((entry) => entry.name);
}

/** Paginile de integrare care nu sunt portaluri imobiliare (aceeași regulă ca la numărare), de menționat separat. */
export function publicNonPortalNames(): string[] {
  return INTEGRATION_PAGES.flatMap((p) => NON_PORTAL_PAGES[p.portalId] ?? []);
}

/** „a, b și c”. */
export function joinNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} și ${names[names.length - 1]}`;
}

/** „N (de) portaluri: a, b și c” — numărul și lista vin din aceeași listă. */
export function publicPortalListText(dynamic?: PortalDefinition[]): string {
  const names = publicPortalNames(dynamic);
  return `${portalsLabel(names.length)}: ${joinNames(names)}`;
}

/** Acord românesc: „de” când ultimele două cifre sunt 00 sau 20–99. */
export function numeralLabel(n: number, singular: string, plural: string): string {
  if (n === 1) return `${n} ${singular}`;
  const lastTwoDigits = n % 100;
  return `${n}${lastTwoDigits === 0 || lastTwoDigits >= 20 ? " de" : ""} ${plural}`;
}

export function portalsLabel(n: number): string {
  return numeralLabel(n, "portal", "portaluri");
}

/** Ce face fiecare integrare, pentru tabelul de pe /integrari (din registru). */
export function integrationFeatures(p: IntegrationPage) {
  const caps = p.definition.capabilities;
  const pulled = caps.includes("feed_pull");
  return {
    direct: caps.includes("publish_listing") && !pulled,
    pulled,
    publish: caps.includes("publish_listing") || pulled,
    update: caps.includes("update_listing") || pulled,
    withdraw: caps.includes("withdraw_listing") || (pulled && !!p.definition.withdraws_via_feed),
    leads: LEAD_PORTALS.has(p.portalId) || !!p.definition.receives_leads,
  };
}

/** Recalculează în text numărul static de portaluri cu portalurile dinamice publice (aceeași sursă ca homepage și /integrari). */
export function withPublicPortalCount(text: string, dynamic: PortalDefinition[] = []): string {
  // Registrul poate primi portaluri dinamice la rulare: înlocuim orice „N (de) portaluri”, nu doar valoarea statică.
  return text.replace(/\b\d+(?: de)? portaluri\b/g, portalsLabel(publicPortalCount(dynamic)));
}

/** Numele scurt al unui portal în lista celor care trimit lead-uri: perechea Storia/OLX rămâne împreună. */
const LEAD_PORTAL_NAMES: Record<string, string> = { storia: "Storia.ro și OLX.ro" };

/**
 * Portalurile de pe care mesajele clienților ajung ca lead-uri în CRM. Aceeași regulă ca tabelul de pe
 * /integrari (`integrationFeatures`), deci lista din texte nu se scrie de mână. Storia rămâne prima.
 */
export function publicLeadPortalNames(dynamic?: PortalDefinition[]): string[] {
  // Aceeași regulă ca `publicPortalNames`: fără listă primită, se folosesc portalurile dinamice din registru.
  const pages = [...INTEGRATION_PAGES, ...dynamicIntegrationPages(dynamic ?? PORTALS.filter((p) => p.dynamic_feed))];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const p of pages) {
    if (seen.has(p.portalId) || !integrationFeatures(p).leads) continue;
    seen.add(p.portalId);
    const name = LEAD_PORTAL_NAMES[p.portalId] ?? p.name.split(" + ")[0] ?? p.name;
    if (p.portalId === "storia") names.unshift(name); else names.push(name);
  }
  return names;
}

/** „Storia.ro și OLX.ro, HomeZZ.ro, … și PropertyBook.ro”. */
export function publicLeadPortalListText(dynamic?: PortalDefinition[]): string {
  const names = publicLeadPortalNames(dynamic);
  const [first, ...rest] = names;
  // Perechea de la început are deja „și”; restul listei se leagă cu virgule și un „și” final.
  if (first?.includes(" și ") && rest.length) return `${first}, ${joinNames(rest)}`;
  return joinNames(names);
}

/** Înlocuiește în text lista fixă a portalurilor cu lead-uri cu cea care include portalurile publice din SuperAdmin. */
export function withPublicLeadPortals(text: string, dynamic: PortalDefinition[] = []): string {
  const fixed = publicLeadPortalListText([]);
  return text.includes(fixed) ? text.replace(fixed, publicLeadPortalListText(dynamic)) : text;
}
