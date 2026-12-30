import { describe, expect, it, vi } from "vitest";
import {
  HABITOO_LOGO_URL,
  IMOSPOT_DEFAULT_SETTINGS,
  KEY_REQUEST_PORTALS,
  notifyKeyRequestForRequest,
  buildImospotEmail,
  missingImospotFields,
  notifyImospotForRequest,
  type ImospotCompanyData,
  type NotifyDeps,
  type NotifyRequestRow,
} from "./imospot-key-request";
import { derivePortalConnectionStatus, getPortalDefinition, portalActivationMode } from "./registry";

const complete: ImospotCompanyData = {
  agencyName: "Agenția Test",
  legalName: "Test Imobiliare SRL",
  cui: "RO123456",
  tradeRegistryNumber: "J40/1/2020",
  adminName: "Ana Pop",
  adminEmail: "ana@test.ro",
  adminPhone: "0722123456",
  city: "Cluj-Napoca",
};

function harness(opts: { company?: ImospotCompanyData; row?: Partial<NotifyRequestRow>; sendOk?: boolean; to?: string } = {}) {
  const row: NotifyRequestRow = {
    id: "r1", organizationId: "o1", portal: "imospot", status: "approved",
    notifyRequired: true, notifiedAt: null, ...opts.row,
  };
  let company = opts.company ?? complete;
  const send = vi.fn(async () => (opts.sendOk === false ? { ok: false, error: "503" } : { ok: true }));
  const saves: { notifiedAt?: string; error: string | null }[] = [];
  const audits: Record<string, unknown>[] = [];
  const deps: NotifyDeps = {
    loadRequest: async () => ({ ...row }),
    loadCompany: async () => company,
    loadSettings: async () => ({ ...IMOSPOT_DEFAULT_SETTINGS, ...(opts.to ? { to: opts.to } : {}) }),
    send,
    save: async (_id, patch) => {
      saves.push(patch);
      if (patch.notifiedAt) row.notifiedAt = patch.notifiedAt;
    },
    audit: async (_r, v) => void audits.push(v),
    now: () => "2026-10-04T09:00:00.000Z",
  };
  return { deps, send, saves, audits, row, setCompany: (c: ImospotCompanyData) => (company = c) };
}

