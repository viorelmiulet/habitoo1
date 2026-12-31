# Trimiterea aplicației Habitoo în App Store (IP1, IP2)

Stare la 31 decembrie 2026: aplicația **nu** a fost creată în App Store Connect, identificatorul nu a fost înregistrat la Apple și nu a fost construită sau urcată nicio versiune. Documentul spune ce se completează la fiecare pas. Din IP2 (31 decembrie 2026) aplicația cere acordul înainte de a trimite date la un AI extern și șterge contul din aplicație, fără tichet; versiunea din `expo/app.json` este 2.0.2. Locurile marcate `[DE COMPLETAT]` se completează de proprietar; aici nu se scriu parole.

## 1. „New App” în App Store Connect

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
| Cuvinte cheie | 100, cu virgule | 100 |

Descrierea spune că este nevoie de un cont Habitoo existent și numește numai funcții care au ecran în aplicația de telefon. Nu conține prețuri, perioadă de probă, alte magazine, cifre despre utilizatori sau superlative; un test (`expo/lib/store-listing.test.ts`) verifică limitele și aceste reguli.

## 4. Adrese

- Privacy Policy URL: `https://www.habitoo.ro/politica-de-confidentialitate`
- Support URL: `https://www.habitoo.ro/contact`
- Marketing URL: de lăsat gol. Pagina `/aplicatie-mobila` arată și insigna Google Play, iar Apple nu acceptă trimiteri către alte magazine în fișă.

Din IP2 politica de confidențialitate are secțiunile „Funcțiile cu inteligență artificială (AI)”, „Aplicația de telefon” și „Ștergerea contului din aplicație”. Textul nou trebuie văzut de un jurist înainte de trimitere.

## 5. App Review Information

- Sign-in required: **Yes**
- User name: `[DE COMPLETAT: emailul contului demo]`
- Password: `[DE COMPLETAT: parola contului demo — se scrie numai în App Store Connect]`
- Contact: `[DE COMPLETAT: nume, telefon, email]`

Contul demo trebuie să fie al unei agenții de probă cu date inventate (lead-uri, proprietăți, o vizionare în ziua verificării, un contract), cu abonament valabil pe toată durata verificării. Dacă abonamentul agenției demo expiră, verificatorul vede numai ecranul de blocare.

Din IP2, „Șterge contul” chiar închide contul. De aceea:
- contul demo trebuie să fie un **agent** al agenției demo, nu singurul ei administrator; altfel o ștergere de probă a verificatorului oprește toată agenția demo;
- dacă verificatorul șterge contul demo, cererea apare în SuperAdmin → Utilizatori, la „Cereri de ștergere a contului”, și se anulează de acolo cu „Anulează cererea”; contul redevine activ imediat. Fără anulare, contul se șterge după 29 de zile;
- contul demo nu are dat acordul pentru AI: verificatorul trebuie să vadă ecranul de acord la prima funcție cu AI.

### Notes (în engleză, de lipit ca atare)

```text
Habitoo is a CRM for real estate agencies in Romania. The app is a companion to the Habitoo web
platform: agents use it to work with their existing agency account. The interface is in Romanian.

SIGN IN
Accounts are created by agencies on the Habitoo website and each agency adds its own agents. There
is no sign-up in the app and nothing is sold in the app: no in-app purchases, no subscriptions and
no links to payment pages. Please sign in with the demo account above. It belongs to a demo agency
that holds only fictional leads, clients, properties and contracts.

WHAT TO TRY
1. "Acasă" (Home): today's figures (new leads, viewings today, contracts to sign) and the grid of
   functions.
2. "Lead-uri" (Leads): open a lead, move it to the next stage, add a note.
3. "Proprietăți" (Properties): open a property, see its photos and details.
4. "+" in the tab bar: add a lead or a contact.
5. "Contracte" (Contracts) in the Home grid: open a contract and its PDF.
6. "Habi" in the Home grid: the AI assistant. It answers from the agency's own data and only
   proposes actions; nothing is saved or sent until the user taps "Aprobă" (Approve).

PERMISSIONS
- Camera and Photos are requested only when the user adds photos to a listing or photographs an ID
  document for a contract. The ID photo is read once and is not stored.
- Notifications are requested only if the user turns on viewing reminders in "Setări notificări".
  They are local reminders.
- The app does not use location, contacts, the microphone or tracking.

THIRD-PARTY AI AND CONSENT (GUIDELINE 5.1.2(i))
Some functions send data to third-party AI services: the assistant "Habi", reading an ID document
for a contract, listing descriptions and text correction, filling a listing from text and photos,
lead and client summaries, "Studio AI" and "Floor Planner".
Before the first use of any of them the app shows the screen "Acord pentru AI" (AI consent). It
states what data is sent, who receives it (Google - Gemini, Mistral AI, fal) and for what purpose,
with the buttons "Accept" and "Nu acum" (Not now) and a link to the privacy policy.
- Without consent nothing is sent to any AI service and the rest of the app works normally; a
  contract can be filled in by hand.
- The consent is stored per user with its date and the version of the text, and the server also
  refuses AI requests from this app without it.
- The user can withdraw it at any time: "Cont" (Account) > "Acord pentru AI" > "Retrage acordul".
To see it: open "Habi" from the Home grid and send a message, or open "Cont" > "Acord pentru AI".

ACCOUNT DELETION (GUIDELINE 5.1.1(v))
"Cont" (Account: the initials at the top right of Home) > "Șterge contul" (Delete account). The
deletion is started and completed inside the app; no support request is involved.
1. The screen explains the consequences and the deadline.
2. The user types the account password again and ticks the confirmation.
3. On confirmation, access is closed immediately on all devices and the app signs out. The personal
   data of the account is deleted within 30 days; the user receives an e-mail on confirmation and
   another when the deletion is complete.
The agency's business records (listings, clients, leads, contracts) belong to the agency and pass
to the agency administrator. If the user is the only administrator of an agency, the screen says
that the request closes the whole agency and asks the user to type the agency's name; the agency's
data is then deleted by the Habitoo team after verification, within the same 30 days. Records that
the law requires us to keep (for example accounting documents) are kept for the legal period, and
the screen says so.
The demo account is an agent of a demo agency. If you delete it during review we will restore it;
please tell us if you need it again.

SIGN-IN METHODS
Email and password only on iPhone. No third-party sign-in is offered on iOS.

ENCRYPTION
The app uses only HTTPS and the encryption provided by iOS (ITSAppUsesNonExemptEncryption = NO).
```

