/**
 * RZ2A: șablonul Habitoo al contractului de rezervare. Text aprobat de proprietar: se păstrează cuvânt cu cuvânt.
 * Variabilele `{{rezervare.*}}` scrise ca opțiuni (`reservation.ts`) tipăresc numai varianta aleasă; un rând care
 * rămâne gol dispare cu tot cu rând. Migrarea `rz2a_reservation_contract` pune același text în baza de date.
 */
export const RESERVATION_TEMPLATE_NAME = "Contract de rezervare (șablon Habitoo)";
export const RESERVATION_STANDARD_CODE = "rz2_reservation";

export const RESERVATION_TEMPLATE_BODY = `NR. {{contract.serie_numar_scurt}} / DATA: {{contract.data}}
CONTRACT DE REZERVARE APARTAMENT

Art. 1 Părțile contractante:
a) {{agentie.denumire_legala}}, CUI: {{agentie.cui}}, nr. de ordine în Registrul Comerțului {{agentie.registru}}, cu sediul în {{agentie.adresa}}{{rezervare.agentie_contact}}, reprezentată de {{agentie.reprezentant}}, în calitate de {{agentie.functie}}, în calitate de reprezentant vânzător,
și
b) {{client.nume}}, domiciliat(ă) în {{client.adresa}}, identificat(ă) cu {{client.act_tip}} seria {{client.serie}} nr. {{client.numar}}, eliberat(ă) de {{client.emitent}} la data de {{client.data_eliberarii}}, având CNP {{client.cnp}}{{rezervare.cumparator_contact}}, în calitate de cumpărător,
au convenit la încheierea prezentului contract de rezervare asupra imobilului situat în {{rezervare.adresa}}, având următoarele date de identificare:
- {{rezervare.rand_apartament}}
- {{rezervare.rand_carte_funciara}}
- {{rezervare.rand_parcare}}
- {{rezervare.rand_stadiu}}

Art. 2 Se vinde și cota indiviză din părțile comune ale imobilului, precum și cota indiviză corespunzătoare din terenul aferent imobilului, {{rezervare.cota_teren}}. Odată cu imobilul se va vinde și o cotă indiviză din drumul de acces, {{rezervare.cota_drum}}. Apartamentul va fi branșat la următoarele utilități: energie electrică, apă, canalizare, gaze naturale.

Art. 3 La interior, imobilul va dispune de:
- tencuială, glet, lavabil;
- instalații electrice, termice și sanitare;
- întrerupătoare și prize;
- gresie, faianță în bucătărie, baie, holuri, balcon;
- parchet;
- obiecte sanitare în baie;
- centrală proprie de apartament;
- uși interioare;
- tâmplărie PVC cu geam termopan;
- ușă de intrare.

Art. 4 Părțile au convenit că prețul final al apartamentului este de {{rezervare.pret}} EURO{{rezervare.tva}}, echivalent în lei conform cursului BNR din ziua plății. Suma de rezervare prevăzută la art. 5 este inclusă în preț și se deduce integral din acesta. Diferența de preț se achită la termenele stabilite prin actul autentic prevăzut la art. 8, din {{rezervare.sursa_plata}}.
Acest preț se va menține și prelua în antecontractul de vânzare-cumpărare și în contractul de vânzare-cumpărare final.

Art. 5 La data semnării acestui contract, cumpărătorul achită suma de {{rezervare.suma}} EUR, {{rezervare.echivalent_lei}}, {{rezervare.plata_suma}}, denumită în continuare „suma de rezervare”.

Art. 6 Toate taxele notariale, comisioanele și spezele bancare aferente plăților și creditului cumpărătorului și extrasele de informare vor fi suportate de către cumpărător. Costurile radierii ipotecilor și a altor sarcini existente asupra imobilului sunt suportate de vânzător.

Art. 7 Pe toată durata de valabilitate a prezentului contract, vânzătorul se obligă să nu vândă, să nu promită spre vânzare, să nu rezerve altei persoane, să nu greveze cu sarcini noi și să nu închirieze imobilul.

Art. 8 Părțile se obligă să se prezinte la notariatul ales {{rezervare.notariat}}, la data agreată de comun acord, prevăzută la art. 12, și să semneze în formă autentică {{rezervare.act_autentic}} (denumit în continuare „actul autentic”). Suma de rezervare se consideră plată din preț.

Art. 9 În conformitate cu dispozițiile art. 1538-1543 din Codul Civil, părțile inserează următoarele clauze penale și reguli de restituire:
a) În cazul în care vânzătorul va încheia, în perioada de valabilitate a prezentului contract, un antecontract/contract de vânzare-cumpărare cu un terț sau va refuza nejustificat încheierea actului autentic, va fi obligat la restituirea dublului sumei de rezervare, în cel mult 30 de zile, fără alte despăgubiri sau penalități;
b) În cazul în care cumpărătorul/cumpărătoarea va refuza nejustificat încheierea actului autentic, deși vânzătorul și-a îndeplinit obligațiile și l-a notificat în scris cu cel puțin 5 zile lucrătoare înainte, nu va putea cere vânzătorului restituirea sumei de rezervare, această sumă având caracter de daune-interese compensatorii pentru neexecutarea obligației, urmând a fi reținută de către vânzător, fără alte despăgubiri sau penalități;
c) În cazul în care, până la expirarea termenului de la art. 12, vânzătorul nu poate proceda la semnarea actului autentic, inclusiv din cauza lipsei cărții funciare individuale, a nefinalizării lucrărilor de construcție sau a branșamentelor la utilități, vânzătorul va restitui integral suma de rezervare în cel mult 30 de zile și părțile vor fi repuse în situația anterioară;
{{rezervare.clauza_credit}}
{{rezervare.litera_finala}}) În cazul în care actul autentic nu se încheie în termenul de la art. 12 din orice alt motiv care nu este imputabil cumpărătorului, suma de rezervare se restituie integral, în cel mult 30 de zile.

Art. 10 Intermediarul/agenția imobiliară, inclusiv atunci când semnează ca reprezentant al vânzătorului, are rolul de a facilita încheierea prezentului contract între părți, fără ca prin aceasta să dobândească calitatea de parte contractuală sau să preia obligațiile contractuale ale vânzătorului ori cumpărătorului. {{rezervare.comision_cumparator}}

Art. 11 Prezentul contract s-a încheiat la {{rezervare.localitate}}, în 2 (două) exemplare, din care 1 (unul) s-a înmânat fiecărei părți.

Art. 12 Termen de valabilitate
Prezentul contract de rezervare este valabil până la data de {{rezervare.data_act}}, dată stabilită de comun acord pentru perfectarea actului în formă autentică, fără a depăși 60 de zile de la semnare. Prelungirea se face numai prin act adițional scris, iar durata totală, cu tot cu prelungiri, nu poate depăși 60 de zile. În lipsa încheierii actului autentic în termenul menționat, prezentul contract încetează de drept, iar suma de rezervare urmează regulile de la art. 9.

Art. 13 Informare privind protecția datelor (GDPR)
În conformitate cu Regulamentul General privind Protecția Datelor (GDPR), vânzătorul și reprezentantul său, în calitate de operatori, prelucrează datele personale ale cumpărătorului pentru încheierea și executarea prezentului contract (art. 6 alin. (1) lit. b) GDPR) și pentru îndeplinirea obligațiilor legale, inclusiv fiscale (art. 6 alin. (1) lit. c) GDPR).
Datele personale colectate pot include: nume, prenume, adresă, cod numeric personal (CNP), seria și numărul actului de identitate, date de contact (telefon, e-mail).
Datele personale vor fi prelucrate în scopul executării prezentului contract și al programării actului autentic la biroul notarial și pot fi comunicate notarului, băncii finanțatoare, intermediarului și autorităților, în măsura necesară. Datele vor fi păstrate pe durata contractului și ulterior pe durata termenului de prescripție și a termenelor legale de arhivare a documentelor fiscale.
Persoanele vizate au următoarele drepturi:
- Dreptul de acces la datele personale
- Dreptul de rectificare a datelor inexacte
- Dreptul de ștergere a datelor („dreptul de a fi uitat”)
- Dreptul de restricționare a prelucrării
- Dreptul de opoziție la prelucrarea datelor
- Dreptul de portabilitate a datelor
- Dreptul de a depune plângere la Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (ANSPDCP)
Pentru exercitarea acestor drepturi, cumpărătorul poate contacta reprezentantul vânzătorului la: {{rezervare.agentie_contact_gdpr}}.
Prin semnarea acestui contract, cumpărătorul confirmă că a primit prezenta informare.

Art. 14 Declarația vânzătorului
Vânzătorul, prin reprezentant, declară pe propria răspundere că nu există litigii privind imobilul sau terenul și că imobilul nu este rezervat sau promis altei persoane. Dacă declarația se dovedește neadevărată, cumpărătorul poate denunța contractul printr-o notificare scrisă și primește restituirea integrală a sumei de rezervare, în cel mult 30 de zile.

Art. 15 Notificări, forță majoră și litigii
Notificările se transmit în scris, la adresele de e-mail din art. 1, și se consideră primite în ziua lucrătoare următoare transmiterii.
Forța majoră, dovedită conform legii, exonerează de răspundere partea care o invocă și o notifică în cel mult 5 zile. Dacă, din acest motiv, actul autentic nu se încheie în termenul de la art. 12, suma de rezervare se restituie integral.
Litigiile se soluționează pe cale amiabilă, iar în lipsa unui acord, de instanțele competente potrivit legii.`;
