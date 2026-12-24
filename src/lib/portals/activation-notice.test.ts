import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACTIVATION_NOTICE_PORTALS,
  PROPERTYBOOK_PORTAL_ID,
  activationNoticeSettingsSchema,
  buildActivationNoticeEmail,
  isActivationNoticePortal,
  notifyActivationNoticeForRequest,
  resolveActivationNoticeSettings,
  type ActivationNoticeDeps,
  type ActivationNoticeSettings,
} from "./activation-notice";
import {
  KEY_REQUEST_PORTALS,
  buildKeyRequestEmail,
  isKeyRequestPortal,
  type ImospotCompanyData,
  type NotifyRequestRow,
} from "./imospot-key-request";
import { selectClickimobAgencies } from "./clickimob/index-feed.server";
import { dynamicPortalDefinition } from "@/lib/dynamic-feed-portals";
import { withFeedDefinitions } from "@/lib/feed-registry-scope.server";

/** Toate datele sunt fictive; nicio trimitere reală: emailul trece doar prin mock. */
const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";
const RECIPIENT = "parteneri@example.org";
const company: ImospotCompanyData = {
  agencyName: "Agenția Test",
  legalName: "Test Imobiliare SRL",
  cui: "RO123456",
  tradeRegistryNumber: "J40/1/2020",
  adminName: "Ana Pop",
  adminEmail: "ana@example.org",
  adminPhone: "0700000001",
  city: "Cluj-Napoca",
};
const defaults = ACTIVATION_NOTICE_PORTALS[PROPERTYBOOK_PORTAL_ID].defaults;

function harness(opts: { to?: string; row?: Partial<NotifyRequestRow>; company?: ImospotCompanyData } = {}) {
  const row: NotifyRequestRow = {
    id: "r1", organizationId: ORG, portal: PROPERTYBOOK_PORTAL_ID, status: "pending",
    notifyRequired: true, notifiedAt: null, ...opts.row,
  };
  const settings: ActivationNoticeSettings = { ...defaults, to: opts.to ?? "" };
  const send = vi.fn(async (_email: { to: string }) => ({ ok: true }));
  const saves: { notifiedAt?: string; error: string | null }[] = [];
  const audits: Record<string, unknown>[] = [];
  const deps: ActivationNoticeDeps = {
    loadRequest: async () => ({ ...row }),
    loadCompany: async () => opts.company ?? company,
    loadSettings: async () => ({ ...settings }),
    send,
    save: async (_id, patch) => {
      saves.push(patch);
      if (patch.notifiedAt) row.notifiedAt = patch.notifiedAt;
    },
    audit: async (_r, v) => void audits.push(v),
    now: () => "2026-12-09T09:00:00.000Z",
  };
  return { deps, send, saves, audits, row, settings };
}

