// CR5: numele localității de la ANAF, valorile vechi salvate greșit și sediul tipărit. Numai nume de localități reale
// și adrese inventate.
import { describe, expect, it } from "vitest";
import { cleanCounty, parseAddressText } from "./company-lookup";
import { agencySeat } from "./contracts/printed";
import { cleanLocality, displayLocality, titleCasePlace } from "./locality-name";

describe("localitatea de la ANAF", () => {
  it.each([
    ["DUDU COM. CHIAJNA", "Dudu, com. Chiajna"],
    ["Sat Dudu Com. Chiajna", "Dudu, com. Chiajna"],
    ["SAT HERGHELIA COM. CEUAŞU DE CÂMPIE", "Herghelia, com. Ceuaşu de Câmpie"],
    ["Băleni-Români Com. Băleni", "Băleni-Români, com. Băleni"],
    ["Sat Poiana lui Stângă Comuna Poiana", "Poiana lui Stângă, com. Poiana"],
    ["SAT VALEA DIN JOS COM. VALEA", "Valea din Jos, com. Valea"],
  ])("sat și comună cu nume diferite: %s → %s", (raw, expected) => {
    expect(cleanLocality(raw)).toBe(expected);
  });

  it.each([
    ["FLOREŞTI COM. FLOREŞTI", "Floreşti"],
    ["Sat Florești Com. Floreşti", "Floreşti"],
    ["Sat Chiajna Com. Chiajna", "Chiajna"],
    ["Com. Chiajna", "Chiajna"],
    ["COMUNA FLOREȘTI", "Florești"],
    ["Sat Dudu", "Dudu"],
  ])("sat și comună cu același nume, sau numai una dintre ele: %s → %s", (raw, expected) => {
    expect(cleanLocality(raw)).toBe(expected);
  });

  it.each([
    ["Orş. Roşiori de Vede", "Roşiori de Vede"],
    ["MUN. DROBETA-TURNU SEVERIN", "Drobeta-Turnu Severin"],
    ["ORAŞ BAIA DE ARAMĂ", "Baia de Aramă"],
    ["COM. BAIA-DE-FIER", "Baia-de-Fier"],
    ["Sat Sub Cetate Com. Zetea", "Sub Cetate, com. Zetea"],
    ["Com. Vadu cu Dor la Pod pe Deal", "Vadu cu Dor la Pod pe Deal"],
    ["COM. DE JOS", "De Jos"],
  ])("cuvintele de legătură au literă mică numai în interiorul numelui: %s → %s", (raw, expected) => {
    expect(cleanLocality(raw)).toBe(expected);
  });

  it.each([
    ["Mun. Cluj-Napoca", "Cluj-Napoca"],
    ["MUNICIPIUL SATU MARE", "Satu Mare"],
    ["Orş. Voluntari", "Voluntari"],
    ["Sector 3 Mun. Bucureşti", "București"],
    ["SECTORUL 1", "București"],
    ["Mun. Bucureşti", "Bucureşti"],
    ["Comarnic", "Comarnic"],
  ])("municipiile, orașele, sectoarele și Bucureștiul rămân ca până acum: %s → %s", (raw, expected) => {
    expect(cleanLocality(raw)).toBe(expected);
  });

  it("gol rămâne gol", () => {
    expect(cleanLocality(null)).toBeNull();
    expect(cleanLocality("  ")).toBeNull();
  });

  it("județele nu se schimbă, în afara cuvintelor de legătură", () => {
    expect(cleanCounty("JUD. CARAŞ-SEVERIN")).toBe("Caraş-Severin");
    expect(cleanCounty("SATU MARE")).toBe("Satu Mare");
    expect(cleanCounty("MUNICIPIUL BUCUREŞTI")).toBe("București");
    expect(titleCasePlace("BISTRIŢA-NĂSĂUD")).toBe("Bistriţa-Năsăud");
  });

  it("adresa scrisă într-un singur text: satul și comuna vin din aceeași bucată", () => {
    expect(parseAddressText("JUD. ILFOV, SAT DUDU COM. CHIAJNA, STR. REZERVELOR, NR.56")).toEqual({ county: "Ilfov", city: "Dudu, com. Chiajna" });
  });
});

