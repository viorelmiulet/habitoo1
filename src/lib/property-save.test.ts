/**
 * SV1 — salvarea anunțului la o blocare scurtă: o singură reîncercare, fără scriere dublă; la eșec mesajul fix și
 * formularul neatins; „Publică” nu pornește după o salvare eșuată. Fără bază de date: scrierea este simulată.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  PROPERTY_NOT_SAVED_MESSAGE, UNSAVED_EDITS_QUESTION, editFormSnapshot, hasUnsavedEdits, isShortBlockError,
  publishAfterSavingEdits, writePropertyWithRetry,
} from "./property-save";
import { friendlyError } from "./errors";

const timeout = { code: "57014", message: "canceling statement due to statement timeout" };
const noSleep = { sleep: async () => undefined };

/** O bază de date inventată: reține ce s-a scris și refuză primele `blocked` scrieri, ca la o blocare. */
function fakeDb(blocked: number, failure: unknown = timeout) {
  const written: Record<string, unknown>[] = [];
  let calls = 0;
  const write = async (patch: Record<string, unknown>) => {
    calls += 1;
    if (calls <= blocked) return { error: failure };
    written.push(patch);
    return { error: null };
  };
  return { write, written, calls: () => calls };
}

describe("blocarea scurtă", () => {
  it("recunoaște limita de timp, rândul blocat și blocajul reciproc, dar nu alte erori", () => {
    expect(isShortBlockError(timeout)).toBe(true);
    expect(isShortBlockError({ code: "55P03", message: "canceling statement due to lock timeout" })).toBe(true);
    expect(isShortBlockError({ code: "40P01", message: "deadlock detected" })).toBe(true);
    expect(isShortBlockError(new Error("canceling statement due to statement timeout"))).toBe(true);
    expect(isShortBlockError({ code: "42501", message: "new row violates row-level security policy" })).toBe(false);
    expect(isShortBlockError({ code: "23514", message: "violates check constraint" })).toBe(false);
    expect(isShortBlockError(new Error("Failed to fetch"))).toBe(false);
    expect(isShortBlockError(null)).toBe(false);
  });
});

describe("salvarea cu o singură reîncercare", () => {
  it("fără blocare scrie o dată, fără pauză", async () => {
    const db = fakeDb(0);
    const sleep = vi.fn(async () => undefined);
    await writePropertyWithRetry(() => db.write({ title: "Apartament inventat" }), { sleep });
    expect(db.calls()).toBe(1);
    expect(db.written).toEqual([{ title: "Apartament inventat" }]);
    expect(sleep).not.toHaveBeenCalled();
  });
  it("blocată o dată: reîncearcă singură și scrie o singură dată", async () => {
    const db = fakeDb(1);
    const sleep = vi.fn(async () => undefined);
    const result = await writePropertyWithRetry(() => db.write({ title: "Apartament inventat" }), { sleep });
    expect(result).toEqual({ error: null });
    expect(db.calls()).toBe(2);
    expect(db.written).toEqual([{ title: "Apartament inventat" }]);
    expect(sleep).toHaveBeenCalledTimes(1);
  });
  it("blocată de două ori: nu mai încearcă, nu scrie nimic și spune că anunțul nu a fost salvat", async () => {
    const db = fakeDb(5);
    await expect(writePropertyWithRetry(() => db.write({ title: "Apartament inventat" }), noSleep)).rejects.toThrow(PROPERTY_NOT_SAVED_MESSAGE);
    expect(db.calls()).toBe(2);
    expect(db.written).toEqual([]);
  });
  it("blocarea aruncată ca eroare se tratează la fel", async () => {
    let calls = 0;
    await expect(writePropertyWithRetry(async () => { calls += 1; throw new Error("canceling statement due to statement timeout"); }, noSleep)).rejects.toThrow(PROPERTY_NOT_SAVED_MESSAGE);
    expect(calls).toBe(2);
  });
  it("altă eroare trece neschimbată, fără reîncercare", async () => {
    const denied = { code: "42501", message: "permission denied" };
    const db = fakeDb(5, denied);
    await expect(writePropertyWithRetry(() => db.write({ title: "x" }), noSleep)).rejects.toBe(denied);
    expect(db.calls()).toBe(1);
  });
  it("mesajul ajunge întreg la agent", () => {
    expect(PROPERTY_NOT_SAVED_MESSAGE).toBe("Anunțul nu a fost salvat. Modificările tale sunt încă pe ecran; apasă din nou Salvează.");
    expect(friendlyError(new Error(PROPERTY_NOT_SAVED_MESSAGE))).toBe(PROPERTY_NOT_SAVED_MESSAGE);
  });
});

