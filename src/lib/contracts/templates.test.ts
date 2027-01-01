import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONTRACT_KINDS,
  contractKindLabels,
  renderExclusiveRepresentation,
  renderRentalAgreement,
  renderTemplate,
} from "./templates";

describe("contract templates", () => {
  it("exposes the five real document types", () => {
    expect(CONTRACT_KINDS).toEqual(["rent_agreement", "exclusive_representation", "commission", "loan_for_use", "viewing"]);
    expect(Object.values(contractKindLabels)).toEqual([
      "Contract de închiriere",
      "Contract de reprezentare exclusivă",
      "Contract de comision",
      "Contract de comodat",
      "Contract de vizionare",
      // RZ2A: al șaselea tip are doar numele aici; nu este în `CONTRACT_KINDS` până la formular (RZ2B).
      "Contract de rezervare",
    ]);
  });

  it("does not leak null or undefined values", () => {
    const body = renderRentalAgreement({
      signingDate: "13.09.2026",
      landlord: { fullName: "Ana Pop", idNumber: "123456", idSeries: null },
      tenant: { fullName: "Ion Ionescu", idNumber: "0318680", idSeries: undefined },
      rooms: 2,
      propertyAddress: "Str. Exemplu nr. 1",
      currency: "EUR",
    });
    expect(body).toContain("C.I.: nr. 0318680");
    expect(body).not.toContain("seria null");
    expect(body).not.toMatch(/null|undefined/);
  });

  it("keeps the supplied legal clauses unchanged", () => {
    const body = renderRentalAgreement({ landlord: {}, tenant: {} });
    expect(body).toContain("Neplata chiriei in termen de 5 zile constituie o incalcare a contractului");
  });

  // CG1: restituirea și pierderea garanției, clauză standard.
  describe("garanția în contractul de închiriere", () => {
    const DEPOSIT_RETURN = "Garantia se va restitui in termen de 30 de zile de la incetarea prezentului contract, numai daca chiriasul elibereaza imobilul cu respectarea prevederilor contractului: la expirarea duratei prevazute la cap. III sau, inainte de expirarea acesteia, cu o notificare scrisa transmisa proprietarului cu cel putin 60 de zile inainte. Din garantie se retin cheltuielile curente care cad in sarcina chiriasului potrivit prezentului contract.";
    const DEPOSIT_LOSS = "In situatia in care chiriasul elibereaza imobilul inainte de expirarea duratei contractului, fara respectarea preavizului de 60 de zile, acesta este de acord sa piarda suma achitata cu titlu de garantie, care ramane proprietarului. Prevederea nu se aplica daca eliberarea are loc prin acordul scris al partilor, din culpa proprietarului sau din motive de forta majora. Retinerea garantiei nu il scuteste pe chirias de plata chiriei si a utilitatilor datorate pana la data predarii imobilului. Chiriasul declara ca a citit, a inteles si accepta expres aceasta clauza.";
    const TERMINATION = "prin denuntare unilaterala de catre oricare dintre parti, cu o notificare scrisa prealabila de cel putin 60 de zile.";
    const OLD_DEPOSIT = "Garantia se va restitui in termen de 30 de zile de la incetarea prezentului contract de inchiriere, retinandu-se cheltuielile curente care cad in sarcina chiriasului potrivit prezentului contract.";
    const OLD_TERMINATION = "prin denuntare unilaterala de catre oricare dintre parti, cu o notificare prealabila de 30 de zile.";
    const body = renderRentalAgreement({
      signingDate: "13.09.2026", landlord: { fullName: "Ana Pop" }, tenant: { fullName: "Ion Ionescu" },
      rooms: 2, propertyAddress: "Str. Exemplu nr. 1", destination: "locuinta", durationMonths: 12,
      startDate: "01.10.2026", rent: 500, deposit: 500, currency: "EUR",
    } as never);

    it("cele trei texte apar exact, ca paragrafe separate, iar formulările vechi nu mai apar", () => {
      expect(body).toContain(`\n${DEPOSIT_RETURN}\n${DEPOSIT_LOSS}\nNeplata chiriei in termen de 5 zile`);
      expect(body).toContain(`\n4. ${TERMINATION}\n\nX. DISPOZITII FINALE`);
      expect(body).not.toContain(OLD_DEPOSIT);
      expect(body).not.toContain("retinandu-se cheltuielile curente");
      expect(body).not.toContain(OLD_TERMINATION);
      // CG3: preaviz de 60 de zile pentru ambele părți; cel de 30 al proprietarului a dispărut.
      expect(body).not.toContain("de catre proprietar, cu o notificare prealabila de 30 de zile");
      expect(body).not.toContain("notificare prealabila de 30 de zile");
      expect(body).not.toContain("prin denuntare unilaterala:");
      // CG2: forma finală a clauzei, fără „clauza penala”.
      expect(body).not.toContain("clauza penala");
      expect(DEPOSIT_LOSS).toContain("cu titlu de garantie, care ramane proprietarului. Prevederea nu se aplica");
      for (const text of [DEPOSIT_RETURN, DEPOSIT_LOSS, TERMINATION]) expect(body.split(text)).toHaveLength(2);
    });

    it("restul contractului rămâne identic cu textul dinainte", () => {
      const before = body
        .replace(`${DEPOSIT_RETURN}\n${DEPOSIT_LOSS}`, OLD_DEPOSIT)
        .replace(TERMINATION, OLD_TERMINATION);
      expect(before).toHaveLength(3099);
      expect(createHash("sha256").update(before).digest("hex")).toBe("0d34b21c0889a3829ba1ecdffe59fde80ad2d7d4d67c32aec28d58f5d1861c25");
    });

    it("clauza este standard: fără opțiune care să o scoată", () => {
      const bare = renderRentalAgreement({ landlord: {}, tenant: {} });
      expect(bare).toContain(DEPOSIT_LOSS);
      const source = readFileSync(new URL("./templates.ts", import.meta.url), "utf8");
      expect(source.split(DEPOSIT_LOSS)).toHaveLength(2);
    });

    it("contractele existente își păstrează textul salvat: textul standard se scrie doar la creare", () => {
      const source = readFileSync(new URL("../contracts.functions.ts", import.meta.url), "utf8");
      const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
      // BI4: textul standard se randează în `bilingual-create.ts`, chemat numai de crearea contractului (`create.server.ts`).
      expect(read("./bilingual-create.ts").match(/renderRentalAgreement\(/g)).toHaveLength(1);
      const creation = read("./create.server.ts");
      expect(creation.slice(creation.indexOf("export async function createContractCore"), creation.indexOf("export async function updateContractInventoryCore"))).toContain("newContractText(");
      for (const name of ["../contracts.functions.ts", "./core.server.ts", "./pdf-store.server.ts", "./finalize.server.ts"]) expect(read(name), name).not.toContain("renderRentalAgreement(");
      // CR4: PDF-ul, previzualizarea și semnarea pornesc de la textul salvat în contract (`pdf-store.server.ts`).
      expect(read("./pdf-store.server.ts")).toContain("documentText(contract.body, contract.number)");
      // MB3: fișa contractului se citește în nucleul comun site + telefon.
      const core = readFileSync(new URL("./core.server.ts", import.meta.url), "utf8");
      expect(core.slice(core.indexOf("export async function getContractCore"), core.indexOf("export type ContractDetail"))).toContain("body: contract.body");
      expect(source.slice(source.indexOf("export const getContract"), source.indexOf("export async function renderAndStorePdf"))).toContain("getContractCore(");
    });

    it("MB3: fișa contractului, pe site și pe telefon, arată textul salvat în contract", () => {
      const source = readFileSync(new URL("../contracts.functions.ts", import.meta.url), "utf8");
      const core = readFileSync(new URL("./core.server.ts", import.meta.url), "utf8");
      expect(core.slice(core.indexOf("export async function getContractCore"), core.indexOf("export type ContractDetail"))).toContain("body: contract.body");
      expect(source.slice(source.indexOf("export const getContract"), source.indexOf("export async function renderAndStorePdf"))).toContain("getContractCore(");
      // Telefonul nu are altă cale spre contract decât nucleele site-ului.
      const phone = readFileSync(new URL("../mobile-contracts.server.ts", import.meta.url), "utf8");
      expect(phone).not.toMatch(/\.from\("contract/);
      expect(phone).toContain("revealIdData: false");
      expect(phone).not.toContain("revealIdData: true");
    });
  });

  it("renders missing generic variables as blanks", () => {
    expect(renderTemplate("CNP {{client.cnp}}", {})).toBe("CNP __________");
  });

  it("renders the exclusive agreement and omits a missing ID series", () => {
    const body = renderExclusiveRepresentation({
      agencyLegalName: "Agenția Test SRL",
      beneficiary: { fullName: "Ana Pop", idSeries: null, idNumber: "123456" },
      commission: 3,
      durationMonths: 6,
      negotiable: "DA",
    });
    expect(body).toContain("posesor al C.I. nr. 123456");
    expect(body).toContain("Comisionul perceput de catre Prestator pentru activitatile realizate este de 3%");
    expect(body).toContain("este valabil pe o durata de 6 luni");
    expect(body).not.toMatch(/null|undefined/);
  });
});