import { describe, expect, it } from "vitest";
import { defaultPortalDescriptionLength, hasOwnPortalText, normalizePortalText, portalTextDiffers, portalTextLimits, portalsWithoutOwnText, shouldShowPortalTextSuggestion } from "./property-portal-texts";

describe("texte proprii pe portal", () => {
  it("folosește limitele reale și lungimi implicite care încap", () => {
    expect(portalTextLimits("homezz")).toEqual({ titleMax: 60, descriptionMax: 5000 });
    expect(portalTextLimits("imo24")).toEqual({ titleMax: 60, descriptionMax: 2000 });
    expect(portalTextLimits("storia").titleMax).toBe(70);
    expect(defaultPortalDescriptionLength("homezz")).toBe("medium");
  });
  it("titlul și descrierea moștenesc independent textul general prin câmpuri goale", () => {
    expect(hasOwnPortalText({ title: "", description: "Doar descriere" })).toBe(true);
    expect(hasOwnPortalText({ title: "  ", description: "" })).toBe(false);
  });
  it("toate portalurile țintează strict portalurile fără niciun text propriu", () => {
    const portals = [{ portalId: "homezz" }, { portalId: "storia" }, { portalId: "vrexa" }];
    expect(portalsWithoutOwnText(portals, { homezz: { title: "", description: "" }, storia: { title: "Propriu", description: "" }, vrexa: { title: "", description: "Proprie" } }).map(p => p.portalId)).toEqual(["homezz"]);
  });
  it("respinge duplicatele normalizate, nu formulările diferite", () => {
    const avoid = [{ title: "Titlu general", description: "Descriere generală" }];
    expect(normalizePortalText("  Titlu   general ")).toBe("titlu general");
    expect(portalTextDiffers("titlu  general", "Alt text", avoid)).toBe(false);
    expect(portalTextDiffers("Alt titlu", "Alt text", avoid)).toBe(true);
  });
  it("bannerul cere marcaj după creare/clonare și minimum două portaluri, iar Nu acum îl ascunde", () => {
    expect(shouldShowPortalTextSuggestion(true, false, 2)).toBe(true);
    expect(shouldShowPortalTextSuggestion(true, false, 1)).toBe(false);
    expect(shouldShowPortalTextSuggestion(false, false, 3)).toBe(false);
    expect(shouldShowPortalTextSuggestion(true, true, 3)).toBe(false);
  });
});
