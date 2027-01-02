# Trimiterea aplicației Habitoo în App Store (IP1, IP2, IP3, IP4, IP5)

Notă (GP4, 2 ianuarie 2027): în App Store Connect, versiunea aflată la verificare se numește 2.0.3, cu build-ul 3, construit din proiect ca 2.0.2. `expo/app.json` are acum versiunea **2.0.4**, aceeași pentru Google Play: unde textul de mai jos spune 2.0.2 ca versiune a următoarei urcări, următoarea urcare pleacă cu 2.0.4. Notele pentru verificator de la punctul 5 sunt scrise pentru 2.0.4.

Stare la 31 decembrie 2026 (IP3): aplicația **există** în App Store Connect cu identificatorul `ro.habitoo.crm`, iar prima versiune este în TestFlight; acești pași i-a făcut proprietarul din Lovable. Versiunea aceea a fost urcată cu numărul 1.0, pus de editor la încărcare; în proiect, `expo/app.json` are din nou **2.0.2**, la fel ca aplicația din Google Play, deci următoarea urcare pleacă cu 2.0.2. Din proiect nu s-a construit și nu s-a urcat nimic. Documentul spune ce se completează la fiecare pas. Din IP2 (31 decembrie 2026) aplicația cere acordul înainte de a trimite date la un AI extern și șterge contul din aplicație, fără tichet; versiunea din `expo/app.json` este 2.0.2. Locurile marcate `[DE COMPLETAT]` se completează de proprietar; aici nu se scriu parole.

## 1. „New App” în App Store Connect (făcut)

Aplicația a fost creată; valorile de mai jos rămân pentru verificare. Identificatorul nu se mai poate schimba.

| Câmp | Valoare |
| --- | --- |
| Platforms | iOS |
| Name | `Habitoo CRM imobiliar AI` (24 de caractere; limita este 30) |
| Primary Language | `English (U.S.)` — vezi nota de mai jos |
| Bundle ID | `ro.habitoo.crm` (se înregistrează întâi la Certificates, Identifiers & Profiles; după crearea aplicației nu mai poate fi schimbat) |
| SKU | `habitoo-crm-ios` (propus; nu este vizibil public și nu se mai schimbă) |
| User Access | Full Access |

**De ce „English (U.S.)”, deși textele sunt în română.** Fișa din proiect (`expo/store.config.json`) are un singur loc pentru texte, cheia `en-US`: formatul folosit la publicarea din Lovable nu are altă limbă. Textele din ea sunt acum în română, dar ajung la Apple în fișa „English (U.S.)”. Dacă limba principală a aplicației este tot „English (U.S.)”, App Store din România arată aceste texte, pentru că fișa principală se folosește oriunde nu există una pe limba magazinului. Dacă alegi „Romanian” ca limbă principală, fișa în română rămâne goală până copiezi tu textele în ea, de mână, în App Store Connect. Nu am putut verifica aici cum se poartă publicarea cu o limbă principală diferită, pentru că nu s-a urcat nimic.

Dacă numele „Habitoo CRM imobiliar AI” este refuzat ca deja folosit, rezerva propusă este `Habitoo CRM`.

## 2. Categorie

- Primary: **Business**
- Secondary: **Productivity**

## 3. Fișa (din `expo/store.config.json`)

| Câmp | Limită | Acum |
| --- | --- | --- |
| Titlu | 30 | 24 |
| Subtitlu | 30 | 29 — „Lead-uri, anunțuri, contracte” |
| Text promoțional | 170 | 141 |
| Descriere | 4.000 | 2.122 |
| Cuvinte cheie | 100, cu virgule | 99 |

Cuvintele cheie (IP3), cu virgulă și fără spațiu: `agent,agentie,broker,clienti,vizionari,apartamente,case,terenuri,vanzare,chirie,proprietati,semnare`. Niciunul nu apare în titlu sau în subtitlu, nu există același cuvânt la singular și la plural și nu există nume de portaluri, mărci sau concurenți. Sunt scrise fără diacritice, ca cele 99 de caractere să fie și 99 de octeți: cu diacritice, unele verificări numără octeții și câmpul pare depășit. Nu am putut verifica aici dacă Apple caută la fel cu și fără diacritice; cuvintele nu se văd în fișă.

