# Google Play — versiunea 2.0.3 (GP3)

Pregătit la 2 ianuarie 2027. Din proiect nu s-a construit și nu s-a trimis nimic; build-ul și trimiterea le face proprietarul.

Versiunea aplicației: `2.0.3` (`expo/app.json`), cod de versiune Android `1789278004` (peste `1789278003`, codul versiunii 2.0.2, și peste `1789278001`, codul versiunii 2.0 din Google Play). Eticheta de lângă siglă rămâne „2.0”. Identificatorul `com.rork.habitoocrm`, permisiunile și funcțiile nu s-au schimbat.

## 1. „Noutăți” (ro-RO)

Se lipește în Google Play Console, la „Note privind versiunea”. Textul arată ce se schimbă față de 2.0, versiunea publicată acum. Are sub 500 de caractere (un test numără), fără prețuri, cifre sau nume de portaluri.

```text
• Cauți un portal după nume în listele de portaluri.
• Butonul „+ TVA” lângă preț, la adăugarea și editarea unei proprietăți.
• Contract de rezervare creat din aplicație, pentru cei aleși de administratorul agenției.
• Funcțiile cu AI pornesc după acordul tău; îl poți retrage din Cont.
• Habi stă ca bulă în colțul ecranului.
• În Colaborare poți raporta o propunere, iar administratorul poate bloca o agenție.
• După „Continuă cu Google” ajungi direct pe Acasă.
```

De unde vine fiecare rând:

| Rând | Unde este în aplicație |
| --- | --- |
| Căutarea unui portal | „Publicare” la o proprietate și „Portaluri” la un ansamblu, de la 6 portaluri în sus (MA1) |
| „+ TVA” | formularul proprietății; prețul apare cu „+ TVA” în listă, în fișă și în oferta distribuită (MA2) |
| Contract de rezervare | „Contracte” → contract nou; îl pot crea cei aleși în Setări → Agenție, implicit doar administratorii (RZ3, RZ5) |
| Acordul pentru AI | ecranul „Acord pentru AI” înaintea primei funcții cu AI; Cont → „Acord pentru AI” → „Retrage acordul” (IP2) |
| Bula Habi | colțul din dreapta jos, în locul iconiței de pe Acasă (HM2) |
| Raportare și blocare | meniul „…” al unei propuneri din „Colaborare” (IP3) |
| „Continuă cu Google” | ecranul de intrare, pe Android (GL4) |

## 2. Cum se poartă 2.0.3 pe Android (verificat în cod)

- **Acordul pentru AI.** Serverul cere acordul oricărei versiuni mai noi decât 2.0.1 (`aiConsentRequired`, `src/lib/ai-consent.ts`). Aplicația trimite `App-Version: 2.0.3+1789278004` și `App-Platform: android`, deci 2.0.3 este întrebată: la prima funcție cu AI apare ecranul „Acord pentru AI”, iar fără „Accept” serverul refuză cererea. Versiunea 2.0 deja instalată merge ca până acum, fără acord. De știut: cine trece de la 2.0 la 2.0.3 vede ecranul de acord la prima folosire a unei funcții cu AI.
- **Intrarea cu Google.** Butonul apare pe Android. Numai versiunea 2.0 exactă primește pagina cu codul de scris (`handoffNeedsTypedCode`); 2.0.3 primește pagina obișnuită, de pe care se întoarce singură în aplicație.
- **Versiunea minimă.** Serverul nu are niciun prag minim (`src/lib/lovable-api-floor.json` nu există), deci nu blochează nici 2.0.3, nici versiunile instalate. Verificarea de versiune (`/api/public/version`) citește „2.0.3+1789278004” ca 2.0.3.
- **Contractul de rezervare.** Aplicația 2.0.3 spune serverului că știe tipul nou (`knows: ["reservation"]`), așa că îl primește în filtre și îl poate crea. Versiunea 2.0 nu îl primește.

**Serverul trebuie publicat înainte de build.** Versiunea publicată a site-ului (`c392ae4a`) nu cunoaște câmpul „+ TVA” al aplicației de telefon (MA2, commit `340cef2f`): cu serverul vechi, butonul „+ TVA” apăsat în 2.0.3 nu s-ar salva și prețul nu ar apărea cu „+ TVA”. Restul rândurilor din „Noutăți” merg deja cu serverul publicat. Ordinea: publici site-ul, apoi faci build-ul.

