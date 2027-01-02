# Google Play — „Siguranța datelor” pentru aplicația de Android (GP3)

Scris la 2 ianuarie 2027, pentru versiunea 2.0.4 (`com.rork.habitoocrm`). Acum pagina din Google Play spune „Nu au fost colectate date”, ceea ce nu este adevărat: aplicația trimite pe serverele Habitoo tot ce introduce agentul.

Răspunsurile pornesc de la tabelul App Privacy din `docs/app-store-trimitere.md` (punctul 7) și au fost verificate din nou în cod: pachetele din `expo/package.json`, ecranele din `expo/app`, `expo/lib` și operațiile din `src/routes/api/public/mobile`. Nimic nu a fost completat în Google Play din proiect.

Numele secțiunilor și ale tipurilor sunt cele din formularul Google în engleză (Play Console → App content → Data safety). Formularul se schimbă din când în când: unde apare o întrebare care nu este mai jos, se răspunde după ce face aplicația, nu după acest tabel.

## Ce s-a verificat în cod

- Nu există nicio bibliotecă de reclame, de analiză sau de raportare a erorilor.
- Aplicația nu cere locația, agenda telefonului, calendarul telefonului sau microfonul (`microphonePermission: false`). Dictarea se face cu tastatura telefonului, nu prin aplicație.
- Camera și fotografiile se folosesc numai când agentul alege să adauge o poză; se aleg numai imagini, nu clipuri.
- Notificările sunt mementouri locale, programate pe telefon. Aplicația nu cere și nu trimite un identificator de notificări sau de dispozitiv.
- Fiecare cerere poartă versiunea aplicației și platforma („android”), fără identificator de dispozitiv.
- Toate cererile merg prin HTTPS.
- Sesiunea stă pe telefon, în spațiul protejat al sistemului (`expo-secure-store`).
- „Continuă cu Google” se face într-o pagină Habitoo deschisă în browser, nu în aplicație.
- Butoanele de apel, WhatsApp, e-mail și traseu deschid alte aplicații de pe telefon, la apăsarea agentului; aplicația nu le trimite ea date în fundal.
- Funcțiile cu AI trimit date, prin serverul Habitoo, la Google (Gemini), Mistral AI și fal, numai la cererea utilizatorului și, de la 2.0.2, numai după acordul lui din aplicație.

## 1. Întrebările de început

| Întrebare | Răspuns | Pe ce se bazează |
| --- | --- | --- |
| Does your app collect or share any of the required user data types? | **Yes** | datele introduse de agent ajung pe serverele Habitoo |
| Is all of the user data collected by your app encrypted in transit? | **Yes** | numai HTTPS |
| Do you provide a way for users to request that their data is deleted? | **Yes** — adresa: `https://www.habitoo.ro/politica-de-confidentialitate#stergerea-contului` | din DA6 (versiunea 2.0.4), aplicația de Android are Cont → „Șterge contul”; fără aplicație, cererea se trimite la `contact@habitoo.ro`; ambele căi sunt descrise la adresa dată |
| Account creation: does the app let users create an account? | **întrebare pentru proprietar** (vezi 4.2) | în aplicație nu se creează conturi; ele se fac pe site |

## 2. Tipurile de date, unul câte unul