describe("modificări nesalvate", () => {
  const opened = editFormSnapshot({ title: "Apartament inventat", price: 100000, district: null }, "agent-1");
  it("formularul deschis și neschimbat nu întreabă nimic", () => {
    expect(hasUnsavedEdits(true, opened, editFormSnapshot({ district: null, price: 100000, title: "Apartament inventat" }, "agent-1"))).toBe(false);
    expect(hasUnsavedEdits(true, null, opened)).toBe(false);
  });
  it("un câmp sau agentul schimbat înseamnă modificări nesalvate", () => {
    expect(hasUnsavedEdits(true, opened, editFormSnapshot({ title: "Apartament inventat", price: 95000, district: null }, "agent-1"))).toBe(true);
    expect(hasUnsavedEdits(true, opened, editFormSnapshot({ title: "Apartament inventat", price: 100000, district: null }, "agent-2"))).toBe(true);
  });
  it("după o salvare eșuată formularul rămâne deschis, cu modificările pe ecran", async () => {
    // Starea formularului, ca în pagină: se închide numai la reușită.
    const form = { editing: true, draft: { title: "Titlu nou, inventat", price: 95000, district: null } };
    const db = fakeDb(5);
    const save = async () => {
      await writePropertyWithRetry(() => db.write(form.draft), noSleep);
      form.editing = false;
    };
    await expect(save()).rejects.toThrow(PROPERTY_NOT_SAVED_MESSAGE);
    expect(form).toEqual({ editing: true, draft: { title: "Titlu nou, inventat", price: 95000, district: null } });
    expect(hasUnsavedEdits(form.editing, opened, editFormSnapshot(form.draft, "agent-1"))).toBe(true);
    expect(db.written).toEqual([]);
  });
  it("formularul închis nu are modificări nesalvate", () => {
    expect(hasUnsavedEdits(false, opened, null)).toBe(false);
  });
});

describe("„Publică” după salvare", () => {
  it("salvarea eșuată oprește publicarea", async () => {
    const publish = vi.fn(async () => "publicat");
    const db = fakeDb(5);
    await expect(publishAfterSavingEdits({
      editing: true,
      saveEdits: async () => { await writePropertyWithRetry(() => db.write({ title: "x" }), noSleep); return []; },
      publish,
    })).rejects.toThrow(PROPERTY_NOT_SAVED_MESSAGE);
    expect(publish).not.toHaveBeenCalled();
  });
  it("salvarea reușită (și după o reîncercare) pornește publicarea o singură dată, după scriere", async () => {
    const order: string[] = [];
    const db = fakeDb(1);
    const out = await publishAfterSavingEdits({
      editing: true,
      saveEdits: async () => { await writePropertyWithRetry(() => db.write({ title: "x" }), noSleep); order.push("salvat"); return ["avertisment"]; },
      publish: async () => { order.push("publicat"); return "ok"; },
    });
    expect(order).toEqual(["salvat", "publicat"]);
    expect(out).toEqual({ warnings: ["avertisment"], result: "ok" });
    expect(db.written).toHaveLength(1);
  });
  it("fără formular deschis publică direct, fără salvare", async () => {
    const saveEdits = vi.fn(async () => []);
    const out = await publishAfterSavingEdits({ editing: false, saveEdits, publish: async () => "ok" });
    expect(saveEdits).not.toHaveBeenCalled();
    expect(out.result).toBe("ok");
  });
});

describe("pagina anunțului folosește aceste reguli", () => {
  const route = readFileSync("src/routes/_authenticated/app.properties.$id.tsx", "utf8");
  const saveMutation = route.slice(route.indexOf("const save = useMutation({"), route.indexOf("const buildEditPatch"));
  const publishMutation = route.slice(route.indexOf("const publish = useMutation({"), route.indexOf("const addLead = useMutation({"));
  it("„Salvează” scrie prin reîncercare și închide formularul numai la reușită", () => {
    expect(saveMutation).toContain("writePropertyWithRetry(");
    const [success = "", failure = ""] = saveMutation.split("onError:");
    expect(success).toContain("setEditing(false)");
    expect(failure).not.toContain("setEditing(false)");
    expect(failure).toContain("toastError(e)");
  });
  it("„Publică” trece prin salvarea câmpurilor înainte de publicare", () => {
    expect(publishMutation).toContain("publishAfterSavingEdits({");
    expect(publishMutation.indexOf("writePropertyWithRetry(")).toBeGreaterThan(-1);
    expect(publishMutation.indexOf("writePropertyWithRetry(")).toBeLessThan(publishMutation.indexOf("publish: () => publishPropertyWithPortals({"));
    expect(publishMutation.match(/publishPropertyWithPortals\(\{/g)).toHaveLength(1);
  });
  it("părăsirea paginii cu modificări nesalvate întreabă înainte", () => {
    expect(UNSAVED_EDITS_QUESTION).toBe("Ai modificări nesalvate la acest anunț. Părăsești pagina fără să le salvezi?");
    const guard = route.slice(route.indexOf("const unsavedEdits ="), route.indexOf("// Același calcul pur ca verificarea de publicare"));
    expect(guard).toContain("disabled: !unsavedEdits");
    expect(guard).toContain("enableBeforeUnload: true");
    expect(guard).toContain("window.confirm(UNSAVED_EDITS_QUESTION)");
  });
});
