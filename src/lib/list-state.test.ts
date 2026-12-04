import { describe, expect, it } from "vitest";
import { compactListSearch, listStateKey, readListState, validateListSearch } from "./list-state";
import { mapListTab, withoutRetiredMapSearch } from "./private-listings";

describe("persistent applied list state", () => {
  const memory = new Map<string, string>();
  const storage = { getItem: (key: string) => memory.get(key) ?? null };
  it("retains MAP county, prices, rooms, page 2 and scroll after a fresh read", () => {
    const search = { judet: "București", pretMin: 10000, pretMax: 150000, camere: "2,3", pagina: 2, perPagina: 50 };
    memory.set(listStateKey("agent-a", "map-habitoo"), JSON.stringify({ search, scroll: 2000 }));
    expect(readListState(storage, "agent-a", "map-habitoo")).toEqual({ search, scroll: 2000 });
  });
  it("never shares filters between different agents on the same computer", () => {
    expect(readListState(storage, "agent-b", "map-habitoo")).toBeNull();
  });
  it("scope=facebook din URL cade pe MAP Habitoo, cu filtrele păstrate", () => {
    expect(mapListTab("facebook")).toBe("habitoo");
    expect(mapListTab("cereri")).toBe("habitoo");
    expect(mapListTab(undefined)).toBe("habitoo");
    expect(mapListTab("argus")).toBe("argus");
    expect(withoutRetiredMapSearch({ lista: "facebook", sursa: "facebook", judet: "Cluj", pagina: 2 })).toEqual({ judet: "Cluj", pagina: 2 });
    expect(withoutRetiredMapSearch({ lista: "cereri", tranzactie: "rent" })).toEqual({ tranzactie: "rent" });
    expect(withoutRetiredMapSearch({ lista: "habitoo", sursa: "olx" })).toEqual({ sursa: "olx" });
    expect(withoutRetiredMapSearch({ lista: "argus", sursa: "olx" })).toEqual({ lista: "argus", sursa: "olx" });
  });
  it("clearing a list leaves a new visit without saved filters", () => {
    memory.set(listStateKey("agent-a", "properties"), JSON.stringify({ search: { page: 2, rooms: "3" }, scroll: 900 }));
    memory.delete(listStateKey("agent-a", "properties"));
    expect(readListState(storage, "agent-a", "properties")).toBeNull();
  });
  it("does not persist create-dialog or property/contract prefill actions", () => {
    expect(compactListSearch({ q: "Militari", new: true, nou: true, contract: "id", proprietate: "id", page: undefined })).toEqual({ q: "Militari" });
  });
  it("retains typed filters and pagination while rejecting foreign fields", () => {
    expect(validateListSearch({ q: "", page: 0, mine: false }, { q: "client", page: 2, mine: true, secret: "x" })).toEqual({ q: "client", page: 2, mine: true });
  });
  it("handles invalid browser storage without crashing the list", () => {
    expect(readListState({ getItem: () => "{broken" }, "agent-a", "properties")).toBeNull();
    expect(readListState({ getItem: () => '{"search":null}' }, "agent-a", "properties")).toBeNull();
  });
  it("compares browser-back URLs independently of query parameter order", () => {
    expect(JSON.stringify(compactListSearch({ q: "HB", perPagina: 15, page: 2 }))).toBe(JSON.stringify(compactListSearch({ page: 2, q: "HB", perPagina: 15 })));
  });
});