Pentru fiecare tip declarat ca „Da”: **Collected: Yes**; **Shared: No** (vezi 4.3); **Processed ephemerally: No**, dacă nu scrie altfel; scop: **App functionality**. „Obligatoriu” înseamnă „Data collection is required (users can't turn off)”; „Opțional” înseamnă „Users can choose whether this data is collected”.

### Location
| Tip | Se colectează | De ce |
| --- | --- | --- |
| Approximate location | Nu | aplicația nu cere locația |
| Precise location | Nu | la fel |

### Personal info
| Tip | Se colectează | Ce anume | Obligatoriu sau opțional | Scop |
| --- | --- | --- | --- | --- |
| Name | Da | numele agentului; numele clienților introduse de agent | Obligatoriu | App functionality, Account management |
| Email address | Da | e-mailul de cont; e-mailurile clienților | Obligatoriu | App functionality, Account management |
| User IDs | Da | identificatorul contului | Obligatoriu | App functionality, Account management |
| Address | Da | adresele proprietăților; adresa părților dintr-un contract | Opțional | App functionality |
| Phone number | Da | telefonul agentului; telefoanele clienților | Opțional | App functionality |
| Race and ethnicity | Nu | — | — | — |
| Political or religious beliefs | Nu | — | — | — |
| Sexual orientation | Nu | — | — | — |
| Other info | Da | datele din actul de identitate scrise într-un contract (CNP, serie și număr, data nașterii când apare); ajung la server și nu rămân pe telefon | Opțional | App functionality |

### Financial info
| Tip | Se colectează | Ce anume | Obligatoriu sau opțional | Scop |
| --- | --- | --- | --- | --- |
| User payment info | Nu | în aplicație nu se plătește nimic | — | — |
| Purchase history | Nu | — | — | — |
| Credit score | Nu | — | — | — |
| Other financial info | Da | comisioanele trecute de agent; sumele din contracte | Opțional | App functionality |

### Health and fitness
Health info: **Nu**. Fitness info: **Nu**.

### Messages
| Tip | Se colectează | Ce anume | Obligatoriu sau opțional | Scop |
| --- | --- | --- | --- | --- |
| Emails | Nu | aplicația nu citește și nu trimite e-mailuri | — | — |
| SMS or MMS | Nu | — | — | — |
| Other in-app messages | Da | mesajele dintre agenții din propunerile din „Colaborare”; tichetele către echipa Habitoo, cu raportările | Opțional | App functionality |

### Photos and videos
| Tip | Se colectează | Ce anume | Obligatoriu sau opțional | Scop |
| --- | --- | --- | --- | --- |
| Photos | Da | fotografiile anunțurilor, imaginile alese pentru Studio AI și Floor Planner, imaginile atașate la tichete. Fotografia actului de identitate este citită și nu se păstrează (pentru ea: „processed ephemerally”) | Opțional | App functionality |
| Videos | Nu | aplicația nu încarcă clipuri; clipurile din „Clipurile mele” sunt făcute pe server din fotografii | — | — |

### Audio files
Voice or sound recordings: **Nu** (microfonul nu este cerut). Music files: **Nu**. Other audio files: **Nu**.

### Files and docs
Files and docs: **Nu**. Aplicația nu încarcă fișiere de pe telefon în afara fotografiilor; documentele PDF sunt făcute de server.

### Calendar
Calendar events: **Nu**. Aplicația nu citește calendarul telefonului. Vizionările și activitățile scrise în Habitoo sunt declarate la „Other user-generated content”.

### Contacts
Contacts: **Nu**. Aplicația nu citește agenda telefonului. Vezi 4.4 pentru clienții introduși de agent.

### App activity
| Tip | Se colectează | Ce anume | Obligatoriu sau opțional | Scop |
| --- | --- | --- | --- | --- |
| App interactions | Nu | aplicația nu măsoară cum este folosită (vezi 4.5) | — | — |
| In-app search history | Nu | textul căutat pleacă la server ca să aducă rezultatele, dar nu se păstrează un istoric al căutărilor | — | — |
| Installed apps | Nu | — | — | — |
| Other user-generated content | Da | lead-uri, cereri, notițe, activități și vizionări, proprietăți cu descrierile lor, contracte, conversația cu Habi, numele și înfățișarea alese pentru asistent, acordul pentru AI (data și versiunea textului), propunerile din „Colaborare” și blocările dintre agenții | Opțional | App functionality |
| Other actions | Nu | — | — | — |

### Web browsing
Web browsing history: **Nu**.

### App info and performance
Crash logs: **Nu**. Diagnostics: **Nu**. Other app performance data: **Nu**. Aplicația nu are raportare de erori.

### Device or other IDs
Device or other IDs: **Nu**. Fără identificator de reclame, de dispozitiv sau de notificări.

## 3. Ce apare în pagina din Google Play după completare

- „Date colectate”: informații personale (nume, e-mail, identificator de utilizator, adresă, telefon, alte informații), informații financiare (altele), mesaje (alte mesaje din aplicație), fotografii, activitate în aplicație (alt conținut creat de utilizator).
- „Date trimise terților”: niciuna, dacă răspunsul de la 4.3 rămâne „No”.
- „Datele sunt criptate în timpul transferului”: da.
- „Poți solicita ștergerea datelor”: da, cu linkul de la 4.1.

## 4. Întrebări pentru proprietar (nu se pot dovedi din cod)

1. **Ștergerea datelor — răspuns dat (DA6).** Răspunsul este „Yes”. Linkul de pus în formular: `https://www.habitoo.ro/politica-de-confidentialitate#stergerea-contului`. Secțiunea spune că ștergerea se cere din aplicație, pe iPhone și pe Android (Cont → „Șterge contul”), sau fără aplicație, printr-un e-mail la `contact@habitoo.ro`, și ce se șterge sau se păstrează: datele personale ale contului (nume, e-mail, telefon, fotografie) se șterg în cel mult 30 de zile; anunțurile, clienții, lead-urile și contractele rămân la agenție; documentele cerute de lege se păstrează. De ținut minte: răspunsul „Yes” este adevărat pentru Android abia de la versiunea 2.0.4 și după publicarea site-ului cu DA6; versiunile 2.0–2.0.2 nu au rândul, dar calea prin e-mail și secțiunea din politică acoperă și acei utilizatori. Dacă formularul cere separat și „Delete account URL” (la secțiunea despre crearea contului), se pune același link.
2. **Crearea contului.** În aplicație nu se creează conturi; agenția se înscrie pe site, iar administratorul își adaugă agenții. Cum numește Google acest caz în formularul de azi și dacă cere totuși adresa de ștergere a contului trebuie citit în formular; nu am putut verifica aici.
3. **„Shared” pentru furnizorii AI.** Funcțiile cu AI trimit date la Google (Gemini), Mistral AI și fal: texte și date din CRM, fotografia actului de identitate (numai la Gemini), fotografii și schițe. Am răspuns „Shared: No” pe presupunerea că acești furnizori lucrează numai în numele Habitoo, pentru funcția cerută, și că trimiterea se face la cererea utilizatorului, cu acord arătat în aplicație. Proiectul nu conține contractele cu furnizorii și nicio dovadă despre ce fac ei cu datele (păstrare, antrenare, locul prelucrării). Dacă vreunul folosește datele și în scopuri proprii, tipurile trimise lui se declară „Shared: Yes”, scop „App functionality”. De știut: versiunea 2.0 instalată trimite aceleași date fără ecranul de acord.
4. **Clienții introduși de agent.** Numele, telefoanele și e-mailurile clienților sunt declarate la „Personal info”, ca la Apple. Google are și tipul „Contacts”, gândit pentru agenda telefonului, pe care aplicația nu o citește. O declarație mai prudentă bifează și „Contacts”, scop „App functionality”.
5. **Jurnalele serverului.** Serverul ține jurnale de acces și de activitate ale contului (politica de confidențialitate le numește la „Date tehnice”). Nu le-am trecut la „App interactions” sau „Diagnostics”, fiindcă aplicația nu măsoară cum este folosită. O declarație mai prudentă adaugă „App interactions”, scop „App functionality” și „Fraud prevention, security, and compliance”.
6. **CNP-ul și datele din act.** Google nu are un tip „act de identitate”; le-am trecut la „Personal info — Other info”. Fotografia actului este trimisă la server și la Gemini pentru citire și nu se păstrează; am declarat-o „processed ephemerally”. Dacă o copie rămâne oriunde (de exemplu în jurnalele unui furnizor), răspunsul se schimbă.
7. **„Obligatoriu” sau „opțional”.** Am socotit obligatorii numai datele contului (nume, e-mail, identificator), fără de care nu se poate intra. Restul le introduce agentul când vrea. Dacă agenția cere agenților să le completeze, răspunsul din formular rămâne același: ține de aplicație, nu de regulile agenției.
8. **Verificare independentă.** Formularul întreabă dacă aplicația a trecut o verificare de securitate independentă (MASA). Din proiect nu rezultă una: răspunsul este „No” dacă nu ai făcut-o.
9. **Politica de confidențialitate.** Adresa din fișă: `https://www.habitoo.ro/politica-de-confidentialitate`. Textul ei despre AI și despre aplicația de telefon trebuie să spună același lucru ca formularul; trebuie văzut de un jurist.
