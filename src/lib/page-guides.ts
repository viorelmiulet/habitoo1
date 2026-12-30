/**
 * TR2 — ghidurile de pagină arătate de Habi: cel mult patru pași pe ghid (ce vezi, ce faci cel mai des, ce se
 * întâmplă după), fiecare legat de un element care există în pagină. Textele pentru Acasă, Proprietăți și Lead-uri
 * sunt cele din `PG` (`docs/model-tur.md`), cuvânt cu cuvânt. Aceleași texte le folosește Habi în conversație
 * (`ai/assistant/help.ts`). Ghidurile doar arată: nu apasă, nu salvează și nu trimit nimic.
 */
import type { AppRole } from "@/hooks/use-session";
import type { AiFeatureKey } from "@/lib/ai/features/keys";

export type TourStep = {
  id: string;
  title: string;
  text: string;
  /** Elementul arătat. Un pas al cărui element lipsește la acel utilizator se sare fără mesaj. */
  selector: string;
  /** Pasul apare doar pentru aceste roluri. */
  roles?: AppRole[];
  /** Pasul apare doar dacă funcția AI este activată pentru agenție. */
  feature?: AiFeatureKey;
};
export type GuideDefinition = {
  id: string;
  title: string;
  group: string;
  /** Calea paginii; segmentul `:id` se potrivește cu orice valoare. */
  path: string;
  roles: AppRole[];
  feature?: AiFeatureKey;
  /** Ghid contextual: ține de o filă sau de o stare a paginii, anunțată de pagină. */
  context?: string | string[];
  /** Ghidul unei ferestre deschise peste pagină: Habi îi folosește textele în conversație, dar nu îl arată cu mâna. */
  inWindow?: boolean;
  /** `false`: robotul din colț nu îl propune la prima deschidere (se pornește doar la cerere). */
  hint?: false;
  steps: TourStep[];
};

/** Cel mult atâția pași are un ghid de pagină. */
export const GUIDE_MAX_STEPS = 4;

const all: AppRole[] = ["agent", "agency_admin", "superadmin"];
const agency: AppRole[] = ["agent", "agency_admin"];
const admin: AppRole[] = ["agency_admin"];
const PROPERTY = "/app/properties/:id";
const t = (name: string) => `[data-tour="${name}"]`;

type StepOptions = Pick<TourStep, "roles" | "feature">;
const s = (id: string, title: string, text: string, selector: string, options: StepOptions = {}): TourStep => ({ id, title, text, selector, ...options });
type GuideOptions = Pick<GuideDefinition, "feature" | "context" | "inWindow" | "hint">;
const g = (id: string, title: string, group: string, path: string, roles: AppRole[], steps: TourStep[], options: GuideOptions = {}): GuideDefinition => ({ id, title, group, path, roles, ...options, steps });

