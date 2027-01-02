// @vitest-environment jsdom
// RZ2B — secțiunile formularului de rezervare: grupuri de opțiuni accesibile, câmpuri care se deschid și se ascund,
// avertismentele sub câmpul lor, data actului și atenționarea IBAN pentru administrator și agent. Date inventate.
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search, hash, children, ...rest }: { to: string; search?: Record<string, string>; hash?: string; children: ReactNode }) => (
    <a href={`${to}?${new URLSearchParams(search).toString()}#${hash ?? ""}`} {...rest}>{children}</a>
  ),
}));

import { RESERVATION_SECTIONS, emptyReservationForm, type ReservationForm } from "@/lib/contracts/reservation-form";
import { ReservationFields } from "./ReservationFields";

const TODAY = "2027-01-04";
const RATE = { day: "2027-01-04", rate: 5.3494 };
let root: Root | null = null;
let host: HTMLDivElement | null = null;
let current: ReservationForm;

function Harness({ start, ibanMissing = false, admin = false, rate = RATE }: { start: ReservationForm; ibanMissing?: boolean; admin?: boolean; rate?: typeof RATE | null }) {
  const [form, setForm] = useState(start);
  current = form;
  return <ReservationFields form={form} onChange={setForm} errors={{}} today={TODAY} rate={rate} rateKnown ibanMissing={ibanMissing} admin={admin} buyer={<p>cumpărător</p>} />;
}
async function render(start: Partial<ReservationForm> = {}, props: { ibanMissing?: boolean; admin?: boolean; rate?: typeof RATE | null } = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<Harness start={{ ...emptyReservationForm("Orașul Test"), ...start }} {...props} />));
}
afterEach(async () => { if (root) await act(async () => root!.unmount()); root = null; host?.remove(); host = null; });

