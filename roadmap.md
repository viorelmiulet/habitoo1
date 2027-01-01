## PB1 — Starea completă a portalurilor în publicarea și retragerea în grup
- [x] Matricea listei citită complet; fereastra de grup cu numere de la server; serverul recitește starea și împarte în loturi; celelalte citiri incomplete reparate; teste noi. Fără publicare.
- [ ] Publicarea versiunii: se cere separat.

## MU1 — Muse (Meta) ca furnizor de text
- [x] Provider, reguli pentru modele și contracte, setarea din SuperAdmin, rezervă pe Gemini, documentație și teste (fără apeluri reale).
- [ ] Pornirea lui Muse: cheia `META_MODEL_API_KEY` există, dar Meta o refuză cu 402 `billing_not_configured` (facturarea echipei în contul Meta); după rezolvare, „Testează” și alegerea „Muse” în SuperAdmin → Modele AI.

## WhatsApp — Invalid App ID
- [x] META_APP_ID absent; ID WhatsApp fix pe client/server, SDK unic și init înainte de login; 18 teste exclusiv noi/modificate trec, fără publicare.
- [x] Verificare separată pe domeniul CRM cu SDK Meta real: autentificarea se deschide cu ID-urile cerute, fără Invalid App ID.
- [ ] Cauza exactă în sesiunea de producție și configurația returnată acolo: contul solicitantului nu este disponibil pentru inspecție autentificată; nu s-a conectat niciun număr.

## Animații uniforme pe toate paginile
- [x] Public: carduri cu ridicare și umbră (blog, ofertă, FAQ, tabel funcționalități, profil agenție), Reveal pe paginile fără secțiuni comune, intrare pe autentificare.
- [x] CRM: skeleton peste tot, cifre care numără, „Se salvează…” + bifă pe 37 de butoane, dialoguri/meniuri unitare, hover pe rândurile de tabel.
- [x] 45 de teste noi (rute publice, skeleton CRM), build OK, fără publicare.
- [ ] Verificarea vizuală în CRM autentificat rămâne nefăcută: solicitantul nu are cont asociat previzualizării.

## CRM animat (macheta B)
- [x] Acasă (LIVE, cifre, mini-grafice, Publicare live, liste), tranziție între pagini, skeleton în liste, butoane de salvare; 15 teste noi, build OK, fără publicare.
- [ ] Verificarea vizuală în CRM autentificat: solicitantul nu are cont asociat previzualizării; nu s-a creat utilizator de test.

## Bare de derulare ascunse pe taburi și chips
- [x] Utility-ul `scrollbar-hidden` pe benzile indicate și pe celelalte taburi/chips orizontale; tabelele și kanbanul rămân neschimbate.
- [x] Fade dreapta pe taburile proprietății doar când mai există conținut, actualizat la derulare și redimensionare.
- [x] 16/16 teste exclusiv noi/modificate, build OK; fără publicare.

## Preț ascuns doar la ansamblu
- [x] Eliminarea moștenirii în feed (listă și detaliu), mvaimobiliare și unitățile Storia; setarea ansamblului și atributele proprii păstrate.
- [x] 21/21 teste în cele trei fișiere modificate; feed listă/detaliu și publicare/actualizare MVA simulate, preț Storia și atribute proprii păstrate; build OK, fără apeluri reale, publicare sau schimbări de date.

## Poze prin drag and drop
- [x] Zonă de drop pentru anunț nou și întreaga zonă Media existentă, validare comună imagine/15 MB, ordine și copertă păstrate.
- [x] Doar fișiere externe, evidențiere stabilă, blocarea navigării în afara zonelor pe cele două pagini.
- [x] 12/12 teste exclusiv noi, încărcări simulate în componentele reale; build OK; fără publicare sau date modificate.
- [ ] Verificarea în cont real: solicitantul nu are cont asociat previzualizării; nu s-a creat utilizator de test și nu s-au încărcat fotografii reale.

## Vrexa — producție pentru agenții
- [x] Agențiile fără selector salvează doar producție; SuperAdmin păstrează selectorul și mediul existent.
- [x] Conexiuni noi pe producție, etichete păstrate, URL valid obligatoriu la salvarea cheii, fără modificarea datelor existente.
- [x] 35/35 teste din cele trei fișiere modificate; build OK; fără cereri reale sau publicare.
- Verificarea în cont real rămâne indisponibilă: solicitantul nu are cont asociat; formularul și salvarea au fost verificate cu servicii simulate, fără creare de conturi sau schimbarea datelor existente.

## Vrexa — mediu per conexiune
- [x] Selector Test/Producție pentru SuperAdmin și admin agenție, implicit din VREXA_ENV, mediu afișat lângă stare.
- [x] Salvare explicită, producție fără URL valid refuzată fără cereri; cursoare și anunțuri separate păstrate.
- [x] 26/26 teste exclusiv noi/modificate; formularul schimbă mediul, salvează o singură dată și recitește alegerea prin servicii simulate; build OK, fără publicare sau apeluri reale.
- Verificarea într-un cont real nu este disponibilă: solicitantul nu are cont asociat previzualizării; nu s-au creat conturi și nu s-au modificat date.

## Tema CRM — comutator în meniul lateral
- [x] Mutare sub agenție/deasupra Acasă, pictogramă cu tooltip când este restrâns.
- [x] Light implicit, alegeri salvate păstrate și aplicare înainte de afișare, fără schimbarea site-ului public.
- [x] 28/28 teste exclusiv noi/modificate; browser: primele 10 cadre au tema corectă (implicit/light/dark), pagina publică fără temă CRM; fără publicare.
- [ ] Verificarea meniului într-un cont real: contul solicitantului nu este asociat; meniul și schimbarea preferinței au fost verificate în testele locale.

## HomeZZ — bife de promovare pe cardul anunțului
- [x] Cele patru tipuri apar mereu, cu bifă și „rămase” (Habitoo și HomeZZ separat); doar limita Habitoo dezactivează bifa; nota la 0 raportat de HomeZZ.
- [x] „Trimite promovarea”: confirmare, câte un `promote` per tip bifat, fără reîncercare; rezultat pe tip (succes sau mesajul exact), jurnalizat.
- [x] 25/25 teste noi/modificate, fără apeluri reale; fără publicare.
- [ ] Verificarea vizuală în cont real: nefăcută.

## Limite de promovări pe portal (total agenție + alocare pe agent)
- [x] Model: extins `0068` cu contorul `promotion_allocations.used` (migrarea `0371`, scris doar de `promotion_usage_add`); NULL = nelimitat.
- [x] Tabelul „Promovări” sub sloturi, în SuperAdmin → Agenții → Portaluri și Setări → Portaluri: HomeZZ (4 tipuri), Romimo, Imopedia, Ofera („Promovat”); Storia exclus, Imobiliare.ro păstrează cardul lui pe același model.
- [x] Validare: total ≤ contractul portalului, suma alocărilor ≤ total; poarta dinaintea promovării pentru agentul responsabil; „folosite” crește doar la succes confirmat.
- [x] HomeZZ: alocarea se trimite din același „Salvează” (vector complet, recitire); refuzul apare lângă agent, limita Habitoo rămâne salvată.
- [x] 63/63 teste exclusiv noi/modificate, fără apeluri reale; fără publicare.
- [ ] Verificarea vizuală în cont real: nefăcută (nu există cont de test asociat).

## HomeZZ — alocarea promovărilor și promovarea pe anunț
- [x] Alocare: `edit-agent` cu vectorul complet, un singur buton „Salvează promovările” pe agent, recitire și eroarea „HomeZZ nu a reținut alocarea” cu răspunsul exact, jurnal `agent_promotions` fără cheie.
- [x] Promovare pe anunț: erorile de citire (token, agent, răspuns HomeZZ) și lipsa promovărilor apar în card; citirile eșuate se jurnalizează (`promotions_read`); după publicare/republicare citirea se face imediat.
- [x] 24/24 teste exclusiv noi/modificate, fără apeluri reale; fără publicare.
- [ ] HB-1649: de la republicarea din 30 nov, 05:46 UTC, cardul nu a mai făcut nicio citire HomeZZ (nici statistici, nici promovări), iar republicarea reface oferta fără citirea anterioară; un eșec vechi nu lăsa urme, deci cauza nu se poate dovedi din date. De verificat în cont real după publicarea aplicației.

## Pipeline lead-uri — tabel la o singură etapă
- [x] O etapă filtrată: tabel pe toată lățimea (Nume, Proprietate, Sursă, Stare AI, Scor AI, Intenție, Agent, Dată, Acțiuni), click pe rând deschide lead-ul; „Toate etapele” păstrează kanbanul.
- [x] Sortare după dată (implicit cele mai noi), scor AI și nume, păstrată cu filtrele listei; filtrele de sus se aplică prin aceeași regulă ca la kanban; pe telefon carduri compacte.
- [x] 13/13 teste exclusiv noi; fără publicare.
- [ ] Verificarea vizuală în cont real: solicitantul nu are cont asociat; nu s-a creat utilizator de test.

## Clonează anunțul — direct, fără confirmare
- [x] Eliminare dialog și stare în ambele pagini; mutație comună montată în pagină, toast de progres și blocare sincronă la dublu clic.
- [x] 4/4 teste exclusiv modificate: click direct, dublu clic inclusiv redeschiderea meniului, succes, mesaj exact la eroare și reîncercare; build OK, fără publicare sau clone reale.
- [ ] Verificare în cont real blocată: solicitantul nu are cont asociat; nu s-a creat utilizator și nu s-au modificat date.

## Acasă — Top acțiuni grupat și starea extensiei
- [x] Grupuri pe tip cu număr, închise implicit, în ordinea priorității; rânduri compacte cu Deschide / Amână 1 zi / Ignoră; „Vezi toate” și „Ignoră toate” pe grup; filtrul agenției și „Actualizează” păstrate.
- [x] Extensie conectată: doar buton mic verde spre Chrome Web Store; neconectată: bannerul actual.
- [x] 16/16 teste exclusiv noi/modificate; build OK, fără publicare.
- [ ] Verificarea vizuală în cont real: solicitantul nu are cont asociat; nu s-a creat utilizator de test.

## Clonează anunțul — dialog în afara meniului
- [x] Reprodus: conținutul meniului se demonta la închidere și lua dialogul cu el, în listă și în pagina proprietății. Starea și `ClonePropertyDialog` sunt acum în pagină, în afara meniului.
- [x] Server verificat: clona copiază toate coloanele sursei (inclusiv `street_frontage`), fără coloane generate, iar regula terenurilor ocolește clonarea; ultima clonare reușită în jurnal: 28 noiembrie 2026.
- [x] 8/8 teste exclusiv modificate; build OK, fără publicare.
- [ ] Verificarea în cont real: solicitantul nu are cont asociat; nu s-a creat utilizator de test și nu s-a clonat niciun anunț real.

## Câmpuri obligatorii la terenuri
- [x] Migrările 0369–0370: `street_frontage` (numeric, ≥ 0) și regula de salvare pentru terenuri doar la scrierile directe ale utilizatorului; importurile, clonarea și schimbările de status nu sunt blocate.
- [x] Formular: „Tip teren”, „Front stradal (m)”, „Amenajare stradă” la teren, obligatorii, cu erori lângă câmp la adăugare, editare și publicare.
- [x] Vrexa (mesaj nou), LaCheie `street_front`, Storia/HomeZZ/Housera pentru tipurile noi, feed /sites/v1 `frontstradal` + `tipteren`, documentație actualizată; Imopedia și Imobiliare.ro neschimbate (fără câmp confirmat).
- [x] 109/109 teste exclusiv noi/modificate; build OK, fără publicare.
- [ ] Verificarea vizuală autentificată: solicitantul nu are cont asociat; nu s-a creat utilizator de test.

## Texte per portal în cardul Promovare
- [x] Lista separată eliminată; bifă și editor în fiecare card activ compatibil, cu text păstrat la debifare prin migrarea aditivă 0368 și aceeași coadă de actualizare.
- [x] Generare AI nouă din descriere, fotografii, utilități, caracteristici, zonă și ansamblu, fără prețuri, fapte inventate sau adresă privată; rezultat doar pentru revizuire.
- [x] 49/49 teste exclusiv noi/modificate pentru activare/dezactivare, clonare, plasare și sursele promptului, cu AI simulat; build automat OK, fără apeluri reale sau publicare.
- [ ] Verificarea vizuală autentificată: solicitantul nu are cont asociat; nu s-a creat utilizator de test și nu s-au modificat date reale.

## Republicare completă pentru agenții mari
- [x] Paginarea inventarului și tuturor jurnalelor pentru republicare; aceeași citire completă în Imoradar, rapoarte/progres, selecții în lot, sloturi/promovări, La Cheie, feeduri HomePitch/iMove/Properstar, Housera/ZonaTa și verificările Vumsi. Limitele explicite și ordinea cronologică sunt păstrate, cu identificator unic secundar.
- [x] 15/15 teste exclusiv noi: 2.775 listings, 3.748 publications, 2.601 conexiuni, 6.001 loguri; handler-ele reale de previzualizare/pornire/raport și Imoradar simulate, erorile opresc selecțiile parțiale. Compilare automată OK; fără date schimbate, publicare sau republicări reale.
- [ ] Verificarea previzualizării în cont real: solicitantul nu are cont asociat; nu s-au creat utilizatori sau modificat date pentru verificare.

## Locații estimative pe portaluri
- [x] Auditarea tuturor mapperelor; corecții pentru 12 portaluri, coordonate publice și fără stradă/număr pentru locații neprecise. Housera confirmă location_precision; niciun indicator Imobiliare.ro neverificat nu este inventat.
- [x] 165/165 teste exclusiv noi/modificate, inclusiv 29 cazuri noi și constructorii reali de payload cu dependențe simulate; build OK. Fără apeluri reale, date modificate sau publicare; commit la final.

## Development developer details and feed fields
- [x] Applied migration 0367: optional developer_phone and developer_email on developments; existing RLS unchanged.
- [x] Added validated developer contact fields to the form and 15 additive fields to mapDevelopmentToFeed, preserving address privacy and the existing updated_at trigger.
- [x] Updated section 10 and both identical OpenAPI documents; 16/16 tests in the modified feed-mapper file and typecheck passed; build OK, ready to commit without publishing.

## Încărcare rapidă Anunțuri particulari
- [x] Migrările 0364–0366 aplicate: indecși, paginare/intercalare SQL și fațete agregate; cheile existente verificate fără diferențe, triggerul și coloanele generate păstrate, fără backfill necesar.
- [x] Eliminare citiri în loturi; limită 15 secunde, eroare și Reîncearcă/Șterge filtrele; opțiunea existentă de 200/rânduri păstrată.
- [x] 19/19 teste exclusiv noi/modificate; EXPLAIN pe 33.148 rânduri: Militari 1,688 ms, pagina completă 4,306 ms, fără filtre 203,832 ms, fațete 112,029 ms. Referință veche 4,9s furnizată de utilizator; citirea indexată înainte de indecșii noi: 18,126ms.
- [ ] Verificarea încărcării complete sub 2s în cont real: solicitantul nu are cont asociat; nu s-a creat utilizator sau modificat date. Timpii SQL nu includ autentificarea/rețeaua/afișarea. Fără publicare; commit la final.

## Clonare exactă a anunțurilor
- [x] Inventarierea tabelelor proprietății și separarea datelor anunțului de istoric, stare tehnică și portaluri; inventar explicit în property-duplicate-inventory.ts.
- [x] Păstrarea tuturor câmpurilor, inclusiv statusurile; copierea pozelor/documentelor/textelor/configurației într-o singură tranzacție, cu fișiere curățate la eroare și fără selecții automate pe portaluri.
- [x] Aceeași acțiune Copy în listă și detaliu, confirmare, blocare dublu clic, toast cu referința și deschiderea clonei.
- [x] 8/8 teste exclusiv noi/modificate și typecheck; fără clone reale, date modificate sau publicare. Commit final și raport de tabele.