Descrierea spune că este nevoie de un cont Habitoo existent și numește numai funcții care au ecran în aplicația de telefon. Nu conține prețuri, perioadă de probă, alte magazine, cifre despre utilizatori sau superlative; un test (`expo/lib/store-listing.test.ts`) verifică limitele și aceste reguli.

## 4. Adrese

- Privacy Policy URL: `https://www.habitoo.ro/politica-de-confidentialitate`
- Support URL: `https://www.habitoo.ro/contact`
- Marketing URL: de lăsat gol. Pagina `/aplicatie-mobila` arată și insigna Google Play, iar Apple nu acceptă trimiteri către alte magazine în fișă.

Din IP2 politica de confidențialitate are secțiunile „Funcțiile cu inteligență artificială (AI)”, „Aplicația de telefon” și „Ștergerea contului din aplicație”. Textul nou trebuie văzut de un jurist înainte de trimitere.

## 5. App Review Information

- Sign-in required: **Yes**
- User name: `contact+apple@habitoo.ro`
- Password: `[DE COMPLETAT: parola contului demo — se scrie numai în App Store Connect]`
- Contact: `[DE COMPLETAT: nume, telefon, email]`

### Contul demo (IP4, 31 decembrie 2026)

Contul `contact+apple@habitoo.ro` („Agent Demo”, rol agent) este în agenția de test „Test portal”, care are marcajul de **agenție demonstrativă**. Marcajul se vede în SuperAdmin → Agenții → „Test portal”, ca „Demo pentru verificare”. Regulile de mai jos țin de marcaj, nu de numele agenției. Agenția trebuie să aibă abonament valabil pe toată durata verificării; altfel verificatorul vede numai ecranul de blocare.

Ce date are Agent Demo (toate inventate, scrise la 31 decembrie 2026):
- 10 anunțuri din cele 99 ale agenției, trecute pe el (anunțuri fără nicio legătură cu un portal și nepublicate pe site);
- 12 lead-uri în etape diferite (2 noi, 2 contactați, 2 calificați, 2 la vizionare, ofertă, negociere, câștigat, pierdut), 8 contacte, 5 cereri care se potrivesc cu anunțurile lui;
- vizionări în fiecare zi, timp de 45 de zile de la data scrierii (una la 11:00 și, din două în două zile, una la 17:30), plus apeluri, întâlniri, sarcini, reveniri și notițe;
- 2 contracte de închiriere: „Exemplu — Contract de închiriere, Str. Exemplului nr. 10” (în lucru) și „Exemplu — Contract de închiriere semnat, Str. Modelului nr. 20” (semnat, cu PDF).

Cum se vede că sunt inventate: nume de tipul „Ioana Exemplu”, „Andrei Model”, „Maria Test”; adrese de e-mail `@example.com`; telefoane `+1 202 555 01xx` (interval rezervat, care nu aparține nimănui); fără CNP și fără acte; contractele au „Exemplu” în titlu, „(exemplu)” după fiecare nume și „(adresă de exemplu)” după fiecare adresă.

Ce este oprit pentru agenția demonstrativă, de server, cu o propoziție clară în loc de eroare (și pe site, și în aplicația Android instalată):

| Oprit | De ce |
| --- | --- |
| Publicarea, programarea și promovarea pe orice portal; activarea portalurilor și a feedurilor; postarea pe Facebook și Instagram | Anunțurile de probă nu trebuie să ajungă la public sau la un portal |
| Colaborarea cu agențiile reale: oferte, propuneri, mesaje, linkuri pentru colaboratori; chatul cu agenți din alte agenții; importul unei oferte din Colaborare în portofoliu | Verificatorul nu trebuie să poată scrie unor agenții reale |
| E-mailurile, SMS-urile și mesajele WhatsApp către clienți: „Trimite oferta”, raportul către proprietar, WhatsApp din platformă, e-mailul cu contractul semnat | Nimic nu pleacă din greșeală către o persoană reală |
| Pornirea semnării la distanță („Trimite la semnat”) | Linkurile de semnare ar pleca pe e-mail |

Merg: „Semnează pe loc” (semnarea pe ecran), retragerea unui anunț de pe un portal, Habi și funcțiile cu AI (după acord), tichetele către echipa Habitoo, Colaborarea cu agenția pereche (mai jos) și tot restul aplicației. Ofertele agenției nu apar altor agenții, iar anunțurile ei nu apar în niciun feed, în API-ul de partener sau pe o pagină publică de ofertă, oricare ar fi bifele salvate.