## 6. Clasificarea de vârstă (Age Rating)

La toate întrebările despre conținut răspunsul este **None / No**: violență, conținut sexual sau nuditate, limbaj vulgar, alcool, tutun, droguri, jocuri de noroc (reale sau simulate), teme mature ori de groază, informații medicale, concursuri.

- Unrestricted Web Access: **No** (aplicația deschide numai pagini Habitoo și linkul anunțului original).
- User-generated content afișat public altor utilizatori: **No** (datele rămân în agenție; nu există profil public, comentarii sau mesaje între utilizatori în aplicație).
- Messaging / chat între utilizatori: **No** (tichetele ajung numai la echipa Habitoo; WhatsApp se deschide în aplicația WhatsApp).
- Dacă formularul întreabă despre un asistent AI: **Yes** — Habi răspunde din datele agenției și propune acțiuni pe care utilizatorul le aprobă.
- Made for Kids: **No**.

Rezultat așteptat: **4+**. Formularul Apple se schimbă din când în când; unde apare o întrebare care nu este mai sus, se răspunde după ce face aplicația, nu după acest tabel.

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
| User Content — Customer Support | Da | tichetele către echipa Habitoo | Da | App Functionality |
| User Content — Other User Content | Da | notițe, lead-uri, cereri, contracte, conversația cu Habi, acordul pentru AI (data și versiunea textului), cererea de ștergere a contului | Da | App Functionality |
| Identifiers — User ID | Da | identificatorul contului | Da | App Functionality |
| Financial Info — Other Financial Info | Da | comisioanele trecute de agent | Da | App Functionality |
| Sensitive Info | Nu | — | — | — |
| Location (Precise / Coarse) | Nu | aplicația nu cere locația | — | — |
| Contacts (agenda telefonului) | Nu | aplicația nu citește agenda | — | — |
| Health & Fitness, Browsing History, Search History, Purchases | Nu | — | — | — |
| Identifiers — Device ID | Nu | nu există notificări trimise de server și niciun identificator de reclame | — | — |
| Usage Data, Diagnostics | Nu | fără analiză și fără raportare de erori în aplicație | — | — |

De hotărât de proprietar, pentru că ține de declarația lui, nu de cod:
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

În `expo/assets/app-store/` sunt 4 capturi, toate de 1290 × 2796 (mărimea de 6,9 inci cerută de Apple), făcute între 19 și 21 decembrie 2026, cu date inventate (Ioana Model, Mihai Demo, example.com, 0755 550 …).

**Nu arată versiunea de azi.** Au fila „Azi” și bara de jos veche; din 29 decembrie prima pagină este „Acasă”, cu cele trei cifre și grila de pictograme, iar bara are „+” auriu în mijloc. Lipsesc și contractele, Habi și eticheta „2.0”. Trebuie refăcute înainte de trimitere; în IP1 și IP2 nu au fost atinse.

## 11. Ordinea pașilor rămași

1. Înregistrează `ro.habitoo.crm` și creează aplicația cu valorile de la punctul 1.
2. Pregătește agenția demo, cu un cont de agent pentru verificator, și completează contul la punctul 5.
3. Reface capturile (punctul 10).
4. Publică site-ul, apoi din Lovable: Publish → App Store → „Upload to TestFlight”. O urcare nu publică aplicația; trimiterea la verificare se face din App Store Connect.
5. Completează în App Store Connect: categoria, vârsta, App Privacy, notele pentru verificator.
