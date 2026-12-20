import { describe, expect, it } from "vitest";

import { AUTOFILL_FIELDS } from "@/lib/ai/listing-autofill/schema";
import { autofillContextFromRow, autofillPatch, autofillValueText, toMobileAutofill } from "./mobile-autofill";

const utility = AUTOFILL_FIELDS["utilities"]?.options?.[0] ?? "";
const row = { id: "00000000-0000-4000-8000-000000000001", title: "Apartament", description: null, property_type: "apartment", for_sale: true, sale_price: 90000, rooms: 3, bedrooms: null, utilities: [], balcony: false, floor: null, city: "Cluj-Napoca", lat: 46.77, lng: null };

describe("Anunț din poze și voce pe telefon", () => {
  it("trimite modelului valorile deja salvate și localizarea, fără câmpuri goale", () => {
    const context = autofillContextFromRow(row);
    expect(context.title).toBe("Apartament");
    expect(context.description).toBe("");
    expect(context.known).toMatchObject({ rooms: 3, property_type: "apartment", transaction: "sale", price: 90000 });
    expect(context.known).not.toHaveProperty("bedrooms");
    expect(context.location).toEqual({ propertyId: row.id, city: "Cluj-Napoca", lat: 46.77 });
  });

  it("salvează doar valori din nomenclator, pentru câmpuri goale", () => {
    const { patch, refused } = autofillPatch(row, { utilities: [utility], bedrooms: 2, balcony: true, rooms: 4, orientation: "Nicăieri", floor: 2.5 }, []);
    expect(patch).toEqual({ utilities: [utility], bedrooms: 2, balcony: true });
    expect(refused).toEqual(["Camere", "Orientare", "Număr etaj"]);
  });

  it("un câmp deja completat se schimbă doar când agentul a confirmat înlocuirea", () => {
    expect(autofillPatch(row, { rooms: 4 }, ["rooms"]).patch).toEqual({ rooms: 4 });
  });

  it("tipul, tranzacția, prețul și localizarea nu se scriu de aici", () => {
    const { patch, refused } = autofillPatch(row, { price: 85000, transaction: "rent", city: "Florești", property_type: "house" }, ["price", "transaction", "city", "property_type"]);
    expect(patch).toEqual({});
    expect(refused).toHaveLength(4);
  });

  it("nivelurile casei nu se salvează la un apartament", () => {
    expect(autofillPatch(row, { has_attic: true }, []).patch).toEqual({});
    expect(autofillPatch({ ...row, property_type: "house" }, { has_attic: true }, ["has_attic"]).patch).toEqual({ has_attic: true });
  });

  it("arată propunerile în cuvinte și marchează ce e de verificat", () => {
    const view = toMobileAutofill(
      { values: { balcony: true, utilities: [utility], price: 85000 }, confidence: { balcony: "medium", utilities: "high", price: "high" }, sources: { balcony: "photos", utilities: "spoken", price: "spoken" }, title: null, description: "Text", photoOrder: null, ignored: [], corrections: [{ key: "rooms", current: 3, proposed: 4, source: "spoken", reason: "Agentul a spus 4 camere." }] },
      row,
      5,
    );
    expect(view.fields).toEqual([
      { key: "balcony", label: "Balcon", value: true, valueText: "Da", source: "din poze", review: true, formOnly: false },
      { key: "utilities", label: "Utilități", value: [utility], valueText: utility, source: "din text", review: false, formOnly: false },
      { key: "price", label: "Preț", value: 85000, valueText: "85000", source: "din text", review: false, formOnly: true },
    ]);
    expect(view.corrections).toEqual([{ key: "rooms", label: "Camere", currentText: "3", value: 4, valueText: "4", reason: "Agentul a spus 4 camere.", formOnly: false }]);
    expect(view.description).toBe("Text");
    expect(view.photosUsed).toBe(5);
    expect(autofillValueText("transaction", "rent")).toBe("Închiriere");
  });
});