### Colaborarea pentru verificator (IP5, 31 decembrie 2026)

Apple cere să vadă mesajele dintre utilizatori și raportarea lor. De aceea agenția demonstrativă are o **agenție pereche**, „Agenția Model (demo)”, marcată la fel:
- nu are firmă, CUI, telefon sau e-mail și nu apare în nicio listă publică; în statisticile din SuperAdmin apare numai cu agențiile de probă incluse, la fel ca „Test portal”;
- nu are niciun cont în care se poate intra. Mesajele ei sunt semnate de „Agent Model (demo)”, un nume cu adresa `agent.model@example.com`, fără utilizator și fără parolă;
- are 4 oferte de colaborare inventate („…, exemplu”), nepublicate, cu câte două fotografii generice.

Agențiile demonstrative colaborează **numai între ele**: își văd ofertele, își trimit propuneri și mesaje, se pot raporta și bloca. Către și dinspre orice agenție reală totul rămâne oprit, pe server. Agent Demo găsește în „Colaborare”:
- la „Trimise”, o propunere a lui pentru „Apartament 2 camere luminos, exemplu”, cu 4 mesaje;
- la „Primite”, o propunere a agenției pereche pentru un anunț al lui, cu 3 mesaje.

În meniul „…” al propunerii, Agent Demo vede „Raportează” și rândul „Blochează agenția: doar administratorul”. Blocarea o face administratorul agenției (`contact@habitoo.ro`). O raportare făcută din contul demo apare în SuperAdmin → Suport ca tichet cu „[demo]” la începutul subiectului și nu trimite e-mail în căsuța platformei.

„Refă datele demo” reface și aceste date: ofertele, cele două propuneri cu mesajele lor (ce a scris verificatorul între timp dispare) și ridică o blocare dintre cele două agenții. Tichetele deschise prin raportare rămân; se închid de mână.

Notele interne ale anunțurilor: într-un cont demonstrativ, nota internă care conține un link (de exemplu către anunțul de origine al unui anunț importat) nu se afișează și nu se pierde la salvare. La 31 decembrie 2026, cele 10 anunțuri ale lui Agent Demo nu aveau nicio notă internă.

Două limite de știut:
- butoanele „WhatsApp” și de apel de pe telefon deschid aplicația WhatsApp sau telefonul verificatorului, nu trec prin server; de aceea contactele au numere care nu aparțin nimănui;
- vizionările acoperă 45 de zile de la ultima refacere. Dacă verificarea întârzie, apasă „Refă datele demo” înainte de a trimite.

„Refă datele demo” (SuperAdmin → Agenții → „Test portal” → „Date demo”) apare numai la agenția marcată și cere confirmare. Șterge și scrie din nou datele de mai sus, cu vizionări pe următoarele 45 de zile, reface documentul contractului semnat și anulează cererea de ștergere a contului, dacă există. Anunțurile agenției și ce a adăugat altcineva între timp rămân neatinse.

Din IP2, „Șterge contul” chiar închide contul, și pentru Agent Demo, ca pentru orice agent. De aceea:
- contul demo este un **agent** al agenției demo, nu singurul ei administrator; altfel o ștergere de probă a verificatorului ar opri toată agenția demo;
- dacă verificatorul șterge contul demo, apasă „Refă datele demo”: cererea este anulată și contul poate intra din nou. Se poate anula și din SuperAdmin → Utilizatori, la „Cereri de ștergere a contului”. Fără anulare, contul se șterge după 29 de zile;
- contul demo nu are dat acordul pentru AI: verificatorul trebuie să vadă ecranul de acord la prima funcție cu AI.

### Notes (în engleză, de lipit ca atare)

Câmpul „Notes” din App Store Connect acceptă cel mult 4.000 de caractere. Textul de mai jos are 3571 de caractere, cu spații cu tot; un test (`src/lib/review-demo/app-store-notes.test.ts`) îl oprește la 3.600, ca să rămână loc pentru un rând adăugat de mână. Se lipește tot ce este între cele două linii de marcaj, fără ele.

