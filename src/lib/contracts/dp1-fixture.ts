// DP1: persoane, agenție și valori fictive pentru testele contractelor cu două persoane pe aceeași parte.
export const cnp = (first12: string) => {
  const weights = [2, 7, 9, 1, 4, 6, 3, 5, 8, 2, 7, 9];
  const rest = weights.reduce((sum, weight, i) => sum + weight * Number(first12[i]), 0) % 11;
  return `${first12}${rest === 10 ? 1 : rest}`;
};
const person = (n: number, fullName: string, street: string) => ({
  fullName, cnp: cnp(`9000${n}0112345${n}`.slice(0, 12)), idSeries: `Z${"ABCDEFG"[n]}`, idNumber: `90000${n}`,
  idIssuer: `SPCLEP Orasul Test ${n}`, idIssuedOn: `1${n}.03.2021`, birthDate: `0${n}.01.1990`, address: `${street} nr. ${n}, Orasul Test`,
  phone: `0700 000 00${n}`, email: `persoana${n}@exemplu.test`, citizenship: "română", docType: "ci" as const,
});
export const ANA = person(1, "Ana Exemplu", "Str. Fictiva");
export const ION = person(2, "Ion Fictiv", "Aleea Inventata");
export const MARA = person(3, "Mara Nascocita", "Bd. Plasmuit");
export const DAN = person(4, "Dan Imaginar", "Calea Nicaieri");
export const EVA = person(5, "Eva Scornita", "Intrarea Basmului");
export const ORG = {
  name: "Agentia Demo", legal_name: "Agentia Demo Imobiliare SRL", cui: "RO99000001", trade_registry_number: "J00/999/2020",
  material_address: "Bd. Inventat nr. 3, Orasul Test", phone: "0700 000 009", email: "contact@agentiademo.test",
  legal_representative: "Maria Inventata", legal_representative_title: "administrator",
};
export const ADDRESS = "Str. Nicaieri nr. 11";
export const FIELDS = {
  locality: "Orasul Test", copies: 2, clientCapacity: "vânzător" as const, transactionType: "vânzare" as const,
  commissionPaymentMoment: "semnarea antecontractului", protectionMonths: 12, usePurpose: "sediu social",
  durationText: "pe o perioada de 2 ani", startDate: "01.02.2026", viewingDate: "20.01.2026",
};
export const PROPERTY = { title: "Apartament de proba", reference: "HB-TEST-77", address: ADDRESS, city: "Orasul Test", county: "Judetul Demo", surface: 54, rooms: 2, price: 98765, property_type: "apartment" };
export const VIEWING = [
  { reference: "HB-TEST-77", address: ADDRESS, price: 98765, currency: "EUR" },
  { reference: "HB-TEST-78", address: "Aleea Plasmuita nr. 2", price: 87000, currency: "EUR" },
];
export const RENTAL = { signingDate: "15.01.2026", rooms: 2, propertyAddress: ADDRESS, destination: "locuinta", durationMonths: 12, startDate: "01.02.2026", rent: 4321, currency: "EUR", deposit: 4321 };
export const EXCLUSIVE = {
  contractNumber: "{{contract.numar}}", signingDate: "15.01.2026", agencyLegalName: ORG.legal_name, agencyAddress: ORG.material_address,
  tradeRegistryNumber: ORG.trade_registry_number, agencyCui: ORG.cui, legalRepresentative: ORG.legal_representative,
  legalRepresentativeTitle: ORG.legal_representative_title, locality: "Orasul Test", street: "Nicaieri", streetNumber: "11",
  county: "Judetul Demo", rooms: 2, layout: "decomandat", floor: 3, comfort: "1", bathrooms: 1, balconies: 1, usableSurface: 54,
  price: 98765, currency: "EUR", negotiable: "DA", commission: 2, durationMonths: 6,
};
/** Tot ce nu are voie să ajungă la AI, pentru persoanele date. */
export const personal = (people: readonly (typeof ANA)[]) => people.flatMap((p) =>
  [p.fullName, p.fullName.split(" ")[1]!, p.cnp, p.idNumber, p.idIssuer, p.address, p.phone, p.email]);
