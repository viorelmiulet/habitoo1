// @vitest-environment jsdom
// RZ2A-final: atenționările de pe fișa unei ciorne de rezervare — fragment schimbat de mână și IBAN lipsă.
import type { ReactNode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search, hash, children }: { to: string; search?: Record<string, string>; hash?: string; children: ReactNode }) => (
    <a href={`${to}?${new URLSearchParams(search).toString()}#${hash ?? ""}`}>{children}</a>
  ),
}));

import { RESERVATION_PAYMENT_EDITED, RESERVATION_RATE_EDITED } from "@/lib/contracts/reservation";
import { ReservationNotices } from "./ReservationNotices";

function render(element: React.ReactElement) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  act(() => createRoot(host).render(element));
}
const text = () => document.body.textContent ?? "";
// RZ7: numai atenționare, cu același text ca în formular și fără fraza despre trimiterea la semnat.
const NOTICE = "IBAN-ul agenției nu este setat, deci nu apare în contract. Îl poți completa în Setări → Agenție sau poți continua fără el.";
const HINT = "Cere administratorului să îl completeze.";

describe("RZ2A-final atenționările de pe fișa contractului de rezervare", () => {
  it("fără avertismente și cu IBAN setat nu apare nimic", () => {
    render(<ReservationNotices warnings={[]} ibanMissing={false} admin />);
    expect(document.body.querySelector("[data-reservation-notices]")).toBeNull();
    expect(text()).toBe("");
  });
  it("arată mesajele existente când suma în lei, cursul sau contul bancar au fost schimbate de mână", () => {
    render(<ReservationNotices warnings={[RESERVATION_RATE_EDITED, RESERVATION_PAYMENT_EDITED]} ibanMissing={false} admin={false} />);
    expect([...document.body.querySelectorAll('[role="alert"]')].map((el) => el.textContent)).toEqual([
      "Suma în lei și cursul au fost modificate de mână în text, de aceea nu se mai actualizează automat. Verifică-le înainte de semnare.",
      "Contul bancar a fost modificat de mână în text, de aceea nu se mai actualizează automat. Verifică-l înainte de semnare.",
    ]);
    expect(text()).not.toContain(NOTICE);
  });
  it("administratorul vede atenționarea de IBAN și butonul către Setări → Agenție, fără îndemnul pentru agent", () => {
    render(<ReservationNotices warnings={[]} ibanMissing admin />);
    expect(text()).toContain(NOTICE);
    const link = document.body.querySelector("a");
    expect(link?.textContent).toBe("Deschide Setări agenție");
    expect(link?.getAttribute("href")).toBe("/app/settings?tab=agency#cont-bancar");
    expect(text()).not.toContain(HINT);
    expect(text()).not.toMatch(/trimis la semnat/);
    // Stilul de avertizare existent (auriu), nu cel de eroare.
    const box = document.body.querySelector('[role="alert"]')!;
    expect(box.className).toContain("bg-gold-tint");
    expect(box.className).not.toMatch(/destructive|danger/);
  });
  it("agentul vede atenționarea și îndemnul, fără buton", () => {
    render(<ReservationNotices warnings={[]} ibanMissing admin={false} />);
    expect(text()).toContain(NOTICE);
    expect(text()).toContain(HINT);
    expect(document.body.querySelector("a")).toBeNull();
    expect(text()).not.toContain("Deschide Setări agenție");
  });
  it("după setarea IBAN-ului atenționarea dispare singură", () => {
    render(<ReservationNotices warnings={[]} ibanMissing admin={false} />);
    expect(text()).toContain(NOTICE);
    render(<ReservationNotices warnings={[]} ibanMissing={false} admin={false} />);
    expect(text()).not.toContain(NOTICE);
  });
});