**Numai pentru versiunea 2.0.4 (GP4).** Din HM2, Habi nu mai este în grila de pe Acasă: se deschide din bula din colțul din dreapta jos, iar notele de mai jos spun asta. Build-ul aflat acum la verificare (versiunea 2.0.3 din App Store Connect, build 3) are încă Habi în grilă, deci pentru el rămân notele deja scrise în App Store Connect, cu rândul „6. "Habi" (Home grid): the AI assistant. …”. Notele de aici se lipesc abia când se trimite la verificare un build 2.0.4.

```text
Habitoo is a CRM for real estate agencies in Romania, a companion to the Habitoo web platform. The interface is in Romanian. Agencies create their accounts on the website and add their own agents; there is no sign-up, no purchase and no payment link in the app.

DEMO ACCOUNT
Sign in with the account above: an agent of a demonstration agency. Its leads, clients, viewings and contracts are fictional and marked as such (names like "Ioana Exemplu", example.com e-mails, reserved +1 202 555 01xx phones, no ID numbers). The properties are sample listings. The calendar has a viewing every day.
To keep this data away from real people, the server refuses for this agency, with a clear message: publishing or promoting listings on property portals, e-mail/SMS/WhatsApp to clients, remote contract signing, and any contact with real agencies. Everything else works, including on-screen signing ("Semnează pe loc") and the AI functions.

WHAT TO TRY
1. "Acasă" (Home): today's figures and the grid of functions.
2. "Lead-uri": open a lead, move it to the next stage, add a note.
3. "Proprietăți": open a listing, see its photos and details.
4. "Calendar": the viewings of the day.
5. "Contracte" (Home grid): open a contract and its PDF.
6. Habi, the AI assistant: the robot bubble in the bottom-right corner (not in the grid). It only proposes actions; nothing is saved until "Aprobă".

MESSAGES, REPORTING AND BLOCKING
"Colaborare" (Home grid) is a closed network of agencies that use Habitoo; each agency is approved by our team after a check in the public tax registry. An agent proposes a client for another agency's listing, and the two agencies exchange text messages inside that proposal. Only they see it. There are no public profiles, posts or comments.
The demo agency is paired with a second demonstration agency, "Agenția Model (demo)", so you can try this without reaching real agencies: Home > "Colaborare" > "Trimise" or "Primite" > open a proposal, read and send messages, then tap "..." (top right):
- "Raportează" (Report): pick a reason, add details. The report reaches our team as a support ticket with a link to the proposal; we review it and can suspend the agency. The reported agency is not notified.
- "Blochează agenția" (Block agency): for the agency administrator; an agent is told who can do it. It stops new proposals and messages both ways and hides each agency's listings from the other. History stays visible; the same menu lifts the block. Enforced on the server.

THIRD-PARTY AI AND CONSENT (5.1.2(i))
Habi, ID document reading, listing texts, summaries, "Studio AI" and "Floor Planner" send data to Google (Gemini), Mistral AI and fal. Before the first use the app shows "Acord pentru AI": what is sent, to whom and why, with "Accept" / "Nu acum". Without consent nothing is sent and the rest of the app works; the server refuses too. Withdraw: "Cont" > "Acord pentru AI" > "Retrage acordul".

ACCOUNT DELETION (5.1.1(v))
"Cont" (initials, top right of Home) > "Șterge contul". The user re-enters the password and confirms; access closes at once on all devices and personal data is deleted within 30 days. Agency business records stay with the agency. If you delete the demo account, we will restore it.

PERMISSIONS
Camera and Photos: only when adding listing photos or photographing an ID for a contract (read once, not stored). Notifications: only if viewing reminders are turned on. No location, contacts, microphone or tracking. Sign-in on iPhone: e-mail and password only. Encryption: HTTPS only (ITSAppUsesNonExemptEncryption = NO).
```

## 6. Clasificarea de vârstă (Age Rating)

La toate întrebările despre conținut răspunsul este **None / No**: violență, conținut sexual sau nuditate, limbaj vulgar, alcool, tutun, droguri, jocuri de noroc (reale sau simulate), teme mature ori de groază, informații medicale, concursuri.