## 3. Descrierea publicată în Google Play față de aplicația 2.0.3

Am citit descrierea de pe pagina publică a aplicației din Google Play (2 ianuarie 2027) și am verificat fiecare rând în cod. De știut: în proiect, `expo/store.config.json` (secțiunea `play`) ține un text mai vechi și mai scurt decât cel publicat; nu l-am schimbat, pentru că o încărcare din Lovable îl poate trimite în locul celui publicat. Dacă vrei, îl aduc la textul corectat de mai jos.

### Rânduri care nu mai sunt adevărate

| Rândul publicat | De ce nu mai este adevărat | Varianta corectată |
| --- | --- | --- |
| „• Citești și trimiți mesaje WhatsApp direct din aplicație, după ce îți conectezi numărul” | Aplicația nu mai are ecrane de conversații WhatsApp. Butoanele „WhatsApp” deschid conversația în aplicația WhatsApp de pe telefon (adresele vechi `whatsapp/*` duc pe Acasă). | Rândul se scoate. Rămâne cel de deasupra lui: „• Suni sau scrii pe WhatsApp dintr-o atingere”. |
| „Lead-urile, proprietățile, vizionările, contractele și conversațiile cu clienții stau în același loc” | Din același motiv: conversațiile cu clienții nu mai sunt în aplicație. | „Lead-urile, proprietățile, vizionările și contractele stau în același loc” |
| „• Pregătești contracte de închiriere, comision, comodat, vizionare și reprezentare exclusivă” | Lista este incompletă: din 2.0.3 se creează și contractul de rezervare, de către cei aleși de administratorul agenției. | „• Pregătești contracte de închiriere, comision, comodat, vizionare, reprezentare exclusivă și de rezervare” |

### Rânduri adevărate, dar de completat

| Rândul publicat | Ce lipsește | Varianta propusă |
| --- | --- | --- |
| „• Tu decizi: nicio modificare propusă de Habi nu se face fără aprobarea ta” | Din 2.0.3, pe Android, funcțiile cu AI cer întâi acordul utilizatorului. | Se adaugă sub el: „• Funcțiile cu AI pornesc după acordul tău, pe care îl poți retrage din Cont” |
| „• Colaborezi cu alte agenții: oferte, propuneri și discuții” | Raportarea și blocarea există în aplicație și nu sunt numite. | „• Colaborezi cu alte agenții: oferte, propuneri și discuții, cu raportare și blocare” |

### Rânduri verificate, rămase adevărate

Habi (întrebări despre date, notița de apel, titluri și descrieri, completarea din poze și din text dictat cu tastatura, verificarea anunțului, aprobarea); actul de identitate citit dintr-o poză; contractul în două limbi, cu documentul PDF pe două coloane; semnarea pe loc și prin link; lead-urile noi, apelul și WhatsApp, notițele și etapele; următoarea vizionare, traseul, calendarul și mementourile; adăugarea proprietății cu poze; grila de portaluri cu logo și stare; publicarea și retragerea; ansamblurile și unitățile; anunțurile de la particulari cu importul după acord; potrivirile; ACP cu raport; comisioane, obiective, rapoarte; Studio AI și Floor Planner; agenți, setări agenție, tichete; cele trei teme; contul creat pe site; creditele AI.

### De hotărât de proprietar

- „Habitoo are peste 30 integrate” este o cifră despre portaluri. Lista din cod are 30 de portaluri; cele adăugate din SuperAdmin stau în baza de date și nu le-am numărat. „Peste 30” este adevărat numai împreună cu ele, deci la limită: o variantă fără cifră este „Publici și retragi anunțul de pe portalurile activate pentru agenția ta”.
- „Habitoo 2.0 este aici: aplicația a fost refăcută complet…” rămâne adevărat, dar este text de lansare; la 2.0.3 poate fi scurtat.
- „• Adaugi notițe, schimbi etapa și programezi revenirea”: notițele și etapa sunt în fișa lead-ului, de unde se programează și vizionarea; „revenirea” este un tip de activitate care se adaugă din Calendar, nu din fișă. Rândul este adevărat, dar o variantă mai exactă este „• Adaugi notițe, schimbi etapa și programezi vizionarea”.