## Descriere AI pentru ansambluri cu cercetare publică
- [x] Dialog ai_description în creare/editare, câmpuri și maximum 20 de fotografii ale ansamblului, fără salvare automată.
- [x] Gemini Google Search, filtrare prețuri/contacte/portaluri și contradicții; surse verificabile, excludere și regenerare.
- [x] Cost 5/10 credite, fallback clar la eșecul cercetării și jurnal cu indicator/număr de surse; migrația 0362 aplicată.
- [x] 14/14 teste exclusiv noi/modificate, typecheck și build OK, fără apeluri AI reale sau publicare. Verificarea în cont real este blocată: utilizatorul nu are cont în aplicație și nu s-au creat date de test.

## Titlu și descriere proprii per portal + generare AI
- [x] Migrările 0359–0361: tabel, drepturi pe proprietate, audit și salvare atomică; actualizare prin coada de conținut doar pe portalurile publicate, clonare și sincronizare Partner API.
- [x] Helper unic cu înlocuire independentă titlu/descriere, toate încărcătoarele push/feed/Partner API/catalog înainte de mapper, fără schimbări la mappere sau texte generale.
- [x] Editor pe fiecare portal selectat, limite cunoscute și copiere la clonare simplă/ansamblu.
- [x] Dialog AI pe portal cu fapte/poze/ton/lungime, variante diferite și propuneri pentru toate portalurile fără text propriu; acceptare individuală sau globală, fără salvare automată.
- [x] Banner după creare/clonare cu minimum două portaluri, „Nu acum” persistent local; credite/jurnal per portal.
- [x] 50/50 teste exclusiv noi/modificate, inclusiv RLS/coadă; build OK, fără apeluri AI/publicare reală. Verificarea în cont real nu a fost efectuată.

## HomeZZ — imagini JPEG cu adresă simplă
- [x] Rută publică semnată HMAC în cale, fără expirare cât timp imaginea e publicabilă; JPEG direct maximum 1024×768, watermark și reguli de acces comune. Secret nou generat securizat; conversie JPEG/PNG pur JS, alte surse eșuează sigur și se omit cu avertisment.
- [x] HomeZZ trimite adrese .jpg fără query/redirect; verificare JPEG, hash v2 pentru retrimitere unică la următoarea actualizare și jurnale fără semnătură, inclusiv în răspunsuri/erori.
- [x] Reguli actualizate; 22/22 teste exclusiv noi/modificate pentru semnătură, acces, dimensiuni, redimensionare, ordine/limită și retrimitere unică; fără publicare ori retrimitere live.

## Generează descriere cu AI — fapte și poze alese
- [x] Funcție ai_description separată, pornită implicit în lista SuperAdmin, dialog lângă Descriere în creare/editare; nu necesită migrare (cheile existente sunt text fără allowlist DB).
- [x] Selecție de câmpuri și primele 20 poze neconfidențiale, ton/lungime, validateMarketingFacts și o singură regenerare factuală; aplicare numai în formular. Preț/adresă debifate implicit, titlul nu reintroduce cifre nealese; fără schimbări AI Marketing/Corectează cu AI.
- [x] Aceeași rezervare/cost listing_autofill, eveniment ai_description fără texte/poze; 24/24 teste noi, fără generări reale sau publicare.
- [ ] Verificare vizuală în cont real neefectuată; încercarea izolată în browser nu a pornit. Interacțiunile Înlocuiește/Adaugă, activarea și selecția au fost verificate în testele dialogului.

## Corectează cu AI — propuneri și valori de verificat
- [x] Câmpuri noi cu nomenclatoare și surse permise; ținte din cerințele/mapperReasons ale portalurilor selectate din matricea existentă.
- [x] Corecturi separate cu Aplică/Ignoră și protecție la schimbarea valorii între analiză și aprobare; textele existente rămân intacte, sugestie strict sub 300 caractere.
- [x] 54/54 teste exclusiv noi/modificate, inclusiv afirmații negate; compilare OK. Formularul izolat verificat desktop/telefon cu răspuns AI simulat: 3 camere rămân 3 la analiză/Acceptă tot, devin 2 doar la Aplică, fără erori sau depășiri; fără apeluri AI, date ori publicare.
- [ ] Verificarea în cont real: blocată deoarece contul solicitantului nu există în aplicație; nu s-a creat utilizator de test.

## Mesaje exacte ale erorilor portalurilor
- [x] HomeZZ 400 era ignorat de clasificare; moderarea scria notificări legacy suprimate. Mecanism comun pentru transport, respingeri și retrageri, cu registry static/dinamic și redactare.
- [x] Carduri: mesaj exact, moment și operație; fără schimbarea stărilor, publicării sau reîncercărilor. Cele două anunțuri sunt acum fără erori active; nicio retrimitere sau notificare retroactivă.
- [x] Migrările 0356–0358 aplicate și verificate; 65/65 teste exclusiv noi/modificate și compilare OK, fără publicare. Verificarea în cont real nu este disponibilă: contul solicitantului nu există în aplicație; nu s-a creat utilizator de test.

## HomeZZ — fotografii directe verificate
- [x] Adrese finale semnate proaspăt 25h, transformare 1024×768 contain cu original verificat de rezervă; GET maximum 8s/adresă, fără redirecturi, avertismente fără blocare și ordinea/limita/watermark păstrate.
- [x] Hash versionat pentru retrimiterea la următoarea actualizare, jurnal cu număr/primele trei adrese fără semnături; 42/42 teste exclusiv noi/modificate și compilare OK, inclusiv flux pregătire→actualizare→fără retrimitere. HB-1649 confirmat read-only cu hash vechi și 17 poze; fără publicare, scrieri sau retrimitere reală.

## Partner API — reprovizionarea și protecția agenției demo
- [x] Organizația și allowlist-ul recreate idempotent prin 0354; reset verificat la 12 anunțuri, 2 agenți și 1 ansamblu pentru fiecare cauta-ro/propri-ro, fără profiluri CRM necesare.
- [x] Protecție DB/UI la ștergere, arhivare și suspendare; excludere din liste și statistici prin 0355, public/campanii verificate; erori DB jurnalizate și afișate corect.
- [x] 51/51 teste exclusiv noi/modificate și compilare OK; fără vand-ro, chei/date live modificate sau publicare; commit la încheiere.

## Promovări în activarea fiecărui portal
- [x] Imobiliare.ro încorporat sub sloturi în SuperAdmin și pentru administratorul agenției; cardul separat eliminat.
- [x] Imopedia afișează pachetul de boost-uri prin funcția și cache-ul existente, inclusiv eroarea, fără consum.
- [x] 32/32 teste exclusiv noi/modificate și compilare OK; fără Storia, reguli noi, apeluri reale sau publicare; commit la încheiere.

## HomeZZ — promovări vizibile pentru fiecare agent activ
- [x] Agenții activi primesc toate cele patru tipuri canonice, cu zerouri doar pentru tipurile lipsă; cei neactivați rămân fără promovări.
- [x] Rezumat `details-agency` → `contract.promos`, neblocant la eroare, afișat deasupra listei; salvarea și regulile existente rămân neschimbate.
- [x] 11/11 teste exclusiv noi/modificate și compilare OK, fără apeluri reale sau publicare; commit la încheiere.

## Sloturi în activarea fiecărui portal
- [x] Variantă încorporată filtrată per portal, mutată sub butoane în SuperAdmin și contul administratorului; cardurile separate eliminate.
- [x] 11/11 teste în cele trei fișiere exclusiv noi/modificate, compilare fără erori; fără scrieri sau publicare, commit final.
- [ ] Verificare vizuală în cont real: solicitantul nu are cont asociat previzualizării; necesită autentificarea lui, fără crearea unui utilizator de test.

## HomeZZ — prima publicare și recuperare ID inexistent
- [x] HB-1649 confirmat prin citire: ofertă goală, update refuzat cu ID inexistent; identificatori stricți, un insert de rezervă și jurnal redactat implementate.
- [x] 30/30 teste exclusiv publish.test.ts trec, fără publicare sau apeluri reale; verificarea compilării și commit la încheiere.

## mvaimobiliare — activare prin cheie API
- [x] Definiție statică și cerere de cheie prin fluxul existent; cheia rămâne editabilă numai de SuperAdmin, fără trimitere de anunțuri.
- [x] Compatibilitate index/feed și text public de activare; pagina și logo-ul verificate HTTP, 67 de anunțuri selectate confirmate doar prin citire.
- [x] 17/17 teste exclusiv noi/modificate și compilare fără erori; commit la încheiere, fără publicare sau modificări de date.

## Funcții AI — prospectare și management, calupul E
- [x] Ciorne MAP/Facebook/Argus prin Gemini/rezerva existente, credite și usage; propoziții factuale validate, text numai editabil/copiabil, fără trimiteri sau stocare Argus.
- [x] Posibile duplicate în detaliul MAP/Facebook și fila ACP a proprietății: ofertele caller/agenție, MAP și ultimele snapshoturi ACP; dHash/adresă/coordonate/suprafață/etaj, motive și încredere, fără scrieri/unire.
- [x] Întrebări în bula AI și conversația existentă numai agency_admin + ai_manager; două interogări fixe complet paginate, dovezi reale de contact, perioadă și linkuri interne validate. Citirile deterministe nu consumă AI/credite.
- [x] Verificare read-only înainte de semnare: proprietate, contact, identitate confirmată din act și textul documentului; CNP/CUI comparat numai cu acces explicit și niciodată returnat, fără AI, schimbări sau semnare.
- [x] 36 teste strict noi în 5 fișiere trec fără AI/rețea reală, inclusiv JPEG simulat și citiri izolate; desktop/390, ciornă/duplicate/contract/asistent fără erori/overflow; compilare curată, commit la final, fără publicare.
- [ ] Verificare cap-coadă în cont real: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea în previzualizare. Niciun apel AI sau trimitere reală.
- Limitări explicite: poze numai JPEG/PNG de pe gazde sursă permise, maximum 3/anunț și 30 candidați în 15s, eșecuri raportate; restul rămâne comparație factuală. Identitatea neconfirmată/neasociată și câmpurile fără surse sunt indisponibile, nu deduse; nu există CUI separat pe contact în schema actuală.

## Funcții AI — preț și proprietari, calupul D
- [x] Estimare deterministă din ofertele accesibile Habitoo, MAP și comparabilele selectate în ultima ACP; minimum 5, quartile/mediană, criterii și surse; fără date deduse sau Facebook, fără taxă AI pentru calcul.
- [x] Alertă în Top acțiuni: strict peste 10% față de mediană, publicare de minimum 30 zile și niciun lead în ultimele 30 zile; numărătoarea include ceilalți agenți fără a expune clienți.
- [x] Raport pentru luna încheiată la cerere sau prin workerul existent; PDF și ciornă, agregate fără date ale clienților, Gemini existent cu credite/usage, validare strictă și nicio trimitere automată.
- [x] Teste exclusiv noi/modificate fără AI real; PDF real și flux vizual simulat desktop/390 fără erori/overflow, compilare curată; commit la final, fără publicare.
- [ ] Flux real autentificat: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea în previzualizare. Fără apeluri AI sau trimiteri reale.
- Calendar păstrat fără modificări în producție: cronul existent owner-reports-weekly este activ lunea; după publicare pregătește o singură ciornă pentru luna încheiată, la prima rulare eligibilă din lună. Nu se publică în această cerere.

## Funcții AI — anunțuri și marketing, calupul C
- [x] Variante română/engleză și Facebook/Instagram prin generatorul existent; formular fără salvare, descrieri separate OLX direct/Storia/Properstar prin ciorne aprobate, fără trimitere automată. European.realestate rămâne variantă de text, nu integrare nouă.
- [x] Analiză fotografii cu motive și categorii fixe, galerie completă în loturi de 20, acces caller/agenție, credite; ordine și excludere numai confirmate, fără ștergere. Completarea existentă nu mai aplică automat ordinea.
- [x] Subtitrare deterministă preț/camere/suprafață/zonă, opțiune și previzualizare în generatorul existent; fără inferență sau apel AI suplimentar.
- [x] Verificare vizuală izolată desktop/390: ordine/excludere/engleză/aprobare/subtitrare, fără erori sau depășire; video real de 12 s din fotografii simulate cu subtitrare vizibilă la secunda 7, fără apeluri AI sau date reale.
- [ ] Verificare cap-coadă în cont real: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea în previzualizare. Nu s-au făcut generări AI reale.
- [x] 45 teste în 7 fișiere strict noi/modificate trec, compilare curată și commit final; fără publicare.

## Funcții AI — clienți și apeluri, calupul B
- [x] Rezumat la cerere din istoricul contactului și al lead-urilor asociate, acces agent/agenție și Gemini existent cu credite; propoziții-sursă validate fără fapte inventate.
- [x] Înregistrare WAV temporară contact/lead; transcriere și propuneri cu dovezi, activitate/follow-up prin ActivityDialog și cerere confirmată separat; fără audio în storage sau în istoric, fără salvări la generare.
- [x] 32 teste noi în 6 fișiere trec, fără AI real; compilare curată; fără publicare, commit la încheiere.
- [ ] Verificare cap-coadă în cont real: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea în previzualizare. Nu s-au efectuat apeluri reale la AI.

## Funcții AI — lead-uri, calupul A
- [x] Motorul existent extins pentru orice lead/mesaj/notă: Gemini existent, credite și consum; ciornă din propoziții cu fapte verificate și cerere cu fragmente-sursă.
- [x] Scor 0–100 explicabil din mesaj/buget/potrivire/interacțiuni/viteza clientului; peste 70 intră înaintea celorlalte Top acțiuni, fără ocolirea accesului sau activării AI.
- [x] Workerul nu mai creează cereri: confirmare explicită per câmp, operație atomică/idempotentă, potriviri existente pornite și la actualizare; ciorna este editabilă, fără trimiteri automate.
- [x] 42 teste în 7 fișiere strict noi/modificate trec, fără AI/trimiteri reale; compilare curată; funcția de confirmare și accesul fără anon confirmate în baza reală; fără publicare.
- [ ] Verificare cap-coadă în cont real: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea în previzualizare. Nu s-au făcut apeluri reale la AI.

## Descriere automată publică a agenției
- [x] Text determinist din agregatul complet al ofertelor publice eligibile, prioritate descriere proprie și SEO comun; migrarea 0328 aplicată fără schimbări de date.
- [x] Previzualizare în Setări fără salvarea textului automat; actualizare la fiecare citire și fără cache pe pagina agenției.
- [x] 13 teste noi; pagina MVA reală verificată pe desktop/telefon (63 oferte, 60 vânzare/3 închiriere), meta 140 caractere și JSON-LD identic; fără publicare.
- [ ] Verificarea autentificată a previzualizării Setări: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea în previzualizare.

## Verificarea anunțului — continuare sugestii AI
- [x] Previzualizare fără eroarea anterioară; cele 34 de teste existente țintite trec.
- [x] Validare strictă a formei răspunsului, titlu sub 70 de caractere și validare numai față de câmpurile neconfidențiale.
- [x] Teste țintite și incompatibilități vechi reparate în testele Azi și tiparea notificărilor; fără publicare sau AI real.
- [ ] Verificare în fișa reală: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea în previzualizare.