describe("cererea de activare PropertyBook", () => {
  it("este portal cu cerere de activare, nu cu cerere de cheie; destinatarul implicit e gol", () => {
    expect(PROPERTYBOOK_PORTAL_ID).toBe("propertybook-ro");
    expect(isActivationNoticePortal("propertybook-ro")).toBe(true);
    expect(isKeyRequestPortal("propertybook-ro")).toBe(false);
    for (const other of ["imospot", "vdi", "mvaimobiliare", "vrexa"]) expect(isActivationNoticePortal(other)).toBe(false);
    expect(defaults.to).toBe("");
    expect(defaults.from).toBe(KEY_REQUEST_PORTALS.imospot.defaults.from);
    expect(defaults.cc).toBe(KEY_REQUEST_PORTALS.imospot.defaults.cc);
    expect(resolveActivationNoticeSettings("propertybook-ro", null).to).toBe("");
    expect(resolveActivationNoticeSettings("propertybook-ro", { to: "nu-e-email" }).to).toBe("");
    expect(resolveActivationNoticeSettings("propertybook-ro", { to: RECIPIENT }).to).toBe(RECIPIENT);
    expect(activationNoticeSettingsSchema.safeParse({ ...defaults, to: "" }).success).toBe(true);
    expect(activationNoticeSettingsSchema.safeParse({ ...defaults, to: "greșit" }).success).toBe(false);
  });

  it("trimite emailul doar către destinatarul setat, cu aceleași date ale agenției ca la Imospot", async () => {
    const h = harness({ to: RECIPIENT });
    expect(await notifyActivationNoticeForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    expect(h.send).toHaveBeenCalledTimes(1);
    const email = h.send.mock.calls[0]![0] as ReturnType<typeof buildActivationNoticeEmail>;
    expect(email.to).toBe(RECIPIENT);
    expect(email.cc).toBe(defaults.cc);
    expect(email.replyTo).toBe("ana@example.org");
    expect(email.subject).toBe("Solicitare activare PropertyBook — Test Imobiliare SRL (CUI RO123456)");
    expect(h.saves).toEqual([{ notifiedAt: "2026-12-09T09:00:00.000Z", error: null }]);
    expect(h.audits[0]).toMatchObject({ success: true, to: RECIPIENT });

    // Aceleași câmpuri ale agenției ca în cererea Imospot.
    const rows = (text: string) => text.split("\n").filter((l) => l.startsWith("- "));
    expect(rows(email.text)).toEqual(rows(buildKeyRequestEmail("imospot", company, KEY_REQUEST_PORTALS.imospot.defaults).text));
  });

  it("textul cere condițiile comerciale și confirmarea acceptării, fără cheie API", () => {
    const email = buildActivationNoticeEmail("propertybook-ro", company, { ...defaults, to: RECIPIENT });
    for (const body of [email.text, email.html]) {
      expect(body).toContain("PropertyBook.ro");
      expect(body).toContain("condițiile comerciale");
      expect(body).toContain("confirmați acceptarea");
      expect(body).toContain("feedul Habitoo");
      expect(body).toContain(defaults.cc);
      expect(body.toLowerCase()).not.toContain("cheie");
      expect(body).not.toContain("API");
    }
    expect(email.subject.toLowerCase()).not.toContain("cheie");
  });

  it("cu destinatarul gol nu trimite nimic și lasă mesajul pentru SuperAdmin", async () => {
    const h = harness();
    expect(await notifyActivationNoticeForRequest(h.deps, "r1")).toEqual({
      status: "no_recipient", error: "Destinatar PropertyBook nesetat",
    });
    expect(h.send).not.toHaveBeenCalled();
    expect(h.saves).toEqual([{ error: "Destinatar PropertyBook nesetat" }]);
    expect(h.audits).toEqual([]);

    // După setarea destinatarului, aceeași cerere pleacă o singură dată.
    h.deps.loadSettings = async () => ({ ...defaults, to: RECIPIENT });
    expect(await notifyActivationNoticeForRequest(h.deps, "r1")).toEqual({ status: "sent" });
    expect(await notifyActivationNoticeForRequest(h.deps, "r1")).toEqual({ status: "skipped", reason: "already_sent" });
    expect(h.send).toHaveBeenCalledTimes(1);
  });

  it("nu trimite cu date incomplete și nici pentru cereri respinse, aprobate sau ale altor portaluri", async () => {
    const incomplete = harness({ to: RECIPIENT, company: { ...company, cui: null } });
    expect(await notifyActivationNoticeForRequest(incomplete.deps, "r1")).toEqual({ status: "incomplete", missing: ["CUI"] });
    expect(incomplete.send).not.toHaveBeenCalled();
    for (const row of [{ status: "rejected" }, { status: "approved" }, { portal: "imospot" }, { portal: "vdi", status: "approved" }]) {
      const h = harness({ to: RECIPIENT, row });
      expect(await notifyActivationNoticeForRequest(h.deps, "r1")).toEqual({ status: "skipped", reason: "not_applicable" });
      expect(h.send).not.toHaveBeenCalled();
      expect(h.saves).toEqual([]);
    }
  });
});

describe("indexul PropertyBook", () => {
  const org = (id: string) => ({
    id, status: "active", archived_at: null, name: "Agenție fictivă", legal_name: null, cui: null, email: null, phone: null,
    city: null, logo_url: null, updated_at: "2026-12-01T00:00:00Z",
  });
  const APPROVED = "44444444-4444-4444-8444-444444444444";
  const now = new Date("2026-12-09T09:00:00Z");
  const index = (connections: { organization_id: string; activated: boolean; updated_at: string }[], states: never[] = []) =>
    selectClickimobAgencies({ orgs: [org(ORG), org(APPROVED)] as never, connections, selectedOrgs: [ORG, APPROVED], states }, now);

  it("agenția cu cerere neaprobată nu apare; apare numai cea activată de SuperAdmin", () => {
    // Cererea în așteptare nu creează conexiune: ORG nu are rând activat.
    const out = index([{ organization_id: APPROVED, activated: true, updated_at: "2026-12-08T00:00:00Z" }]);
    expect(out.agencies).toHaveLength(1);
    expect(out.agencies[0]!.status).toBe("active");
    expect(out.changes.map((c) => c.organization_id)).toEqual([APPROVED]);
  });

  it("retragerea activării scoate agenția dintre cele active și, după perioada de grație, complet", () => {
    const active = index([{ organization_id: APPROVED, activated: true, updated_at: "2026-12-01T00:00:00Z" }]);
    const withdrawn = selectClickimobAgencies({
      orgs: [org(APPROVED)] as never,
      connections: [{ organization_id: APPROVED, activated: false, updated_at: "2026-12-09T08:00:00Z" }],
      selectedOrgs: [APPROVED],
      states: active.changes as never,
    }, now);
    expect(withdrawn.agencies.filter((a) => a.status === "active")).toEqual([]);
    for (const a of withdrawn.agencies) expect(a.inactive_since).not.toBeNull();
    const later = selectClickimobAgencies({
      orgs: [org(APPROVED)] as never,
      connections: [{ organization_id: APPROVED, activated: false, updated_at: "2026-12-09T08:00:00Z" }],
      selectedOrgs: [APPROVED],
      states: withdrawn.changes as never,
    }, new Date("2026-12-20T09:00:00Z"));
    expect(later.agencies).toEqual([]);
  });
});

// ---- fluxul real al cererii, cu bază de date și email simulate ----
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
function query(table: string) {
  const filters: [string, string, unknown][] = [];
  let inserted: Row[] | null = null;
  const rows = () => (db[table] ?? []).filter((r) => filters.every(([op, col, value]) =>
    op === "eq" ? r[col] === value : op === "in" ? (value as unknown[]).includes(r[col]) : (r[col] ?? null) === value));
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (c: string, v: unknown) => { filters.push(["eq", c, v]); return q; },
    in: (c: string, v: unknown) => { filters.push(["in", c, v]); return q; },
    is: (c: string, v: unknown) => { filters.push(["is", c, v]); return q; },
    insert: (raw: Row | Row[]) => {
      inserted = (Array.isArray(raw) ? raw : [raw]).map((r) => ({ id: `${table}-${(db[table] ?? []).length + 1}`, ...r }));
      (db[table] ??= []).push(...inserted);
      return q;
    },
    update: (patch: Row) => { const apply = () => { for (const r of rows()) Object.assign(r, patch); }; pending.push(apply); return q; },
    maybeSingle: async () => { flush(); return { data: inserted?.[0] ?? rows()[0] ?? null, error: null }; },
    then: (resolve: (value: unknown) => unknown) => { flush(); return Promise.resolve({ data: inserted ?? rows(), error: null }).then(resolve); },
  };
  const pending: (() => void)[] = [];
  const flush = () => { while (pending.length) pending.shift()!(); };
  return q;
}
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => query(table),
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "ana@example.org" } } }) } },
  },
}));
const sendEmail = vi.fn(async (_m: { to: string; cc?: string; subject: string }) => ({ ok: true }));
/** Emailul către căsuța platformei, simulat. */
const sendTemplateEmail = vi.fn(async (..._args: unknown[]) => ({ sent: true }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: (...args: unknown[]) => sendTemplateEmail(...args) }));
const sendWorkspaceGmail = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/mailgun.server", () => ({ sendEmail }));
vi.mock("@/lib/gmail/gmail-workspace.server", () => ({
  workspaceGmailConfigStatus: () => ({ configured: false }),
  sendWorkspaceGmail,
}));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  const build = () => {
    const self: Record<string, unknown> = {};
    self["middleware"] = () => self;
    self["inputValidator"] = () => self;
    self["handler"] = (fn: unknown) => fn;
    return self;
  };
  return { ...actual, createServerFn: () => build() };
});
vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: () => undefined }));
vi.mock("@/lib/org-access", () => ({ requireActiveOrgAuth: {} }));
const applyActivation = vi.fn(async (i: { activated: boolean }) => ({ ok: true, activated: i.activated }));
vi.mock("@/lib/portals.functions", () => ({ applyPortalActivationForOrg: applyActivation }));