- Unrestricted Web Access: **No** (aplicația deschide numai pagini Habitoo și linkul anunțului original).
- **Messaging and Chat: Yes** (IP3). În „Colaborare”, două agenții își scriu mesaje în propunerea unui client. Mesajele le văd numai cele două agenții. Din ecranul propunerii, orice utilizator poate raporta propunerea echipei Habitoo, iar administratorul agenției poate bloca cealaltă agenție.
- **User-Generated Content: No** (IP3). Motivul: în aplicație nu există conținut publicat pentru public sau pentru toți utilizatorii — nu există profiluri publice, postări, comentarii, fotografii sau clipuri distribuite între utilizatori. Ofertele din „Colaborare” sunt anunțuri de lucru ale unor agenții verificate de echipa Habitoo, arătate numai celorlalte agenții din rețea, iar mesajele sunt private, între două agenții, și sunt declarate la „Messaging and Chat”. De știut: dacă Apple socotește ofertele din „Colaborare” drept conținut creat de utilizatori, măsurile cerute există deja (raportare, blocare, verificare de către echipa Habitoo), iar răspunsul se schimbă în „Yes” fără nicio modificare în aplicație.
- Dacă formularul întreabă despre un asistent AI: **Yes** — Habi răspunde din datele agenției și propune acțiuni pe care utilizatorul le aprobă.
- Made for Kids: **No**.

Vârsta aleasă de proprietar: **16+** (IP3). Răspunsurile de mai sus dau singure o vârstă mai mică; 16+ se alege la pasul în care Apple lasă dezvoltatorul să ridice vârsta față de cea calculată. Aplicația este un instrument de lucru pentru agenți imobiliari și are mesaje între agenții. Formularul Apple se schimbă din când în când; unde apare o întrebare care nu este mai sus, se răspunde după ce face aplicația, nu după acest tabel.

## 7. App Privacy

Dedus din ce trimite aplicația de telefon către serverele Habitoo (ecranele din `expo/app`, operațiile din `src/routes/api/public/mobile`). Aplicația nu are reclame, nu are instrumente de analiză sau de raportare a erorilor de la terți și nu urmărește utilizatorul în alte aplicații.

- **Data used to track you:** niciuna. „Tracking”: **No**.
- **Date trimise unor terți:** din IP2 se declară că funcțiile cu AI trimit date la Google (Gemini), Mistral AI și fal, numai la cererea utilizatorului, numai după acordul lui din aplicație și numai pentru funcția cerută („App Functionality”). Nu sunt folosite pentru reclame sau urmărire. În formularul Apple, tipurile de date de mai jos rămân aceleași; trimiterea către un furnizor care lucrează numai pentru funcția cerută nu este „tracking”. Dacă formularul întreabă separat despre „third-party AI”, răspunsul este **Yes**, cu acord cerut în aplicație.
- **Do you collect data from this app?** **Yes**.

| Tip de date (Apple) | Se colectează | Ce anume | Legat de identitate | Scop |
| --- | --- | --- | --- | --- |
| Contact Info — Name | Da | numele agentului; numele clienților introduse de agent | Da | App Functionality |
| Contact Info — Email Address | Da | emailul de cont; emailurile clienților | Da | App Functionality |
| Contact Info — Phone Number | Da | telefonul agentului; telefoanele clienților | Da | App Functionality |
| Contact Info — Physical Address | Da | adresele proprietăților; adresa din contract | Da | App Functionality |
| User Content — Photos or Videos | Da | fotografiile anunțurilor, imaginile din Studio AI și Floor Planner, imaginile atașate la tichete; fotografia actului este citită și nu se păstrează | Da | App Functionality |
| User Content — Emails or Text Messages | Da | mesajele pe care agențiile și le scriu în propunerile din „Colaborare” și mesajul scris la o propunere (IP3) | Da | App Functionality |
| User Content — Customer Support | Da | tichetele către echipa Habitoo, inclusiv raportările din „Colaborare” (motivul și detaliile scrise) | Da | App Functionality |
| User Content — Other User Content | Da | notițe, lead-uri, cereri, contracte, conversația cu Habi, acordul pentru AI (data și versiunea textului), cererea de ștergere a contului, propunerile din „Colaborare” (numele clientului propus) și blocările dintre agenții | Da | App Functionality |
| Identifiers — User ID | Da | identificatorul contului | Da | App Functionality |
| Financial Info — Other Financial Info | Da | comisioanele trecute de agent | Da | App Functionality |
| Sensitive Info | Nu | — | — | — |
| Location (Precise / Coarse) | Nu | aplicația nu cere locația | — | — |
| Contacts (agenda telefonului) | Nu | aplicația nu citește agenda | — | — |
| Health & Fitness, Browsing History, Search History, Purchases | Nu | — | — | — |
| Identifiers — Device ID | Nu | nu există notificări trimise de server și niciun identificator de reclame | — | — |
| Usage Data, Diagnostics | Nu | fără analiză și fără raportare de erori în aplicație | — | — |