export const pageGuides: GuideDefinition[] = [
  /* ————— Pornire ————— */
  g("first-steps", "Acasă", "Pornire", "/app", agency, [
    s("figures", "Cifrele de azi", "Apeși pe o cifră și ajungi direct la lista ei.", ".hb-kp .hb-kpi"),
    s("next", "Ce urmează", "Prima vizionare, cu traseul și telefonul clientului la îndemână.", ".hb-next"),
    s("quick", "Toate funcțiile", "Aceleași pagini ca în meniu, la un clic distanță.", ".hb-quick .hb-q"),
  ]),
  g("topbar-tools", "Bara de sus", "Pornire", "/app/*", all, [
    s("search", "Căutarea", "Scrii un nume, un telefon sau un cod de anunț și găsești în tot CRM-ul.", '[data-tour-key="q"]'),
    s("add", "Butonul „Adaugă”", "Pornești un anunț, un client, un lead sau o vizionare, din orice pagină.", '[data-tour-key="add"]'),
    s("bell", "Notificările", "Numărul îți arată câte alerte nu ai citit.", '[data-tour-key="bell"]'),
  ], { context: "topbar:tools", hint: false }),
  g("whatsapp", "WhatsApp", "Pornire", "/app/whatsapp", all, [
    s("connection", "Numărul tău", "Îți conectezi numărul de WhatsApp Business o singură dată, cu un cod QR.", t("whatsapp-connection")),
    s("inbox", "Conversațiile", "Toate conversațiile tale cu clienții, chiar și cu numerele care nu sunt în CRM. Apeși una și îi răspunzi de aici.", t("whatsapp-inbox")),
  ]),
  g("my-habi", "Asistentul meu", "Pornire", "/app/settings", all, [
    s("pick", "Modelul, culoarea și fața", "Alegi cum arată Habi al tău. Îl vezi doar tu; colegii și-l aleg pe al lor.", '[data-testid="my-habi"] .habi-pan'),
    s("save", "Salvează", "Apeși „Salvează” și robotul din colț se schimbă pe loc, pe site și pe telefon. „Revino la Habi standard” îl face din nou auriu.", '[data-testid="my-habi"] .habi-pv'),
  ], { context: "settings:profile" }),

  /* ————— Vânzări ————— */
  g("properties-list", "Proprietăți", "Vânzări", "/app/properties", all, [
    s("new", "Un anunț nou", "Tu completezi datele, eu te pot ajuta cu descrierea.", t("property-add")),
    s("filters", "Filtrele", "Restrângi lista. Anunțurile rămân neatinse.", ".hb-chips button"),
    s("item", "Un anunț", "Îl deschizi ca să vezi pozele, lead-urile și portalurile lui.", ".hb-ps .hb-p, [data-property-row]"),
  ]),
  g("properties-tools", "Proprietăți — unelte din listă", "Vânzări", "/app/properties", all, [
    s("views", "Listă, Carduri sau Publicare", "Alegi cum vezi anunțurile. Vederea „Publicare” arată situația pe fiecare portal.", t("properties-views")),
    s("bulk", "Mai multe anunțuri odată", "Bifezi anunțurile, apoi schimbi statusul, agentul sau portalurile pentru toate. Fiecare schimbare îți cere confirmarea.", t("properties-selection")),
    s("saved", "Filtre salvate", "Reiei o combinație de filtre pe care ai păstrat-o.", t("properties-saved-views")),
    s("export", "Exportă CSV", "Descarci anunțurile filtrate, așa cum le vezi în listă.", t("properties-export")),
  ], { context: "properties:tools" }),
  g("property-create", "Adaugă o proprietate", "Vânzări", "/app/properties/new", all, [
    s("title", "Titlul anunțului", "Scrii un titlu scurt: tip, camere și zonă. Descrierea de dedesubt poate ajunge în anunțul public.", "#title"),
    s("location", "Localizarea", "Alegi județul și localitatea, apoi adresa și poziția pe hartă.", t("new-location")),
    s("details", "Detaliile", "Completezi tipul, camerele, etajul și suprafețele. Pozele le adaugi după ce salvezi.", t("new-details")),
    s("save", "Salvarea", "Apeși butonul și se deschide pagina anunțului, de unde îl trimiți pe portaluri.", t("new-save")),
  ]),
  g("property-detail", "Pagina proprietății", "Vânzări", PROPERTY, all, [
    s("tabs", "Filele anunțului", "Fiecare filă ține o parte a anunțului: poze, publicare, lead-uri, documente.", t("property-tabs")),
    s("overview", "Prezentarea", "Datele principale, descrierea, harta și următorul pas programat.", t("property-overview")),
    s("actions", "Acțiunile rapide", "De aici editezi, programezi o vizionare sau pornești o analiză de piață.", t("property-actions")),
    s("more", "Mai multe", "Aici sunt fișa PDF, „Adaugă client”, schimbarea statusului și arhivarea. „Vândută” sau „Închiriată” retrage anunțul de pe portaluri.", t("property-more")),
  ]),
  g("property-edit", "Editează proprietatea", "Vânzări", PROPERTY, all, [
    s("sections", "Formularul", "Titlu și descriere, locație, preț, detalii și note interne, în această ordine.", "#property-details-form"),
    s("transaction", "Tranzacție și preț", "Alegi vânzare, închiriere sau ambele și completezi prețul.", t("edit-transaction")),
    s("details", "Detalii complete", "Tip, camere, băi, etaj, suprafețe și dotări. Portalurile cer titlul, prețul, localizarea și suprafața.", t("edit-details")),
    s("save", "Salvează", "Apeși „Salvează” și anunțul se actualizează, iar portalurile bifate primesc modificările.", t("edit-save")),
  ], { context: "property:editing" }),
  g("property-media", "Fila Poze", "Vânzări", PROPERTY, all, [
    s("upload", "Încarci fotografii", "Tragi imaginile aici sau apeși „Alege fișiere”.", t("media-upload")),
    s("order", "Ordinea și coperta", "Tragi fotografiile ca să le ordonezi. Cea marcată „Principală” este coperta anunțului pe portaluri.", t("media-grid")),
    s("viewer", "O fotografie", "O apeși ca să o vezi mare. Pozele confidențiale rămân în CRM: nu se publică și nu intră în fișa PDF.", `${t("media-grid")} button`),
  ], { context: "property-tab:media" }),
  g("property-publishing", "Fila Publicare", "Vânzări", PROPERTY, all, [
    s("portals", "Alegi portalurile", "În modul „Editează” bifezi portalurile pe care vrei anunțul. Fiecare card îți spune ce lipsește.", t("publishing-portals")),
    s("publish", "Publică", "Apeși „Publică” și anunțul pleacă pe portalurile bifate. Un portal debifat îl retrage de acolo.", t("publishing-publish")),
    s("schedule", "Publicare programată", "Butonul apare pe card numai când portalul nu este bifat: alegi ziua și ora, între 5 minute și 90 de zile. Apoi cardul arată ora, „Publică acum” și „Anulează programarea”.", t("publishing-portals")),
    s("journal", "Jurnalul", "Aici vezi ce a răspuns fiecare portal la fiecare trimitere.", t("publishing-journal")),
  ], { context: "property-tab:publishing" }),
  g("property-promotions", "Promovare pe portaluri", "Vânzări", PROPERTY, all, [
    s("imobiliare", "Promovări Imobiliare.ro", "Bifezi promovarea pe cardul Imobiliare.ro. Bifată înseamnă aplicată pe loc, debifată înseamnă retrasă.", t("promo-imobiliare")),
    s("destination", "Imobiliare.ro sau doar imoradar24", "Alegi dacă anunțul apare pe ambele site-uri sau doar pe imoradar24.", t("promo-destination")),
  ], { context: "property-tab:publishing" }),
  g("property-video-social", "Video și social", "Vânzări", PROPERTY, all, [
    s("cards", "Ce poți crea", "Un poster pentru feed sau story, un clip de prezentare și postări pe rețelele conectate.", t("social-cards")),
    s("post", "Textul postării", "Se completează din datele anunțului și îl poți rescrie. Îl copiezi sau îl trimiți cu pozele.", t("social-post")),
  ], { context: "property-tab:publishing" }),
  g("property-leads", "Lead-uri, cereri și activități", "Vânzări", PROPERTY, all, [
    s("leads", "Lead-uri", "Clienții legați de acest anunț, cu etapa și scorul fiecăruia.", t("property-tab-leads")),
    s("matching", "Cereri compatibile", "Cererile care se potrivesc anunțului, cu scor și motive. Deschizi cererea și suni clientul.", t("property-tab-matching")),
    s("activities", "Activități", "Apelurile, vizionările și notele legate de proprietate, în ordine.", t("property-tab-activities")),
    s("viewing", "Programează vizionare", "Apeși butonul, alegi clientul și ora, iar vizionarea apare în Calendar.", t("property-viewing")),
  ], { context: ["property-tab:leads", "property-tab:matching", "property-tab:activities"] }),
  g("property-documents", "Documente și Istoric", "Vânzări", PROPERTY, all, [
    s("documents", "Documente", "Contractele, actele și atașamentele încărcate de echipă. Le vede doar agenția ta.", t("property-tab-documents")),
    s("history", "Istoric", "Cine a schimbat ce și când: statusuri, editări, publicări.", t("property-tab-history")),
  ], { context: ["property-tab:documents", "property-tab:history"] }),
  g("property-acp", "Analiza comparativă de piață", "Vânzări", PROPERTY, all, [
    s("start", "Analiza pentru acest anunț", "Pornești de aici analiza care compară proprietatea cu oferte asemănătoare din zonă. Raportul, cu intervalul de preț orientativ, rămâne în pagina ACP.", t("property-acp")),
  ], { context: "property-tab:acp" }),
  g("developments", "Ansambluri", "Vânzări", "/app/developments", all, [
    s("filters", "Caută și filtrează", "Scrii numele ansamblului, al dezvoltatorului sau orașul și alegi statusul.", t("developments-filters")),
    s("list", "Lista", "Fiecare ansamblu, cu stadiul, livrarea, unitățile active și intervalul de preț. Apeși numele ca să îi vezi apartamentele.", t("developments-list")),
    s("add", "Adaugă ansamblu", "Apeși „Adaugă ansamblu”, completezi datele lui, apoi îi adaugi apartamentele.", t("development-add")),
  ]),
  g("leads-list", "Lead-uri", "Vânzări", "/app/leads", all, [
    s("new", "Lead nou", "Îl adaugi tu când clientul te-a sunat direct.", t("lead-add")),
    s("stages", "Etapele", "Fiecare coloană este o etapă a discuției.", ".hb-kb section"),
    s("item", "Un lead", "Tragi cardul în altă coloană când discuția avansează.", ".hb-ld"),
  ]),
  g("contacts-list", "Contacte", "Vânzări", "/app/contacts", all, [
    s("search", "Caută un contact", "Scrii un nume, un telefon sau un email.", t("contacts-search")),
    s("filters", "Filtrele", "Restrângi lista după tip, sursă, agent, status sau etichetă.", t("contacts-filters")),
    s("create", "Adaugă contact", "Apeși „Adaugă contact”, completezi datele și contactul apare în listă.", t("contact-create-open")),
  ]),
  g("contact-detail", "Pagina contactului", "Vânzări", "/app/contacts/:id", all, [
    s("tabs", "Filele contactului", "Tot ce ai lucrat cu acest client: proprietăți, cereri, lead-uri, activități, documente și note.", t("contact-tabs")),
    s("requests", "Cereri", "Ce caută clientul. De aici îi deschizi criteriile.", t("contact-tab-requests")),
    s("activities", "Activități", "Apelurile și întâlnirile cu el. Vizionările au fila lor.", t("contact-tab-activities")),
    s("notes", "Note", "Scrii ce e util echipei despre acest client.", t("contact-tab-notes")),
  ]),
  g("contact-create", "Adaugă un contact", "Vânzări", "/app/contacts", all, [
    s("form", "Contact nou", "Completezi prenumele, numele, telefonul și emailul.", t("contact-create-form")),
    s("type", "Tipul", "Alegi relația cu persoana: cumpărător, proprietar, chiriaș sau partener.", t("contact-create-type")),
    s("consent", "Acordul", "Bifezi doar dacă ai acordul clientului și alegi cum l-ai primit. La salvare se trec data și agentul.", t("contact-create-consent")),
    s("save", "Salvează", "Apeși „Salvează” și contactul apare în listă.", t("contact-create-save")),
  ], { context: "contact:creating", inWindow: true }),
  g("requests-list", "Cereri", "Vânzări", "/app/requests", all, [
    s("search", "Caută o cerere", "Scrii o parte din titlu.", t("requests-search")),
    s("filters", "Filtrele", "Restrângi lista după tip, status, prioritate, agent și oraș.", t("requests-filters")),
    s("new", "Adaugă cerere", "Apeși „Adaugă cerere”, alegi clientul și criteriile lui: buget, zonă, camere. După salvare vezi proprietățile care i se potrivesc.", t("request-create-open")),
  ]),
  g("request-detail", "Pagina cererii", "Vânzări", "/app/requests/:id", all, [
    s("criteria", "Criteriile clientului", "Tranzacția, bugetul, zona și ce caută. Verifică-le cu clientul.", t("request-tabs")),
    s("matching", "Proprietăți compatibile", "Ofertele care se potrivesc cererii, cu scor și motive.", t("request-tab-matching")),
    s("leads", "Lead-uri", "Când legi clientul de o ofertă, lead-ul apare aici.", t("request-tab-leads")),
    s("activities", "Activități", "Apelurile și vizionările legate de cerere.", t("request-tab-activities")),
  ]),
  g("matching", "Matching", "Vânzări", "/app/matching", all, [
    s("direction", "Direcția", "Cauți oferte pentru o cerere sau clienți pentru o proprietate.", t("matching-direction")),
    s("score", "Scorul minim", "Îl ridici ca să rămână doar potrivirile bune.", t("matching-score")),
    s("reasons", "O potrivire", "Vezi ce se potrivește și ce lipsește. Verifică detaliile cu clientul înainte să îi propui oferta.", t("matching-result")),
  ]),
  g("active-matches", "Potriviri noi", "Vânzări", "/app/potriviri-noi", all, [
    s("filters", "Noi, trimise, ignorate", "Alegi ce potriviri vezi. Cele noi sunt primele.", t("active-matches-filters")),
    s("list", "O potrivire", "O proprietate nouă sau mai ieftină care se potrivește cu o cerere. Tu hotărăști dacă o trimiți clientului.", t("active-matches-list")),
  ]),
  g("clipurile-mele", "Clipurile mele", "Vânzări", "/app/clipurile-mele", all, [
    s("details", "Un clip", "Proprietatea, data, formatul și durata fiecărui clip făcut de tine, chiar dacă nu l-ai publicat.", t("clip-item")),
    s("music", "Muzica", "Piesa folosită la generare.", t("clip-music")),
  ]),

  /* ————— Organizare ————— */
  g("calendar", "Calendar", "Organizare", "/app/calendar", all, [
    s("views", "Zi, săptămână, lună", "Alegi cât din program vezi. „Azi” te aduce la data curentă.", t("calendar-views")),
    s("filters", "Filtrele", "După agent sau tip. „Doar ale mele” arată numai programul tău.", t("calendar-filters")),
    s("new", "Activitate nouă", "Apeși „Activitate nouă”, alegi „Vizionare”, proprietatea, clientul și ora. După salvare apare în calendar.", t("calendar-create")),
  ]),
  g("activities", "Activități", "Organizare", "/app/activities", all, [
    s("search", "Caută o activitate", "Scrii un cuvânt din titlu.", t("activities-search")),
    s("filters", "Filtrele", "Restrângi lista după stare, tip, agent și perioadă.", t("activities-filters")),
    s("reschedule", "Reprogramează", "Alegi altă dată pentru o activitate. Bifa de lângă ea o marchează ca făcută.", t("activity-reschedule")),
  ]),
  g("contracts-list", "Contracte", "Organizare", "/app/contracts", all, [
    s("search", "Caută un document", "Scrii o parte din titlu.", t("contracts-search")),
    s("status", "Starea", "Separi ciornele de documentele trimise, semnate sau anulate.", t("contracts-status")),
    s("new", "Document nou", "Apeși „Document nou”, alegi tipul și completezi părțile. Documentul rămâne ciornă până îl trimiți la semnat.", t("contract-create-open")),
  ]),
  g("contract-detail", "Pagina contractului", "Organizare", "/app/contracts/:id", all, [
    s("body", "Documentul", "Citești textul, datele și condițiile înainte să îl trimiți.", t("contract-body")),
    s("parties", "Părțile", "Persoanele care semnează și cine a semnat deja.", t("contract-parties")),
    s("pdf", "PDF", "Generezi fișierul PDF al documentului.", t("contract-pdf")),
    s("sign", "Trimite la semnat", "Bifezi semnatarii și apeși „Trimite la semnat”. Fiecare primește un link de semnare.", t("contract-send")),
  ]),
  g("notifications", "Notificări", "Organizare", "/app/notifications", all, [
    s("unread", "O alertă", "Titlul te duce la pagina la care se referă. Cele necitite au eticheta „Nou”.", t("notification-item")),
    s("read", "Marchează toate ca citite", "Apeși după ce le-ai parcurs și numărul din clopoțel dispare.", t("notifications-read-all")),
  ]),

  /* ————— Piață și marketing ————— */
  g("collaboration", "Colaborare", "Piață și marketing", "/app/collaboration", all, [
    s("filters", "Filtrele", "Cauți după oraș, tip, tranzacție, preț sau camere.", t("collab-filters")),
    s("offers", "Oferte partenere", "Proprietăți ale altor agenții, deschise la colaborare, cu comisionul afișat.", t("collab-offers")),
    s("propose", "Propune unui client", "Apeși „Propune unui client”, alegi clientul tău, iar cealaltă agenție primește propunerea.", t("collab-offer-propose")),
    s("tabs", "Trimise și primite", "„Propunerile mele” sunt cele trimise de tine. „Cereri primite” sunt propunerile altora pe proprietățile tale.", t("collab-tabs")),
  ]),
  g("anunturi-particulari", "Anunțuri particulari", "Piață și marketing", "/app/anunturi-particulari", all, [
    s("tabs", "MAP Habitoo și Argus", "MAP Habitoo arată anunțurile de la proprietari. Argus folosește conexiunea agenției tale.", t("map-tabs")),
    s("categories", "Tipul anunțului", "Alegi apartamente, case, spații comerciale sau terenuri.", t("map-categories")),
    s("places", "Localități și zone", "Alegi una sau mai multe zone. Rezultatele se potrivesc oricăreia dintre ele.", t("map-places")),
    s("apply", "Căutare", "Apeși „Căutare” și lista se reface. Filtrele rămân când te întorci dintr-un anunț.", t("map-search")),
  ]),
  g("anunturi-particulari-detail", "Anunț de la un particular", "Piață și marketing", "/app/anunturi-particulari/:id", all, [
    s("details", "Anunțul", "Prețul, zona, caracteristicile și descrierea de la sursă.", t("listing-detail")),
    s("phone", "Telefonul", "Apare când sursa îl dă. Îl apeși ca să suni.", t("listing-phone")),
    s("comments", "Comentarii", "Le văd agenții din toate agențiile, cu numele tău lângă mesaj.", t("listing-comments")),
    s("import", "Importă în portofoliu", "După ce ai acordul proprietarului, apeși aici și anunțul ajunge la tine ca ciornă.", t("listing-import-open")),
  ]),
  g("anunturi-import", "Import în portofoliu", "Piață și marketing", "/app/*", all, [
    s("consent", "Acordul proprietarului", "Imporți numai după ce ai acordul proprietarului. Apeși „Da” și anunțul ajunge la tine ca ciornă, cu descrierea și pozele, o singură dată în agenție.", '[role="alertdialog"]'),
  ], { context: "listing:import", inWindow: true }),
  g("acp-saved", "ACP — analize salvate", "Piață și marketing", "/app/acp", all, [
    s("facts", "O analiză", "Titlul, data, numărul de oferte comparate și valoarea estimată. Titlul deschide raportul.", t("acp-saved-row")),
    s("new", "Analiză nouă", "Apeși „Analiză nouă” și alegi proprietatea pe care vrei să o compari cu piața.", t("acp-new-open")),
  ]),
  g("acp-new", "ACP — analiză nouă", "Piață și marketing", "/app/acp/new", all, [
    s("property", "Alegi proprietatea", "Datele ei se citesc din fișă: camere, suprafață, etaj, zonă și preț.", t("acp-property-picker")),
    s("sources", "Cu ce se compară", "Alegi portofoliul, colaborarea și ofertele de piață. Sunt prețuri cerute, nu tranzacții.", t("acp-sources")),
    s("create", "Analizează piața", "Apeși „Analizează piața” și analiza se calculează și se salvează.", t("acp-create")),
  ]),
  g("acp-detail", "Pagina analizei ACP", "Piață și marketing", "/app/acp/:id", all, [
    s("result", "Intervalul estimat", "Vine din oferte asemănătoare, cu prețuri cerute. Este orientativ, nu o evaluare oficială.", t("acp-result")),
    s("comparables", "Ofertele comparate", "Sursa, scorul, prețul listat și cel ajustat. „Include” și „Exclude” schimbă analiza.", t("acp-comparables")),
    s("rerun", "Recalculează", "Refaci calculul cu datele de acum. Rămâne o versiune nouă lângă cea veche.", t("acp-rerun")),
    s("pdf", "Raportul PDF", "De aici pregătești raportul pentru client.", t("acp-report")),
  ]),
  g("ai-media", "Studio AI", "Piață și marketing", "/app/ai-media", all, [
    s("usage", "Consumul lunar", "Vezi cât ai folosit luna aceasta din fiecare tip de generare.", t("studio-usage")),
    s("kinds", "Ce vrei să faci", "Alegi între îmbunătățirea unei poze, un clip de prezentare și o imagine de promovare.", t("studio-photo_enhance")),
    s("generate", "Generează", "Apeși „Generează” și rezultatul apare în istoric. Generarea folosește credite.", t("studio-generate")),
    s("history", "Istoricul", "Imaginile și clipurile făcute, cu starea lor. De aici le descarci.", t("studio-history")),
  ], { feature: "ai_media" }),
  g("floor-planner", "Floor Planner", "Piață și marketing", "/app/floor-planner", all, [
    s("upload", "Schița apartamentului", "Apeși „Alege fișierul” și încarci schița cadastrală (releveul).", t("floor-plan-upload")),
    s("generate", "Generează planul 3D", "Apeși butonul și planul apare alături. Generarea folosește credite.", t("floor-plan-generate")),
    s("history", "Istoric", "Planurile făcute până acum. De aici le deschizi din nou.", t("floor-plan-history")),
  ], { feature: "ai_floor_planner" }),

  /* ————— Cont ————— */
  g("comisioane", "Comisioane", "Cont", "/app/comisioane", agency, [
    s("scope", "Lista", "Agentul își vede comisioanele lui, administratorul pe ale agenției. Cele anulate nu intră în totaluri.", t("commissions-list-tab")),
    s("new", "Adaugă comision", "Apeși „Adaugă comision” și treci valoarea tranzacției, comisionul agenției și suma agentului, în EUR sau RON.", t("commission-new-open")),
    s("export", "Exportul", "Descarci rândurile filtrate, în Excel sau CSV.", t("commissions-export")),
    s("reports", "Rapoarte", "Încasat și de încasat, pe perioade, cu export în PDF.", t("commissions-reports-tab")),
  ]),
  g("reports", "Rapoarte", "Cont", "/app/reports", admin, [
    s("period", "Perioada", "Alegi o perioadă din listă sau un interval al tău.", t("reports-period")),
    s("filters", "Filtrele", "Restrângi după agent, sursă și tip de tranzacție.", t("reports-filters")),
    s("kpis", "Cifrele principale", "Proprietăți active, lead-uri noi, conversie și tranzacții încheiate.", t("reports-kpis")),
    s("funnel", "Etapele lead-urilor", "Câte lead-uri sunt în fiecare etapă și câte ai câștigat.", t("reports-funnel")),
  ]),
  g("goals", "Obiective", "Cont", "/app/goals", admin, [
    s("new", "Obiectiv nou", "Apeși „Obiectiv nou”, alegi indicatorul, ținta, luna și cui îi revine: un agent sau toată agenția.", t("goal-new-open")),
    s("percent", "Progresul", "Se calculează din datele CRM: cât s-a realizat din țintă.", t("goal-progress")),
  ]),
  g("team", "Agenți", "Cont", "/app/team", admin, [
    s("list", "Colegii", "Rolurile, datele de contact, invitațiile și starea fiecărui cont.", t("team-members")),
    s("seats", "Locurile din plan", "Câte locuri sunt ocupate și câte libere. La limită nu mai poți adăuga un agent.", t("team-seats")),
    s("invite", "Adaugă agent", "Apeși „Adaugă agent”, completezi numele, emailul și telefonul, iar colegul primește invitația pe email.", t("team-invite-open")),
  ]),
  g("team-member", "Pagina unui coleg", "Cont", "/app/team/:id", admin, [
    s("profile", "Profilul colegului", "Rolul, starea contului și datele de contact.", t("team-profile")),
    s("portfolio", "Portofoliul", "Proprietățile lui, cu preț, zonă și status.", t("team-portfolio")),
    s("reassign", "Acțiunile", "„Mută anunțurile” trece toate anunțurile lui la alt agent, iar portalurile active primesc noul contact.", t("team-member-actions")),
  ]),
  g("support", "Tichetele mele", "Cont", "/app/support", all, [
    s("tickets", "Discuțiile cu suportul", "Deschizi un tichet ca să citești răspunsul echipei Habitoo. Unul nou îl scrii din butonul de ajutor de aici.", t("support-page")),
  ]),
  g("settings", "Setări — profil și agenție", "Cont", "/app/settings", agency, [
    s("profile", "Profil", "Numele, fotografia și telefonul tău. Apar în materiale și în contactul ofertei.", t("settings-tab-profile")),
    s("agency", "Agenție", "Firma, reprezentantul, contactul și adresa.", t("settings-tab-agency"), { roles: admin }),
    s("branding", "Branding", "Logo-ul și culorile folosite în materialele agenției.", t("settings-tab-branding"), { roles: admin }),
  ], { context: ["settings:profile", "settings:agency", "settings:branding"] }),
  g("settings-integrations", "Setări — portaluri și integrări", "Cont", "/app/settings", admin, [
    s("portals", "Portaluri", "Starea fiecărui portal și locurile disponibile. Anunțurile le publici din pagina fiecăruia.", t("settings-tab-portals")),
    s("keys", "Integrări", "Cheile de acces se trec doar în câmpurile de aici.", t("settings-tab-integrations")),
    s("social", "Promovare", "Conectezi paginile de Facebook și Instagram ale agenției.", t("settings-tab-promotion")),
  ], { context: ["settings:portals", "settings:integrations", "settings:promotion"] }),
  g("abonament", "Abonament", "Cont", "/abonament", admin, [
    s("current", "Planul curent", "Planul și starea abonamentului agenției.", t("subscription-current")),
    s("seats", "Planurile", "Compari limita de conturi cu agenții activi. Un plan mai mic decât echipa nu poate fi ales.", t("subscription-plans")),
    s("period", "Perioada", "Alegi lunar sau anual.", t("subscription-period")),
    s("history", "Cererea ta", "După ce trimiți cererea, aici vezi răspunsul. Abonamentul îl activează echipa Habitoo; nu se plătește online.", t("subscription-history")),
  ]),
];