describe("valorile vechi, deja salvate", () => {
  it.each([
    ["Dudu Com. Chiajna", "Dudu, com. Chiajna"],
    ["Herghelia Com. Ceuaşu De Câmpie", "Herghelia, com. Ceuașu de Câmpie"],
    ["Floreşti Com. Floreşti", "Florești"],
    ["Băleni-Români Com. Băleni", "Băleni-Români, com. Băleni"],
  ])("„%s” se citește „%s”", (stored, shown) => {
    expect(displayLocality(stored)).toBe(shown);
  });

  it("forma corectă și orice altă valoare rămân cum au fost scrise", () => {
    for (const value of ["Dudu, com. Chiajna", "București", "Cluj-Napoca", "Roșiori De Vede", "Comarnic", "Sat Dudu", "comuna mea"]) {
      expect(displayLocality(value), value).toBe(value);
    }
    expect(displayLocality(null)).toBeNull();
    expect(displayLocality("")).toBe("");
  });
});

describe("sediul tipărit în contracte", () => {
  const seat = (registered_address: string, city: string, county: string) => agencySeat({ registered_address, city, county });

  it("satul și comuna se adaugă o singură dată, cu județul", () => {
    expect(seat("Str. Rezervelor, nr. 56", "Dudu, com. Chiajna", "Ilfov")).toBe("Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov");
  });

  it("valoarea veche „Dudu Com. Chiajna” se tipărește corect, fără a fi rescrisă", () => {
    expect(seat("Str. Rezervelor, nr. 56", "Dudu Com. Chiajna", "Ilfov")).toBe("Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov");
    expect(seat("Str. Morii, nr. 2", "Herghelia Com. Ceuaşu De Câmpie", "Mureș")).toBe("Str. Morii, nr. 2, Herghelia, com. Ceuașu de Câmpie, jud. Mureș");
    expect(seat("Str. Morii, nr. 2", "Floreşti Com. Floreşti", "Cluj")).toBe("Str. Morii, nr. 2, Florești, jud. Cluj");
  });

  it.each([
    ["JUD. ILFOV, SAT DUDU COM. CHIAJNA, STR. REZERVELOR, NR. 56", "JUD. ILFOV, SAT DUDU COM. CHIAJNA, STR. REZERVELOR, NR. 56"],
    ["Sat Dudu, Str. Rezervelor, nr. 56", "Sat Dudu, Str. Rezervelor, nr. 56, com. Chiajna, jud. Ilfov"],
    ["Str. Rezervelor, nr. 56, Com. Chiajna", "Str. Rezervelor, nr. 56, Com. Chiajna, Dudu, jud. Ilfov"],
    ["Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov", "Str. Rezervelor, nr. 56, Dudu, com. Chiajna, jud. Ilfov"],
  ])("nu repetă satul, comuna sau județul scrise deja în adresă: %s", (address, printed) => {
    expect(seat(address, "Dudu, com. Chiajna", "Ilfov")).toBe(printed);
  });

  it("o stradă cu numele comunei nu ține loc de comună", () => {
    expect(seat("Str. Chiajna, nr. 3", "Dudu, com. Chiajna", "Ilfov")).toBe("Str. Chiajna, nr. 3, Dudu, com. Chiajna, jud. Ilfov");
  });

  it("Bucureștiul, municipiile și orașele se tipăresc ca până acum", () => {
    expect(seat("Sector 3, Str. Sediului, nr. 10", "București", "București")).toBe("București, Sector 3, Str. Sediului, nr. 10");
    expect(seat("Str. Plăsmuită, nr. 8", "Cluj-Napoca", "Cluj")).toBe("Str. Plăsmuită, nr. 8, Cluj-Napoca, jud. Cluj");
    expect(seat("Str. Plăsmuită, nr. 8, Voluntari", "Voluntari", "Ilfov")).toBe("Str. Plăsmuită, nr. 8, Voluntari, jud. Ilfov");
  });
});