Verificat din nou după cod la IP3 (`expo/package.json`, `expo/lib`, `expo/app`, `src/routes/api/public/mobile`): aplicația nu are nicio bibliotecă de analiză, de reclame sau de raportare a erorilor; nu cere și nu trimite un identificator de notificări (mementourile sunt locale); nu cere locația, agenda sau microfonul. Fiecare cerere către server poartă versiunea aplicației și platforma (iOS sau Android), fără identificator de dispozitiv.

De hotărât de proprietar, pentru că ține de declarația lui, nu de cod:
- Serverul ține jurnale de acces și de activitate ale contului (politica de confidențialitate le numește la „Date tehnice”). Declarația de mai sus nu le trece la „Usage Data” sau „Diagnostics”, fiindcă aplicația nu măsoară cum este folosită; o declarație mai prudentă adaugă **Usage Data — Product Interaction**, legat de identitate, scop „App Functionality”.
- CNP-ul, seria și numărul actului de identitate ajung la server când se creează un contract (nu rămân pe telefon). Apple nu are un tip „act de identitate”; l-am trecut la **Other User Content**. Dacă vrei o declarație mai prudentă, adaugă și **Other Data**.
- Datele sunt ale agenției și ale clienților ei, introduse de agent. Declarația de mai sus le socotește „colectate”, fiindcă ajung pe serverele Habitoo.
- Ce primește fiecare furnizor AI (din `src/lib/ai-consent.ts`, același text ca pe ecranul de acord): Google (Gemini) — texte și date din CRM, fotografia actului de identitate, fotografii și schițe; Mistral AI — aceleași texte și date din CRM, numai când Gemini nu răspunde, fără contracte și acte; fal — fotografia aleasă în Studio AI. Despre ce fac furnizorii cu datele (păstrare, antrenare, locul prelucrării) proiectul nu conține nicio dovadă: răspunsurile acelea se iau din contractele și documentația fiecărui furnizor.

## 8. Declarația de criptare

`ITSAppUsesNonExemptEncryption` este `false` în `expo/app.json`. Pe ce se bazează:
- toată comunicarea este prin HTTPS, cu criptarea sistemului;
- sesiunea este cifrată cu AES-GCM prin `expo-crypto`, care folosește criptarea din iOS, iar cheia stă în Keychain (`expo-secure-store`);
- `expo-crypto` mai este folosit numai pentru identificatori aleatori și un rezumat SHA-256;
- în pachetele aplicației nu există nicio bibliotecă de criptare proprie (un test verifică lista).

Dacă se adaugă vreodată o bibliotecă de criptare, valoarea trebuie revăzută.

## 9. Ce s-a verificat față de regulile Apple

Reparat, pentru că ar fi dus la respingere:
- **Ștergerea contului (5.1.1(v)).** Pe iPhone, în Cont, rândul „Șterge contul” explică urmările, cere parola din nou și o confirmare, apoi închide accesul pe loc, pe toate dispozitivele; datele personale ale contului se șterg în cel mult 30 de zile, cu un e-mail la confirmare și unul la final (IP2; în IP1 era doar un tichet). Singurul administrator confirmă separat, scriind numele agenției. Un cont de administrator al platformei nu se poate șterge din aplicație. Aplicația de Android nu are rândul.
- **Acordul pentru AI (5.1.2(i)).** Înainte de prima trimitere de date la un AI extern apare ecranul „Acord pentru AI”, cu datele trimise, furnizorii pe nume și scopul; fără „Accept” nu pleacă nimic, iar serverul refuză și el cererile versiunilor noi fără acord. Acordul se retrage din Cont.

- **Mesajele dintre agenții (1.2).** În „Colaborare”, ecranul propunerii are meniul „…” cu „Raportează” (tichet către echipa Habitoo, cu motivul ales și legătura spre propunere) și, pentru administratorul agenției, „Blochează agenția” / „Deblochează agenția” (IP3). Blocarea oprește propunerile și mesajele noi în ambele sensuri și ascunde ofertele; istoricul rămâne. Regula este în baza de date, deci se aplică și pe site și în aplicația de Android deja instalată, care primește propoziția „Colaborarea cu această agenție este oprită…” în locul unei erori.