## Acasă — acțiuni reale și clopoțel
- [x] Motor existent auditat: prioritate, contactare pe activități reale, unicitate per proprietate, acces agent/agenție, preferințe private și listă completă.
- [x] Ordine AI validată și rezultat comun Acasă/Agent AI; Actualizează recalculează fără apel AI nou.
- [x] Migrările 0326/0327 aplicate și confirmate în baza reală: ambele triggere prind erorile, verificarea izolează perechile, deduplicare fără reset la cod/operație pentru validări; temporare 24h, rezolvare și notificări de conectare păstrate.
- [x] 45 teste țintite trec (41 motor/SQL + 4 controale), build OK; fără AI, notificări sau publicări reale în teste; commit la încheiere.
- Tipurile fără date verificabile sunt omise conform cererii: nu există feedback structurat pentru vizionări sau marcaj de citire pentru mesajele portalurilor.
- [ ] Verificare cap-coadă în cont real: solicitantul nu are utilizator asociat pentru sesiune; necesită autentificarea în previzualizare.
- [ ] Starea efectivă a cronului existent portal-alerts-hourly: instrumentul de citire refuză accesul la cron; programul orar din migrarea existentă a fost păstrat, funcția apelată este verificată și testată.

## Import IMMOFLUX — configurare, etapa 1
- [x] Import existent verificat: 216 proprietăți (162 external_id), 2.045 poze apcdn; configurare izolată și criptată exclusiv SuperAdmin, audit atomic și test conexiune
- [x] 20 teste exclusiv noi; schema confirmată și build OK; acces real agency_admin redirecționat la /app. Fără importuri reale sau publicare; commit la încheiere
- Verificarea formularului autentificat SuperAdmin și a conexiunii reale este indisponibilă: sesiunea disponibilă este administrator de agenție și nu s-a furnizat configurare IMMOFLUX. Cheia este indicată doar ca salvată, fără fragmente.

## Portaluri alese per ansamblu
- [x] Selecții cu acces pe ansamblu și preluare inițială: 18 selecții, 0 bife existente omise, 0 joburi pornite
- [x] Publicare, operații în fundal, copii/republicare și eligibilitate feed/Partner API; unitățile retrase manual sunt păstrate
- [x] 74 teste în 13 fișiere strict noi/modificate; build OK; browser desktop/390 cu selecții simulate și rezultat, fără erori sau depășire; commit la încheiere, fără publicare
- Verificarea autentificată reală este indisponibilă: solicitantul nu are cont asociat pentru sesiune; niciun apel real către portaluri în teste.

## Unități — selecție și operații în fundal
- [x] Selecție pe pagină, retragere/republicare/ștergere copii și Publicare
- [x] Joburi reluabile, marcaj anti-republicare, notificări și Ultima operație
- [x] 19 teste exclusiv noi; schema și build OK, selecție/retragere/confirmare simulate în browser; fără publicare; commit la încheiere
- Verificarea autentificată reală este indisponibilă: solicitantul nu are cont asociat pentru sesiune; nu s-au executat operații pe copii reale sau apeluri la portaluri.

## Lista Proprietăți — anunțuri din ansambluri
- [x] Filtru implicit de excludere, bifă/Ansamblu în URL și filtre salvate, excepție pentru referință exactă
- [x] Număr portofoliu, paginare, selecție și CSV folosesc rezultatele filtrate; 45 teste în cele trei fișiere modificate; fără publicare
- Verificarea autentificată este indisponibilă: solicitantul nu are cont asociat pentru sesiunea de previzualizare. Nu au fost modificate datele.

## Logo-uri portaluri proporționale cu fotografia
- [x] Geometrie comună listă/carduri, maximum trei rânduri, surplus +N și stare compactă
- [x] 8 teste strict noi/modificate; browser cu date simulate: 94px față de poza 96px, maximum 3 rânduri, fără logo-uri tăiate, +7 la 30; card/telefon încadrate, fără erori; fără publicare
- Verificarea listei cu date reale în cont nu este disponibilă: solicitantul nu are utilizator asociat pentru sesiunea de previzualizare.

## ANS3 — Ansambluri în feedul JSON 1.1
- [x] Endpointuri, eligibilitate comună per token, fotografii și câmpuri aditive; indexuri și Partner API neschimbate
- [x] Documentație, OpenAPI și pagina Dezvoltatori; 12 teste izolate trec; HTTP 401, documentație desktop/telefon și build OK, fără modificări de date sau publicare. Inventarul autentificat real nu a fost verificat: fără token de feed disponibil.
- [x] Contract păstrat strict aditiv; commit la încheiere

## ANS2 — Storia Primary Market
- [x] Documentație actuală și GET real taxonomie salvat în repo; adăugate area_from, area_to, price_per_sqm_from, estate_type și opțional construction_start_date. Stadiul și total_units existau; buildings_count și price_to nu au URN în taxonomie și nu sunt inventate.
- [x] Cont dezvoltator separat, publicare durabilă părinte/unități și notificări; mutare confirmată, retragere veche după succes, isolated primary și retragerea unităților scoase
- [x] Interfață; 23 teste ANS2 și testul formularului trec; build OK; commit la încheiere, fără publicare sau apeluri de modificare Storia
- [ ] Verificare vizuală autentificată: mintarea contului propriu nu găsește un utilizator asociat; necesită autentificarea solicitantului în previzualizare. Fluxurile verificate cu date simulate și bază izolată, fără publicări reale.

## ANS1 — Ansambluri
- [x] Schemă, acces pe agenție/agent, atașare atomică, ștergere logică și interval automat la citire, fără amestecarea monedelor
- [x] Listă/fișă, fotografii, unități, selector și filtru în Proprietăți
- [x] 11 teste noi izolate trec; schema confirmată și build OK; commit la încheiere, fără publicare
- [ ] Verificare vizuală autentificată: solicitantul nu are cont asociat pentru sesiune; browserul fără sesiune rămâne gol, fără erori raportate. Salvarea formularului este verificată doar prin test simulat, nu cu date reale.

## SA2 — Statistici doar pentru agenții active
- [x] Regulă comună SQL/TS, agregate active și listă separată de agenții inactive; acces exclusiv SuperAdmin
- [x] Taburi Active / Expirate și suspendate, număr și căutare, CSV, fără panou de agenți pentru inactive
- [x] 8 teste exclusiv SA2 pe migrarea aplicată și tabel randat; build OK; fără publicare sau modificarea datelor agențiilor
- [ ] Verificare vizuală autentificată: solicitantul nu are cont asociat pentru sesiune; necesită autentificarea lui în previzualizare. Nu există dată separată de suspendare sau expirare trial; se afișează expirarea abonamentului când există.

## SEO1 — SEO tehnic și AEO public
- [x] Redirect 308 pentru slash final; cache public 600s și /app no-store, verificate HTTP
- [x] Rezumate 40–60 cuvinte, date editoriale comune, entități și FAQ dezvoltatori
- [x] 58 imagini OG, sitemap 64 URL-uri/14 imagini, profiluri opt-in, llms-full 200 și legături interne
- [ ] IndexNow: secret creat și trimitere/deduplicare pregătite; activare blocată deoarece verificarea cere expunerea publică a cheii private. Nicio trimitere reală, nici fișier public cu secret.
- [x] 8 teste exclusiv SEO1 trec; build OK, pagini desktop/telefon fără erori sau overflow; fără publicare
- [x] Commit la încheiere; toate modificările site-ului live necesită următoarea publicare

## AG1 — Lista agențiilor publice
- [x] Toate agențiile reale neascunse, ordine acces activ apoi alfabetică; fără status public
- [x] Profiluri inactive fără agenți/contact; oraș public; număr/JSON-LD/sitemap folosesc aceeași listă. Profilurile nu erau și nu sunt în sitemap; pagina profilului nu afișează anunțuri.
- [x] Lista reală desktop/telefon: 5 agenții, DENDY și Daniel prezente, JSON-LD și sitemap confirmate; fără erori sau depășire lățime
- [x] 20 teste exclusiv noi/modificate trec, build OK; fără publicare. Niciun profil activat în datele reale: protecția profilurilor inactive verificată în baza izolată, fără activarea lor; commit la încheiere.

## AI19 — Timp de răspuns și rezervă autofill
- [x] Diagnostic: Mistral neconfigurat, fallback absent; 503 și retry principal 60s×2. Corpul Google/poze/durate individuale nepăstrate; depășirea Worker neconfirmată.
- [x] Rezervă Mistral sau flash-lite, 15s principal + 0,5s pauză + 8s rezervă; istoric limitat 1,5s; catalog compact, 4500 tokenuri, low deja existent
- [x] Jurnal attempts și mărimi fără conținut, mesaj supraîncărcare; rezervarea 07:15:22 restituită, cron activ 5 minute / vechime 10 minute
- [x] 25 teste exclusiv noi/modificate trec; build OK; commit pregătit, fără publicare sau apeluri AI reale
- Latența reală și fluxul autentificat nu au fost verificate: verificarea cerută este fără apeluri reale; bugetul providerilor este 23,5s, separat de citiri/taxare/rețea.

## AI18 — Ordinea automată a pozelor
- [x] Aplicare automată creare/editare, anulare în memorie și protecție copertă manuală
- [x] Prompt și validare strictă photo_order, teste țintite; fără publicare
- [ ] Verificare în formular autentificat: solicitantul nu are cont disponibil pentru autentificare în previzualizare; fluxurile creare/editare sunt verificate prin teste cu răspunsuri simulate, fără scrieri reale.

## AI17 — Completare aprofundată
- [x] Tabel de reguli și prioritate agent > text > istoric > poze > deducții; prompt aprofundat și 8000 tokenuri
- [x] Istoric prin accesul agentului, aceeași organizație, adresă apoi <30m, maximum 20; rezumat și context formular
- [x] 16 teste noi fără apeluri reale, inclusiv citire simulată și aplicare în formular; fără publicare
- Nu există residential_complex în schema actuală: potrivirea după complex nu se activează. Pază/acces cu cartelă nu au opțiuni în nomenclator; nu sunt mapate la alte dotări. Pod folosește câmpul existent has_loft, curte opțiunea Imobil.
- [ ] Verificare vizuală cu cont și istoric real: necesită autentificarea solicitantului; testele folosesc date simulate, fără salvări.

## AI16 — Camere și dormitoare
- [x] Completare suplimentară: camere/dormitoare din poze și texte generate validate, medium/derived, cu prioritate pentru agent; 37 teste modificate, inclusiv aplicare în draft cu furnizor simulat
- [x] Titlul ajunge în context; forma „3 camere” este recunoscută deja. Lipsesc singular/prescurtări/studio/dormitoare și deducții; zero nu era gol. Formularul nou nu inițializează camere/dormitoare cu numere.
- [x] Parser/deducții și valori implicite nealese tratate ca goale; alegeri manuale păstrate în creare/editare
- [x] 28 teste noi fără apeluri reale, inclusiv titlu → furnizor simulat → formular; fără publicare
- [ ] Verificare vizuală autentificată: sesiunea proprie nu poate fi creată deoarece solicitantul nu are cont asociat; fluxul verificat prin test fără salvări.

## AI15 — Corectarea formei textului
- [x] Corectare titlu/descriere cu previzualizare în formularul comun, credite text_fast și rezervă existentă; activare prin ai_marketing
- [x] Normalizare deterministă, validarea numerelor/lungimii/contactelor și normalizare autofill
- [x] Teste noi fără AI real, build OK; fără publicare
- [ ] Verificare în cont: solicitantul nu are cont asociat; necesită autentificare în previzualizare. Aplicarea/anularea verificate cu răspuns simulat în testul componentei.

