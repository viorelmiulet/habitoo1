// @vitest-environment jsdom
/** CD1 — textele regulii de duplicate din Colaborare și nota din fișa ofertei. Doar date inventate. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import {
  COLLABORATION_VISIBLE_FIELD,
  CollaborationDuplicateError,
  collaborationDuplicateMessage,
  collaborationRepresentedText,
  collaborationSkippedText,
} from "./collaboration";
import { CollaborationRepresentativeNote } from "@/components/app/collaboration/CollaborationRepresentative";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children, className }: { to: string; params: { id: string }; children: ReactNode; className?: string }) => (
    <a href={to.replace("$id", params.id)} className={className}>{children}</a>
  ),
}));

describe("CD1 — texte", () => {
  it("refuzul serverului numește oferta reprezentantă", () => {
    expect(collaborationDuplicateMessage("HB-4821")).toBe("Oferta este deja în Colaborare: HB-4821.");
    const error = new CollaborationDuplicateError({ id: "p2", reference: "HB-4821" });
    expect(error.message).toBe("Oferta este deja în Colaborare: HB-4821.");
    expect(error.representative).toEqual({ id: "p2", reference: "HB-4821" });
  });

  it("textul din fișă", () => {
    expect(collaborationRepresentedText("HB-4821")).toBe("Reprezentată de HB-4821");
  });

  it("pornirea în grup spune câte au fost sărite, cu „de” unde cere limba", () => {
    expect(collaborationSkippedText(0)).toBe("");
    expect(collaborationSkippedText(1)).toBe("1 anunț a fost sărit: oferta este deja în Colaborare.");
    expect(collaborationSkippedText(7)).toBe("7 anunțuri au fost sărite: ofertele sunt deja în Colaborare.");
    expect(collaborationSkippedText(25)).toBe("25 de anunțuri au fost sărite: ofertele sunt deja în Colaborare.");
  });
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
const render = (node: ReactNode) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
};
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

describe("CD1 — nota din comutatorul Colaborare", () => {
  it("oferta deja pornită: „Reprezentată de HB-XXXX”, cu link către reprezentantă", () => {
    const container = render(<p><CollaborationRepresentativeNote representative={{ id: "p2", reference: "HB-4821" }} enabled /></p>);
    expect(container.textContent).toBe("Reprezentată de HB-4821");
    expect(container.querySelector("a")?.textContent).toBe("HB-4821");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/app/properties/p2");
  });

  it("oferta pe care agentul o bifează: mesajul refuzului, cu link", () => {
    const container = render(<p><CollaborationRepresentativeNote representative={{ id: "p3", reference: "HB-5002" }} enabled={false} /></p>);
    expect(container.textContent).toBe("Oferta este deja în Colaborare: HB-5002.");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/app/properties/p3");
  });
});

describe("CD1 — regula se aplică peste tot unde se citesc ofertele", () => {
  const core = readFileSync("src/lib/collaboration-core.server.ts", "utf8");
  it("lista și filtrele (site și telefon) cer câmpul calculat", () => {
    expect(COLLABORATION_VISIBLE_FIELD).toBe("collaboration_visible");
    expect(core.match(/\.eq\(COLLABORATION_VISIBLE_FIELD, true\)/g)).toHaveLength(2);
  });
  it("telefonul citește prin aceleași funcții, fără o a doua regulă", () => {
    const phone = readFileSync("src/lib/mobile-collaboration.server.ts", "utf8");
    expect(phone).toContain("listCollaborationOffersCore");
    expect(phone).toContain("getCollaborationFacetsCore");
    expect(phone).not.toContain('.eq("collaboration", true)');
  });
  it("ofertele din Colaborare folosite de ACP sunt tot fără duplicate", () => {
    expect(readFileSync("src/lib/acp/analyses.functions.ts", "utf8")).toMatch(/\.eq\("collaboration", true\)[\s\S]{0,160}\.eq\("collaboration_visible", true\)/);
  });
  it("detaliul unei oferte nu cere câmpul: linkurile existente către o ofertă ascunsă merg mai departe", () => {
    const detail = core.slice(core.indexOf("export async function getCollaborationOfferCore"), core.indexOf("export async function getCollaborationFacetsCore"));
    expect(detail).not.toContain("COLLABORATION_VISIBLE_FIELD");
  });
});
