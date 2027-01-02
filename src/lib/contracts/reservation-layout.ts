/**
 * RZ3: câmpurile formularului „Contract de rezervare”, ca date, pentru aplicația de telefon. Ordinea, etichetele și
 * condițiile de afișare sunt cele din `ReservationFields.tsx` (site); `reservation-layout.test.ts` le compară cu
 * fișierul acela și cu `candidate` din `reservation-form.ts`. Textele opțiunilor vin din `RESERVATION_CHOICES`.
 */
import { RESERVATION_OMIT_BANK_LABEL } from "./reservation";
import { RESERVATION_CHOICES, RESERVATION_SECTIONS, type ReservationForm } from "./reservation-form";

export type ReservationLayoutField = {
  field: keyof ReservationForm | "buyer";
  /** `options`: un grup de opțiuni; `amount`: sumă; `date`: zi; `buyer`: cumpărătorul, cu părțile lui; `check`: bifă (`"yes"` sau gol). */
  type: "options" | "text" | "amount" | "date" | "buyer" | "check";
  label: string;
  options?: readonly { value: string; label: string }[];
  placeholder?: string;
  maxLength?: number;
  /** Câmpul apare doar cât alt câmp are una dintre aceste valori. */
  shownWhen?: { field: keyof ReservationForm; values: readonly string[] };
};
export type ReservationLayoutSection = { key: keyof typeof RESERVATION_SECTIONS; title: string; fields: ReservationLayoutField[] };

const choice = (field: keyof typeof RESERVATION_CHOICES): ReservationLayoutField =>
  ({ field, type: "options", label: RESERVATION_CHOICES[field].label, options: RESERVATION_CHOICES[field].options });
const text = (field: keyof ReservationForm, label: string, more: Partial<ReservationLayoutField> = {}): ReservationLayoutField => ({ field, type: "text", label, ...more });
const section = (key: keyof typeof RESERVATION_SECTIONS, fields: ReservationLayoutField[]): ReservationLayoutSection => ({ key, title: RESERVATION_SECTIONS[key], fields });

export const RESERVATION_LAYOUT: readonly ReservationLayoutSection[] = [
  section("apartment", [
    choice("stage"),
    text("completionDate", "Termen de finalizare", { type: "date", shownWhen: { field: "stage", values: ["future"] } }),
    text("address", "Adresa imobilului", { maxLength: 300, placeholder: "Str. …, nr. …, bl. …, localitate, județ" }),
    text("apartment", "Apartament nr.", { maxLength: 20 }),
    text("staircase", "Scara", { maxLength: 20 }),
    text("floor", "Etaj", { maxLength: 20 }),
    text("rooms", "Camere", { maxLength: 20 }),
    choice("landBook"),
    text("landBookNumber", "Carte funciară nr.", { maxLength: 60, shownWhen: { field: "landBook", values: ["yes"] } }),
    text("cadastralNumber", "Nr. cadastral", { maxLength: 60, shownWhen: { field: "landBook", values: ["yes"] } }),
    text("uat", "UAT", { maxLength: 120, shownWhen: { field: "landBook", values: ["yes"] } }),
    choice("parking"),
    text("parkingNumber", "Numărul locului (opțional)", { maxLength: 20, shownWhen: { field: "parking", values: ["included", "excluded"] } }),
  ]),
  section("shares", [
    choice("landShare"),
    choice("roadShare"),
    text("roadShareValue", "Cota", { maxLength: 60, placeholder: "ex. 1/24", shownWhen: { field: "roadShare", values: ["set"] } }),
    text("roadCadastralNumber", "Nr. cadastral drum", { maxLength: 60, shownWhen: { field: "roadShare", values: ["set"] } }),
  ]),
  section("buyer", [{ field: "buyer", type: "buyer", label: RESERVATION_SECTIONS.buyer }]),
  section("price", [
    text("priceEur", "Preț (EUR)", { type: "amount" }),
    choice("vat"),
    text("vatRate", "Cota TVA (%)", { type: "amount", shownWhen: { field: "vat", values: ["included", "excluded"] } }),
    choice("payment"),
    text("creditEur", "Valoarea creditului, în EUR (opțional)", { type: "amount", shownWhen: { field: "payment", values: ["credit"] } }),
  ]),
  section("reservation", [
    text("reservationEur", "Suma (EUR)", { type: "amount" }),
    choice("reservationMethod"),
    // RZ7: numai la Transfer bancar. Telefonul o primește doar dacă versiunea lui spune că știe să deseneze o bifă.
    { field: "omitBankAccount", type: "check", label: RESERVATION_OMIT_BANK_LABEL, shownWhen: { field: "reservationMethod", values: ["transfer"] } },
  ]),
  section("notary", [
    choice("notary"),
    text("deedDate", "Data stabilită pentru actul autentic", { type: "date" }),
  ]),
  section("agency", [
    choice("buyerCommission"),
    text("locality", "Localitatea încheierii", { maxLength: 120 }),
  ]),
];
