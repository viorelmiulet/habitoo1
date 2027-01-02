// RZ2A — contractul de rezervare: fiecare opțiune cu textul ei exact, cursul BNR, leii, avertismentele, data actului
// și reîmprospătarea ciornei. Modul pur, date inventate, fără rețea.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agencyDataGaps } from "./agency-readiness";
import { renderContractBody } from "./bilingual-create";
import { newContractKinds } from "./new-contract";
import { NUMBERED_CONTRACT_KINDS, SERIES_CONTRACT_KINDS, contractNumberVariables, shortContractNumber } from "./numbering";
import {
  BNR_RATE_UNAVAILABLE, CASH_LIMIT_RON, IBAN_BLANK, TRANSFER_PLAIN, TRANSFER_ACCOUNT_LEAD, RESERVATION_OMIT_BANK_LABEL, accountOf, reservationPaymentAltLine, reservationPrintedBank, RESERVATION_PAYMENT_EDITED, RESERVATION_RATE_EDITED, RESERVATION_SIGNATURE_TITLES,
  RESERVATION_TOO_LONG, expandReservationTemplate, paymentFragment, pickBnrRate, printedRon, rateFragment, readReservation, refreshReservation, reservationDateRefusal,
  reservationInput, reservationRoleLabel, contractPartyRoleLabel, reservationIbanMissing, RESERVATION_IBAN_NOTICE, RESERVATION_IBAN_ADMIN_ACTION, RESERVATION_IBAN_AGENT_HINT, reservationSendRefusal, reservationVars, reservationWarnings, ronFor,
  type ReservationInput, type ReservationPeople, type ReservationPrinted,
} from "./reservation";
import { RESERVATION_TEMPLATE_BODY, RESERVATION_TEMPLATE_NAME } from "./reservation-template";
import { CONTRACT_KINDS, contractKindLabels, templateVariables } from "./templates";

const BASE = {
  stage: "finished", address: "Str. Inventată nr. 7, Orașul Test", apartment: "12", landShare: "later", roadShare: "later",
  priceEur: 100000, vat: "included", payment: "own", reservationEur: 1500, reservationMethod: "cash", deedDate: "2027-02-10", locality: "Orașul Test",
} as const;
const choices = (extra: Record<string, unknown> = {}): ReservationInput => reservationInput.parse({ ...BASE, ...extra });
const PRINTED: ReservationPrinted = { ron: 8024.1, rate: 5.3494, rateDay: "2027-01-01", iban: null, bankName: null };
const PEOPLE: ReservationPeople = { agencyEmail: true, agencyPhone: true, buyerEmail: true, buyerPhone: true, buyer2: null };
const VARS = {
  "agentie.denumire_legala": "AGENTIA FICTIVA SRL", "agentie.cui": "RO99000170", "agentie.registru": "J40/9999/2020", "agentie.adresa": "București, Str. Sediului nr. 10",
  "agentie.email": "contact@agentie-fictiva.test", "agentie.telefon": "0700 000 900", "agentie.reprezentant": "Maria Inventată",
  "client.nume": "Ana Exemplu", "client.adresa": "Str. Fictivă nr. 1", "client.act_tip": "CI", "client.serie": "ZA", "client.numar": "900001",
  "client.emitent": "SPCLEP Test", "client.data_eliberarii": "11.03.2021", "client.cnp": "2900101123456", "client.email": "ana@exemplu.test", "client.telefon": "0700 000 001",
  "contract.data": "01.01.2027",
};
function text(extra: Record<string, unknown> = {}, options: { printed?: ReservationPrinted; people?: ReservationPeople; vars?: Record<string, string | undefined> } = {}) {
  const input = choices(extra);
  const printed = options.printed ?? PRINTED;
  const body = expandReservationTemplate(RESERVATION_TEMPLATE_BODY, input, options.people ?? PEOPLE, accountOf(printed));
  return renderContractBody({ type: "template", body, vars: { ...VARS, ...options.vars, ...reservationVars(input, printed, { representativeTitle: "administrator" }) } });
}

