// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PropertyDetailsFields } from "./PropertyDetailsFields";
import { PROPERTY_DETAIL_FIELDS } from "@/lib/property-detail-fields";
import { propertyCategorySpec } from "@/lib/property-taxonomy";
import { AUTOFILL_FIELDS, sanitizeAutofillResponse } from "@/lib/ai/listing-autofill/schema";

vi.mock("@/components/app/PropertyFeatureSections", () => ({ PropertyFeatureSections: () => null }));
vi.mock("@/components/app/ai/AiFieldMarks", () => ({ AiMark: () => null }));
// Native select exercises the form's real conditional visibility and onChange contract.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) =>
    <select value={value} onChange={event => onValueChange(event.target.value)}>{children}</select>,
  SelectTrigger: ({ id }: { id: string }) => <option data-field-id={id} value="__placeholder__" disabled />,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.replaceChildren(); });

function setup(property_type: string, category: string | null = null) {
  const host = document.createElement("div");
  document.body.append(host);
  const mounted = createRoot(host);
  root = mounted;
  const onChange = vi.fn();
  act(() => mounted.render(<PropertyDetailsFields idPrefix="edit" value={{ property_type, category }} onChange={onChange} />));
  const select = host.querySelector('[data-field-id="edit-category"]')?.closest("select");
  return { select, onChange };
}
describe("Tip casă în formular", () => {
  it.each(["house", "villa"])("%s permite salvarea și ștergerea subtipului", type => {
    const { select, onChange } = setup(type);
    expect(select).toBeInstanceOf(HTMLSelectElement);
    if (!(select instanceof HTMLSelectElement)) throw new Error("Câmpul lipsește");
    act(() => { select.value = "Individuală"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(onChange).toHaveBeenLastCalledWith({ category: "Individuală" });
    act(() => { select.value = "__none__"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(onChange).toHaveBeenLastCalledWith({ category: null });
  });
  it.each(["apartment", "studio", "land", "office", "duplex", "penthouse", "other"])("%s nu afișează câmpul și nu rescrie category", type => {
    const { select, onChange } = setup(type, "Categorie existentă");
    expect(select).toBeUndefined();
    expect(onChange).not.toHaveBeenCalled();
  });
  it("editarea încarcă valoarea category deja salvată", () => {
    expect(setup("house", "Conac").select?.value).toBe("Conac");
  });
});

describe("HS4c: categoria spațiilor comerciale și halelor", () => {
  const cases = [
    { type: "commercial", label: "Tip spațiu", options: ["Birouri", "Retail", "HoReCa", "Cabinet", "Hală comercială", "Spațiu nedestinat"] },
    { type: "industrial", label: "Tip hală", options: ["Depozit", "Hală industrială", "Hală de producție", "Spațiu logistic", "Hală frigorifică"] },
  ];

  it.each(cases)("$type: variantele se salvează în category, se redeschid și se pot goli", ({ type, options }) => {
    for (const prefix of ["new", "edit"]) {
      for (const option of options) {
        const host = document.createElement("div");
        document.body.append(host);
        let mounted = createRoot(host);
        root = mounted;
        let value: Record<string, unknown> = { property_type: type, category: null };
        const render = () => mounted.render(<PropertyDetailsFields idPrefix={prefix} value={value} onChange={patch => {
          value = { ...value, ...patch };
          render();
        }} />);
        act(render);
        const select = host.querySelector(`[data-field-id="${prefix}-category"]`)?.closest("select");
        if (!(select instanceof HTMLSelectElement)) throw new Error("Categoria lipsește");
        expect(Array.from(select.options).filter(o => !o.disabled && o.value !== "__none__").map(o => o.value)).toEqual(options);
        act(() => { select.value = option; select.dispatchEvent(new Event("change", { bubbles: true })); });
        const saved = Object.fromEntries(PROPERTY_DETAIL_FIELDS.map(key => [key, value[key] ?? null]));
        expect(saved["category"]).toBe(option);
        // Reopen from the saved detail draft, without database or network calls.
        act(() => mounted.unmount());
        mounted = createRoot(host);
        root = mounted;
        value = saved;
        act(render);
        const reopened = host.querySelector(`[data-field-id="${prefix}-category"]`)?.closest("select");
        if (!(reopened instanceof HTMLSelectElement)) throw new Error("Categoria lipsește la redeschidere");
        expect(reopened.value).toBe(option);
        act(() => { reopened.value = "__none__"; reopened.dispatchEvent(new Event("change", { bubbles: true })); });
        expect(value["category"]).toBeNull();
        act(() => mounted.unmount());
        root = null;
        host.remove();
      }
    }
  });

  it.each(cases)("$type: fișa folosește eticheta tipului și valoarea salvată", ({ type, label, options }) => {
    for (const value of options) expect(propertyCategorySpec(type, value)).toEqual([{ label, value }]);
    expect(propertyCategorySpec(type, null)).toEqual([]);
  });

  it.each(["house", "villa"])("%s păstrează detaliul Tip casă", type => {
    expect(propertyCategorySpec(type, "Individuală")).toEqual([{ label: "Tip casă", value: "Individuală" }]);
  });

  it.each(["office", "apartment", "studio", "land", "duplex", "penthouse", "other"])("%s nu primește un detaliu nou din category", type => {
    expect(propertyCategorySpec(type, "Retail")).toEqual([]);
  });

  it.each(cases)("$type: AI nu propune categoria, nici din text, nici din poze", ({ type, options }) => {
    for (const category of [...options, "Individuală"]) {
      for (const source of ["spoken", "text", "photos"]) {
        const result = sanitizeAutofillResponse({ fields: [{ key: "category", value: category, confidence: "high", source }] }, {
          spokenText: category, contextText: category, current: { property_type: type }, photoCount: 1,
        });
        expect(result).not.toBeNull();
        expect(result?.values).not.toHaveProperty("category");
        expect(result?.corrections?.some(c => c.key === "category")).toBe(false);
      }
    }
    expect(AUTOFILL_FIELDS["category"]?.options).not.toEqual(expect.arrayContaining(options));
  });
});

describe("HS4a: Amplasare", () => {
  function commercialForm(type: string, prefix: string, stored: Record<string, unknown> = {}) {
    const host = document.createElement("div");
    document.body.append(host);
    const mounted = createRoot(host);
    root = mounted;
    let value: Record<string, unknown> = { property_type: type, ...stored };
    const render = () => mounted.render(<PropertyDetailsFields idPrefix={prefix} value={value} onChange={patch => {
      value = { ...value, ...patch };
      render();
    }} />);
    act(render);
    const field = () => host.querySelector(`[data-field-id="${prefix}-commercial_location"]`)?.closest("select");
    return { field, save: () => Object.fromEntries(PROPERTY_DETAIL_FIELDS.map(key => [key, value[key] ?? null])) };
  }

  it.each(["new", "edit"])("%s: birourile și spațiile comerciale permit alegerea și golirea amplasării", prefix => {
    for (const type of ["office", "commercial"]) {
      const form = commercialForm(type, prefix);
      const select = form.field();
      if (!(select instanceof HTMLSelectElement)) throw new Error("Amplasarea lipsește");
      expect(Array.from(select.options).filter(option => !option.disabled && option.value !== "__none__").map(option => option.value)).toEqual([
        "Spațiu stradal", "Mall / centru comercial", "Clădire de birouri", "Clădire mixtă", "Parter de bloc", "Clădire independentă",
      ]);
      act(() => { select.value = "Mall / centru comercial"; select.dispatchEvent(new Event("change", { bubbles: true })); });
      const saved = form.save();
      expect(saved["commercial_location"]).toBe("Mall / centru comercial");
      act(() => root?.unmount());
      root = null;
      const reopened = commercialForm(type, prefix, saved);
      expect(reopened.field()?.value).toBe("Mall / centru comercial");
      const reset = reopened.field();
      if (!(reset instanceof HTMLSelectElement)) throw new Error("Amplasarea lipsește la redeschidere");
      act(() => { reset.value = "__none__"; reset.dispatchEvent(new Event("change", { bubbles: true })); });
      expect(reopened.save()["commercial_location"]).toBeNull();
      act(() => root?.unmount());
      root = null;
    }
  });

  it.each(["apartment", "house", "land", "industrial"])("%s: amplasarea nu este afișată", type => {
    expect(commercialForm(type, "edit").field()).toBeUndefined();
  });
});