## EX1 — Redenumire „Habitoo Captură” → „Habitoo Catch”
- [x] Numele nou în toate textele afișate: /extensie-chrome (titlu, meta, pași), Setări → Profil, ecranul „Permite”, notificarea fără dispozitive, politica de confidențialitate
- [x] Neschimbate: URL /extensie-chrome, ID Chrome Web Store, endpointuri /api/public/extension/v1/*, tabele, sursa contactelor „Captură <site>”, activitatea „Importat cu extensia Chrome din …”
- [x] Fără versiune minimă/recomandată în cod (doar versiunea instalată citită din atributul data-habitoo-extension); build OK, verificat în browser pe ambele pagini publice
- [ ] Setări și ecranul „Permite” nu au fost văzute autentificat: niciun utilizator asociat solicitantului

## OC1 — Contact proprietar la preluare
- [x] Helper tranzacțional comun captură/MAP aplicat: telefon RO, deduplicare per agenție, proprietar existent păstrat, fără acord implicit
- [x] Rubrica Proprietar redenumită Contacte, cu etichetă Proprietar și citire directă după ID, telefon, fișă, apel și WhatsApp
- [x] 7 teste noi izolate trec pe migrarea aplicată; build OK, fără publicare sau importuri reale
- [ ] Extensie: codul popup/extragerii nu există în repo; necesită sursa extensiei actuale pentru actualizare și creștere versiune
- [ ] Verificare vizuală în cont: nu există utilizator asociat solicitantului; necesită autentificare în previzualizare
- MAP existent importă din listings, nu market_listings; telefoane prezente în Homezz (452) și Facebook (594). Anuntul acceptă telefon, dar zero valori actuale; OLX/Storia/Imobiliare/Imoradar/Romimo fără telefon în MAP. market_listings fără coloană telefon și fără flux de import CRM; un singur raw_data Romimo are o cheie de contact, neverificat ca telefon valid.

## ST1c — Expirare confirmată de Storia
- [x] Cron 334 eliminat, funcții/triggere fixe eliminate, expires_at gol și deprecated; numai toate uuid-urile outdated debifează atomic
- [x] Webhook/meta comune, valid_to informativ, avertisment tranzacție parțială, autoprelungire protejată și OLX direct independent
- [x] 9 teste exclusiv expirare cu handler-ele reale și bază izolată; verificări schemă/cron confirmate, fără publicare sau apeluri Storia

## ST1b — Termen fix Storia
- [x] Termen 30 zile la publicare, recalculare la autoprelungire, expirare atomică orară fără API; cron 334
- [x] Afișare și 4 teste izolate actualizate trec; build OK; fără publicare

## ST1 — Expirare Storia fără autoprelungire
- [x] Stare/data per anunț, debifare atomică și notificare unică, fără retragere
- [x] Webhook și reconcile comune; data/Expirat în Promovare; 4 teste noi cu bază izolată, fără publicare
- [x] OLX exportat ține de Storia; OLX direct rămâne independent; la două tranzacții se debifează numai după expirarea ambelor
- [ ] Confirmare vizuală pe anunț expirat real: nu s-au schimbat date reale și nu s-a apelat Storia; disponibilă după publicare explicită

## HD1 — Fotografii rapide HomeDirect
- [x] Cache limitat pentru redirecturi și semnături, cu verificările publice păstrate
- [x] URL direct doar în publicarea HomeDirect; 9 teste noi izolate trec, fără publicare
- [x] Fotografie reală: redirect repetat 5–9 ms, descărcare JPEG 200; prima cerere rămâne lentă, cache per instanță; producția nemăsurată deoarece nu se publică

## AI8b — Încheiere rezumat Azi
- [x] Acces agenție activă, claim atomic prin ai_attempted, Actualizează fără AI
- [x] 11 teste exclusiv daily-brief cu date simulate; fără AI real sau publicare, build OK

## AI8 — Rezumat zilnic Azi
- [x] Date personale complete, secțiune Echipă și cache zilnic cu frază AI unică
- [x] Card Acasă, actualizare doar date și legături directe
- [x] Numai teste rezumat zilnic; fără apeluri AI reale sau publicare
- [ ] Verificare în cont: sesiunea solicitantului nu poate fi creată (niciun cont asociat); necesită autentificare în previzualizare

## Outreach — Campanii email (fără trimitere)
- [x] Schemă Superadmin, import CSV și excluderi globale cu audit atomic
- [x] Meniu, liste, detalii paginate și filtre
- [x] Teste țintite și acces refuzat în cont agency_admin; fără publicare sau cod de trimitere
- [ ] Flux vizual import → detalii → excludere în Superadmin: sesiunea disponibilă este administrator de agenție; nicio listă de test creată în baza reală

## Q1 — izolarea portalurilor blocate
- [x] Timeout Imobiliare.ro 15 secunde (inclusiv corp/releu), TIMEOUT final, abandonuri maximum 3 și preluare echitabilă maximum 2/portal
- [x] Stare durabilă releu, amânare 15 minute, notificare SuperAdmin și reluare automată prin workerul armat existent
- [x] Detectare lot blocat și anulare autorizată „Oprește restul”, protecție împotriva rezultatului unui worker vechi
- [x] Teste exclusiv noi/worker; raport real citit și oprire simulată verificată desktop/390, fără apeluri reale sau publicare
- [ ] Starea releului în cont SuperAdmin: sesiunea disponibilă este administrator de agenție; nu s-au schimbat roluri sau apelat releul

## D5 — ghid pentru site-ul propriu al agenției
- [x] Alegere portal/agenție înainte de file, pași și avertismente cu etichetele exacte din Setări; baza cardului este originea curentă + /api/public/sites/v1
- [x] Documentație Feed 1.2.3 și istoric, fără schimbări de comportament; contractul feedului și Partner OpenAPI păstrate
- [x] 20/20 teste exclusiv documentație/pagină; card → Feed → ghid și revenire Partner verificate 1440/390, fără overflow/erori; build OK, fără publicare

## P4 — implementare fără releu (cererea curentă)
- [x] Validare HTTPS/443 și DNS A+AAAA, semnare, secret criptat, timeout și răspuns limitat
- [x] Endpointuri, coadă ordonată, reîncercări 24h, suspendare/notificare și demo izolat
- [x] Controale SuperAdmin, OpenAPI 1.1.0 și exemple Node.js/PHP/Python; 49 teste P4 și 19 documentație, fără publicare
- [ ] Verificare conectată API → livrare → SuperAdmin: niciun portal API activ; nu s-au creat portaluri/chei sau livrări reale. Sesiunea disponibilă nu a afișat pagina SuperAdmin.

## P6 — documentație Partner API
- [x] OpenAPI separată din contractele implementate P1–P3/P5: 15 endpointuri, generare din tipuri/validări și teste de concordanță; feed JSON neatins (SHA-256 identic)
- [x] Partner API recomandat / Feed alternativ, endpointuri și ghid; chei emise manual, fără promisiuni de emitere automată
- [x] 38/38 teste exclusiv documentație/pagină; 1440/390 fără overflow, file/copiere/JSON 200 verificate, fără erori; fără publicare
- [x] Contractele Webhook/Delivery și exemple semnătură Node.js/PHP/Python disponibile în 1.1.0; /dezvoltatori verificat 1440/390 fără overflow, endpointuri fără cheie 401.

## P5 — mediul Partner API de test
- [x] Agenție demo ascunsă, allowlist, 2 agenți / 12 anunțuri fictive în stocare API separată; zero proprietăți/profiluri/lead-uri/conexiuni CRM, fără prezență în feed; Stare agenții exclude demo
- [x] Simulare/reset doar test, scrieri private cu marcaj Test și expirare 30 zile prin curățarea orară existentă; notificări exclusiv SuperAdmin în aplicație, fără ingest/email push
- [x] Activitate chei test și reset SuperAdmin; 13/13 teste exclusiv noi trec; /agentii, /integrari și homepage fără demo, fotografii 200, endpointuri fără cheie 401; build OK, fără publicare
- [ ] Flux complet cu cheie reală de test și verificare SuperAdmin: niciun portal API activ configurat; nu s-au creat portal/cheie sau notificări reale pentru test
- [x] Webhooks demo: configurație, secret și coadă separate test/live, evenimentele simulării folosesc triggerul P2.

## P4 — webhooks Partner API
- [x] Configurare/test/livrări API, semnare și protecție HTTPS publică, secret criptat; releul extern neschimbat.
- [x] Coadă atomică din evenimentele P2, ordine per portal/mediu înainte de alocarea seq, reîncercări și suspendare/notificare; trezire la enqueue, retry în cron-ul Partner existent.
- [x] Controale SuperAdmin, teste exclusiv noi și verificări fără publicare sau livrări reale; verificarea conectată rămâne explicit blocată mai sus.

## P3 — răspunsuri ale portalurilor API
- [x] POST-uri cu Idempotency-Key obligatoriu, validări, RPC-uri service-only pentru stări/date, deduplicare și email 10 minute; migrări 0252/0253 aplicate
- [x] Stări/motive pe cardul portalului, respingeri integrate în readiness agent/admin fără duplicate, mesaje în fila existentă; statistici 30 zile cu citire caller-RLS completă și grafic zilnic
- [x] 21/21 teste exclusiv noi P3; cele patru endpointuri fără cheie → 401; secțiunea goală reală verificată în cont desktop/390px fără overflow sau erori; build OK; push/contacts neschimbate, fără publicare/emailuri reale
- [ ] Flux complet API → fișa agentului cu feedback și grafic populat: nu s-au emis chei și nu s-au creat lead-uri/stări/statistici reale pentru test; necesită portal API activat și cheie de test cu agenție allowlisted (lista rămâne goală până la P5).

## F2 — confidențialitatea adresei în feeduri
- [x] Funcție comună pentru JSON, Kyero, Properstar și Partner API; publicarea push și datele proprietăților rămân neschimbate
- [x] OpenAPI 1.2.2 și istoric vizibile la /dezvoltatori; 6/6 teste F2 și 28/28 documentație trec, fără publicare
- [x] Testele site-feed: 99/106 trec; 7 eșecuri independente de F2 în testele de chei/index (mock-uri rămase înainte de filtrul key_type=index introdus în P1). Neschimbate, în afara obiectivului F2.

## P1 — Partner API v1
- [x] Migrarea 0250: reutilizare portaluri/chei K2/K1, tip index/api și test/live, 120/min atomic, idempotență 24h și curățare SQL orară (ferestre >1h, jurnal >30 zile)
- [x] /api/public/partner/v1/me public, erori uniforme și request ID, rate-check fail-open cu timeout/jurnal, allowlist test goală până la P5; cititorii index exclud cheile API
- [x] SuperAdmin Portaluri API: creare/editare, mod/limită/logo, chei unice/revocare, ultima folosire, jurnal 7 zile filtrat/paginat; catalogul dinamic și activarea existente reutilizate
- [x] 31/31 teste exclusiv noi; HTTP fără sesiune Host www/crm → 401 JSON cu X-Request-Id, ruta necunoscută tot autentificată; build OK, fără publicare sau portaluri/chei reale create
- [ ] Flux complet și verificare vizuală SuperAdmin: sesiunea disponibilă este admin agenție, redirecționată la /app; acces SuperAdmin indisponibil. Confirmarea pe domeniile publicate așteaptă publicare explicită (interzisă în P1).

## K2 — portaluri cu feed create din SuperAdmin
- [x] Portaluri dinamice, validări slug/prefix, logo privat cu citire publică opt-in și creare atomică cu prima cheie; migrările 0247–0249 aplicate
- [x] Index/XML generice, autentificare izolată și sursă lead din numele portalului; dezactivare 401
- [x] Registru comun izolat pe cerere în activare, selecție, republicare și lucrări programate; afișare/numărătoare publică opt-in și prioritate portaluri din cod
- [x] 100/100 teste numai noi/site-feed; Integrări verificată 1440/390 fără depășire sau erori; fără schimbări la /dezvoltatori, date de portal create sau publicare
- [ ] Verificare formular și creare completă în SuperAdmin: sesiunea disponibilă este admin de agenție și accesul redirecționează la Acasă; nu s-au creat portaluri reale în teste

## K1 — chei de index administrate în SuperAdmin
- [x] Stocare SHA-256, RLS SuperAdmin, audit fără chei și ultima utilizare limitată atomic la 5 minute; migrare 0246 aplicată
- [x] Autentificare gestionată și compatibilitate până la revocare explicită pentru cheile existente și tokenurile JSON/XML; fără modificarea formatelor
- [x] Pagina Portaluri cu feed, listă fără chei/hash-uri, generare unică și revocare confirmată
- [x] 91/91 teste numai noi/site-feed; build OK; contul disponibil de admin agenție este redirecționat la Acasă; fără publicare sau revocări reale
- [ ] Verificare vizuală și flux complet în SuperAdmin: necesită sesiunea SuperAdmin a utilizatorului în previzualizare (contul disponibil este admin agenție; mintarea propriului cont nu a găsit un utilizator)

## D4 — autentificare clară pentru integratori
- [x] Explicații din cod pentru cheia de index, tokenul agenției, compatibilitate și XML; OpenAPI 1.2.1 și istoric; diferența 401/403 pentru tokenurile altui portal documentată exact
- [x] 28/28 teste numai documentație/pagină; afișare verificată 1440/390 fără depășire sau erori; build OK; copierea existentă nu a putut fi confirmată în browser; fără modificări de feed sau publicare

## D3 — documentație pentru integratori externi
- [x] Listele formularului și SELECT DISTINCT confirmate fără valori istorice în afara lor; categoria terenului rămâne text liber, fără listă fixă corespunzătoare
- [x] OpenAPI 1.2.0, descrieri externe și câmpuri rezervate grupate; limita GET visits documentată, fără schimbări de feed; pole provine din compatibilitatea ImmoFlux în primul mapper (6 septembrie), fără funcție în aplicație și zero valori true în date
- [x] 27/27 teste numai documentație/pagină; pagina și OpenAPI 200 verificate 1440/390, fără depășire sau erori; build OK, fără publicare

## F1 — feeduri complete și vizualizări fără dublare
- [x] XML/index: citiri complete paginate, erori 503 cu Retry-After 300, filtre comune JSON/XML și token exclusiv al portalului; imposibilitatea reprezentării Kyero nu produce inventar parțial
- [x] event_id pentru vizualizări cu deduplicare atomică per agenție/portal; migrare aplicată, RPC doar server, test tranzacțional cu revenire la eroare și token rotit
- [x] OpenAPI 1.1.0/documentație „Vizualizări” actualizate; 93/93 teste numai site-feed/noile XML, pagină verificată; fără publicare/push sau schimbări de anunțuri

## D2 — pagină publică pentru dezvoltatori
- [x] Documentație și exemple generate din OpenAPI, navigare desktop/telefon și copiere
- [x] Metadate, sitemap, linkuri din subsol și Integrări
- [x] Verificare vizuală 1440/390, fără depășire orizontală; 7/7 teste ale paginii noi, fără publicare

## D1 — specificație publică pentru integrarea portalurilor
- [x] Inventar din cod: șase indexuri INDEX_PORTALS, feed JSON, media, lead-uri, vizualizări și XML Kyero; diferențele reale documentate
- [x] OpenAPI 3.1 în română în public/dezvoltatori/openapi.json: 11 căi, 12 operații, 87 câmpuri de proprietate; validare față de schema oficială, HTTP 200 fără autentificare inclusiv Host www; disponibil în producție doar după o publicare explicită
- [x] Exclusiv tests/portal-openapi.test.ts: 6/6 verificări trec; rute/metode, INDEX_PORTALS, mapper real și câmpuri nested; fără date schimbate, apeluri la portaluri sau publicare; build OK

## A8 — mesaje portaluri pe Acasă
- [x] Nume din registry, mesaje pentru preluare automată și gruparea erorilor pe peste două portaluri; 25/25 teste property-readiness/Acasă trec, build OK
- [x] MRM: 28 oferte active cu publish_status=unpublished, blocate local înaintea portalurilor (12–14 portaluri/ofertă); alte 12 publicate au câte o eroare veche din 3 octombrie; doar citire, fără publicare

## S3 — primele cinci pagini de funcții
- [x] Cinci pagini cu 693–716 cuvinte, legături din carduri și secțiuni; matching → potriviri-automate fără dubluri în cuprins
- [x] Doar testul funcționalităților rulat: 8 teste trec; pagini 200, metadate și sitemap confirmate; navigare desktop și text mobil verificate; fără publicare

## S1.1 — acordul numeralelor
- [x] Helper comun; acord corect pe homepage, /integrari și /functionalitati; 44 teste din cele trei fișiere cerute trec, pagini și metadate verificate; fără publicare

## Contracte C3 — șabloane standard
- [x] Catalog/mapare câmpuri și trei texte standard exacte aplicate prin 0233; hash-urile coincid, tipuri ascunse
- [x] Tabel vizionare în previzualizare/PDF; numerotare combinată prin 0234; editor/copiere agenție accesibil din Contracte → Șabloane
- [x] 5/5 teste noi C3; șabloane și tabel cu două imobile verificate în cont; fără salvări/creări/emailuri; build OK

## Contracte C2 — serie și număr tipărit
- [x] Serii per agenție/tip, alocare atomică și setări doar admin agenție; migrarea 0232 aplicată și coloanele verificate
- [x] Variabile, PDF și listă separate de numărul intern; închiriere/comodat fără număr tipărit
- [x] 7/7 teste noi C2; setare/exemplu/indicație verificate în cont, fără salvări/creări reale sau emailuri; build OK

## Contracte C1 — adaptare
- [x] Tipuri/roluri aditive, numerotare anuală atomică și acces creator/responsabil
- [x] Identitate client criptată, copiere la parte, număr și filtru tip în listă
- [x] 6/6 teste noi C1 pe migrarea reală într-o bază izolată; browser autentificat: filtru tip și Document nou; fără creări reale/emailuri, build OK

## Filtrul unic Portaluri
- [x] Opțiuni comune în panou/listă; selecție multiplă, conversie URL/filtre salvate, fără câmp Promovare
- [x] SAU în stări/promovări/prelungire și ȘI între tipuri, numai citire înainte de count/paginare
- [x] 98 teste strict filtre/listă; MRM autentificat: ClickImob publicate 58, Imospot SAU VDI erori 35, Storia publicate ȘI prelungire activată 27; URL/reload și dark 390px fără depășire, build OK

## Filtrul Promovare — erori pe portal
- [x] Grupe pentru toate portalurile activate și opțiuni de erori; combinare SAU în tip / ȘI între tipuri
- [x] Filtrare server, URL și filtre salvate; 77 teste strict pentru filtru/listă trec; build OK
- [x] MRM autentificat: Imospot 35, Imospot SAU VDI 35, prelungire activată ȘI eroare Storia 0; URL/reload și 390px fără overflow verificate

## Panoul de filtre în stilul nou (Proprietăți)
- [x] Tab-uri fără aspect de dosar: 15px bold, activ cu linie aurie 2px, linie border sub toate
- [x] Panou card surface, colțuri 14px, padding 20px; câmpuri 40px / colțuri 10px / text 14px stânga
- [x] Etichete 13px/600 muted-foreground; „Caută" bleumarin 40px bold; linkuri 14px semibold gold-dark
- [x] Ferestrele de filtre (localități, zonă, valabilitate, alte filtre, portaluri, promovare) colțuri 12px
- [x] Verificat în cont: stiluri calculate corect, 12px pe toate pop-up-urile, fără scroll orizontal la 390px
- [x] Teste: 155 trec (inclusiv 6 ale panoului); build OK

## Repararea a 4 teste stricate din turnuri anterioare
- [x] OnboardingTour.test.tsx + OnboardingTour.context.test.tsx + PortalRepublishDialog.test.tsx: lipsea `// @vitest-environment jsdom` (window/document/localStorage nedefinite)
- [x] property-portal-grid.test.ts: clasele și mărimea logo-ului din cardul de publicare se schimbaseră la compactare (gap-3, xl:grid-cols-3 2xl:grid-cols-4, size 32)

## Titlul hero — dimensionare după Manrope
- [x] h1 homepage 36/44/56px, line-height 1.08, letter-spacing -0.02em (inline, fiindcă regula globală `h1,h2,h3{letter-spacing:0}` bat utilitatea), coloana text 1.05fr
- [x] Playwright 1440/1024/390: 4/4/4 rânduri, fără scroll orizontal, aurul și textul neschimbate; 92 teste + build OK

## Topbar și PageHeader — aspect
- [x] Actualizare strict vizuală a barei, controalelor și antetului standard; funcții/bannere/data-tour păstrate
- [x] 67 teste ghiduri + 1 notificări trec; build OK. În cont: căutare HB-1271, scurtătură, QuickAdd, suport și notificări; desktop 64px, telefon 56px și toate cele 7 controale 44×44px, fără scroll orizontal sau erori. 50 pagini folosesc PageHeader; fișa proprietății și fișa utilizatorului SuperAdmin au antete proprii. Fără modificări de date/publicare.

## Meniu lateral compact
- [x] Logo deschis și favicon derivat, trei secțiuni, cont compact; roluri/AI și selectorul legacy Portofoliu păstrate, migrare stare veche
- [x] 17 teste meniu/acces + 67 ghiduri trec; cont real desktop/72px/390: grup activ deschis, prima subpagină în 72px, navigare mobilă la Contacte fără erori. Build OK; fără date modificate sau publicare.

## Paleta Bleumarin & auriu
- [x] Tokenuri globale și Manrope; raze, materiale și reguli dark păstrate; Fraunces rămâne pentru materiale
- [x] Homepage/login 1280/390: butoane vizibile și fără erori; contraste 4,51–16,95:1; build OK; inventar hex în 6 componente/pagini. 6 teste homepage/login/sidebar randat trec; un test vechi sidebar cere Lead-uri în grupul Clienți (meniul actual le are separat), neschimbat.

## Promovare — încadrare social și carduri compacte
- [x] Editor + previzualizare 360px, miniaturi fără depășire, portaluri 3/4 coloane cu toate controalele păstrate
- [x] Capturi autentificate HB-1271 la 1440/1920/390: fără depășire, 3/4/1 coloane; inventarul butoanelor și opțiunilor identic înainte/după; 40 teste trec, build OK. Fără publicări sau modificări de date.

## Caracteristici — panouri echilibrate și numai Carduri
- [x] Detalii lângă Suprafețe/Clădire suprapuse; eliminare căutare, mod În linie și preferința veche, aceeași componentă la creare
- [x] 12 capturi autentificate fișă/creare la 1440/1920 sus/mijloc/jos: două coloane cu diferență de înălțime ~50px, fără depășiri; căutarea/comutatorul absente. Aceleași 85 chei de salvare ca verificarea anterioară, cerere interceptată fără scrieri reale; 34 teste trec, build OK.

## Fișa proprietății — aspect Localizare și Descriere
- [x] Localizare compactă cu hartă laterală; Descriere cu etichete deasupra, fără schimbarea câmpurilor/salvării
- [x] HB-1271: 8 capturi autentificate 1440/390, citire/editare, fără depășire; ambele cereri de salvare identice înainte/după, interceptate fără scrieri reale; 46 teste trec, build OK

## ACP — detalii tehnice doar SuperAdmin
- [x] Filtrare pe server și în toate ecranele ACP, inclusiv PDF-uri existente
- [x] Teste pe roluri și rezultat identic
- [ ] Verificare vizuală în cont

## Fișa proprietății — corecturi grupare și Localizare
- [x] Restabilire Detalii/Suprafețe/Clădire/Utilități/Finisaje/Dotări și Carduri/În linie, fără acordeoane
- [x] Filă Localizare înainte de Prezentare, aceeași stare și salvare, păstrarea panoului Locație
- [x] 26 teste trec; build OK; verificare autentificată desktop 1440/mobil 390, salvarea interceptată confirmă adresa și toate câmpurile de localizare, fără scrieri reale sau erori în pagină

## Imobiliare.ro — tranzacție schimbată
- [x] Retragere în draft cu motiv jurnalizat, referință distinctă și păstrarea exclusivă a anunțului nou
- [x] 176 teste Imobiliare.ro fără rețea trec: ambele schimbări, aceeași tranzacție, ofertă dublă, retragere refuzată și reluare după creare parțială; build OK; fără apeluri reale

## Locuit — site public
- [x] Curl înainte: pagina 404, Locuit.ro absent din integrări și homepage
- [x] Pagină, card, logo și sitemap prin conținutul public existent
- [x] 40 teste; curl după: pagină 200, SEO, liste și sitemap; logo și navigare verificate desktop/telefon

## Imobli — site public
- [x] Curl înainte: pagina 404, Imobli.ro absent din integrări și homepage
- [x] Pagină, card, logo și sitemap prin conținutul public existent
- [x] Teste și curl după: pagină 200, SEO, liste și sitemap

## Imobli — index separat
- [x] Înainte de modificări: curl ClickImob cheie greșită 401; portal properties fără token 401
- [x] Registry, adaptor/index comun parametrizat, tokenuri izolate și logo oficial; card verificat desktop/mobil fără activări
- [x] 1.641 teste portaluri/feed trec, build OK; curl Imobli cheie greșită 401, ClickImob cheie greșită 401, portal fără token 401; ClickImob cheie corectă 200 cu aceleași 2 agenții și date ca versiunea publicată
- [ ] Verificare index/token real: așteaptă IMOBLI_INDEX_KEY și oferte Imobli selectate explicit de utilizator

# SEO public — pasul 1a

## ZUP — etapa 3
- [x] Publicare/actualizare pe tranzacții în coada existentă, recuperare timeout fără retry orb și rate limit per cont
- [x] Fotografii urmărite după ID, retragere/reactivare și status pe card cu claim durabil 1/min
- [x] 1.577 teste portaluri trec, build OK; card Setări desktop/mobil verificat; ZUP rămâne absent public
- [ ] Verificare live și card Publicare: zero agenții conectate și nomenclator gol; sesiunea disponibilă nu este SuperAdmin. photos_urls la PUT și ID-uri poze/timestampuri nedocumentate: corespondențe necunoscute blocate, adăugarea lângă fotografii păstrate blocată până la confirmarea comportamentului real. Fără publicări reale efectuate.

## ZUP — etapa 2
- [x] Nomenclator imobiliar, caracteristici și locații cu sincronizare atomică și diferențe în SuperAdmin
- [x] Mapper pur, validări și previzualizare fără tokenuri; publicare în continuare blocată
- [x] Redirect /login cu refresh unic; 48 teste ZUP finale și suita de 1.560 teste portaluri trec, card Setări verificat desktop/mobil
- [ ] Sincronizare reală și ecranele SuperAdmin/previzualizare: nicio agenție ZUP conectată; sesiunea disponibilă nu este SuperAdmin. Opțiunile condiționale/range nu sunt documentate complet și sunt omise până la verificarea nomenclatorului real.

## ZUP — etapa 1
- [x] Documentație verificată: endpointurile form din /zapi/v1, durata din expires_in, /anunturi ca array fără paginare documentată; logo oficial din antet; publicare blocată și fără pagini publice
- [x] OAuth per agenție cu state unic, tokenuri criptate, refresh cu lock durabil/CAS și deconectare; GET /anunturi returnează doar număr
- [x] Card neconfigurat și logo verificate în cont pe calculator/telefon; callback cu state invalid respins; teste simulate fără rețea sau publicare reală
- [ ] Conectare/test live ZUP și card SuperAdmin: lipsesc credențialele aplicației și sesiunea disponibilă nu este SuperAdmin; fluxul de token este verificat numai prin simulări

## Ofera — etapa 4
- [x] Stări per tranzacție și intenție Ofera în coada existentă; migrații 0217/0218 aplicate; DELETE numai înainte de hard-delete, soft-delete și realocarea dezactivează
- [x] Card Ofera cu activare separată, retrimitere confirmată de unică folosință, promovare 406 și valabilitate fără reînnoire automată
- [x] 1.511 teste portaluri + 6 teste ștergere cont trec, build OK; corp real HB-1265 generat fără publicare și fără completarea ID-ului furnizor lipsă
- [ ] Verificare vizuală card și acțiuni: pagina reală nu expune fila Publicare în sesiunea disponibilă; acțiunile și persistarea verificate cu răspunsuri simulate, nu pe portalul real

## Ofera — etapa 3
- [x] Localizare și mapper pur numai din nomenclator; drafturi incomplete omit ID-urile nerezolvate, fără publicare
- [x] Monedă SuperAdmin EUR/RON și previzualizare fără token/apel Ofera; protecție server testată
- [x] 42 teste noi fără rețea, 1.482 teste portaluri trec și build OK; HB-1265/HB-1129/HB-1121 previzualizate real și anonimizate, toate blocate doar de ID furnizor lipsă, fără avertismente
- [ ] Verificare vizuală dialog și salvare monedă: contul disponibil nu este SuperAdmin; proprietatea reală deschisă, butonul privilegiat absent. Fără modificări de date sau publicare.

## Ofera — etapa 2
- [x] Nomenclator public complet, validare și salvare atomică idempotentă cu diferențe; migrația 0216 aplicată
- [x] Panou SuperAdmin, program săptămânal luni 03:17 UTC cu skip fără agenții active și notificări atomice ale parametrilor
- [x] 32 teste Ofera și 1.440 teste portaluri trec, build OK; sincronizare reală: 32 categorii, 42 județe, 13.933 localități, 1.203 zone; a doua rulare fără modificări; categorii 94/102/515/389 recitite
- [ ] Verificare vizuală panou: sesiunea disponibilă e administrator de agenție, fără acces SuperAdmin. Execuția programată pe site așteaptă publicarea explicită a noului endpoint; programul este creat, fără publicare automată.

## Ofera — etapa 1
- [x] Registru, ID furnizor SuperAdmin, stare fără secrete și test conexiune; fără publicare sau conținut public
- [x] Client cu răspunsuri din corp, jurnal privat redactat și token criptat cu lock global; migrație aplicată
- [x] 26 teste Ofera fără rețea și toate cele 1.434 teste portaluri trec, build OK; Ofera cu OF verificat în Setări → Portaluri în cont, fără mutații și erori runtime
- [ ] Test live și verificare formular SuperAdmin: lipsesc cele patru secrete OFERA; sesiunea disponibilă este administrator de agenție, redirect SuperAdmin verificat

## Storia — prelungire automată per anunț
- [x] Payload explicit cu prioritate proprietate și aceeași valoare pentru ambele tranzacții
- [x] Bifă, revenire la implicit, coadă PUT doar pentru active/în procesare și rezultat; setări descriu și republicarea existentă la expirare, neschimbată
- [x] 135 teste țintite și 1.393 teste portaluri trec, build OK; card verificat în cont pe calculator/telefon, bifă editabilă după Editează, fără depășiri sau erori. Salvarea și trimiterea validate prin teste simulate, nu prin modificări sau cereri reale către Storia.

## Integrări publice — patru portaluri
- [x] Pagini imo24/zonata/homedirect/imopedia, rezumate și data sitemap 2026-10-29
- [x] Homepage, FAQ/JSON-LD și logourile oficiale existente; registrul și publicarea neschimbate
- [x] 31 teste publice și 1.354 teste portaluri trec; build OK; pagini, carduri, homepage și logouri verificate pe calculator/telefon, fără depășiri

## ZonaTa — timeout publicare HB-1264
- [x] Fotografii semnate în lot 24h, aceleași filtre/ordine; previzualizare transmite doar căi, verificată prin teste
- [x] POST 90s, celelalte metode 30s, mesaj real și recuperare după timeout doar live, inclusiv statusul primit
- [x] Jurnal înainte de preflight, finalizare succes/eșec/excepție și marcarea încercării abandonate la reluare; 75 teste țintite și 1.350 teste portaluri trec, build OK; fără publicare reală
- [ ] Verificarea vizuală a dialogului SuperAdmin: contul disponibil este administrator de agenție, fără acces la buton; pagina HB-1264 și fila Publicare deschise fără mutații. Întreruperea exactă din producție nu poate fi stabilită doar din jurnalul absent; lipsa dovezii de început este reparată.

## Republicare în fundal
- [x] Închidere la pornire, progres/redeschidere raport și notificare atomică persistentă cu link la lot
- [x] 9 teste trec (inclusiv notificare SQL atomică/idempotentă); browser: simulare 2 anunțuri, închidere/toast, 0/2 → 1/2, redeschidere, final după navigare, click notificare simulată și raport după reload. Fără joburi, notificări de test sau apeluri reale la portaluri. Build OK.

## Publicare — ordinea cardurilor
- [x] Inversare exclusiv vizuală Imobiliare.ro/VDI, păstrând indicii pentru locuri și toate comportamentele/conținuturile
- [x] HB-1168 verificată 1440/900/390 px, 3/2/1 coloane; Imobiliare.ro ultimul, fără rânduri următoare împinse în jos; spațiu lateral mare rămâne în ultimul rând la 3/2 coloane. Capturi salvate; build OK; nicio publicare. Storia era în sincronizare, deci starea publicată simultan pe absolut toate portalurile nu este verificată.

## Contacte — sursă și consimțământ
- [x] Formular comun adăugare/editare, sursă automată, filtre, istoric acord/retragere și ghid actualizat
- [x] 7 teste reguli + 26 teste ghid trec; contact real de test creat, filtre sursă/acord verificate, editat cu sursă proprie, retras cu istoric păstrat pe desktop/telefon, apoi șters; 0 contacte de test rămase. Build OK. Portalurile/MAP creează în prezent lead-uri/proprietăți, nu contacte; la asocierea unui lead sursa lipsă este completată fără acord implicit.

## Ghiduri interactive — etapa 5
- [x] Completare 8 ghiduri Management; 50 implementate, fără planificate. Progres distinct per rol/AI: agent 38–44, admin 44–50
- [x] 67 teste trec pentru agent/admin și desktop/telefon; cele 8 ghiduri parcurse în contul admin pe ambele dimensiuni, fără erori și fără acțiuni de salvare/trimitere/ștergere; 101 proprietăți, 6 profiluri, 0 comisioane, 0 obiective, 1 cerere neschimbate
- [ ] Parcurgere în cont agent real: autorizarea sesiunii agentului existent nu este disponibilă; verificat prin teste motor agent/admin, fără schimbarea rolurilor sau crearea de conturi
- [x] Inventar final și 6 capturi Comisioane, Setări profil/agenție și Integrări în Files; colecția creată, sincronizarea membrilor pending

## Ghiduri interactive — etapa 4
- [x] Eliminare inventar SuperAdmin și completare 13 ghiduri MAP/import/ACP/AI/chat/bara de sus
- [x] 53 teste trec; toate cele 13 ghiduri parcurse desktop/telefon, fără generări/salvări/importuri/trimiteri; numerele proprietăților, ACP, comentariilor, chatului și consumului AI neschimbate; build OK
- [x] Inventar actualizat: 42 disponibile + 7 planificate și capturi ghiduri 1, 6, 9 desktop/telefon în Files

## Trimite unui colaborator — ofertă neutră
- [x] Cod aleator revocabil, pagină și fotografii originale fără watermark aplicat, metadate foto eliminate; noindex, fără identitate/ID-uri/adresă exactă/comision în DTO/HTML și previzualizare neutră
- [x] Dialog cu căutare trei agenți parteneri verificată, destinatar manual/canale/mesaj editabil, generare și dezactivare; butoane în detaliu/listă și activitate recitită în istoricul proprietății
- [x] 21 teste trec; fără cont desktop/telefon: 16 poze cu +10, vizualizator, HTML/head fără agenție/agent, fără JSON-LD, codul nu deschide /oferta; dezactivare manuală și media 404. WhatsApp interceptat, email simulat; nicio trimitere reală. Build OK
- [ ] Verificare vizuală pe proprietate inactivă: contul disponibil nu are proprietăți inactive; blocarea server/UI și revocarea ireversibilă la schimbarea statusului verificate izolat.

## Trimite oferta către client
- [x] Buton pe pagina proprietății și meniul listei, dialog mobil complet cu client/canale/mesaj
- [x] Eligibilitate activă/publicată și client din aceeași agenție pe server; email prin sendEmail existent, cheie stabilă, activitate/audit atomic; WhatsApp/SMS numai după confirmarea agentului
- [x] 27 teste trec (email simulat, eșec fără activitate, idempotență, SQL legături contact/lead/proprietate). Desktop/telefon: activ/inactiv, mesaj și URL WhatsApp interceptat; un link copiat real, activitate recitită în istoricul proprietății și legată la lead/agent. Fără emailuri sau mesaje reale; fără contacte în cont.

## Localități și zone multiple
- [x] Selector comun cu numere și listă pe tot ecranul pe telefon: MAP Habitoo/Facebook, Proprietăți și Oferte partenere
- [x] Filtrare OR parametrizată cu acces existent, totaluri exacte, URL și stare salvată, linkuri vechi inclusiv Sector 6
- [x] MAP desktop/telefon: Militari + Chiajna 111, plus Ilfov 520, fără alte zone; ștergere Militari 465, întoarcere păstrată. Proprietăți: Militari 88, ștergere/revenire corecte; Facebook și Colaborare aplică selecții. Eroare izolată Leaflet la navigarea din detaliu, filtrele fără erori.
- [ ] Test real Proprietăți Militari + Chiajna + Ilfov: contul agenției nu are Chiajna/Ilfov; fără creare sau mutare de date. Regula verificată SQL izolat.

## Oferta publică — galerie foto
- [x] PhotoViewer comun pe toate pozele publice, șase miniaturi și +N pe ultima; noindex și restul paginii neschimbate
- [x] Oferta cerută fără cont: 8 imagini distincte decodate desktop/telefon, +2 deschide 6/8, săgeți/taste și gesturi tactile reale în ambele direcții, Escape; fără erori. 17 teste trec, captură mobil în Files

## Ghiduri interactive — etapa 3
- [x] Implementarea celor 14 ghiduri Clienți și Activitate, maximum 8 pași, doar interacțiuni fără salvare
- [x] Inventar actualizat: ACP, Habitoo AI, Mesaje și bara de sus planificate; 29 disponibile + 38 planificate
- [x] 35 teste trecute; 11 ghiduri parcurse în cont desktop/telefon, fără salvări/trimiteri/ștergeri de date de lucru; inventar și capturi ghid 6 în Files
- [ ] Parcurgere reală și capturi ghiduri 2/8 + pagina cererii: lipsesc contacte, cereri și contracte în cont; fără creare de date pentru teste

## Ghiduri interactive — etapa 1
- [x] Fundație: progres per utilizator pe server, revendicare atomică între dispozitive, setare automată și bibliotecă filtrată după acces; inventarul viitor nu este executabil
- [x] Trei ghiduri complete, pași interactivi siguri, panou telefon fără suprapunere inclusiv ultimul buton; fără mutații de proprietăți în teste
- [x] Inventar grupat: 190 intrări viitoare plus trei disponibile, momente și acces, document și șase capturi în Files
- [x] 31 teste trec: utilizatori noi agent/admin desktop/telefon simulați + DB izolată; flux complet real în contul conectat desktop/telefon, progres 3/3 recitit, fără repornire după reload și fără erori; build OK
- [ ] Conturi noi reale agent și admin: sesiunea disponibilă este contul existent; nu s-au creat conturi sau schimbat roluri pentru verificare

## Fotografii pentru șase pagini publice
- [x] Fotografii generate coerente și versiuni WebP/JPG optimizate
- [x] Text stânga/foto dreapta, telefon sub text; OG unic, alte pagini neschimbate
- [x] Șase pagini HTTP 200 desktop/telefon, fără depășiri sau erori; WebP 69–113 KB, OG JPG 1200×630 116–155 KB; 12 capturi salvate; 23 teste trec, build OK; fără publicare

## Liste — păstrarea filtrelor
- [x] Stare persistentă per utilizator/listă, URL prioritar, resetare și MAP separat; Clienți, Lead-uri, Cereri și Oferte partenere
- [x] Întoarcere din detalii și Back cu pagina și poziția păstrate, verificată în cont desktop și telefon pe MAP/Proprietăți
- [x] 28 teste de stare/paginare/filtre; inventar: adăugate Contracte, Comisioane, Activități, Agenți și Date piață; listele administrative SuperAdmin rămân separate și neschimbate

## Studio AI — limite lunare pe agenție
- [x] Limite 50/30/10 configurabile de SuperAdmin; rezervări atomice și lună România, fără numărarea eșecurilor; rezultatele șterse păstrează consumul
- [x] Consum în Studio AI și mesaje de limită/resetare; consum real citit în cont desktop/telefon, fără generări reale
- [x] 40 teste Studio AI (inclusiv trigger SQL izolat) și 16 teste activare AI trec; build OK
- [ ] Verificare vizuală/salvare limite în cont SuperAdmin: contul conectat este administrator de agenție și este redirecționat corect; acces SuperAdmin indisponibil

## Oferte partenere — vizualizator foto comun
- [x] Vizualizator comun cu săgeți, taste, glisare și contor; poze clicabile și +N
- [x] Detaliile întorc toate pozele publicabile neconfidențiale, fără limita 12; ordinea existentă păstrată; X/Esc păstrează detaliile
- [x] HB-1265 în cont: 8 imagini distincte decodate pe desktop/telefon, săgeți/taste și glisare simulată; 15 teste trec, build OK

## Studio AI — MiniMax și fal
- [x] Documentație oficială verificată; MiniMax image-01, Hailuo Fast 768P/6 s fără polling pe server și fal Kontext direct; Replicate eliminat
- [x] Un eveniment ai_media per generare, actualizat la final; erori sigure; fără schimbări de interfață, tabel, bucket sau limite
- [x] 28 teste trec; imagine, îmbunătățire și video reale succeeded în cont; usage success pentru fiecare; build OK. Două încercări inițiale de imagine eșuate (link HTTP și refresh concurent), cauze reparate și testate
- [x] Imagini afișate după reîncărcare; video descărcat HTTP 200, H264 768×768, durată efectivă 5,875 s pentru cererea de 6 s; decodarea confirmată ffmpeg, redarea Chromium indisponibilă în mediul de test

## Muzică AI — eșecuri în producție
- [x] Coada fal (submit + urmărire cu pauze setTimeout) înlocuită cu apel direct POST fal.run, timeout 110 s; fără node:*, Buffer sau pauze — compatibil cu runtime-ul de producție
- [x] Erori neprevăzute: extra_info primește error_name + mesaj sigur (150 caractere, fără chei/URL-uri); coduri scurte păstrate
- [x] 15 teste handler + 8 pure trec, build OK; generare reală 20 s prin apelul direct: WAV 3,85 MB în 9 s, usage success (DB/stocare dublate)
- [ ] Confirmare în producție după publicare: o generare reală din SuperAdmin → Muzică video

## AI pasul 4 — voce video MiniMax direct
- [x] Verificare Get Voice cu cheia existentă: Wise_Woman și Deep_Voice_Man nu apar în lista de 332 voci de sistem
- [x] Trecere directă la speech-2.8-turbo, consum usage_characters și 32 teste simulate trecute; toate cele patru voci românești selectabile; Studio neschimbat
- [x] O singură narațiune reală în cont, 4,26 s, redare efectivă confirmată fără eroare; minimax / speech-2.8-turbo, usage_characters 61, succes; build OK

## AI pasul 3 — interpretarea ACP
- [x] Registry MiniMax/Gemini fără gateway Lovable, JSON validat și o corectare, model și consum efective
- [x] 253 teste ACP trec; o singură generare reală pe analiza existentă 13694819, MiniMax-M3.1-Flash, 4410 tokeni intrare / 2216 ieșire, fără rezervă; vizibilă după reîncărcare, cifrele și hash-ul determinist neschimbate

## AI pasul 2 — citirea cărții de identitate
- [x] Registry MiniMax/Gemini, imagini high și consum cu furnizorul efectiv; limite și MRZ neschimbate
- [x] Teste simulate spate valid/decupaj și față JSON pe MiniMax și rezervă Gemini 529, inclusiv reluarea completă spate/față; fără acte reale

## Clipurile mele — muzică per clip
- [x] Înregistrarea fiecărui clip generat cu muzica folosită, fără publicare; snapshot pentru biblioteca muzicală și MP3 propriu
- [x] Pagină privată „Clipurile mele” în Portofoliu, 24/pagină; istoricul începe de la această schimbare
- [x] 31 teste trec; clip real de 9 s generat în cont, muzica și proprietatea citite în pagina nouă, fără publicare

## AI pasul 1 — MiniMax principal, Gemini rezervă
- [x] Furnizor MiniMax, istoric brut thinking/tool-use și poze base64
- [x] Reluare pe Gemini a buclelor complete de citire/generare, numai după erori tranzitorii; aprobările rămân în afara reluării
- [x] Furnizor/model efectiv, tokeni și rezervă în utilizare; stările în Setări AI; migrația 0183 aplicată
- [x] 374 teste simulate trec, inclusiv 14 MiniMax; build OK; ACP/contracte/Studio păstrate
- [x] MINIMAX_API_KEY salvată securizat; o singură cerere reală în cont prin Habitoo AI verificată la 26 octombrie 2026, 07:22 UTC: răspuns „Confirmat.”, MiniMax-M3.1-Flash, 5236 tokeni intrare / 5 ieșire, fără rezervă

# Meniul din stânga — Comisioane ca element separat

- [x] „Comisioane" scos din grupul „Clienți" și pus ca element separat, fără titlu, imediat după grup
- [x] Același drum /app/comisioane, aceeași iconiță, drepturi neschimbate (agent și administrator), titlu în breadcrumbs, pagina rămâne neindexabilă
- [x] 8 teste (structură + meniu randat: agent/administrator × desfășurat/restrâns); build OK
- [ ] Verificare în cont — autentificarea solicitantului în previzualizare este necesară (nu există cont asociat pentru sesiunea de test)

## Anunțuri particulari — MAP Habitoo / MAP Facebook / Argus
- [x] Separare server pentru rezultate, totaluri, anunțuri noi și localizări
- [x] Trei file cu iconițe, URL Facebook și întoarcere din detaliu; Argus neschimbat; iconița oficială de pe argus.me salvată
- [x] 65 teste trec fără date reale; build OK
- [ ] Verificare desktop/telefon în cont — autentificarea solicitantului în previzualizare este necesară; pagina redirecționează la login

## Sursa Facebook — doar Anunțuri particulari
- [x] Acceptare în baza de date și endpoint, telefon anuntul/facebook, poze neschimbate
- [x] Filtru, URL, etichete și intercalare la final; link spre postare
- [x] Excludere din cifrele publice și ACP; 91 teste trec cu endpoint/date/stocare simulate, nicio dată de test în baza reală; schema confirmată și build OK
- [x] Anunțuri proprietari, ACP și llms.txt: HTTP 200 fără Facebook în surse/cifre
- [ ] Verificare vizuală a filtrului în cont — solicitantul nu are cont asociat pentru sesiunea de test

## SEO pasul 4 — Colaborare între agenții
- [x] Pagină publică SSR, FAQ și graful comun, fără cifre live
- [x] Linkuri în subsol, Funcționalități, sitemap (26 octombrie) și generator llms.txt; fără meniul de sus
- [x] Reguli verificate; teste trec, HTTP 200 fără JavaScript, un H1, cinci FAQ identice, sitemap, navigare și desktop/telefon fără depășire; build OK, fără publicare
- [x] Citire llms.txt prin HTTP — reverificat la adăugarea Facebook: HTTP 200

## SEO pasul 3 — Analiză comparativă de piață
- [x] Pagină publică SSR cu agregate live, ponderi din configurația ACP și FAQ în graful comun
- [x] Meniu public, Funcționalități, sitemap cu data de azi și llms.txt
- [x] 15 teste trec; fără JavaScript: HTTP 200, un H1, FAQ valid, 8071 oferte la 25 octombrie; desktop/telefon și navigare verificate, build OK; fără publicare

## SEO pasul 2 — Anunțuri de la proprietari
- [x] Pagină publică SSR, cifre agregate live și FAQ în graful comun
- [x] Linkuri din Funcționalități/subsol, sitemap cu data schimbării și llms.txt; vechiul link CRM păstrat prin redirecționare
- [x] 26 teste trec; HTTP 200 fără JavaScript, un H1, FAQ valid cu aceleași cifre (5268 / 6 surse, 25 octombrie), desktop/telefon verificate; build OK, fără publicare

## Comisioane — BNR
- [x] Salvare independentă de BNR, completare tolerantă și zilnică (job creat; noua adresă devine disponibilă după publicare)
- [x] Surse în ordine, parser, diagnostic anual (HTTP 200 HTML, zero cursuri) și 39 teste simulate trec
- [x] Surse noi: curs.bnr.ro (curent/10 zile/anual) → www.bnr.ro → BCE prin Frankfurter; sursa (BNR/BCE) pe fiecare curs și comision, în Excel/CSV/PDF
- [x] Cache populat o dată cu cele 204 cursuri BNR 2026 (ultimul: 23 oct, 5.3495); 0 comisioane fără curs; 43 teste trec
- [ ] Salvare verificată în cont — solicitantul nu are cont asociat pentru sesiunea de test

## SEO pasul 1b
- [x] Rescriere llms.txt, statistici agregate actuale și cache o oră
- [x] 21 teste trec; HTTP 200, 5267 anunțuri / 6 surse și 8056 oferte de piață; răspuns verificat, fără publicare

- [x] Datele firmei și linkuri oficiale în subsol/Contact
- [x] Un singur graph comun cu nodurile paginilor și autor organizație
- [x] Robots public/CRM; 30 teste trec, JSON-LD SSR și pagini reale verificate, subsol desktop/mobil fără depășire

# Anunțuri particulari — import în portofoliu

- [x] Confirmare Da/Nu pe card și detaliu; deschidere directă la Importat
- [x] Creare atomică fără dubluri per agenție, câmpuri și notă internă, poze copiate în ordine
- [x] Teste de acord, copiere foto, câmpuri, notă, dubluri și lipsa publicării; test tranzacțional executat și anulat prin instrumentul de date
- [ ] Verificarea fluxului pe ecran în cont — necesită autentificarea solicitantului în previzualizare (nu există cont asociat pentru sesiunea de test)

# Anunțuri particulari — filtre de localizare (model „Alege zone”)

- [x] Județ și Localitate: liste cu câmp de căutare (diacritice ignorate), numărul de anunțuri lângă fiecare
- [x] Zonă: fereastră „Alege zone” cu căutare, litere A–Z, bifa „Toate zonele”, grupare pe sectoare la București (cartierul stă la sectorul unde apare cel mai des), „Zone selectate” cu X, Anulează/Aplică; butonul arată „N zone”
- [x] Mai multe zone odată (OR pe zone_key/neighborhood_key); `zona` în URL acceptă listă; linkurile vechi cu o singură zonă funcționează
- [x] 37 teste (19 pure + 18 handler): „cl”→Cluj, Sector 6+Titan, litera M→Militari, link vechi, intercalare neschimbată; build OK
- [ ] Verificare vizuală în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

# Anunțuri particulari — afișare pe rânduri, paginare și sortare

# Anunțuri particulari — zona de filtre după modelul Imobiliare.ro PRO

- [x] Taburi Apartamente / Case/Vile / Comerciale / Terenuri / Toate (înlocuiesc filtrul Tip proprietate; `tip` vechi încă acceptat)
- [x] Rând restrâns: Tranzacție, Județ, Zile în piață (după first_seen_at, ziua României), Preț de la–până la, Mai multe, Căutare
- [x] „Mai multe”: Localitate, Zonă, Sursă, ID anunț, Camere multiplu, Suprafață, Etaj (Parter = 0, coloană generată floor_num), An construcție cu bifa „Include an nespecificat”, Cuvinte cheie; „+N filtre” când e închisă
- [x] Filtrele se aplică la Căutare/Enter, rămân în URL, linkurile vechi (oras/zona/sursa) funcționează
- [x] Bara de rezultate: N rezultate · X anunțuri noi (clic = filtru De azi) · sortare
- [x] 15 teste pure + 15 teste handler (taburi, De azi, linkuri vechi, etaj, an, ID, intercalare neschimbată); build OK
- [ ] Verificare vizuală în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

# Anunțuri particulari — first_seen_at și surse intercalate

- [x] Coloană first_seen_at: momentul importului la insert, neschimbat la reimport; cele 1613 anunțuri existente preiau scraped_at
- [x] „Cele mai noi” sortează după ziua first_seen_at, cu sursele intercalate în zi (Storia, Romimo, OLX, Imoradar24); total și paginare corecte cu toate filtrele și căutarea
- [x] „Adăugat …” pe card și în pagina anunțului arată first_seen_at
- [x] 18 teste noi/actualizate (intercalare, pagini, filtru sursă, căutare); build OK
- [ ] Verificare vizuală în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

# hbsync — sursa Imoradar24

- [x] Acceptare imoradar în ambele importuri, cu sursele existente păstrate
- [x] Filtru și etichete Imoradar24; linkuri externe păstrate integral
- [x] 61 teste importuri, filtrare și compatibilitate; regula surselor verificată în date; build OK
- [ ] Verificare vizuală în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

- [x] Rânduri orizontale (poză stânga, detalii, acțiuni dreapta) în locul grilei de carduri
- [x] 24 de anunțuri pe pagină (în loc de 9)
- [x] Paginare numerotată cu prima/ultima pagină și paginile din jurul celei curente
- [x] Sortare: cele mai noi, preț crescător/descrescător, suprafață descrescătoare
- [x] Teste rulate (11 trec) și build verificat fără erori

# hbsync — blocări scurte și așteptare

- [x] Expirare 120 secunde doar pentru hbsync partial
- [x] Reîncercare la fiecare 2 secunde, maximum 20 secunde
- [x] Teste: blocare abandonată, cereri simultane, refuz după 20 secunde (22 teste trec)

# Anunțuri particulari — localizare

- [x] Normalizare la import și corectarea celor 1394 de anunțuri existente
- [x] Filtre Județ → Localitate → Zonă cu număr de anunțuri și linkuri vechi păstrate
- [x] 17 teste și 6 verificări SQL; Sector 1 = 184, Titan = 49; build OK
- [ ] Verificarea filtrelor în cont — blocată: nu există cont asociat solicitantului pentru sesiunea de test

# Anunțuri particulari — fără telefoane

- [x] Ignorarea telefoanelor la import și eliminarea din răspunsuri/listă/detaliu
- [x] Ștergerea celor 231 telefoane existente fără schimbarea descrierilor
- [x] 27 teste trec; verificat 0 telefoane salvate din 1394 anunțuri; build OK
- [ ] Verificare vizuală în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

# ACP — ofertele de piață intră în comparabile

- [x] Tipuri echivalente: apartment/studio/penthouse/duplex → apartament, house/villa → casă, land → teren, commercial → spațiu comercial, office → birou
- [x] „București Sector N" / „Bucureşti Sectorul N" / „Sector N" = București + Sector N
- [x] Cartierul nu mai elimină oferte (doar crește scorul); sub 8 oferte în sector → extindere la tot orașul
- [x] Aceleași reguli în blocul „Piața" din analiză
- [x] Teste: HB-1171 / HB-1260 / HB-1261 au comparabile din piață; build OK

# Anunțuri particulari — sursa Anuntul.ro

- [x] Sursa anuntul acceptată la upsert, import piață (ACP), filtru, etichete și amestecarea surselor
- [x] Telefonul se salvează doar pentru anuntul; afișat ca link tel: pe card și în detaliu
- [x] 56 teste trec (upsert cu/fără telefon, import piață, filtru sursă); build OK
- [ ] Verificare vizuală în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

# ACP — caseta „Oferte disponibile în pool-ul de piață" eliminată

- [x] Casetea dispare din pagina „Analiză nouă"; importul de piață, sursele și comparabilele rămân neschimbate
- [x] 434 teste ACP și de piață trec; build OK
- [ ] Verificare în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

# ACP — „Date piață" doar pentru SuperAdmin

- [x] Intrarea „Date piață" din meniu apare doar pentru SuperAdmin; ceilalți utilizatori nu o mai văd
- [x] Ambele pagini (listă și detaliu) sunt închise în SuperadminGate; link direct → redirecționare la /app/acp
- [x] Importul hbsync, sursele și comparabilele ACP rămân neschimbate pentru toți (434 teste ACP/piață + 4 teste noi de acces; build OK)
- [ ] Verificare în cont — blocată: solicitantul nu are un cont asociat pentru sesiunea de test

# Integrare Argus — pasul 1: conectarea

- [x] Tabel `argus_connections` (cheie API criptată, last4, token server-side; RLS fără politici — doar serverul citește)
- [x] Client server: POST /v2.1/auth cu header `Application`, token refolosit, reautentificare doar la 401; 429 → așteaptă și reia o dată; 403 → „Cota lunară Argus a fost depășită"
- [x] Limite locale: /auth max 5/oră; restul 2/s, 60/min, 600/oră pe agenție
- [x] Funcții server fără interfață: filters, search, detail, images, contact, localizare (județe/orașe/zone), taxonomii; fiecare trimite client_ip
- [x] Setări → Integrări → Argus (doar admin): salvare cheie, „Conectat ••••last4", Testează conexiunea, Deconectează
- [x] Anunțurile Argus nu se salvează în baza de date
- [x] 20 teste cu răspunsuri simulate; build OK
- [ ] Secretul ARGUS_APPLICATION_TOKEN — vine mai târziu de la Argus (utilizatorul îl adaugă în Project Settings → Secrets)
- [ ] Pasul 2: interfața de căutare Argus

# Integrare Argus — pasul 2: tabul „Argus" în Anunțuri particulari

- [x] Tab „Argus" lângă lista actuală; agenții fără Argus conectat văd mesajul cu link spre Setări → Integrări
- [x] Filtre traduse în parametri Argus: județ/localitate/zone (localizare Argus), tranzacție, tip, camere, preț, suprafață; implicit listed_by = Proprietar, cu opțiunea „Toți"
- [x] Rezultate live în carduri ca în tabul principal (poză, titlu, preț, camere, suprafață, oraș/zonă, sursa last_source_name, dată, eticheta „Argus"); paginare cu page
- [x] Detaliu la click: descriere, toate pozele, detalii, hartă (position), „Anunțul original" (last_site_link)
- [x] Telefon doar la „Arată telefon" (/properties/contact)
- [x] Cache 5 minute pentru aceeași căutare
- [x] Fără salvare în DB; restul paginii neschimbat
- [x] Teste cu răspunsuri simulate
- [x] Comisioane pas 1: înregistrare + acces (fără rapoarte/export)

# Comisioane — pasul 3
- [x] Afișare EUR/RON pe baza cursului păstrat, inclusiv pentru comisioane EUR
- [x] Excel/CSV cu toate rândurile filtrate, coloane și totaluri
- [x] PDF cu perioadă, comparații, grafice și tabel pentru admin
- [x] Teste automate, formule Excel recalculate fără erori și verificare vizuală PDF lună/custom fără suprapuneri
- [ ] Verificarea descărcărilor în cont — solicitantul nu are cont asociat pentru sesiunea de test; necesită autentificarea în previzualizare

## Muzică video generată cu AI (SuperAdmin)
- [x] Migrația 0184: stil liber pe piese (1–120 caractere), organization_id opțional în jurnalul AI
- [x] Generare fal.ai ACE-Step pe server (coadă → descărcare → stocare → rând inactiv), limită 30/zi, cost afișat, erori în română
- [x] Buton „Generează cu AI” + formular în SuperAdmin → Muzică video; WAV acceptat la ascultare și mixare video
- [x] 26 teste (8 handler cu răspunsuri simulate + 18 reguli pure); build OK
- [x] O generare reală de 15 s cu FAL_KEY: piesa „Test AI Habitoo" (Calm, WAV ~2,9 MB) apare inactivă, se ascultă, eveniment fal/ace-step/music cu succes; lat ~9 s
- [x] Reverificare reală după mărirea limitei de stocare: „Test AI Energic 60 secunde”, stil Energic, 60 s (~0,012 $), generată o singură dată; apare inactivă și redarea din listă este confirmată.

## Imopedia
- [x] Etapa 4: publicare/actualizare/retragere SOAP
- [x] Etapa 5: imagini și video (existsFile/addFile/syncFiles/deleteFile, tabel imopedia_listing_files)
- [x] Etapa 6: Gold prin bifa „Promovat” și buton boost (saveBoost)

## Favicon și iconița din meniul restrâns
- [x] public/favicon.png restaurat exact din commitul 5b5d0b6 (logo închis pe fundal transparent)
- [x] habitoo-mark-light.png publicat ca asset separat, folosit doar de logo-ul din meniul restrâns (72px)
- [x] Test: meniul restrâns afișează iconița nouă, nu /favicon.png; 14 teste de meniu trec; build OK
- [x] Verificare vizuală în cont: favicon servit identic, iconița cream & aur pe bleumarin fără casetă albă

## Contracte ca rând separat în meniu
- [x] Contracte scos din grupul „Clienți" și mutat ca rând propriu în meniul lateral (toate rolurile)
- [x] Teste de meniu actualizate: 15 trec; build OK
- [x] Verificat în cont: desktop, meniu restrâns 72px și telefon 390px, fără derulare orizontală

## P2 Partner API — citirea datelor
- [x] Schemă engleză, stare per portal, evenimente, job coadă/5 min, endpointuri, teste (10 noi)

## S1 — Site-ul agenției ca portal privat
- [x] Card în Setări → Portaluri, scurtătură în Integrări, bifă în anunț, feed filtrat, migrare cu bifare automată, documentație 1.2.4, teste

## La Cheie — limita fotografiilor
- [x] Galerie de maximum 30, principală prima, avertisment în publicare și verificare.
- [x] Recuperare automată numai cu versiunea corectată; verificare reală: două anunțuri cu încercări ulterioare, zero duplicate create.
- [x] Teste exclusiv noi/modificate și verificare a aplicației; fără publicare.

## Portaluri ansamblu — salvare multiplă, server
- [x] Migrare 0346 aditivă, salvare atomică și compatibilitate cu operațiile existente.
- [x] Apel nou și worker cu o singură trecere, notificare comună și lista modificărilor la citire.
- [x] 35 teste în cele 4 fișiere noi/modificate; schemă și drepturi confirmate, fără interfață/publicare/apeluri reale.

## Storia ansamblu — lipsuri înainte de trimitere
- [x] Verificare pură comună, toate etichetele în română și aceleași date la citire/trimitere, fără semnare la citire.
- [x] Avertismente în Publicare, fără schimbarea butoanelor, payloadului sau unităților.
- [x] 13/13 teste noi/modificate; build OK; fără publicare sau apeluri reale către portaluri.

## mvaimobiliare — API direct
- [x] Identitate email și adaptor cu mapperii feedului; teste fără apeluri reale.
- [x] Sincronizare inițială durabilă prin coada existentă și o notificare.
- [x] Compatibilitate fără cheie; 41/41 teste noi/modificate, compilare verificată; commit fără publicare.

## mvaimobiliare — lead-uri fără feed
- [x] Token separat per agenție, doar hash, rotire atomică la schimbarea cheii și livrare/reîncercare prin PUT /agency.
- [x] Rute contacts/visits/views cu autentificare și aceleași handlere/efecte ca feedul; fără schimbări în feed. /visits și /views sunt contorul existent, iar cererile clienților vin prin /contacts.
- [x] 33/33 teste noi/modificate; migrarea și accesul numai service-role confirmate, compilare fără erori; commit fără publicare sau apeluri reale.

## mvaimobiliare — eligibilitate ansambluri și copii
- [x] Lista API explicită în regula comună: doar mvaimobiliare activat; fără modificarea bifelor sau a regulilor de stare.
- [x] 18/18 teste din cele trei fișiere modificate; eligibilitate, preselecția copiilor și calculul comun al stării confirmate; build OK, fără publicare.

## Liste administrative — agenții operaționale
- [x] Regulă comună, liste Agenții/utilizare și selectoare Portaluri, cu excepție pentru link direct; grația inclusă prin citiri suplimentare, agregatele istorice păstrate.
- [x] 24/24 teste strict noi/modificate și build OK; fără date, migrări sau publicare.
- [ ] Verificare vizuală în cont real: solicitantul nu are cont asociat previzualizării; necesită autentificarea sa, fără utilizatori de test.

## Contactul ansamblului pe portaluri
- [x] Creator eligibil, apoi agentul alocat: resolver comun pentru Storia, feed și Partner API; citire în loturi și contact informativ în Publicare.
- [x] 21/21 teste în cele trei fișiere noi/modificate și build OK; fără date, drepturi, contactele unităților sau publicare.
- Verificarea în cont real rămâne neconfirmată: solicitantul nu are cont asociat previzualizării; fără utilizatori de test sau apeluri reale.

## mvaimobiliare — retragere API la deselectare
- [x] Confirmate deselectările fără HTTP și cele 48 de listări retrase fără identificator; declanșatoare strict mva și coada existentă păstrează idstr, inclusiv după publicări în lucru.
- [x] 33/33 teste în cele două fișiere noi/modificate: DELETE corect, retry 5xx, 404 succes, neeligibilitate, protecția secretelor și izolarea altor portaluri; build OK.
- [x] Migrările 0350/0351 aplicate fără modificări ale anunțurilor existente; citirea live confirmă zero retrageri noi și cele 48 intacte; fără apeluri reale sau publicare.

## Tip casă — formular și portaluri
- [x] Select opțional comun creare/editare, category în patch, vizualizare și acces din Publicare.
- [x] Vrexa acceptă toate cele nouă valori; Housera acceptă șase și refuză explicit Bungalow/Cabană/Fermă, fără inventarea subtipurilor. Partner API reutilizează property_subtype; feedul nu are câmp de categorie pentru case și rămâne neschimbat.
- [x] 42/42 teste noi trecute și build OK; fără date sau publicare. Verificarea în cont real nu este disponibilă: solicitantul nu are cont asociat previzualizării.

## Google Search Console — site-ul publicat Lovable
- [x] Etichetă META și sitemap cu adresa Lovable, fără schimbarea sitemapului domeniului public; 11/11 teste modificate și verificare locală.
- [x] Publicare aprobată, etichetă live confirmată, verificare reușită și proprietate URL-prefix adăugată.
- [x] Sitemap trimis după confirmarea adresei live.

## Tema paginilor publice
- [x] Comutator soare/lună în antetul public (ecran mare și telefon), light implicit, alegerea salvată păstrată fără flash; tema închisă publică neschimbată.
- [x] 42/42 teste ale temei și verificare în browser pe telefon și desktop; build OK, fără publicare.
- [x] Comutatorul apare și ca rând în meniul de pe telefon, cu tooltip pe pictogramă; agenții, profil, ofertă, anunțuri, integrări și dezvoltatori verificate în ambele teme.


## Curățenie Facebook după 6daa6f70
- [x] 0376: ștergere 28 listings și 71 social_requests; 5 joburi foto în cascadă, 0 comentarii, 0 legături de portofoliu; listings_source_check validată.
- [x] 101 fișiere foto șterse prin API Storage; 0 rămase în cele 20 de directoare verificate.
- [x] ACP fără citiri/coloană Facebook, potrivire geografică păstrată în demand-place; codul social și testele dedicate eliminate.
- [x] Job nocturn, trei funcții și trigger de normalizare eliminate; 13/13 teste exclusiv noi/modificate și build OK, fără publicare.
- [ ] Eliminare tabel social_requests: blocată de permisiunea pentru modificări incompatibile; tabelul gol rămâne cu scrierile blocate pentru cititorul ACP încă publicat.

## Aplicație iPhone și Android — preluare Habitoo CRM Mobile
- [x] Aplicația de telefon adăugată în `expo/` și preluată din Habitoo CRM Mobile (Azi, Proprietăți, Lead-uri, fișe, lead nou, cont); verificată în Quick view, 5/5 teste, typecheck și lint OK.
- [x] Conectare la conturile agenților (același email și aceeași parolă ca pe site) și la datele reale: 11 operații sub `src/routes/api/public/mobile/` cu RLS-ul apelantului; exemplele eliminate. Teste: 3 (reguli de citire) + 5 (telefon); build, typecheck și lint OK; Quick view: autentificare obligatorie, parolă greșită refuzată, operațiile răspund 401 fără sesiune.
- [ ] Verificarea cu un agent autentificat (liste, fișe, lead nou, etapă, notiță, bifă vizionare): nefăcută — nu s-a folosit contul solicitantului și nu s-a creat utilizator de test.
- [ ] Pe telefoane reale datele apar după publicarea aplicației web (operațiile noi trebuie să existe pe adresa publicată).

## Aplicația de telefon — toate opțiunile de pe web
Cerere: toate secțiunile CRM-ului de pe web și în aplicația de telefon. Se livrează pe etape; ordinea așteaptă alegerea solicitantului.
Ordinea aleasă (19 dec 2026): Clienți și potriviri → Calendar și activități → Proprietăți complete (adăugare, editare, publicare pe portaluri) → Mesaje și notificări; funcțiile AI exact ca pe web.
- [x] Clienți — Contacte și Cereri: fila „Clienți” (listă, căutare, fișă, adăugare, editare, acord cu mod, starea cererii); 8 operații noi sub `mobile/`; teste 6 (reguli server) + 10 (telefon), typecheck, lint, build OK; fără cont: 401 și ecran de autentificare. Cu agent autentificat: neverificat.
- [x] Clienți — Potriviri noi și Matching: al treilea segment „Potriviri” în fila Clienți (alerte cu filtru de stare, „Pregătește mesajul” cu ciornă AI/simplă, WhatsApp/Email/Distribuie, „Am trimis”, Ignoră cu anulare; Matching cu scor minim 60/75/90, „Doar ale mele”, „Salvează lead”) și „Proprietăți potrivite” în fișa cererii. Logica alertelor e comună cu site-ul (`active-matching/alerts.server.ts`). Nefăcut: potrivirile pe bază de lead-uri și trimiterea mai multor oferte într-un mesaj, care există doar pe site.
- [x] Calendar și Activități: ecran „Calendar” deschis din Azi (lună cu zile marcate + lista zilei; Activități cu Planificate/Finalizate/Anulate/Toate, restanțe sus, „Toată agenția” pentru administrator), formular de activitate (tip, titlu, dată, oră, durată, stare, responsabil, descriere, ștergere cu confirmare), bifare cu anulare, „Programează o vizionare” din lead și „Activitate nouă” din contact și cerere. 10 operații noi sub `mobile/`. Nefăcut: selecția multiplă și exportul CSV de pe site.
  Verificat: 10 teste server (reguli) + 18 pe telefon, typecheck, lint; fără cont: 401; în Quick view cu date de exemplu: ecranele se deschid, stările goale și refuzul titlului gol. Cu agent autentificat: neverificat (fără cont de test, fără scrieri în agenții reale).
- [x] Proprietăți — adăugare, editare, poze, status și Publicare: „+” în Proprietăți (ciornă, agentul care adaugă e responsabil), „Editează detaliile”, „Poze” (galerie sau cameră, 1920px JPEG ca pe site, copertă, ștergere), „Status” (Ciornă/Activ/Rezervat/În negociere/Vândut/Închiriat, cu confirmare la Vândut/Închiriat) și „Publicare pe portaluri” (bife + „Publică”, aceeași coadă și aceleași cerințe ca fila Publicare) în fișa proprietății. 11 operații noi sub `mobile/`; regulile de status, publicare verificată, lista de portaluri, agenția activă și căutarea de localități sunt acum funcții comune cu site-ul.
  Verificat: 8 teste server noi + 11 pe telefon, typecheck, lint, `gen:api --check`; fără cont: 401; în Quick view cu date de exemplu: formularul (titlu, tranzacție, câmpurile de teren), confirmarea la „Vândut”, ecranele Poze și Publicare se deschid. Cu agent autentificat: neverificat (fără cont de test; nicio salvare, poză sau publicare reală nu a fost făcută).
  Nefăcut față de site: utilități/finisaje/dotări, harta și codul poștal dedus, suprafețele construită/totală, schimbarea agentului, ordonarea pozelor și planurile, promovările, programarea publicării, textele per portal, arhivarea, clonarea, ștergerea.
- [ ] Proprietăți — restul: dotări și hartă, promovări și programare, Ansambluri.
- [x] WhatsApp și Notificări: butoane cu insigne în Azi; Notificări (aceleași ca pe site, marcare citit una/toate, deschide ecranul din telefon sau pagina de pe site); WhatsApp (conversațiile proprii, căutare, conversație cu reîmprospătare la 10 s, trimitere cu aceleași limite ca pe site, marcare citit la deschidere, „Creează contact/lead” pentru numere necunoscute); butonul WhatsApp din fișa contactului și a lead-ului deschide conversația din aplicație când agentul e conectat. 7 operații noi sub `mobile/`.
  Verificat: 8 teste server noi + 5 pe telefon, typecheck, lint, `gen:api --check`; fără cont: 401; în Quick view cu date de exemplu: insignele, lista de notificări și „marchează toate”, lista WhatsApp cu căutare, conversația cu butonul de trimitere inactiv pe câmp gol. Cu agent autentificat: neverificat; niciun mesaj WhatsApp real nu a fost trimis.
  Nefăcut față de site: conectarea numărului cu cod QR / cod de asociere (rămâne pe site), șabloanele Meta, semnalul live (telefonul reîncarcă la 10 s).
- Chat între agenți: nu se face (răspuns 20 dec 2026) — pe site nu mai există din 17 noiembrie.
- [x] AI pe textele anunțului: ecranul „Titlu și descriere” din fișa proprietății — „Scrie descrierea” (ton, lungime, poze, preț și adresă doar la cerere; aceleași verificări de fapte și același cost ca pe site), „Corectează titlul/descrierea”, creditele AI folosite; AI-ul doar propune, în anunț ajunge numai ce salvează agentul. 5 operații noi sub `mobile/`; site-ul și telefonul folosesc aceleași funcții (`generateDescriptionForUser`, `correctListingTextForUser`).
  Verificat: 4 teste server noi + 3 pe telefon, testele existente ale descrierii și corectării (43), typecheck, lint, `gen:api --check`; fără cont: 401; în Quick view cu date de exemplu: ecranul se deschide cu titlul salvat, costul și creditele, refuză titlul gol. Nicio generare AI reală nu a fost făcută (ar consuma creditele unei agenții); cu agent autentificat: neverificat.
  Nefăcut față de site: alegerea câmp cu câmp și poză cu poză (telefonul folosește câmpurile bifate implicit pe site și primele 10 poze), textele per portal.
- [x] AI — verificarea anunțului, lead și client: „Verificarea anunțului” în fișa proprietății (nota din 100 și problemele pe Obligatoriu/Recomandat/Opțional, apoi „Cere sugestii AI”; titlul sau descrierea aleasă se deschide nesalvată în „Titlu și descriere”), „Habi – asistentul AI” în fișa lead-ului (scor, intenție, răspuns propus editabil cu WhatsApp/Email/Distribuie, cererea din conversație cu bife și „Confirmă și salvează cererea”) și „Rezumat AI” în fișa contactului. 6 operații noi sub `mobile/`; site-ul și telefonul folosesc aceleași funcții (`analyzeLeadForUser`, `applyLeadRequestForUser`, `summarizeContactForUser`, `runListingChecks`, `runAiListingSuggestions`).
  Verificat: 5 teste server noi + 5 pe telefon, testele existente ale analizei de lead și ale verificării anunțului, typecheck și lint pe telefon, `gen:api --check`; fără cont: 401; în Quick view cu date de exemplu: nota și grupele, titlul propus ajunge nesalvat în formular, analiza lead-ului arată scorul, propunerile (confirmarea inactivă fără bife) și răspunsul. Nicio analiză AI reală nu a fost făcută; cu agent autentificat: neverificat.
- [x] AI — Habi ca asistent, „Anunț din poze și voce”, notița de apel: ecranul „Habi – asistentul AI” (din Azi și din fișa proprietății, lead-ului și contactului: sugestiile site-ului după ecran, conversație, Istoric, „Conversație nouă”, acțiunile propuse cu Aprobă/Respinge), „Anunț din poze și voce” în fișa proprietății (pozele salvate + text scris sau dictat; propuneri cu bife pentru câmpurile goale și pentru diferențe, salvate doar la „Salvează în anunț”; descrierea propusă ajunge nesalvată în „Titlu și descriere”) și „Notiță de apel” în fișa lead-ului și a contactului (text scris sau dictat cu tastatura; activitatea și follow-up-ul se deschid în formularul de activitate, cererea se salvează doar din bife). 10 operații noi sub `mobile/`; site-ul și telefonul folosesc aceleași funcții (`assistant/cores.server.ts`, `autofillListingForUser`, `confirmCallRequestForUser`).
  Verificat: 10 teste server noi + 8 pe telefon, testele existente ale asistentului, agenților, completării și notiței de apel (aceleași 10 picau și înainte: `confirmation.test.ts`, `photo-review-handler.test.ts`, `listing-autofill.test.ts` „în editare…”, `crm-loading.test.tsx`), typecheck site + telefon, lint, `gen:api --check` (70 operații); fără cont: 401; în Quick view cu date de exemplu: Habi răspunde la o sugestie, completarea bifează doar ce a spus agentul, notița nu poate salva nimic fără bife. Niciun apel AI real; cu agent autentificat: neverificat.
  Nefăcut față de site: înregistrarea audio a apelului (pe telefon notița se scrie sau se dictează cu tastatura), poze noi direct în completare (se folosesc cele deja salvate), ordonarea pozelor propusă de AI, tipul, tranzacția, prețul și localizarea propuse se completează din formular, legăturile din răspunsurile lui Habi nu se deschid.
  Nefăcut față de site: analiza unui mesaj anume din conversație, „Folosește” pentru răspunsul pe portal, completarea directă a câmpurilor deduse, verificarea mai multor anunțuri odată, notița de apel dictată.
  Observat, neatins: 5 teste din `client-assist/confirmation.test.ts` pică și înainte de această schimbare (confirmarea cererii dictate).
- [ ] AI — restul: Habi (asistentul), „Anunț din poze și voce”, notița de apel dictată.
- [ ] Colaborare, Anunțuri particulari, ACP.
- [ ] Contracte, Comisioane, Rapoarte, Obiective.
- [ ] Studio AI, Floor Planner, Clipurile mele, Habi.
- [ ] Setări agenție, Agenți, Tichete, abonament.

## Capturi App Store
- [x] screenshot-1.png (Azi) și screenshot-2.png (Lead-uri), 1290x2796 (capturate în Quick view: linkul aplicației nu se deschide pe simulatorul iPhone), în `expo/assets/app-store/`, cu date de exemplu inventate (`expo/lib/sample-data.ts`, link `lovable-sample-data=1`); copii în Files, colecția „App Store screenshots”.

## WB3 — Proprietăți, Lead-uri și antetele paginilor după model
- [x] Antet unic, filtre rapide, carduri de proprietate, tablă de lead-uri pe etape, forma comună a cardurilor și ferestrelor; capturi alăturate cu modelul; teste noi.
- [ ] Verificarea în aplicația reală cu un cont: nefăcută, la cererea proprietarului (fără contul lui).
- [x] Publicare cerută după WB3: cerută la 29 dec 2026, versiunea e4fc2939.

## SA1 — Administratorul de platformă în aplicația de telefon
- [x] Rolul vine de la server, ecran de verificare și „Reîncearcă”, Acasă de administrator după model, Cereri de înscriere și Cereri abonament cu confirmare, trecerea la agenția proprie din Cont, notificarea de abonament deschide cererea; teste noi.
- [ ] Verificarea pe un telefon real și cu un cont real de superadmin: nefăcută (fără contul proprietarului).
- [x] SA2: făcut la 29 dec 2026 (mai jos).

## SA2 — Administratorul lucrează din telefon
- [x] Agenții (listă, fișă, plan, prelungire, blocare/deblocare), Utilizatori (dezactivare/reactivare), Tichete (conversație, răspuns, stare), Activări portaluri (aprobare, respingere, „Pe site”), Statistici; liste pe pagini; teste noi; capturi în ambele teme.
- [ ] Verificarea pe un telefon real și cu un cont real de superadmin: nefăcută (fără contul proprietarului).
- [ ] Paginile SuperAdmin de pe site (Agenții, Stare agenții, Utilizatori, Suport, Portaluri, Dashboard) nu au fost deschise după mutarea regulilor în locul comun cu telefonul; au trecut doar testele lor.
- [ ] Nepublicat: telefoanele văd SA1 și SA2 după publicare și după versiunea nouă a aplicației.

## TX1 — Corectarea textelor de pe site-ul public
- [x] Făcut la 29 dec 2026: caseta „Pe scurt” nu mai taie numele portalurilor și nu mai repetă primul paragraf; corecturile de scriere, descrierile de pe cardurile de funcționalități, informațiile contradictorii și articolele de blog (migrările 0456 și 0457). Raportul este în Files: `tx1-raport-corecturi.md`.
- [ ] Nepublicat: site-ul public arată textele noi după publicare. Articolele de blog sunt deja corectate, pentru că stau în baza de date.
- [ ] De hotărât de proprietar: data „Actualizat” a paginilor (rămasă neschimbată), „Trial 30 zile” și „textele per portal” din platformă, pagina de profil a agențiilor din „Agenții partenere”.

- [x] HR2 (30 dec 2026): răspunsul lui Habi pe măsură ce este scris, pe site și pe telefon, cu „Oprește”, reluare după legătură căzută și timpii în SuperAdmin → Funcții AI.
- [ ] HR2 neverificat: fereastra lui Habi de pe site într-un cont real, un telefon real, fluxul pe serverul publicat (dacă bucățile ajung nebufferate).
- [x] Publicare cerută la 30 dec 2026 (commit ec36d564): operațiile telefonului comparate cu versiunea publicată e4fc2939 — 168 păstrate, 19 noi, nimic scos sau schimbat incompatibil.

## CD1 — Colaborare fără duplicate
- [x] Gruparea în baza de date (tabel separat, fără scrieri în anunțuri) și testele ei.
- [x] Lista, fișa ofertei, refuzul la pornire, pornirea în grup, textele și testele; salvat, nepublicat (publicarea se cere separat).
- [ ] Verificarea vizuală a notei din fișa ofertei: cere un cont; nefăcută.

## Publicare cerută la 21:53 UTC (1 ian)
- [x] Publicată versiunea `a1293878` (HM1, RZ5, HM2) la 21:56:21 UTC, după compararea operațiilor pentru telefon.

## PB2 — Coada de publicare și retragere în grup
- [x] Rând împărțit între agenții, retrageri din feed în lot, fără dubluri, „Era deja retras.”, progres până la „Închide”, reluare singură; salvat, nepublicat (publicarea se cere separat).
- [ ] Neverificat: panoul de progres într-un cont real și duratele pe portaluri reale (fără apeluri reale în această lucrare).

## PB3 — Coadă proprie pe agenție
- [x] Cozi separate pe agenție, o execuție pe agenție cu blocare care expiră, limită de agenții simultane cu rotație, limita comună a portalului împărțită; rândul agențiilor și în coada publicărilor obișnuite; salvat, nepublicat (publicarea se cere separat).
- [ ] Neverificat: duratele pe portaluri reale și panoul de progres într-un cont real.
