import { BLOG_ARTICLES_AUTHOR, type SeedBlogArticle } from "./blog-articles-2026-11";

/** Articolele din 23 decembrie 2026 despre lucrul din telefon; inserate și publicate prin migrare în blog_posts. Coperta și minutele de citire sunt valori pe articol. */
export type BlogArticle2026_12 = SeedBlogArticle & { cover: string; readingMinutes: number };
export const BLOG_ARTICLES_2026_12_REVISION = "2026-12-23";
export const BLOG_ARTICLES_2026_12_AUTHOR = BLOG_ARTICLES_AUTHOR;

export const BLOG_ARTICLES_2026_12: BlogArticle2026_12[] = [
{
  slug: "crm-imobiliar-pe-telefon-aplicatia-habitoo-android",
  title: "CRM imobiliar pe telefon: o zi de lucru cu aplicația Habitoo pentru Android",
  excerpt: "Habitoo are aplicație pentru Android. Vezi cum arată o zi de lucru din telefon: programul zilei, lead-uri, poze, publicare pe portaluri și ce rămâne de făcut pe site.",
  category: "CRM",
  seo_title: "CRM imobiliar pe telefon: o zi de lucru din aplicație",
  seo_description: "Cum lucrezi de pe teren cu un CRM imobiliar pe telefon: programul zilei, lead-uri, poze și publicare pe portaluri, din aplicația Habitoo pentru Android.",
  legalNote: false,
  cover: "covers/crm-imobiliar-pe-telefon-aplicatia-habitoo-android-v2.webp",
  readingMinutes: 6,
  content: `Un CRM imobiliar pe telefon îți ține la îndemână programul zilei, lead-urile, clienții și proprietățile, oriunde te-ai afla. Habitoo are acum aplicație pentru Android, disponibilă în Google Play, care se folosește cu același cont ca pe site. Mai jos vezi cum arată o zi de lucru din aplicație și ce rămâne de făcut pe site.

## De ce contează telefonul în munca de agent

O bună parte din munca unui agent imobiliar se face departe de birou: vizionări, întâlniri cu proprietarii, drumuri între două adrese. Informațiile de care ai nevoie sunt însă în CRM: ora următoarei vizionări, adresa, numărul clientului, ce ați discutat data trecută.

Când CRM-ul rămâne pe calculatorul de la birou, apar aceleași probleme:

- lead-ul nou așteaptă până seara;
- pozele făcute la proprietate rămân în galeria telefonului;
- notezi pe hârtie și treci datele în CRM mai târziu, dacă mai apuci;
- cauți adresa vizionării prin mesaje.

Cu CRM-ul pe telefon, treci datele o singură dată, acolo unde ești. Cum se împarte o zi obișnuită între apeluri, anunțuri și vizionări am descris în articolul [Cum devii agent imobiliar și cum arată o zi de lucru](/blog/cum-devii-agent-imobiliar-si-cum-arata-o-zi-de-lucru).

## Ce găsești în aplicația Habitoo

Aplicația are patru secțiuni în bara de jos: Azi, Proprietăți, Lead-uri și Clienți. Butonul „+” din aceeași bară adaugă rapid o proprietate, un contact, un lead, o cerere, o activitate sau o vizionare.

Aplicația și site-ul folosesc același cont. Ce adaugi sau schimbi pe telefon apare și pe calculator. Toate detaliile sunt pe pagina [aplicației Habitoo pentru Android](/aplicatie-mobila).

## Dimineața: programul zilei

Aplicația se deschide pe ecranul „Azi”. Sus vezi următoarea vizionare, cu ora, proprietatea și clientul, iar dedesubt programul zilei. De acolo deschizi traseul sau suni clientul dintr-o atingere. După vizionare, o bifezi ca făcută.

Uită-te pe program înainte să pleci. Dacă două vizionări sunt prea apropiate sau în zone diferite, ai timp să anunți clientul și să muți una dintre ele.

## Pe drum: lead-urile nu mai așteaptă

În secțiunea Lead-uri, lead-urile sunt grupate pe etape, așa că vezi imediat cine așteaptă un răspuns. Un lead nou îl adaugi în câteva secunde, chiar după apel, cât ai detaliile proaspete.

Lead-urile noi, potrivirile și veștile de pe portaluri apar la notificări. Nu trebuie să ajungi la birou ca să afli că a apărut un lead nou.

Din fișa clientului suni sau scrii pe WhatsApp. Detaliile și notițele sunt în același loc, deci știi ce ați vorbit înainte să formezi numărul. Mai multe despre lucrul cu lead-urile găsești pe pagina [Lead-uri](/functionalitati/lead-uri).

## La proprietate: poze și fișă, direct din telefon

Când ești la proprietate, telefonul este și aparatul foto. Din aplicație fotografiezi proprietatea sau alegi poze din galerie, apoi stabilești coperta anunțului. Pozele ajung direct în fișă, fără să le mai muți de pe telefon pe calculator.

Fă pozele la lumină naturală și în ordinea în care ai arăta locuința unui client: intrarea, camera de zi, bucătăria, dormitoarele, baia.

În secțiunea Proprietăți cauți după zonă, adresă sau referință și deschizi fișa proprietății, cu poze, detalii și lead-urile ei. Ce conține fișa vezi pe pagina [Proprietăți](/functionalitati/proprietati).

## Publicarea pe portaluri din telefon

Din fișa proprietății bifezi portalurile pe care vrei anunțul și apeși „Publică”. Dacă debifezi un portal, anunțul este retras de acolo. Înainte să apeși „Publică”, verifică prețul, localizarea și coperta, pentru că aceleași date pleacă pe toate portalurile bifate.

Un singur lucru se face înainte, pe site: portalurile se activează și se conectează din Setări. După aceea, publicarea din telefon este o bifă. Lista portalurilor este pe pagina [Integrări](/integrari), iar pașii publicării sunt descriși în articolul [Cum publici același anunț pe mai multe portaluri](/blog/publicare-anunt-pe-mai-multe-portaluri).

## După vizionare: notezi cât ești încă acolo

Cele mai multe detalii se pierd între vizionare și birou. Clientul ți-a spus ce i-a plăcut, ce l-a deranjat și când se poate hotărî. Dacă aștepți până seara, rămâi cu jumătate din informații.

Din butonul „+” adaugi pe loc ce urmează:

- **o vizionare nouă**, dacă ați stabilit deja ziua și ora;
- **o activitate**, de exemplu un apel de revenire;
- **o cerere**, când clientul îți spune ce caută de fapt;
- **un lead sau un contact**, dacă la vizionare a venit și altcineva interesat.

Vizionarea nouă intră în programul tău, iar activitățile le găsești în calendarul din aplicație.

## AI în aplicație

Funcțiile AI apar în aplicație când sunt pornite pentru agenția ta.

- **AI pentru anunțuri.** Completezi fișa cu AI, scrii titlul și descrierea cu AI și verifici anunțul înainte să-l publici.
- **Habi, asistentul AI.** Îl întrebi despre lead-urile, clienții și proprietățile tale. Când Habi propune o schimbare, nu se întâmplă nimic până nu o aprobi.

## Aplicația sau browserul telefonului

Habitoo se folosește pe telefon în două feluri, cu același cont.

Din aplicație faci ce ține de teren: vezi programul zilei, lucrezi cu lead-urile, clienții și proprietățile, adaugi poze și publici pe portaluri.

Tot din aplicație pregătești și semnezi contracte și vezi rapoartele, comisioanele și obiectivele. Pe site rămân activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract. Site-ul funcționează și în browserul telefonului, fără instalare. Detalii găsești pe pagina [Habitoo în browserul telefonului](/functionalitati/aplicatie-mobil).

## Ce pregătești pe site înainte de prima zi pe teren

1. **Conectezi portalurile.** Portalurile se activează și se conectează din Setări. După aceea le bifezi din telefon.
2. **Verifici conturile echipei.** Fiecare agent intră în aplicație cu emailul și parola lui de pe site.
3. **Completezi datele agenției.** Numele, logo-ul și telefonul se completează din Setări.

## Cinci obiceiuri pentru lucrul din telefon

- **Verifică programul înainte să pleci.** Ecranul „Azi” îți arată vizionările zilei și pe cea care urmează.
- **Adaugă lead-ul imediat după apel.** Peste două ore nu mai ții minte bugetul și zona.
- **Fă pozele și alege coperta pe loc.** Coperta este fotografia pe care clientul o vede prima.
- **Citește fișa clientului înainte să suni.** Notițele îți spun ce ați stabilit data trecută.
- **Bifează vizionarea după ce ai făcut-o.** Așa, programul rămâne la zi.

## Cum instalezi aplicația

1. Deschizi Google Play și instalezi [„Habitoo CRM imobiliar AI”](https://play.google.com/store/apps/details?id=com.rork.habitoocrm).
2. Intri cu același email și aceeași parolă ca pe site. Nu ai nevoie de un cont nou.
3. Găsești aceleași proprietăți, lead-uri, clienți și vizionări ca pe site.

Aplicația funcționează pe telefoane cu Android 8.0 sau mai nou.

### Dacă ai iPhone

Versiunea pentru iPhone este în pregătire. Până atunci, Habitoo funcționează în browserul telefonului, fără instalare, cu același cont.

## Cât costă

Aplicația se descarcă gratuit din Google Play și se folosește cu contul tău Habitoo, fără cost suplimentar. Dacă agenția ta nu are încă un cont, îl creezi pe site, iar orice agenție nouă începe cu o perioadă de probă gratuită. Planurile sunt pe pagina [Prețuri](/preturi).

Dacă abia alegi un CRM, citește și [CRM imobiliar: ghid practic pentru agenții](/blog/crm-imobiliar-ghid-practic-pentru-agentii).`,
  faq: [
    { q: "Habitoo are aplicație pentru Android?", a: "Da. Aplicația se numește „Habitoo CRM imobiliar AI”, este disponibilă în Google Play și funcționează pe telefoane cu Android 8.0 sau mai nou." },
    { q: "Am nevoie de un cont nou ca să folosesc aplicația?", a: "Nu. Intri cu același email și aceeași parolă ca pe site, iar ce adaugi pe telefon apare și pe calculator." },
    { q: "Pot adăuga poze și publica anunțuri din telefon?", a: "Da. Fotografiezi proprietatea sau alegi poze din galerie, stabilești coperta, apoi bifezi portalurile și apeși „Publică”. Portalurile se activează și se conectează din Setări, pe site." },
    { q: "Ce nu pot face din aplicație?", a: "Activarea și conectarea portalurilor, abonamentul, rolurile echipei, exporturile din rapoarte și editarea textului unui contract se fac pe site, care funcționează și în browserul telefonului." },
    { q: "Există aplicație Habitoo pentru iPhone?", a: "Versiunea pentru iPhone este în pregătire. Până atunci, Habitoo funcționează în browserul telefonului, fără instalare." },
  ],
},
{
  slug: "crm-imobiliar-pe-iphone-raspuns-rapid-la-lead-uri",
  title: "CRM imobiliar pe iPhone: cum răspunzi la un lead în primele minute",
  excerpt: "Un lead primește răspuns în primele minute doar dacă îl vezi, îl citești și îl poți suna de pe telefon. Pașii, pe iPhone: azi în browser, în curând în aplicația Habitoo.",
  category: "Vânzări",
  seo_title: "CRM imobiliar pe iPhone: răspuns rapid la lead-uri",
  seo_description: "Cum răspunzi la un lead imobiliar în primele minute, de pe iPhone: notificare, mesajul clientului, primul apel, etapa potrivită și pasul următor, în Habitoo.",
  legalNote: false,
  cover: "covers/crm-imobiliar-pe-iphone-raspuns-rapid-la-lead-uri.webp",
  readingMinutes: 6,
  content: `Ca să răspunzi la un lead în primele minute, ai nevoie de trei lucruri pe telefon: să afli că a apărut, să vezi ce a cerut clientul și să-l poți suna sau să-i poți scrie imediat. Pe iPhone, Habitoo funcționează azi în browser, cu același cont ca pe calculator. Aplicația Habitoo pentru iPhone urmează să apară în App Store.

## De ce contează primele minute

Clientul care trimite o cerere de pe un portal este în acel moment cu telefonul în mână și cu anunțul în față. De multe ori scrie și altor agenții, pentru proprietăți asemănătoare. Discuția o începe cine răspunde primul, la obiect.

După câteva ore, lucrurile se schimbă: clientul a vorbit deja cu altcineva, a uitat detaliile anunțului sau nu mai răspunde la un număr necunoscut. Un răspuns scurt, care propune un pas următor, păstrează interesul. Despre asta scriem și în articolul [De ce unele proprietăți se vând în zile, iar altele stau luni întregi](/blog/de-ce-unele-proprietati-se-vand-in-zile-iar-altele-stau-luni).

Răspunsul rapid nu înseamnă grabă. Înseamnă să ai la tine informațiile de care ai nevoie ca să suni pregătit.

## Cât de repede este „repede”

Ideal, în primele minute. Realist, până la finalul vizionării la care ești acum. Regula simplă: niciun lead nou nu rămâne fără răspuns până a doua zi.

Dacă știi că ești ocupat câteva ore, scrie un mesaj de două rânduri și spune când suni. Clientul află că cererea a ajuns la cineva și nu mai caută în altă parte din lipsă de răspuns.

## Pasul 1: afli că a apărut lead-ul

În Habitoo, cererile primite de pe portalurile conectate intră singure ca lead-uri, în etapa Nou. Nu le copiezi din email și nu le treci de mână într-un tabel. Ce portaluri trimit lead-uri vezi pe pagina [Integrări](/integrari).

Agentul responsabil de proprietate primește o notificare în Habitoo. Uită-te la notificări între două vizionări, nu doar seara, la birou. Un lead primit la prânz și văzut la ora 19 nu mai este un lead proaspăt.

Lead-urile venite pe alte căi le adaugi tu: un telefon primit direct, o recomandare, un vizitator de la o vizionare. Durează câteva secunde și merită făcut pe loc.

## Pasul 2: citești ce a cerut, înainte să suni

Deschide lead-ul și uită-te la trei lucruri:

- **mesajul clientului**, dacă lead-ul a venit de pe un portal;
- **proprietatea** despre care a întrebat, cu prețul și zona;
- **istoricul**, dacă persoana a mai vorbit cu agenția.

Un minut de citit te scutește de întrebările la care clientul a răspuns deja în mesaj. Dacă a scris că vrea să vadă apartamentul sâmbătă, îi propui din primul apel două ore libere de sâmbătă.

## Pasul 3: suni sau scrii

Sună întâi. Primul apel are trei părți scurte:

1. **Confirmi cererea.** Spui cine ești și despre ce proprietate a întrebat.
2. **Clarifici nevoia.** Zona, bugetul și termenul sunt cele trei lucruri de aflat la un cumpărător sau la un chiriaș.
3. **Propui un pas următor.** O vizionare, cu zi și oră, sau un moment în care revii cu alte variante.

Dacă nu răspunde, scrie-i un mesaj scurt, cu numele tău, proprietatea și o oră la care îl poți suna. De exemplu: „Bună ziua, am primit cererea dumneavoastră pentru apartamentul cu 2 camere din Titan. Vă pot suna azi, după ora 17?” Un mesaj fără nume și fără proprietate arată ca o reclamă și rămâne fără răspuns.

Nu trimite zece anunțuri din primul mesaj. Întreabă întâi ce caută, apoi trimite două sau trei variante care se potrivesc.

Pașii unei discuții duse până la capăt sunt descriși în articolul [De la primul apel la semnare: pașii unei vânzări bine conduse](/blog/de-la-primul-apel-la-semnare-pasii-unei-vanzari-bine-conduse).

## Pasul 4: notezi și muți lead-ul în etapa potrivită

Imediat după apel, scrie ce ai aflat: bugetul real, zona, termenul, ce i-a plăcut și ce nu. Peste două ore nu le mai ții minte, iar colegul care preia lead-ul nu are de unde să le știe.

Apoi mută lead-ul în etapa care descrie situația reală. În Habitoo sunt nouă etape: Nou, Contactat, Calificat, Vizionare, Ofertă, Negociere, Tranzacție, Câștigat și Pierdut. Pe telefon alegi etapa dintr-o selecție, iar fiecare schimbare rămâne în istoric. Un lead sunat, dar lăsat în etapa Nou, te face să-l suni a doua oară sau să-l uiți.

Mai multe despre etape găsești pe pagina [Lead-uri](/functionalitati/lead-uri).

## Pasul 5: programezi pasul următor

Un lead fără pas următor se pierde. Înainte să închizi fișa, programează ce urmează:

- **vizionarea**, dacă ați stabilit ziua și ora;
- **apelul de revenire**, dacă clientul mai are nevoie de timp;
- **trimiterea altor variante**, dacă proprietatea nu i se potrivește.

A doua zi, agenda îți spune pe cine suni și unde mergi.

## Dacă lucrezi în echipă

Fiecare lead are un agent responsabil. Când agentul este la o vizionare sau în concediu, lead-ul lui nu trebuie să aștepte. Stabiliți din timp cine răspunde în locul lui și în cât timp.

Notițele și istoricul fac predarea simplă: colegul care preia lead-ul vede ce s-a discutat și de unde continuă, fără să-l sune pe client ca să afle din nou aceleași lucruri.

## Pe iPhone, azi: Habitoo în browser

Habitoo funcționează în browserul telefonului, fără instalare. Te autentifici pe site cu același email și aceeași parolă ca pe calculator și ai aceleași lead-uri, clienți și proprietăți.

Pe telefon lucrezi cu lead-urile în listă, cu filtre după etapă, agent, sursă sau căutare, și schimbi etapa dintr-o selecție. Detalii găsești pe pagina [Habitoo în browserul telefonului](/functionalitati/aplicatie-mobil).

## În curând: aplicația Habitoo pentru iPhone

Aplicația Habitoo pentru iPhone urmează să apară în App Store. Va avea aceleași funcții ca aplicația pentru Android, care este deja în Google Play:

- lead-urile grupate pe etape, ca să vezi cine așteaptă un răspuns;
- apel sau WhatsApp dintr-o atingere, din fișa lead-ului;
- schimbarea etapei și notițe, direct din lead;
- programarea unei vizionări din lead;
- lead-urile noi, potrivirile și veștile de pe portaluri, la notificări.

Ce face aplicația, pe larg, vezi pe pagina [aplicației Habitoo](/aplicatie-mobila).

## Greșeli frecvente la primul răspuns

- **Răspunzi a doua zi.** Clientul a vorbit deja cu altcineva.
- **Suni fără să citești mesajul.** Îl întrebi ce a scris deja.
- **Nu notezi nimic după apel.** La al doilea telefon o iei de la capăt.
- **Închizi fără un pas următor.** Lead-ul rămâne în aer.
- **Lași lead-ul în etapa Nou.** Lista nu mai arată cine așteaptă cu adevărat un răspuns.

## Seara: două minute de verificare

Înainte să închizi ziua, uită-te la două lucruri. În etapa Nou nu a rămas niciun lead primit azi. Fiecare lead deschis are un pas următor, cu dată.

Dacă amândouă sunt adevărate, mâine începi cu apeluri pregătite, nu cu o listă de recuperat.`,
  faq: [
    { q: "Pot folosi Habitoo pe iPhone?", a: "Da. Habitoo funcționează în browserul telefonului, cu același cont ca pe calculator. Aplicația pentru iPhone urmează să apară în App Store." },
    { q: "Există aplicație Habitoo pentru iPhone?", a: "Aplicația pentru iPhone este în pregătire și urmează să apară în App Store. Aplicația pentru Android este deja disponibilă în Google Play." },
    { q: "Cum aflu că am primit un lead nou?", a: "Cererile primite de pe portalurile conectate intră singure ca lead-uri, iar agentul responsabil primește o notificare în Habitoo." },
    { q: "Ce fac dacă clientul nu răspunde la telefon?", a: "Îi scrii un mesaj scurt, cu numele tău, proprietatea despre care a întrebat și o oră la care îl poți suna. Notezi încercarea în lead și programezi o revenire." },
    { q: "Pot schimba etapa unui lead de pe telefon?", a: "Da. Pe telefon alegi etapa dintr-o selecție, iar fiecare schimbare rămâne în istoric." },
  ],
},
];