const context = {
  userId: USER,
  supabase: {
    rpc: async () => ({ data: true, error: null }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { organization_id: ORG } }) }) }) }),
  },
};
const propertybook = dynamicPortalDefinition({
  slug: "propertybook-ro", display_name: "PropertyBook.ro", key_prefix: "hbpr_", website: "https://example.org",
  logo_path: null, xml_enabled: false, propertybook_xml_enabled: true, active: true, show_public: false, integration_mode: "both",
});
type Handler = (input: { data: Row; context: unknown }) => Promise<unknown>;
const inScope = <T,>(work: () => Promise<T>) => withFeedDefinitions([propertybook], work);

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  sendEmail.mockClear(); sendWorkspaceGmail.mockClear(); applyActivation.mockClear();
  sendTemplateEmail.mockReset().mockResolvedValue({ sent: true });
  db["organizations"] = [{ id: ORG, name: "Agenția Test", legal_name: "Test Imobiliare SRL", cui: "RO123456", trade_registry_number: "J40/1/2020", city: "Cluj-Napoca" }];
  db["profiles"] = [{ id: USER, full_name: "Ana Pop", phone: "0700000001" }];
});

describe("„Solicită activarea” pentru PropertyBook", () => {
  it("trimite un singur email, doar către destinatarul setat, iar agenția rămâne neactivată", async () => {
    db["platform_settings"] = [{ key: "propertybook_activation_request", value: { to: RECIPIENT } }];
    // Setările celorlalte portaluri nu sunt citite și nu primesc nimic.
    db["platform_settings"].push({ key: "imospot_key_request", value: { to: "alt-portal@example.org" } });
    const { requestPortalActivationForSession } = await import("@/lib/portal-activation.functions");
    const run: Handler = ({ data }) => requestPortalActivationForSession(context as never, data as { portalId: string });
    const first = await inScope(() => run({ data: { portalId: "propertybook-ro" }, context }));
    expect(first).toMatchObject({ ok: true, alreadyPending: false, providerNotify: { status: "sent" } });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendWorkspaceGmail).not.toHaveBeenCalled();
    const sent = sendEmail.mock.calls[0]![0];
    expect(sent.to).toBe(RECIPIENT);
    expect(sent.subject).toContain("Solicitare activare PropertyBook");

    const request = db["portal_activation_requests"]![0]!;
    expect(request).toMatchObject({ portal: "propertybook-ro", status: "pending", provider_notify_required: true, provider_notify_error: null });
    expect(request["provider_notified_at"]).toEqual(expect.any(String));
    // Nicio conexiune activată: agenția nu intră în index până la aprobarea SuperAdmin.
    expect(db["portal_connections"] ?? []).toEqual([]);
    expect(applyActivation).not.toHaveBeenCalled();
    expect(db["audit_logs"]!.map((a) => a["action"])).toEqual(["portal.provider_activation_requested", "portal.activation_requested", "portal.activation_request_email"]);
    // Emailul către platformă: o trimitere, cu id-ul cererii drept cheie și răspunsul către solicitant.
    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
    const [template, , options] = sendTemplateEmail.mock.calls[0] as [string, string, { templateData: { subject: string }; idempotencyKey: string; replyTo?: string }];
    expect(template).toBe("platform-request");
    expect(options.templateData.subject).toBe("Cerere de activare: PropertyBook.ro – Agenția Test");
    expect(options.idempotencyKey).toBe(`portal-activation-request-${request["id"] as string}`);
    expect(options.replyTo).toBe("ana@example.org");
    expect(db["audit_logs"]![2]).toMatchObject({ entity_id: request["id"], organization_id: ORG, new_values: { status: "sent" } });

    // A doua apăsare nu creează altă cerere și nu retrimite emailul.
    const again = await inScope(() => run({ data: { portalId: "propertybook-ro" }, context }));
    expect(again).toMatchObject({ ok: true, alreadyPending: true });
    expect(db["portal_activation_requests"]).toHaveLength(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
  });

  it("emailul către platformă eșuat nu aruncă și nu schimbă rezultatul cererii", async () => {
    db["platform_settings"] = [{ key: "propertybook_activation_request", value: { to: RECIPIENT } }];
    sendTemplateEmail.mockRejectedValue(new Error("serviciu indisponibil"));
    const { requestPortalActivationForSession } = await import("@/lib/portal-activation.functions");
    const out = await inScope(() => requestPortalActivationForSession(context as never, { portalId: "propertybook-ro" }));
    expect(out).toMatchObject({ ok: true, alreadyPending: false, providerNotify: { status: "sent" } });
    expect(db["portal_activation_requests"]![0]).toMatchObject({ status: "pending" });
    expect(db["audit_logs"]!.at(-1)).toMatchObject({ action: "portal.activation_request_email", new_values: { status: "failed", sentAt: null } });
  });

  it("cu destinatarul gol nu trimite nimic, iar cererea ajunge la SuperAdmin cu mesajul „Destinatar PropertyBook nesetat”", async () => {
    const { requestPortalActivationForSession } = await import("@/lib/portal-activation.functions");
    const run: Handler = ({ data }) => requestPortalActivationForSession(context as never, data as { portalId: string });
    const out = await inScope(() => run({ data: { portalId: "propertybook-ro" }, context }));
    expect(out).toMatchObject({ ok: true, providerNotify: { status: "no_recipient" } });
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendWorkspaceGmail).not.toHaveBeenCalled();
    expect(db["portal_activation_requests"]![0]).toMatchObject({
      status: "pending", provider_notify_required: true, provider_notify_error: "Destinatar PropertyBook nesetat",
    });
    expect(db["portal_activation_requests"]![0]!["provider_notified_at"] ?? null).toBeNull();
  });

  it("agenția nu își poate porni singură activarea, dar o poate retrage", async () => {
    const m = await import("@/lib/agency-portal-setup.functions");
    await expect(inScope(() => m.setAgencyPortalActivation(context as never, { portalId: "propertybook-ro", activated: true })))
      .rejects.toThrow(m.ACTIVATION_NEEDS_APPROVAL);
    expect(applyActivation).not.toHaveBeenCalled();
    await inScope(() => m.setAgencyPortalActivation(context as never, { portalId: "propertybook-ro", activated: false }));
    expect(applyActivation).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ organizationId: ORG, portalId: "propertybook-ro", activated: false }));
  });
});