const group = (label: string) => [...host!.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find((node) => document.getElementById(node.getAttribute("aria-labelledby") ?? "")?.textContent === label)!;
const radios = (label: string) => [...group(label).querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const checked = (label: string) => radios(label).filter((node) => node.getAttribute("aria-checked") === "true").map((node) => node.textContent);
const pick = async (label: string, option: string) => act(async () => radios(label).find((node) => node.textContent === option)!.click());
const field = (id: string) => host!.querySelector<HTMLInputElement>(`#rz-${id}`);
const text = () => host!.textContent ?? "";

describe("RZ2B secțiunile și grupurile de opțiuni", () => {
  it("secțiunile sunt în ordinea machetei", async () => {
    await render();
    expect([...host!.querySelectorAll("section h3")].map((node) => node.textContent)).toEqual(Object.values(RESERVATION_SECTIONS));
  });

  it("numai variantele implicite sunt alese dinainte", async () => {
    await render();
    expect(checked("Stadiu")).toEqual([]);
    expect(checked("TVA")).toEqual([]);
    expect(checked("Plata diferenței de preț")).toEqual([]);
    expect(checked("Cum se plătește")).toEqual([]);
    expect(checked("Carte funciară")).toEqual(["Nu se completează"]);
    expect(checked("Parcare / boxă")).toEqual(["Nu este cazul"]);
    expect(checked("Cota de teren")).toEqual(["Se stabilește la finalizarea lucrărilor cadastrale"]);
    expect(checked("Cota din drumul de acces")).toEqual(["Se stabilește la finalizarea lucrărilor cadastrale"]);
    expect(checked("Notarul este ales")).toEqual(["De vânzător"]);
    expect(checked("Comision de la cumpărător")).toEqual(["Nu datorează comision"]);
  });

  it("fiecare grup este un grup de opțiuni cu nume, o singură variantă activă și carduri de cel puțin 44 px", async () => {
    await render();
    const groups = [...host!.querySelectorAll<HTMLElement>('[role="radiogroup"]')];
    expect(groups).toHaveLength(10);
    for (const node of groups) {
      expect(document.getElementById(node.getAttribute("aria-labelledby") ?? "")?.textContent).toBeTruthy();
      for (const item of node.querySelectorAll('[role="radio"]')) expect(item.className).toContain("min-h-[44px]");
    }
    await pick("TVA", "Inclus în preț");
    await pick("TVA", "Nu se aplică");
    expect(checked("TVA")).toEqual(["Nu se aplică"]);
    expect(current.vat).toBe("none");
    expect(radios("TVA").find((node) => node.textContent === "Nu se aplică")!.className).toContain("data-[state=checked]:bg-gold-tint");
  });

  it("săgețile mută alegerea în grup, ca la orice grup de opțiuni", async () => {
    await render({ stage: "future" });
    const [first, second] = radios("Stadiu");
    first!.focus();
    await act(async () => {
      first!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(document.activeElement).toBe(second);
    expect(current.stage).toBe("finished");
  });
});

describe("RZ2B câmpurile care se deschid și se ascund", () => {
  it("termenul de finalizare apare numai la „În construcție”", async () => {
    await render();
    expect(field("completionDate")).toBeNull();
    await pick("Stadiu", "În construcție");
    expect(field("completionDate")).not.toBeNull();
    await pick("Stadiu", "Finalizat și recepționat");
    expect(field("completionDate")).toBeNull();
  });

  it("cartea funciară, parcarea, drumul, cota TVA și creditul își deschid câmpurile", async () => {
    await render();
    expect(["landBookNumber", "cadastralNumber", "uat", "parkingNumber", "roadShareValue", "roadCadastralNumber", "vatRate", "creditEur"].map((id) => field(id))).toEqual(Array(8).fill(null));
    await pick("Carte funciară", "Se completează");
    expect([field("landBookNumber"), field("cadastralNumber"), field("uat")].every(Boolean)).toBe(true);
    await pick("Parcare / boxă", "Neinclusă");
    expect(field("parkingNumber")).not.toBeNull();
    await pick("Parcare / boxă", "Nu este cazul");
    expect(field("parkingNumber")).toBeNull();
    await pick("Cota din drumul de acces", "Este deja stabilită");
    expect([field("roadShareValue"), field("roadCadastralNumber")].every(Boolean)).toBe(true);
    await pick("TVA", "Neinclus, se adaugă");
    expect(field("vatRate")!.value).toBe("21");
    await pick("TVA", "Nu se aplică");
    expect(field("vatRate")).toBeNull();
    await pick("Plata diferenței de preț", "Credit bancar");
    expect(field("creditEur")).not.toBeNull();
    await pick("Plata diferenței de preț", "Surse proprii");
    expect(field("creditEur")).toBeNull();
  });
});

describe("RZ2B suma, avertismentele și data", () => {
  it("sub sumă apar leii, cursul BNR și data lui", async () => {
    await render({ reservationEur: "1500" });
    expect(host!.querySelector("[data-rate-line]")!.textContent).toBe("8.024,10 lei, la cursul BNR 5,3494 din 04.01.2027. Cursul este preluat automat.");
  });

  it("fără curs BNR, mesajul apare sub sumă", async () => {
    await render({ reservationEur: "1500" }, { rate: null });
    expect(text()).toContain("Cursul BNR nu este disponibil acum. Încearcă din nou în câteva minute.");
  });

  it("cele două avertismente apar sub câmpul la care se referă", async () => {
    await render({ stage: "future", priceEur: "100000", vat: "included", reservationEur: "6000", reservationMethod: "cash" });
    const notes = [...host!.querySelectorAll('[role="status"]')];
    expect(notes.map((node) => node.textContent)).toEqual([
      "Suma depășește 5% din prețul fără TVA (maximum 4.132,23 EUR). La locuințele în construcție, rezervarea ar fi nulă.",
      "Suma trece de plafon. O firmă poate încasa cel mult 10.000 lei pe zi în numerar de la o persoană fizică.",
    ]);
    // Primul stă între sumă și metoda de plată, al doilea după metoda de plată.
    const order = (node: Element) => [...host!.querySelectorAll("*")].indexOf(node);
    expect(order(field("reservationEur")!)).toBeLessThan(order(notes[0]!));
    expect(order(notes[0]!)).toBeLessThan(order(group("Cum se plătește")));
    expect(order(group("Cum se plătește"))).toBeLessThan(order(notes[1]!));
  });

  it("61 de zile: mesajul apare sub dată; 60 de zile nu dau niciun mesaj", async () => {
    await render({ deedDate: "2027-03-06" });
    expect(field("deedDate")!.parentElement!.textContent).toContain("Sunt 61 zile până la această dată. Rezervarea poate dura cel mult 60 de zile.");
    expect(field("deedDate")!.getAttribute("max")).toBe("2027-03-05");
    await act(async () => root!.unmount()); host!.remove();
    await render({ deedDate: "2027-03-05" });
    expect(field("deedDate")!.parentElement!.querySelector('[role="alert"]')).toBeNull();
  });
});

describe("RZ2B atenționarea IBAN", () => {
  const box = () => host!.querySelector("[data-iban-missing]");

  it("administratorul vede butonul către Setări, deschis în filă nouă", async () => {
    await render({ reservationMethod: "transfer" }, { ibanMissing: true, admin: true });
    expect(box()!.textContent).toBe("IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.Deschide Setări agenție");
    // RZ7: stilul de avertizare (auriu), nu roșu.
    expect(box()!.className).toContain("bg-gold-tint");
    expect(box()!.className).not.toMatch(/destructive|danger/);
    expect(box()!.querySelector(".text-destructive")).toBeNull();
    const link = box()!.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/app/settings?tab=agency#cont-bancar");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("agentul vede îndemnul, fără buton", async () => {
    await render({ reservationMethod: "transfer" }, { ibanMissing: true, admin: false });
    expect(box()!.textContent).toBe("IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.Cere administratorului să îl completeze.");
    expect(box()!.querySelector("a")).toBeNull();
  });

  it("cu IBAN setat nu apare nimic", async () => {
    await render({ reservationMethod: "transfer" }, { ibanMissing: false, admin: true });
    expect(box()).toBeNull();
  });

  it("RZ7: bifa „Nu trece contul bancar în contract” apare numai la Transfer bancar, nebifată; bifată, atenționarea dispare", async () => {
    const tick = () => host!.querySelector<HTMLButtonElement>("#rz-omitBankAccount");
    await render({}, { ibanMissing: true, admin: false });
    expect(tick()).toBeNull();
    await pick("Cum se plătește", "Numerar");
    expect(tick()).toBeNull();
    await pick("Cum se plătește", "Transfer bancar");
    expect(tick()!.getAttribute("aria-checked")).toBe("false");
    expect(host!.querySelector('label[for="rz-omitBankAccount"]')!.textContent).toBe("Nu trece contul bancar în contract");
    expect(current.omitBankAccount).toBe("");
    expect(box()).not.toBeNull();
    await act(async () => tick()!.click());
    expect(tick()!.getAttribute("aria-checked")).toBe("true");
    expect(current.omitBankAccount).toBe("yes");
    expect(box()).toBeNull();
    await act(async () => tick()!.click());
    expect(current.omitBankAccount).toBe("");
    expect(box()).not.toBeNull();
  });
});