Verificat, fără schimbări:
- Permisiuni: camera și fotografiile au explicație; microfonul este oprit; notificările se cer numai la pornirea mementourilor; nu se cer locația sau agenda.
- Nicio trimitere către Android sau Google Play în ecrane.
- Niciun buton sau link de cumpărare a abonamentului.
- „Continuă cu Google” nu apare pe iPhone, deci nu este nevoie de „Sign in with Apple”.
- Intrarea în cont este obligatorie la deschidere; aplicația este legată de cont, ceea ce regulile permit.
- Niciun ecran marcat „în curând” în cod. Nu am deschis fiecare ecran pe un iPhone; ecranul nou a fost verificat numai în previzualizarea din browser, cu date inventate.

Doar de știut (nu duc sigur la respingere, deci nu au fost schimbate):
- Ștergerea definitivă a datelor unui cont de agent pornește singură în ziua 29, ca să se încheie în termenul de 30 de zile; a unei agenții întregi o face echipa Habitoo din SuperAdmin, după verificare.
- Ecranele noi au fost verificate numai în previzualizarea din browser, nu pe un iPhone.
- Când abonamentul agenției a expirat, aplicația arată propoziția de pe site, cu „Sună la … pentru activare”. Este text, fără link de plată.
- La limita de conturi a planului, administratorul vede „Pentru mai multe conturi, alege planul …”. Este text, fără link și fără preț.
- „Setări agenție” spune că abonamentul și plățile se fac pe site, fără link.
- Pe iPhone butoanele WhatsApp deschid aplicația WhatsApp, iar dacă nu pornește, pagina wa.me.

## 10. Capturi de ecran pentru iPhone

În `expo/assets/app-store/` sunt 6 capturi noi (IP3, 31 decembrie 2026), toate de 1290 × 2796 (mărimea de 6,9 inci cerută de Apple), pe tema luminoasă, în ordinea din magazin:

| Fișier | Ecran |
| --- | --- |
| `screenshot-1.png` | Acasă: cele trei cifre ale zilei și grila de funcții |
| `screenshot-2.png` | Un anunț: poza, prețul, datele și descrierea |
| `screenshot-3.png` | Lead-uri, pe etapa „Contactați” |
| `screenshot-4.png` | Un contract, cu părțile și starea semnăturilor |
| `screenshot-5.png` | Habi, cu o întrebare și răspunsul lui |
| `screenshot-6.png` | Calendarul, cu activitățile zilei |

Sunt ecrane ale aplicației de azi, deschise în modul cu date inventate (`lovable-sample-data=1`): Ana Exemplu, Agenția Exemplu, Cristina Mostră, example.com, 0755 550 …. Nu apar persoane reale, contul proprietarului, sigle de portaluri sau nume de mărci; lista de lead-uri este arătată pe o etapă, pentru că pe cardurile lead-urilor noi butonul se numește „WhatsApp”. Fotografiile de imobile sunt cele generice din aplicație. Aceleași fișiere sunt și în Files, în colecția „App Store screenshots”.

De știut: capturile au fost făcute în previzualizarea din browser a aplicației (Quick view), la 430 × 932 și densitate 3, nu pe un iPhone sau pe simulator, pentru că în acest pas nu s-a construit nicio versiune. De aceea sus nu apar ora și bateria.

## 11. Ordinea pașilor rămași

1. Făcut: `ro.habitoo.crm` este înregistrat, aplicația există în App Store Connect, prima versiune este în TestFlight.
2. Publică site-ul (regulile de raportare și blocare stau pe server), apoi din Lovable: Publish → App Store → „Upload to TestFlight”, ca în TestFlight să ajungă versiunea 2.0.2, cu meniul din „Colaborare”. O urcare nu publică aplicația.
3. Făcut (IP4, IP5): agenția demo este „Test portal”, marcată ca demonstrativă, cu datele inventate pe contul `contact+apple@habitoo.ro` și cu agenția pereche „Agenția Model (demo)” pentru mesaje, raportare și blocare. Rămâne de scris parola în App Store Connect și, chiar înainte de trimitere, „Refă datele demo”.
4. Completează în App Store Connect: categoria, vârsta (16+, „Messaging and Chat” Yes, „User-Generated Content” No), App Privacy, notele pentru verificator și capturile de la punctul 10.
5. Trimite la verificare din App Store Connect.