describe("cererea de cheie Imospot", () => {
  it("trimite la aprobare cu date complete, cu Cc și Reply-To corecte", async () => {
    const h = harness();
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    const email = (h.send.mock.calls as unknown[][])[0]![0] as unknown as ReturnType<typeof buildImospotEmail>;
    expect(email.to).toBe("info@imospot.ro");
    expect(email.from).toContain("contact@habitoo.ro");
    expect(email.cc).toBe("contact@habitoo.ro");
    expect(email.replyTo).toBe("ana@test.ro");
    expect(email.subject).toBe("Solicitare cheie API Imospot — Test Imobiliare SRL (CUI RO123456)");
    expect(email.text).toContain("J40/1/2020");
    expect(h.audits[0]).toMatchObject({ success: true });
  });

  it("emailul are logo-ul Habitoo și doar datele firmei", async () => {
    const h = harness();
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    const email = (h.send.mock.calls as unknown[][])[0]![0] as unknown as ReturnType<typeof buildImospotEmail>;
    expect(email.html).toContain(`<img src="${HABITOO_LOGO_URL}" alt="Habitoo CRM" width="140"`);
    expect(email.html.indexOf("Habitoo CRM")).toBeLessThan(email.html.indexOf("Bună ziua"));
    expect(email.text).not.toContain(HABITOO_LOGO_URL);
    for (const removed of ["Anunțuri active", "Pagina din Habitoo", "app/settings"]) {
      expect(email.text).not.toContain(removed);
      expect(email.html).not.toContain(removed);
    }
    for (const kept of [
      "Denumirea agenției", "Agenția Test", "Denumirea legală", "Test Imobiliare SRL",
      "CUI", "RO123456", "J40/1/2020", "Ana Pop", "ana@test.ro", "0722123456", "Cluj-Napoca",
    ]) {
      expect(email.text).toContain(kept);
      expect(email.html).toContain(kept);
    }
  });

  it("nu retrimite la o aprobare repetată", async () => {
    const h = harness();
    await notifyImospotForRequest(h.deps, "r1");
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "skipped", reason: "already_sent" });
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("nu trimite cu date incomplete și listează câmpurile lipsă", async () => {
    const h = harness({ company: { ...complete, cui: null, tradeRegistryNumber: "", adminPhone: null } });
    const out = await notifyImospotForRequest(h.deps, "r1");
    expect(out).toEqual({ status: "incomplete", missing: ["CUI", "Nr. Registrul Comerțului", "Telefon administrator"] });
    expect(h.send).not.toHaveBeenCalled();
    expect(h.saves[0]!.error).toBe("Date firmă incomplete: CUI, Nr. Registrul Comerțului, Telefon administrator");
  });

  it("trimite automat după completarea datelor", async () => {
    const h = harness({ company: { ...complete, legalName: null } });
    await notifyImospotForRequest(h.deps, "r1");
    h.setCompany(complete);
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("reține eroarea la eșec, iar retrimiterea funcționează", async () => {
    const h = harness({ sendOk: false });
    const out = await notifyImospotForRequest(h.deps, "r1");
    expect(out.status).toBe("failed");
    expect(h.saves.at(-1)!.error).toContain("Trimiterea a eșuat");
    expect(h.row.notifiedAt).toBeNull();
    const ok = harness();
    ok.row.notifiedAt = "2026-10-01T00:00:00.000Z";
    expect(await notifyImospotForRequest(ok.deps, "r1", { force: true })).toEqual({ status: "sent" });
  });

  it("folosește destinatarul configurat de Superadmin", async () => {
    const h = harness({ to: "parteneri@imospot.ro" });
    await notifyImospotForRequest(h.deps, "r1");
    expect(((h.send.mock.calls as unknown[][])[0]![0] as unknown as { to: string }).to).toBe("parteneri@imospot.ro");
  });

  it("trimite și pentru cererile aprobate cu flag false", async () => {
    const h = harness({ row: { notifyRequired: false } });
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("reîncearcă după o trimitere eșuată și trimite o singură dată", async () => {
    let ok = false;
    const h = harness();
    h.deps.send = vi.fn(async () => (ok ? { ok: true } : { ok: false, error: "503" }));
    expect((await notifyImospotForRequest(h.deps, "r1")).status).toBe("failed");
    ok = true;
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "skipped", reason: "already_sent" });
    expect(h.deps.send).toHaveBeenCalledTimes(2);
  });

  it("cererea deja trimisă nu se retrimite", async () => {
    const h = harness({ row: { notifiedAt: "2026-10-01T00:00:00.000Z" } });
    expect(await notifyImospotForRequest(h.deps, "r1")).toEqual({ status: "skipped", reason: "already_sent" });
    expect(h.send).not.toHaveBeenCalled();
  });

  it("nu trimite pentru alte portaluri sau cereri neaprobate", async () => {
    for (const row of [{ portal: "storia" }, { status: "pending" }]) {
      const h = harness({ row });
      expect((await notifyImospotForRequest(h.deps, "r1")).status).toBe("skipped");
      expect(h.send).not.toHaveBeenCalled();
    }
  });

  it("câmpurile obligatorii", () => {
    expect(missingImospotFields(complete)).toEqual([]);
  });
});

describe("cererea de cheie VDI.ro (același flux)", () => {
  function vdiHarness(sendOk = true) {
    const h = harness({ row: { portal: "vdi" }, sendOk });
    h.deps.loadSettings = async (p) => KEY_REQUEST_PORTALS[p].defaults;
    return h;
  }
  it("trimite către suport@vdi.ro cu subiect VDI.ro, fără paragraful Imospot", async () => {
    const h = vdiHarness();
    expect(await notifyKeyRequestForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    const email = (h.send.mock.calls as unknown[][])[0]![0] as ReturnType<typeof buildImospotEmail>;
    expect(email.to).toBe("suport@vdi.ro");
    expect(email.cc).toBe("contact@habitoo.ro");
    expect(email.from).toContain("contact@habitoo.ro");
    expect(email.subject).toBe("Solicitare cheie API VDI.ro — Test Imobiliare SRL (CUI RO123456)");
    expect(email.text).toContain("emiteți cheia API VDI.ro");
    expect(email.text).toContain("contact@habitoo.ro");
    expect(email.text).not.toContain("Imospot");
  });
  it("nu retrimite, blochează date incomplete, retrimite cu force", async () => {
    const h = vdiHarness();
    await notifyKeyRequestForRequest(h.deps, "r1");
    expect(await notifyKeyRequestForRequest(h.deps, "r1")).toEqual({ status: "skipped", reason: "already_sent" });
    expect(await notifyKeyRequestForRequest(h.deps, "r1", { force: true })).toEqual({ status: "sent" });
    const i = harness({ row: { portal: "vdi" }, company: { ...complete, cui: null } });
    expect((await notifyKeyRequestForRequest(i.deps, "r1")).status).toBe("incomplete");
  });
  it("VDI.ro se activează prin aprobare și fără cheie nu e conectat", () => {
    expect(portalActivationMode("vdi")).toBe("approval");
    expect(portalActivationMode("imospot")).toBe("approval");
    const def = getPortalDefinition("vdi")!;
    const base = { definition: def, activated: true, externalAccountId: null, lastError: null };
    expect(derivePortalConnectionStatus({ ...base, hasPortalCredential: false })).toBe("disconnected");
    expect(derivePortalConnectionStatus({ ...base, hasPortalCredential: true, lastError: "Cheie invalida" })).toBe("error");
  });
});

describe("cererea de activare Vrexa.ro (același flux)", () => {
  function vrexaHarness() {
    const h = harness({ row: { portal: "vrexa" } });
    h.deps.loadSettings = async (p) => KEY_REQUEST_PORTALS[p].defaults;
    return h;
  }
  it("emailul are destinatarul, subiectul și datele firmei corecte", async () => {
    const h = vrexaHarness();
    expect(await notifyKeyRequestForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    const email = (h.send.mock.calls as unknown[][])[0]![0] as ReturnType<typeof buildImospotEmail>;
    expect(email.to).toBe("roland.andrei@gmail.com");
    expect(email.from).toBe("Habitoo CRM <contact@habitoo.ro>");
    expect(email.cc).toBe("contact@habitoo.ro");
    expect(email.replyTo).toBe("ana@test.ro");
    expect(email.subject).toBe("Solicitare cheie API Vrexa.ro — Test Imobiliare SRL (CUI RO123456)");
    expect(email.text).toBe([
      "Bună ziua,",
      "",
      "Vă rugăm să creați contul Vrexa.ro și să emiteți cheia API Vrexa pentru agenția de mai jos, partener Habitoo CRM:",
      "",
      "- Denumirea agenției: Agenția Test",
      "- Denumirea legală: Test Imobiliare SRL",
      "- CUI: RO123456",
      "- Nr. înregistrare (Registrul Comerțului): J40/1/2020",
      "- Persoana care administrează contul: Ana Pop",
      "- Email administrator: ana@test.ro",
      "- Telefon: 0722123456",
      "- Oraș: Cluj-Napoca",
      "",
      ...KEY_REQUEST_PORTALS.vdi.outro.join("\n\n").split("\n"),
      "",
    ].join("\n"));
    expect(KEY_REQUEST_PORTALS.vrexa.outro).toEqual(KEY_REQUEST_PORTALS.vdi.outro);
    expect(email.text).not.toContain("Imospot");
    expect(email.text).not.toContain("VDI");
    expect(KEY_REQUEST_PORTALS.vrexa).toMatchObject({ label: "Vrexa.ro", settingsKey: "vrexa_key_request" });
  });
  it("trimiterea se face o singură dată la aprobare; retrimiterea este deliberată", async () => {
    const h = vrexaHarness();
    expect(await notifyKeyRequestForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    expect(await notifyKeyRequestForRequest(h.deps, "r1")).toEqual({ status: "skipped", reason: "already_sent" });
    expect(h.send).toHaveBeenCalledTimes(1);
    expect(await notifyKeyRequestForRequest(h.deps, "r1", { force: true })).toEqual({ status: "sent" });
    expect(h.send).toHaveBeenCalledTimes(2);
    // Cererea neaprobată nu trimite nimic.
    const pending = harness({ row: { portal: "vrexa", status: "pending" } });
    expect(await notifyKeyRequestForRequest(pending.deps, "r1")).toEqual({ status: "skipped", reason: "not_applicable" });
    expect(pending.send).not.toHaveBeenCalled();
    expect(portalActivationMode("vrexa")).toBe("approval");
  });
});