describe("RZ2A opțiunile: numai varianta aleasă, cu textul exact", () => {
  it("stadiul: locuință viitoare sau finalizată, la art. 1 și la art. 8", () => {
    const future = text({ stage: "future", completionDate: "2027-09-30" });
    expect(future).toContain("\n- locuință viitoare (în construcție), cu termen de finalizare 30.09.2027.\n");
    expect(future).toContain("să semneze în formă autentică antecontractul (promisiunea bilaterală) de vânzare-cumpărare, după deschiderea cărții funciare individuale a apartamentului și notarea autorizației de construire (denumit în continuare „actul autentic”).");
    expect(future).not.toContain("locuință finalizată și recepționată");
    const finished = text();
    expect(finished).toContain("\n- locuință finalizată și recepționată.\n");
    expect(finished).toContain("să semneze în formă autentică contractul de vânzare-cumpărare (denumit în continuare „actul autentic”).");
    expect(finished).not.toContain("locuință viitoare");
    expect(reservationInput.safeParse({ ...BASE, stage: "future" }).success).toBe(false);
  });

  it("apartamentul: scara, etajul și camerele lipsă dispar cu tot cu cuvintele lor", () => {
    expect(text({ staircase: "B", floor: "3", rooms: "2" })).toContain("\n- apartament nr. 12, scara B, etaj 3, compus din 2 camere;\n");
    expect(text()).toContain("\n- apartament nr. 12;\n");
    expect(text({ floor: "parter" })).toContain("\n- apartament nr. 12, etaj parter;\n");
  });

  it("cartea funciară: rândul apare numai când se completează", () => {
    expect(text({ landBook: "yes", landBookNumber: "123456", cadastralNumber: "654321", uat: "Orașul Test" })).toContain("\n- carte funciară nr. 123456, nr. cadastral 654321, UAT Orașul Test;\n");
    expect(text()).not.toContain("carte funciară nr.");
    expect(reservationInput.safeParse({ ...BASE, landBook: "yes" }).success).toBe(false);
  });

  it("parcarea: inclusă, neinclusă sau fără rând; numărul lipsă dispare", () => {
    expect(text({ parking: "included", parkingNumber: "14" })).toContain("\n- loc de parcare/boxă nr. 14, inclus în preț;\n");
    expect(text({ parking: "excluded", parkingNumber: "14" })).toContain("\n- loc de parcare/boxă nr. 14, neinclus în preț;\n");
    expect(text({ parking: "included" })).toContain("\n- loc de parcare/boxă, inclus în preț;\n");
    expect(text({ parking: "none" })).not.toContain("loc de parcare");
  });

  it("cota de teren și cota din drumul de acces", () => {
    expect(text()).toContain("din terenul aferent imobilului, ce urmează a fi stabilită la finalizarea lucrărilor cadastrale. Odată cu imobilul se va vinde și o cotă indiviză din drumul de acces, ce urmează a fi stabilită la finalizarea lucrărilor cadastrale. Apartamentul va fi branșat");
    const set = text({ landShare: "proportional", roadShare: "set", roadShareValue: "1/24", roadCadastralNumber: "70001" });
    expect(set).toContain("din terenul aferent imobilului, calculată proporțional cu suprafața utilă a apartamentului raportată la suprafața utilă totală a unităților din imobil. Odată cu imobilul se va vinde și o cotă indiviză din drumul de acces, de 1/24, aferentă numărului cadastral 70001. Apartamentul");
    expect(reservationInput.safeParse({ ...BASE, roadShare: "set" }).success).toBe(false);
  });

  it("prețul și TVA: inclus (cota implicită 21), neinclus cu totalul, neaplicabil", () => {
    expect(text()).toContain("este de 100.000 EURO, TVA 21% inclus în preț, echivalent în lei conform cursului BNR din ziua plății.");
    expect(text({ vat: "excluded", vatRate: 9 })).toContain("este de 100.000 EURO fără TVA, la care se adaugă TVA 9%, prețul total cu TVA fiind de 109.000 EURO, echivalent în lei conform cursului BNR din ziua plății.");
    expect(text({ vat: "none" })).toContain("este de 100.000 EURO, tranzacție pentru care nu se aplică TVA, echivalent în lei conform cursului BNR din ziua plății.");
  });

  it("plata diferenței: surse proprii, credit cu valoare, credit fără valoare", () => {
    expect(text()).toContain("prevăzut la art. 8, din surse proprii.\nAcest preț");
    expect(text({ payment: "credit", creditEur: 70000 })).toContain("prevăzut la art. 8, din credit bancar în valoare de 70.000 EURO.\nAcest preț");
    expect(text({ payment: "credit" })).toContain("prevăzut la art. 8, din credit bancar.\nAcest preț");
  });

  it("art. 9: litera d) apare numai la credit, iar ultima literă o urmează", () => {
    const credit = text({ payment: "credit" });
    expect(credit).toContain("\nd) În cazul în care nu poate fi obținută finanțarea necesară achitării integrale a prețului,");
    expect(credit).toContain("\ne) În cazul în care actul autentic nu se încheie în termenul de la art. 12 din orice alt motiv");
    const own = text();
    expect(own).not.toContain("nu poate fi obținută finanțarea");
    expect(own).toContain("părțile vor fi repuse în situația anterioară;\nd) În cazul în care actul autentic nu se încheie în termenul de la art. 12 din orice alt motiv");
    expect(own).not.toContain("\ne) ");
  });

  it("suma de rezervare: numerar sau transfer, cu și fără bancă", () => {
    expect(text()).toContain("cumpărătorul achită suma de 1.500 EUR, echivalentul a 8.024,10 lei la cursul BNR de 5,3494 lei/EUR din 01.01.2027, în numerar, în limita plafonului legal, denumită în continuare „suma de rezervare”.");
    const bank = { ...PRINTED, iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" };
    expect(text({ reservationMethod: "transfer" }, { printed: bank })).toContain("la cursul BNR de 5,3494 lei/EUR din 01.01.2027, prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată, denumită în continuare");
    expect(text({ reservationMethod: "transfer" }, { printed: { ...bank, bankName: null } })).toContain("IBAN RO49 AAAA 1B31 0075 9384 0000, denumită în continuare");
    // RZ8: fără IBAN, textul este exact „prin transfer bancar”, fără „în contul agenției”, fără „IBAN”, fără linie și fără bancă.
    const PLAIN = "cumpărătorul achită suma de 1.500 EUR, echivalentul a 8.024,10 lei la cursul BNR de 5,3494 lei/EUR din 01.01.2027, prin transfer bancar, denumită în continuare „suma de rezervare”.";
    const plain = text({ reservationMethod: "transfer" });
    expect(plain).toContain(PLAIN);
    expect(plain).not.toMatch(/în contul agenției|IBAN|_{5}|deschis la/);
    // Cu bifa pusă, același text, chiar dacă agenția are IBAN.
    const ticked = { reservationMethod: "transfer", omitBankAccount: true };
    const tickedText = text(ticked, { printed: { ...PRINTED, ...reservationPrintedBank(choices(ticked), bank) } });
    expect(tickedText).toContain(PLAIN);
    expect(tickedText).not.toMatch(/în contul agenției|IBAN|RO49/);
    expect(TRANSFER_PLAIN).toBe("prin transfer bancar");
    expect(TRANSFER_ACCOUNT_LEAD).toBe("prin transfer bancar în contul agenției");
  });

  it("notariatul și comisionul cumpărătorului, cu valorile implicite", () => {
    expect(text()).toContain("la notariatul ales de către vânzător, la data agreată de comun acord");
    expect(text({ notary: "both" })).toContain("la notariatul ales de ambele părți, de comun acord, la data agreată de comun acord");
    expect(text()).toContain("ori cumpărătorului. Cumpărătorul nu datorează comision intermediarului.\n");
    expect(text({ buyerCommission: "brokerage" })).toContain("ori cumpărătorului. Comisionul datorat de cumpărător este cel prevăzut în contractul de intermediere încheiat separat.\n");
  });

  it("antetul, părțile, localitatea, exemplarele și termenul", () => {
    const body = text();
    expect(body.split("\n").slice(0, 2)).toEqual(["NR. {{contract.serie_numar_scurt}} / DATA: 01.01.2027", "CONTRACT DE REZERVARE APARTAMENT"]);
    expect(body).toContain("a) AGENTIA FICTIVA SRL, CUI: RO99000170, nr. de ordine în Registrul Comerțului J40/9999/2020, cu sediul în București, Str. Sediului nr. 10, e-mail contact@agentie-fictiva.test, telefon 0700 000 900, reprezentată de Maria Inventată, în calitate de administrator, în calitate de reprezentant vânzător,\nși\nb) Ana Exemplu, domiciliat(ă) în Str. Fictivă nr. 1, identificat(ă) cu CI seria ZA nr. 900001, eliberat(ă) de SPCLEP Test la data de 11.03.2021, având CNP 2900101123456, e-mail ana@exemplu.test, telefon 0700 000 001, în calitate de cumpărător,\nau convenit");
    expect(body).toContain("Art. 11 Prezentul contract s-a încheiat la Orașul Test, în 2 (două) exemplare, din care 1 (unul) s-a înmânat fiecărei părți.");
    expect(body).toContain("este valabil până la data de 10.02.2027, dată stabilită de comun acord");
    expect(body).toContain("poate contacta reprezentantul vânzătorului la: e-mail contact@agentie-fictiva.test sau telefon 0700 000 900.\n");
  });

  it("e-mailul și telefonul lipsă se omit cu tot cu cuvintele lor", () => {
    const body = text({}, { people: { agencyEmail: false, agencyPhone: true, buyerEmail: false, buyerPhone: false, buyer2: null } });
    expect(body).toContain("cu sediul în București, Str. Sediului nr. 10, telefon 0700 000 900, reprezentată de");
    expect(body).toContain("având CNP 2900101123456, în calitate de cumpărător,");
    expect(body).toContain("la: telefon 0700 000 900.\n");
  });

  it("a doua persoană a cumpărătorului intră pe același rând, fără nicio clauză de solidaritate", () => {
    const body = text({}, {
      people: { ...PEOPLE, buyer2: { email: false, phone: true } },
      vars: { "client2.nume": "Ion Fictiv", "client2.adresa": "Aleea Inventată nr. 2", "client2.act_tip": "CI", "client2.serie": "ZB", "client2.numar": "900002", "client2.emitent": "SPCLEP Test", "client2.data_eliberarii": "12.03.2021", "client2.cnp": "1900202123457", "client2.telefon": "0700 000 002" },
    });
    expect(body).toContain("telefon 0700 000 001, și Ion Fictiv, domiciliat(ă) în Aleea Inventată nr. 2, identificat(ă) cu CI seria ZB nr. 900002, eliberat(ă) de SPCLEP Test la data de 12.03.2021, având CNP 1900202123457, telefon 0700 000 002, în calitate de cumpărători,\n");
    expect(body).not.toMatch(/solidar/i);
    expect(body.length - text().length).toBeLessThan(220);
  });

  describe("RZ4 „în calitate de cumpărători” numai la doi cumpărători", () => {
    const TWO = { ...PEOPLE, buyer2: { email: false, phone: true } };
    const SECOND = { "client2.nume": "Ion Fictiv", "client2.adresa": "Aleea Inventată nr. 2", "client2.act_tip": "pașaport", "client2.serie": undefined, "client2.numar": "058812345", "client2.emitent": "SPCLEP Test", "client2.data_eliberarii": "12.03.2021", "client2.cnp": "1900202123457", "client2.telefon": "0700 000 002" };
    const ONE_LINE = "b) Ana Exemplu, domiciliat(ă) în Str. Fictivă nr. 1, identificat(ă) cu CI seria ZA nr. 900001, eliberat(ă) de SPCLEP Test la data de 11.03.2021, având CNP 2900101123456, e-mail ana@exemplu.test, telefon 0700 000 001, în calitate de cumpărător,";
    const expand = (body: string, people: ReservationPeople) => expandReservationTemplate(body, choices(), people, { iban: false, bank: false });

    it("un cumpărător: rândul, caracter cu caracter, ca înainte; doi: numai cuvântul de la capătul rândului trece la plural", () => {
      const one = text().split("\n");
      const two = text({}, { people: TWO, vars: SECOND }).split("\n");
      expect(one.filter((line) => line.startsWith("b) Ana Exemplu"))).toEqual([ONE_LINE]);
      expect(one.join("\n")).not.toContain("cumpărători");
      const index = one.indexOf(ONE_LINE);
      expect(two[index]).toBe(`${ONE_LINE.slice(0, -", în calitate de cumpărător,".length)}, și Ion Fictiv, domiciliat(ă) în Aleea Inventată nr. 2, identificat(ă) cu pașaport seria __________ nr. 058812345, eliberat(ă) de SPCLEP Test la data de 12.03.2021, având CNP 1900202123457, telefon 0700 000 002, în calitate de cumpărători,`);
      // Restul contractului este identic: „cumpărătorul achită” și celelalte rămân la singular, fără nicio clauză în plus.
      expect(two.length).toBe(one.length);
      expect(two.filter((_, at) => at !== index)).toEqual(one.filter((_, at) => at !== index));
      expect(two.join("\n").match(/cumpărători/g)).toHaveLength(1);
    });

    it("șablonul editat de agenție: fără cuvânt pe rând, sau cu alt cuvânt, textul ei rămâne neatins", () => {
      const line = RESERVATION_TEMPLATE_BODY.split("\n").find((item) => item.startsWith("b) {{client.nume}}"))!;
      expect(line.endsWith(", în calitate de cumpărător,")).toBe(true);
      const head = line.slice(0, -", în calitate de cumpărător,".length);
      const edited = (tail: string) => RESERVATION_TEMPLATE_BODY.replace(line, head + tail);
      const row = (body: string) => expandReservationTemplate(body, choices(), TWO, { iban: false, bank: false }).split("\n").find((item) => item.startsWith("b) {{client.nume}}"))!;
      // Rândul celor doi, fără încheiere: același pentru orice încheiere a scris agenția.
      const both = row(RESERVATION_TEMPLATE_BODY).slice(0, -", în calitate de cumpărători,".length);
      expect(both).toContain(", și {{client2.nume}}, domiciliat(ă) în {{client2.adresa}}, identificat(ă) cu {{client2.act_tip}} seria {{client2.serie}} nr. {{client2.numar}},");
      const joined = (tail: string) => both + tail;
      for (const tail of [",", ", în calitate de promitent-cumpărător,", ", în calitate de cumpărătoare,", ", în calitate de beneficiar al rezervării (cumpărător),"]) {
        expect(row(edited(tail))).toBe(joined(tail));
        expect(row(edited(tail))).not.toContain("cumpărători");
        // Cu un singur cumpărător, șablonul editat trece neschimbat.
        expect(expand(edited(tail), PEOPLE).split("\n").find((item) => item.startsWith("b) {{client.nume}}"))!.endsWith(tail)).toBe(true);
        expect(expand(edited(tail), PEOPLE)).not.toContain("client2");
      }
      // Fără „în calitate de” pe rând, textul agenției se repetă întocmai pentru a doua persoană, ca înainte de RZ4.
      expect(row(edited(", denumit în continuare cumpărător,"))).not.toContain("cumpărători");
      expect(row(edited(", denumit în continuare cumpărător,")).match(/denumit în continuare cumpărător/g)).toHaveLength(2);
      // Cuvântul păstrat de agenție, cu alt text după el, primește pluralul, iar continuarea ei rămâne.
      expect(row(edited(", în calitate de cumpărător, denumit mai jos „clientul”,"))).toBe(joined(", în calitate de cumpărători, denumit mai jos „clientul”,"));
      // Alt rând care spune „în calitate de cumpărător” nu se atinge.
      const other = `${RESERVATION_TEMPLATE_BODY}\nSemnează, în calitate de cumpărător, persoana de la lit. b).`;
      expect(expand(other, TWO).split("\n").at(-1)).toBe("Semnează, în calitate de cumpărător, persoana de la lit. b).");
    });
  });

  it("niciun rând gol în plus, nicio căsuță, nicio variabilă rămasă și nicio bară între variante", () => {
    const variants = [text(), text({ stage: "future", completionDate: "2027-09-30", payment: "credit", creditEur: 50000, parking: "excluded", landBook: "yes", landBookNumber: "1", cadastralNumber: "2", uat: "X", vat: "excluded", reservationMethod: "transfer", notary: "both", buyerCommission: "brokerage", landShare: "proportional", roadShare: "set", roadShareValue: "1/2", roadCadastralNumber: "3" })];
    for (const body of variants) {
      expect(body).not.toMatch(/\n[ \t]*-?[ \t]*\n- /);
      expect(body).not.toMatch(/\n\n\n/);
      expect(body).not.toMatch(/[☐☑□▢]|\[ \]|\[x\]/i);
      expect(body.replace("{{contract.serie_numar_scurt}}", "")).not.toMatch(/\{\{|\}\}/);
      expect(body).not.toContain(" | ");
      expect(body).not.toContain("__________");
    }
    expect(text().split("\n").filter((line) => line.startsWith("- ")).slice(0, 2)).toEqual(["- apartament nr. 12;", "- locuință finalizată și recepționată."]);
  });

  it("șablonul păstrează textul aprobat al articolelor fără opțiuni", () => {
    for (const sentence of [
      "Art. 3 La interior, imobilul va dispune de:\n- tencuială, glet, lavabil;\n- instalații electrice, termice și sanitare;\n- întrerupătoare și prize;\n- gresie, faianță în bucătărie, baie, holuri, balcon;\n- parchet;\n- obiecte sanitare în baie;\n- centrală proprie de apartament;\n- uși interioare;\n- tâmplărie PVC cu geam termopan;\n- ușă de intrare.",
      "Art. 6 Toate taxele notariale, comisioanele și spezele bancare aferente plăților și creditului cumpărătorului și extrasele de informare vor fi suportate de către cumpărător. Costurile radierii ipotecilor și a altor sarcini existente asupra imobilului sunt suportate de vânzător.",
      "Art. 7 Pe toată durata de valabilitate a prezentului contract, vânzătorul se obligă să nu vândă, să nu promită spre vânzare, să nu rezerve altei persoane, să nu greveze cu sarcini noi și să nu închirieze imobilul.",
      "Art. 9 În conformitate cu dispozițiile art. 1538-1543 din Codul Civil, părțile inserează următoarele clauze penale și reguli de restituire:",
      "Prelungirea se face numai prin act adițional scris, iar durata totală, cu tot cu prelungiri, nu poate depăși 60 de zile.",
      "Art. 14 Declarația vânzătorului\nVânzătorul, prin reprezentant, declară pe propria răspundere că nu există litigii privind imobilul sau terenul și că imobilul nu este rezervat sau promis altei persoane.",
      "Litigiile se soluționează pe cale amiabilă, iar în lipsa unui acord, de instanțele competente potrivit legii.",
    ]) expect(text()).toContain(sentence);
    expect(text().endsWith("de instanțele competente potrivit legii.")).toBe(true);
  });
});

describe("RZ2A cursul BNR și leii", () => {
  const rows = [
    { day: "2026-12-30", eur_ron: 5.31, source: "BNR" }, { day: "2026-12-31", eur_ron: 5.3494, source: "BNR" },
    { day: "2027-01-01", eur_ron: 5.9, source: "BCE" }, { day: "2027-01-02", eur_ron: 5.4, source: "BNR" },
  ];
  it("ultimul curs BNR cel mult din ziua de azi; BCE nu se folosește niciodată", () => {
    expect(pickBnrRate(rows, "2027-01-01")).toEqual({ day: "2026-12-31", rate: 5.3494 });
    expect(pickBnrRate(rows, "2027-01-02")).toEqual({ day: "2027-01-02", rate: 5.4 });
    expect(pickBnrRate([{ day: "2027-01-01", eur_ron: 5.9, source: "BCE" }], "2027-01-01")).toBeNull();
    expect(pickBnrRate([], "2027-01-01")).toBeNull();
  });
  it("1.500 EUR la 5,3494 dau 8.024,10 lei", () => {
    expect(ronFor(1500, 5.3494)).toBe(8024.1);
    expect(printedRon(ronFor(1500, 5.3494))).toBe("8.024,10");
    expect(printedRon(ronFor(2000, 5))).toBe("10.000,00");
    expect(rateFragment({ ...PRINTED, ron: ronFor(1500, 5.3494) })).toBe("echivalentul a 8.024,10 lei la cursul BNR de 5,3494 lei/EUR din 01.01.2027");
  });
});

describe("RZ2A data actului autentic", () => {
  const at = (deedDate: string, today = "2027-01-01", contractDay = "2027-01-01") => reservationDateRefusal({ deedDate, contractDay, today });
  it("60 de zile trec, 61 nu, o dată trecută nu", () => {
    expect(at("2027-03-02")).toBeNull();
    expect(at("2027-03-03")).toBe(RESERVATION_TOO_LONG);
    expect(at("2026-12-31")).toBe(RESERVATION_TOO_LONG);
    expect(at("2027-01-01")).toBeNull();
    expect(RESERVATION_TOO_LONG).toBe("Rezervarea poate dura cel mult 60 de zile.");
  });
  it("la trimitere, cele 60 de zile se numără de la data contractului, iar data nu poate fi deja trecută", () => {
    expect(at("2027-03-02", "2027-02-20")).toBeNull();
    expect(at("2027-02-10", "2027-02-11")).toBe(RESERVATION_TOO_LONG);
    expect(reservationInput.safeParse({ ...BASE, deedDate: undefined }).success).toBe(false);
  });
});

describe("RZ2A avertismentele care nu blochează", () => {
  it("locuință viitoare: peste 5% din prețul fără TVA, exact la limită nu", () => {
    const future = { stage: "future", completionDate: "2027-09-30" } as const;
    expect(reservationWarnings(choices({ ...future, vat: "none", reservationEur: 5000 }), 1)).toEqual([]);
    expect(reservationWarnings(choices({ ...future, vat: "none", reservationEur: 5000.01 }), 1))
      .toEqual(["Suma depășește 5% din prețul fără TVA (maximum 5.000 EUR). La locuințele în construcție, rezervarea ar fi nulă."]);
    // 121.000 EUR cu TVA 21% inclus = 100.000 EUR fără TVA.
    expect(reservationWarnings(choices({ ...future, priceEur: 121000, reservationEur: 5000 }), 1)).toEqual([]);
    expect(reservationWarnings(choices({ ...future, priceEur: 121000, reservationEur: 5001 }), 1)[0]).toContain("(maximum 5.000 EUR)");
    expect(reservationWarnings(choices({ vat: "none", reservationEur: 50000 }), 1)).toEqual([]);
  });
  it("numerar: peste 10.000 lei, exact la plafon nu; plafonul este o singură constantă", () => {
    expect(CASH_LIMIT_RON).toBe(10000);
    expect(reservationWarnings(choices(), 10000)).toEqual([]);
    expect(reservationWarnings(choices(), 10000.01)).toEqual(["Suma trece de plafon. O firmă poate încasa cel mult 10.000 lei pe zi în numerar de la o persoană fizică."]);
    expect(reservationWarnings(choices({ reservationMethod: "transfer" }), 50000)).toEqual([]);
    expect(text()).not.toMatch(/rezervarea ar fi nulă|trece de plafon/);
  });
});

describe("RZ2A ciorna se reîmprospătează, fragmentul schimbat de mână rămâne", () => {
  const draft = (extra: Record<string, unknown> = {}, printed = PRINTED) => ({ body: text(extra, { printed }), data: { signingDate: "01.01.2027", reservation: { input: choices(extra), printed, contractDay: "2027-01-01" } } });
  /** Ciorna dinainte de RZ7: la transfer fără IBAN, textul avea o linie de completat. */
  const legacy = <T extends { body: string }>(made: T): T => ({ ...made, body: made.body.replace(`${TRANSFER_PLAIN}, denumită`, `${TRANSFER_ACCOUNT_LEAD}, IBAN ${IBAN_BLANK}, denumită`) });
  /** Ciorna creată cu RZ7: fără IBAN, textul era „prin transfer bancar în contul agenției”. */
  const rz7 = <T extends { body: string }>(made: T): T => ({ ...made, body: made.body.replace(`${TRANSFER_PLAIN}, denumită`, `${TRANSFER_ACCOUNT_LEAD}, denumită`) });
  /** „Traducerea” de probă: fiecare cuvânt scris cu literă mică primește „~”; valorile și „IBAN” rămân cum sunt. */
  const fake = (ro: string) => ro.replace(/(?<![\p{L}\p{N}])\p{Ll}[\p{L}]*/gu, (word) => `${word}~`);
  type Translation = { language: string; promptVersion: number; labels: Record<string, string>; body: { ro: string; translated: string; paragraphs: { ro: string; translated: string; values?: string[] }[] } };
  const art5 = (data: Record<string, unknown>) => (data["translation"] as Translation).body.paragraphs.find((item) => item.ro.startsWith("Art. 5"))!;
  /** Contract bilingv nou, fără IBAN: rândul cu plata are și varianta „cu cont”, tradusă la creare cu linia în locul IBAN-ului. */
  const bilingual = () => {
    const input = choices({ reservationMethod: "transfer" });
    const made = draft({ reservationMethod: "transfer" });
    const line = reservationPaymentAltLine(RESERVATION_TEMPLATE_BODY, input, PEOPLE, PRINTED)!;
    const vars = { ...VARS, ...reservationVars(input, PRINTED, { representativeTitle: "administrator" }) };
    const values = ["1.500", "8.024,10", "5,3494", "01.01.2027"];
    const rows = made.body.split("\n").map((ro) => ({ ro, translated: fake(ro), ...(ro.startsWith("Art. 5") ? { values } : {}) }));
    const altRo = renderContractBody({ type: "template", body: line.alt, vars });
    expect(renderContractBody({ type: "template", body: line.main, vars })).toBe(rows.find((row) => row.ro.startsWith("Art. 5"))!.ro);
    expect(altRo).toContain(`în contul agenției, IBAN ${IBAN_BLANK}, denumită`);
    const paymentAlt = { ro: altRo, translated: fake(altRo), values: [...values, IBAN_BLANK], base: fake(rows.find((row) => row.ro.startsWith("Art. 5"))!.ro), printed: line.printed };
    const translation: Translation = { language: "en", promptVersion: 1, labels: {}, body: { ro: made.body, translated: rows.map((row) => row.translated).join("\n"), paragraphs: rows } };
    return { body: made.body, data: { ...made.data, reservation: { ...made.data.reservation, paymentAlt }, secondLanguage: "en", translation, translationReview: { verifiedBy: "x" } } };
  };
  it("cursul nou schimbă leii, cursul și data, numai în fragmentul aplicației", () => {
    const before = draft();
    const after = refreshReservation(before, { rate: { day: "2027-01-04", rate: 5.4 } });
    expect(after.changed).toBe(true);
    expect(after.body).toContain("echivalentul a 8.100,00 lei la cursul BNR de 5,4000 lei/EUR din 04.01.2027, în numerar");
    expect(after.body.replace(rateFragment({ ...PRINTED, ron: 8100, rate: 5.4, rateDay: "2027-01-04" }), rateFragment(PRINTED))).toBe(before.body);
    expect(readReservation(after.data)?.printed).toMatchObject({ ron: 8100, rate: 5.4, rateDay: "2027-01-04" });
    expect(refreshReservation({ body: after.body, data: after.data }, { rate: { day: "2027-01-04", rate: 5.4 } }).changed).toBe(false);
  });
  it("fără curs citit, textul rămâne cum este", () => {
    const before = draft();
    expect(refreshReservation(before, {})).toMatchObject({ changed: false, body: before.body, warnings: [] });
  });
  it("fragmentul editat de mână rămâne textul agentului, cu avertisment", () => {
    const before = draft();
    const edited = { ...before, body: before.body.replace("echivalentul a 8.024,10 lei", "adică 8.000 lei") };
    const after = refreshReservation(edited, { rate: { day: "2027-01-04", rate: 5.4 } });
    expect(after).toMatchObject({ changed: false, body: edited.body, warnings: [RESERVATION_RATE_EDITED] });
  });
  it("IBAN lipsă, apoi setat: ciorna îl primește singură, cu banca; șters, textul revine la cel fără cont", () => {
    const before = draft({ reservationMethod: "transfer" });
    expect(before.body).toContain("prin transfer bancar, denumită");
    const after = refreshReservation(before, { bank: { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" } });
    expect(after.body).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată, denumită în continuare");
    expect(after.body).not.toContain(IBAN_BLANK);
    const cleared = refreshReservation({ body: after.body, data: after.data }, { bank: null });
    expect(cleared.body).toBe(before.body);
    expect(readReservation(cleared.data)?.printed).toMatchObject({ iban: null, bankName: null });
    // Fără IBAN și fără schimbare, nu se scrie nimic și nu apare niciun avertisment.
    expect(refreshReservation(before, { bank: null })).toMatchObject({ changed: false, warnings: [] });
    // Un cont scris de mână după fragment rămâne al agentului.
    const edited = { ...before, body: before.body.replace("prin transfer bancar, denumită", "prin transfer bancar, IBAN comunicat separat, denumită") };
    expect(refreshReservation(edited, { bank: { iban: "RO49AAAA1B31007593840000", bankName: null } })).toMatchObject({ changed: false, body: edited.body, warnings: [RESERVATION_PAYMENT_EDITED] });
    expect(refreshReservation(edited, { bank: null })).toMatchObject({ changed: false, warnings: [] });
    // La numerar, contul bancar nu intră niciodată în text.
    expect(refreshReservation(draft(), { bank: { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" } }).changed).toBe(false);
  });
  it("RZ7: ciorna veche cu linie de completat — fără IBAN linia dispare, cu IBAN contul îi ia locul", () => {
    const old = legacy(draft({ reservationMethod: "transfer" }));
    expect(old.body).toContain(`prin transfer bancar în contul agenției, IBAN ${IBAN_BLANK}, denumită în continuare`);
    const none = refreshReservation(old, { bank: null });
    expect(none).toMatchObject({ changed: true, warnings: [] });
    expect(none.body).toBe(draft({ reservationMethod: "transfer" }).body);
    expect(none.body).not.toMatch(/IBAN|_{5}/);
    const filled = refreshReservation(old, { bank: { iban: "RO49AAAA1B31007593840000", bankName: null } });
    expect(filled.body).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, denumită în continuare");
    // Contul nu s-a putut citi acum: ciorna veche rămâne cum este.
    expect(refreshReservation(old, {})).toMatchObject({ changed: false, body: old.body });
    // Linia schimbată de mână rămâne a agentului, cu sau fără IBAN.
    const edited = { ...old, body: old.body.replace(`IBAN ${IBAN_BLANK}`, "IBAN comunicat separat") };
    expect(refreshReservation(edited, { bank: { iban: "RO49AAAA1B31007593840000", bankName: null } })).toMatchObject({ changed: false, warnings: [RESERVATION_PAYMENT_EDITED] });
    expect(refreshReservation(edited, { bank: null })).toMatchObject({ changed: false, body: edited.body });
  });
  it("RZ7: bifa „Nu trece contul bancar în contract” — textul fără cont și cu IBAN setat, la creare și la reîmprospătare", () => {
    expect(RESERVATION_OMIT_BANK_LABEL).toBe("Nu trece contul bancar în contract");
    const bank = { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" };
    const ticked = choices({ reservationMethod: "transfer", omitBankAccount: true });
    expect(reservationPrintedBank(ticked, bank)).toEqual({ iban: null, bankName: null });
    expect(reservationPrintedBank(choices({ reservationMethod: "transfer" }), bank)).toEqual(bank);
    expect(reservationPrintedBank(choices({ reservationMethod: "transfer", omitBankAccount: false }), bank)).toEqual(bank);
    expect(reservationPrintedBank(choices({ reservationMethod: "transfer" }), { iban: " ", bankName: "Banca Inventată" })).toEqual({ iban: null, bankName: null });
    // La numerar bifa nu are efect.
    expect(reservationPrintedBank(choices({ omitBankAccount: true }), bank)).toEqual({ iban: null, bankName: null });
    expect(text({ omitBankAccount: true })).toBe(text());
    const made = draft({ reservationMethod: "transfer", omitBankAccount: true });
    expect(made.body).toBe(draft({ reservationMethod: "transfer" }).body);
    expect(refreshReservation(made, { bank })).toMatchObject({ changed: false, body: made.body, warnings: [] });
    // Alegerea se păstrează cu celelalte; valoarea lipsă înseamnă nebifat.
    expect(readReservation(made.data)?.input.omitBankAccount).toBe(true);
    expect(readReservation(draft({ reservationMethod: "transfer" }).data)?.input.omitBankAccount).toBeUndefined();
  });
  it("trimiterea la semnat: data și cursul se verifică pe server; lipsa IBAN-ului nu mai oprește nimic (RZ7)", () => {
    const snapshot = readReservation(draft({ reservationMethod: "transfer" }).data)!;
    const rate = { day: "2027-01-04", rate: 5.4 };
    expect(snapshot.printed.iban).toBeNull();
    expect(reservationSendRefusal({ snapshot, today: "2027-01-04", rate })).toBeNull();
    expect(reservationSendRefusal({ snapshot, today: "2027-01-04", rate: null })).toBe(BNR_RATE_UNAVAILABLE);
    expect(BNR_RATE_UNAVAILABLE).toBe("Cursul BNR nu este disponibil acum. Încearcă din nou în câteva minute.");
    expect(reservationSendRefusal({ snapshot, today: "2027-02-11", rate })).toBe(RESERVATION_TOO_LONG);
    expect(reservationSendRefusal({ snapshot: readReservation(draft().data)!, today: "2027-01-04", rate })).toBeNull();
  });
  it("RZ8: ciorna cu textul RZ7 trece la „prin transfer bancar”; IBAN-ul completat intră o singură dată", () => {
    const fresh = draft({ reservationMethod: "transfer" });
    const old = rz7(fresh);
    expect(old.body).toContain("prin transfer bancar în contul agenției, denumită în continuare");
    const none = refreshReservation(old, { bank: null });
    expect(none).toMatchObject({ changed: true, warnings: [] });
    expect(none.body).toBe(fresh.body);
    expect(none.body).not.toContain("în contul agenției");
    const bank = { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" };
    const ACCOUNT = "prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată, denumită în continuare „suma de rezervare”.";
    // IBAN completat: din textul RZ7, din cel nou și din nou după o ștergere, fără „în contul agenției în contul agenției”.
    for (const start of [old, fresh, none]) {
      const filled = refreshReservation(start, { bank });
      expect(filled.warnings).toEqual([]);
      expect(filled.body).toContain(ACCOUNT);
      expect(filled.body.match(/în contul agenției/g)).toHaveLength(1);
      const cleared = refreshReservation({ body: filled.body, data: filled.data }, { bank: null });
      expect(cleared.body).toBe(fresh.body);
      expect(refreshReservation({ body: cleared.body, data: cleared.data }, { bank }).body).toBe(filled.body);
    }
    // Cu bifa pusă, ciorna RZ7 trece la textul nou și contul nu intră.
    const ticked = rz7(draft({ reservationMethod: "transfer", omitBankAccount: true }));
    const kept = refreshReservation(ticked, { bank });
    expect(kept.body).toBe(draft({ reservationMethod: "transfer", omitBankAccount: true }).body);
    expect(kept.body).not.toMatch(/în contul agenției|IBAN/);
    // Textul RZ7 continuat de mână rămâne al agentului.
    const edited = { ...old, body: old.body.replace("în contul agenției, denumită", "în contul agenției, IBAN comunicat separat, denumită") };
    expect(refreshReservation(edited, { bank })).toMatchObject({ changed: false, body: edited.body, warnings: [RESERVATION_PAYMENT_EDITED] });
    // Textul continuat de mână cu „în contul agenției” primește contul o singură dată.
    const doubled = { ...fresh, body: fresh.body.replace("prin transfer bancar, denumită", "prin transfer bancar în contul agenției deschis la sediu, denumită") };
    expect(refreshReservation(doubled, { bank }).body.match(/în contul agenției/g)).toHaveLength(1);
  });
  it("bilingv: valorile se schimbă în ambele coloane, fără traducere nouă (ciornă dinainte de RZ7, cu linie)", () => {
    const before = legacy(draft({ reservationMethod: "transfer" }));
    const rows = before.body.split("\n").map((ro) => ({ ro, translated: ro.replace(/[a-zăâîșț]+/gi, (word) => `${word}~`), ...(ro.includes("8.024,10") ? { values: ["1.500", "8.024,10", "5,3494", "01.01.2027", IBAN_BLANK] } : {}) }));
    const translation = { language: "en", promptVersion: 1, labels: {}, body: { ro: before.body, translated: rows.map((row) => row.translated).join("\n"), paragraphs: rows } };
    const after = refreshReservation({ body: before.body, data: { ...before.data, secondLanguage: "en", translation, translationReview: { verifiedBy: "x" } } },
      { rate: { day: "2027-01-04", rate: 5.4 }, bank: { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" } });
    const row = (after.data["translation"] as typeof translation).body.paragraphs.find((item) => item.ro.startsWith("Art. 5"))!;
    expect(row.ro).toContain("echivalentul a 8.100,00 lei la cursul BNR de 5,4000 lei/EUR din 04.01.2027, prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată,");
    expect(row.translated).toContain("8.100,00 lei~ la~ cursul~ BNR~ de~ 5,4000 lei~/EUR~ din~ 04.01.2027");
    expect(row.translated).toContain("IBAN~ RO49 AAAA 1B31 0075 9384 0000, Banca Inventată,");
    expect(row.translated).not.toMatch(/8\.024,10|5,3494|_{5}/);
    expect(row.values).toEqual(["1.500", "8.100,00", "5,4000", "04.01.2027", "RO49 AAAA 1B31 0075 9384 0000", "Banca Inventată"]);
    expect((after.data["translation"] as typeof translation).body.ro).toBe(after.body);
    // Verificarea traducerii rămâne: nu s-a schimbat niciun cuvânt, doar valorile.
    expect(after.data["translationReview"]).toEqual({ verifiedBy: "x" });
    // Rând tradus corectat de mână: nu se schimbă nimic în nicio coloană.
    const spoiled = { ...translation, body: { ...translation.body, paragraphs: rows.map((item) => ({ ...item, translated: item.translated.replace("8.024,10", "about eight thousand") })) } };
    expect(refreshReservation({ body: before.body, data: { ...before.data, translation: spoiled } }, { rate: { day: "2027-01-04", rate: 5.4 } }))
      .toMatchObject({ changed: false, body: before.body, warnings: [RESERVATION_RATE_EDITED] });
  });
  it("RZ7 bilingv: IBAN-ul completat mai târziu intră în ambele coloane; șters, rândul revine la cel fără cont", () => {
    const made = bilingual();
    const filled = refreshReservation(made, { rate: { day: "2027-01-04", rate: 5.4 }, bank: { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" } });
    expect(filled.warnings).toEqual([]);
    const row = art5(filled.data);
    expect(row.ro).toContain("echivalentul a 8.100,00 lei la cursul BNR de 5,4000 lei/EUR din 04.01.2027, prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată, denumită");
    expect(row.translated).toContain("în~ contul~ agenției~, IBAN RO49 AAAA 1B31 0075 9384 0000, Banca Inventată, denumită~");
    expect(row.translated).toContain("8.100,00 lei~");
    expect(row.translated).not.toMatch(/8\.024,10|_{5}/);
    expect(row.values).toEqual(["1.500", "8.100,00", "5,4000", "04.01.2027", "RO49 AAAA 1B31 0075 9384 0000", "Banca Inventată"]);
    expect((filled.data["translation"] as Translation).body.ro).toBe(filled.body);
    expect(filled.data["translationReview"]).toEqual({ verifiedBy: "x" });
    // IBAN-ul șters din Setări: ambele coloane revin la textul fără cont, cu sumele de azi.
    const cleared = refreshReservation({ body: filled.body, data: filled.data }, { bank: null });
    expect(cleared.warnings).toEqual([]);
    expect(art5(cleared.data).ro).toContain("din 04.01.2027, prin transfer bancar, denumită");
    expect(art5(cleared.data).translated).toBe(fake(art5(cleared.data).ro));
    expect(art5(cleared.data).translated).not.toMatch(/IBAN|RO49|Banca/);
    // Și din nou completat, cu alt cont.
    const again = refreshReservation({ body: cleared.body, data: cleared.data }, { bank: { iban: "RO09BBBB1B31007593840001", bankName: "Altă Bancă" } });
    expect(again.warnings).toEqual([]);
    expect(art5(again.data).translated).toContain("agenției~, IBAN RO09 BBBB 1B31 0075 9384 0001, Altă Bancă, denumită~");
    expect(again.body).toContain("IBAN RO09 BBBB 1B31 0075 9384 0001, deschis la Altă Bancă, denumită în continuare");
  });
  it("RZ7 bilingv: rândul tradus corectat de mână rămâne al agentului; fără varianta de rezervă nu se ghicește nimic", () => {
    const made = bilingual();
    const translation = made.data.translation;
    const corrected = { ...translation, body: { ...translation.body, paragraphs: translation.body.paragraphs.map((row) => (row.ro.startsWith("Art. 5") ? { ...row, translated: `${row.translated} (corectat)` } : row)) } };
    const bank = { iban: "RO49AAAA1B31007593840000", bankName: null };
    expect(refreshReservation({ body: made.body, data: { ...made.data, translation: corrected } }, { bank })).toMatchObject({ changed: false, body: made.body, warnings: [RESERVATION_PAYMENT_EDITED] });
    const { paymentAlt: _none, ...reservation } = made.data.reservation;
    expect(refreshReservation({ body: made.body, data: { ...made.data, reservation } }, { bank })).toMatchObject({ changed: false, body: made.body, warnings: [RESERVATION_PAYMENT_EDITED] });
    // Cu bifa pusă nu se traduce nicio variantă de rezervă și nimic nu se schimbă.
    expect(reservationPaymentAltLine(RESERVATION_TEMPLATE_BODY, choices({ reservationMethod: "transfer", omitBankAccount: true }), PEOPLE, PRINTED)).toBeNull();
    expect(reservationPaymentAltLine(RESERVATION_TEMPLATE_BODY, choices(), PEOPLE, PRINTED)).toBeNull();
  });
  it("RZ8 bilingv: ciorna veche cu linie sau cu textul RZ7, fără IBAN — traducerea nu se poate scurta sigur, rămâne avertismentul", () => {
    for (const make of [legacy, rz7]) {
      const before = make(draft({ reservationMethod: "transfer" }));
      const rows = before.body.split("\n").map((ro) => ({ ro, translated: fake(ro), ...(ro.startsWith("Art. 5") ? { values: ["1.500", "8.024,10", "5,3494", "01.01.2027"] } : {}) }));
      const translation = { language: "en", promptVersion: 1, labels: {}, body: { ro: before.body, translated: rows.map((row) => row.translated).join("\n"), paragraphs: rows } };
      const after = refreshReservation({ body: before.body, data: { ...before.data, secondLanguage: "en", translation } }, { bank: null });
      expect(after).toMatchObject({ changed: false, body: before.body, warnings: [RESERVATION_PAYMENT_EDITED] });
    }
  });
  it("RZ8 bilingv: ciorna cu textul RZ7 primește IBAN-ul completat în ambele coloane, fără dubluri", () => {
    const made = bilingual();
    const swap = (text: string) => text.replace(`${TRANSFER_PLAIN}, denumită`, `${TRANSFER_ACCOUNT_LEAD}, denumită`);
    const rows = made.data.translation.body.paragraphs.map((row) => ({ ...row, ro: swap(row.ro), translated: fake(swap(row.ro)) }));
    const body = swap(made.body);
    const base = rows.find((row) => row.ro.startsWith("Art. 5"))!.translated;
    const data = { ...made.data, reservation: { ...made.data.reservation, paymentAlt: { ...made.data.reservation.paymentAlt, base } }, translation: { ...made.data.translation, body: { ro: body, translated: rows.map((row) => row.translated).join("\n"), paragraphs: rows } } };
    const filled = refreshReservation({ body, data }, { bank: { iban: "RO49AAAA1B31007593840000", bankName: "Banca Inventată" } });
    expect(filled.warnings).toEqual([]);
    expect(art5(filled.data).ro).toContain("prin transfer bancar în contul agenției, IBAN RO49 AAAA 1B31 0075 9384 0000, deschis la Banca Inventată, denumită");
    expect(art5(filled.data).ro.match(/în contul agenției/g)).toHaveLength(1);
    expect(art5(filled.data).translated).toContain("agenției~, IBAN RO49 AAAA 1B31 0075 9384 0000, Banca Inventată, denumită~");
  });
});

describe("RZ2A-final rolul părților și atenționarea de IBAN", () => {
  it("rolul `client` se numește „Cumpărător” numai la rezervare; la celelalte tipuri rămâne „Client”", () => {
    expect(contractPartyRoleLabel("reservation", "client")).toBe("Cumpărător");
    expect(contractPartyRoleLabel("reservation", "agent")).toBe("Agent");
    for (const kind of CONTRACT_KINDS) expect(contractPartyRoleLabel(kind, "client")).toBe("Client");
    expect(contractPartyRoleLabel("commission", "buyer")).toBe("Cumpărător");
    expect(contractPartyRoleLabel("rent_agreement", "tenant")).toBe("Chiriaș");
    expect(contractPartyRoleLabel("viewing", "necunoscut")).toBe("necunoscut");
  });
  it("atenționarea apare numai la ciorna cu transfer și fără IBAN și dispare după setare", () => {
    const data = (method: "cash" | "transfer", iban: string | null) => ({
      reservation: { input: choices({ reservationMethod: method }), printed: { ...PRINTED, iban, bankName: null }, contractDay: "2027-01-04" },
    });
    expect(reservationIbanMissing({ kind: "reservation", status: "draft", data: data("transfer", null) })).toBe(true);
    expect(reservationIbanMissing({ kind: "reservation", status: "draft", data: data("transfer", "  ") })).toBe(true);
    expect(reservationIbanMissing({ kind: "reservation", status: "draft", data: data("transfer", "RO49AAAA1B31007593840000") })).toBe(false);
    expect(reservationIbanMissing({ kind: "reservation", status: "draft", data: data("cash", null) })).toBe(false);
    expect(reservationIbanMissing({ kind: "reservation", status: "pending_signature", data: data("transfer", null) })).toBe(false);
    expect(reservationIbanMissing({ kind: "commission", status: "draft", data: data("transfer", null) })).toBe(false);
    expect(reservationIbanMissing({ kind: "reservation", status: "draft", data: {} })).toBe(false);
    // RZ7: cu bifa „Nu trece contul bancar în contract”, atenționarea nu apare.
    const ticked = { reservation: { input: choices({ reservationMethod: "transfer", omitBankAccount: true }), printed: { ...PRINTED, iban: null, bankName: null }, contractDay: "2027-01-04" } };
    expect(reservationIbanMissing({ kind: "reservation", status: "draft", data: ticked })).toBe(false);
    expect([RESERVATION_IBAN_NOTICE, RESERVATION_IBAN_ADMIN_ACTION, RESERVATION_IBAN_AGENT_HINT]).toEqual([
      "IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.",
      "Deschide Setări agenție",
      "Cere administratorului să îl completeze.",
    ]);
  });
});

describe("RZ2A tipul: serie proprie, semnături, date cerute agenției, invizibil până la RZ2B", () => {
  it("are serie proprie în Setări → Numerotare contracte și numărul scurt în antet", () => {
    expect(SERIES_CONTRACT_KINDS).toEqual(["commission", "viewing", "exclusive_representation", "reservation"]);
    expect(contractNumberVariables("reservation")["contract.serie_numar"]).toBe("{{contract.serie_numar}}");
    expect(shortContractNumber("RZ", 12)).toBe("RZ 12");
    expect(shortContractNumber("", 12)).toBe("12");
    expect(templateVariables(RESERVATION_TEMPLATE_BODY)).toContain("contract.serie_numar_scurt");
  });
  it("blocul de semnături și eticheta cumpărătorului", () => {
    expect(RESERVATION_SIGNATURE_TITLES).toEqual({ agent: "Vânzător (prin reprezentant)", client: "Cumpărător (în nume propriu)" });
    expect(reservationRoleLabel("reservation", "client", "Client")).toBe("Cumpărător");
    expect(reservationRoleLabel("commission", "client", "Client")).toBe("Client");
    expect(contractKindLabels["reservation"]).toBe("Contract de rezervare");
  });
  it("cere denumirea legală, CUI-ul, registrul, sediul, reprezentantul și funcția lui; e-mailul și telefonul nu", () => {
    expect(agencyDataGaps({ kind: "reservation", org: {}, templateBody: RESERVATION_TEMPLATE_BODY }))
      .toEqual(["denumirea legală", "CUI-ul", "numărul de la Registrul Comerțului", "sediul", "reprezentantul legal", "funcția reprezentantului legal"]);
    expect(agencyDataGaps({ kind: "reservation", templateBody: RESERVATION_TEMPLATE_BODY, org: { legal_name: "X SRL", cui: "1", trade_registry_number: "J1", registered_seat: "Str. X", legal_representative: "A B", legal_representative_title: "administrator" } })).toEqual([]);
  });
  it("nu apare pe telefon, la Habi sau în lista tipurilor (din RZ2B doar fereastra de pe site îl adaugă); șablonul din migrare este identic cu cel din cod", () => {
    expect(CONTRACT_KINDS).toEqual(["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"]);
    expect(NUMBERED_CONTRACT_KINDS).toEqual(["commission", "viewing", "exclusive_representation"]);
    expect(newContractKinds().map((item) => item.kind)).not.toContain("reservation");
    const migration = readFileSync("drizzle/migrations/0495_rz2a_reservation_contract.sql", "utf8");
    // RZ2A-final: migrarea de la început are scrierea veche de la art. 9; 0496 o corectează, iar codul are forma corectată.
    const typo = "părțile inserază următoarele clauze penale", fixed = "părțile inserează următoarele clauze penale";
    expect(RESERVATION_TEMPLATE_BODY.split(fixed).length).toBe(2);
    expect(RESERVATION_TEMPLATE_BODY).not.toContain("inserază");
    expect(migration).toContain(`SELECT NULL, 'reservation', '${RESERVATION_TEMPLATE_NAME}', $rz2a$${RESERVATION_TEMPLATE_BODY.replace(fixed, typo)}$rz2a$, false,`);
    const correction = readFileSync("drizzle/migrations/0496_rz2a_final_art9.sql", "utf8");
    expect(correction).toContain(`SET body = replace(body, '${typo}', '${fixed}')`);
    expect(correction).toContain("WHERE organization_id IS NULL");
    expect(correction.match(/\bUPDATE\b/g)).toHaveLength(1);
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.save_contract_number_series(text, text, integer) FROM PUBLIC, anon, authenticated;");
    for (const file of ["src/lib/mobile-contract-new.ts", "src/lib/ai/tools/habi.server.ts"]) {
      expect(readFileSync(file, "utf8")).not.toMatch(/reservation|rezervare/i);
    }
    // RZ3: telefonul cunoaște tipul numai prin cele patru operații noi; operațiile pe care le cheamă versiunile instalate nu îl pomenesc.
    const operations = (JSON.parse(readFileSync("expo/lib/api-contract.json", "utf8")) as { operations: { name: string }[] }).operations;
    const mentioning = operations.filter((operation) => /reservation|rezervare/i.test(JSON.stringify(operation))).map((operation) => operation.name).sort();
    expect(mentioning).toEqual(["checkMobileReservation", "createMobileReservation", "fillMobileReservationProperty", "getMobileReservationForm"]);
  });
});
