// @vitest-environment jsdom
// CR6: butoanele de ștergere de pe site — întrebarea administratorului, cererea agentului și panoul cererii deschise.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mocks = vi.hoisted(() => ({
  remove: vi.fn(async (_input: unknown) => ({ ok: true })), ask: vi.fn(async (_input: unknown) => ({ ok: true, requestId: "r" })),
  withdraw: vi.fn(async (_input: unknown) => ({ ok: true })), decide: vi.fn(async (_input: unknown) => ({ ok: true })),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f, createServerFn: () => ({}) }));
vi.mock("@/lib/contracts.functions", () => ({
  deleteContract: mocks.remove, requestContractDeletion: mocks.ask, withdrawContractDeletion: mocks.withdraw, decideContractDeletion: mocks.decide,
}));
vi.mock("@/components/ui/sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/errors", () => ({ toastError: (error: Error) => mocks.toast.error(error.message) }));

import { ContractDeletionPanel, DeleteContractButton, RequestContractDeletionButton } from "./ContractDeletion";
import type { ContractDeletionInfo } from "@/lib/contracts/deletion";

const CONTRACT = { title: "Contract de comision — Apartament de probă", number: "CT-2027-0004", docSeries: null, docNumber: 12, status: "partially_signed", partiesSigned: 1, partiesTotal: 3 };
const REQUEST = { id: "11111111-1111-4111-8111-111111111111", status: "open" as const, reason: "Creat din greșeală.", requestedById: "u", requestedByName: "Andrei Agent", createdAt: "2027-02-01T10:00:00Z", decidedByName: null, decidedAt: null, decisionNote: null, mine: false };

function render(element: React.ReactElement) {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  act(() => createRoot(host).render(<QueryClientProvider client={new QueryClient()}>{element}</QueryClientProvider>));
}
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const click = async (text: string) => { await act(async () => { button(text)!.click(); await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const type = (selector: string, value: string) => {
  const field = document.body.querySelector<HTMLTextAreaElement>(selector)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => { setter.call(field, value); field.dispatchEvent(new Event("input", { bubbles: true })); });
};
const text = () => document.body.textContent ?? "";

describe("ștergerea contractului, pe site", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("administratorul: o singură întrebare, cu titlul, numărul, starea și câte părți au semnat, apoi ștergerea", async () => {
    const done = vi.fn();
    render(<DeleteContractButton contractId="c1" contract={CONTRACT} onDeleted={done} />);
    expect(mocks.remove).not.toHaveBeenCalled();
    await click("Șterge contractul");
    const question = document.body.querySelector('[data-testid="contract-delete-question"]')!.textContent!;
    expect(question).toContain("„Contract de comision — Apartament de probă”, nr. 12, în starea „Parțial semnat”");
    expect(question).toContain("Documentul este semnat de 1 din 3 părți.");
    expect(mocks.remove).not.toHaveBeenCalled();
    await act(async () => { [...document.body.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Șterge contractul").at(-1)!.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(mocks.remove).toHaveBeenCalledTimes(1);
    expect(mocks.remove).toHaveBeenCalledWith({ data: { id: "c1" } });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("agentul: cererea pleacă numai cu un motiv de minimum 5 caractere", async () => {
    render(<RequestContractDeletionButton contractId="c1" title={CONTRACT.title} />);
    await click("Cere ștergerea");
    expect(button("Trimite cererea")!.disabled).toBe(true);
    type("#contract-deletion-reason", "abc");
    expect(button("Trimite cererea")!.disabled).toBe(true);
    type("#contract-deletion-reason", "Creat din greșeală.");
    expect(button("Trimite cererea")!.disabled).toBe(false);
    await click("Trimite cererea");
    expect(mocks.ask).toHaveBeenCalledWith({ data: { id: "c1", reason: "Creat din greșeală." } });
  });

  it("administratorul vede motivul și are „Aprobă ștergerea” și „Refuză”; agentul care a cerut are doar „Retrage cererea”", async () => {
    const admin: ContractDeletionInfo = { canDelete: true, open: REQUEST, lastAnswer: null };
    const done = vi.fn();
    render(<ContractDeletionPanel contractId="c1" contract={CONTRACT} deletion={admin} onDeleted={done} />);
    expect(text()).toContain("Andrei Agent a cerut ștergerea acestui contract");
    expect(text()).toContain("Creat din greșeală.");
    expect(button("Retrage cererea")).toBeUndefined();
    await click("Refuză");
    type("#contract-deletion-note", "Contractul este corect.");
    await click("Refuză cererea");
    expect(mocks.decide).toHaveBeenLastCalledWith({ data: { requestId: REQUEST.id, approve: false, note: "Contractul este corect." } });
    expect(done).not.toHaveBeenCalled();
    await click("Aprobă ștergerea");
    expect(mocks.decide).toHaveBeenCalledTimes(1); // întâi întrebarea de siguranță
    await act(async () => { [...document.body.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Aprobă ștergerea").at(-1)!.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(mocks.decide).toHaveBeenLastCalledWith({ data: { requestId: REQUEST.id, approve: true } });
    expect(done).toHaveBeenCalledTimes(1);

    render(<ContractDeletionPanel contractId="c1" contract={CONTRACT} deletion={{ canDelete: false, open: { ...REQUEST, mine: true }, lastAnswer: null }} onDeleted={done} />);
    expect(text()).toContain("Ai cerut ștergerea acestui contract");
    expect(button("Aprobă ștergerea")).toBeUndefined();
    expect(button("Refuză")).toBeUndefined();
    await click("Retrage cererea");
    expect(mocks.withdraw).toHaveBeenCalledWith({ data: { requestId: REQUEST.id } });
  });

  it("un alt administrator a răspuns deja: mesajul lui apare și nu se întâmplă nimic altceva", async () => {
    mocks.decide.mockRejectedValueOnce(new Error("Cererea a fost deja aprobată de Adina Administrator."));
    const done = vi.fn();
    render(<ContractDeletionPanel contractId="c1" contract={CONTRACT} deletion={{ canDelete: true, open: REQUEST, lastAnswer: null }} onDeleted={done} />);
    await click("Refuză");
    await click("Refuză cererea");
    expect(mocks.toast.error).toHaveBeenCalledWith("Cererea a fost deja aprobată de Adina Administrator.");
    expect(done).not.toHaveBeenCalled();
  });

  it("agentul refuzat vede răspunsul și motivul; fără cerere și fără răspuns, panoul lipsește", () => {
    render(<ContractDeletionPanel contractId="c1" contract={CONTRACT} onDeleted={() => undefined}
      deletion={{ canDelete: false, open: null, lastAnswer: { ...REQUEST, status: "refused", mine: true, decidedByName: "Adina Administrator", decisionNote: "Contractul este corect." } }} />);
    expect(text()).toContain("Cererea ta de ștergere a fost refuzată de Adina Administrator.");
    expect(text()).toContain("Motiv: Contractul este corect.");
    render(<ContractDeletionPanel contractId="c1" contract={CONTRACT} deletion={{ canDelete: true, open: null, lastAnswer: null }} onDeleted={() => undefined} />);
    expect(text()).toBe("");
  });
});
