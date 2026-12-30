// @vitest-environment jsdom
// WB5 — Abonament, Clipurile mele, Cereri abonament, Portaluri cu feed și Portaluri API: cu date, fără date și cu un
// răspuns eșuat. O citire eșuată arată „Reîncearcă” în pagină, niciodată ecranul general de eroare. Numai date inventate.
import { act, Component, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mock = vi.hoisted(() => {
  const answers: Record<string, () => Promise<unknown>> = {};
  return {
    answers,
    invalidate: vi.fn(),
    report: vi.fn(),
    answer: (name: string) => (..._args: unknown[]) => (answers[name] ?? (() => Promise.reject(new Error(`fără răspuns inventat: ${name}`))))(),
  };
});

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    // Împărțirea pe fișiere a routerului încarcă pagina și starea ei de eroare la cerere.
    lazyRouteComponent: (load: () => Promise<Record<string, unknown>>, name = "default") =>
      React.lazy(() => load().then((module) => ({ default: module[name] as React.ComponentType<Record<string, unknown>> }))),
    createFileRoute: () => (options: Record<string, unknown>) => ({ options, useSearch: () => ({ page: 1, request: undefined }) }),
    Link: ({ to, children, search: _s, params: _p, activeOptions: _a, ...rest }: Record<string, unknown>) => React.createElement("a", { href: String(to), ...rest }, children as ReactNode),
    Navigate: ({ to }: { to: string }) => React.createElement("p", { "data-navigate": to }),
    useRouter: () => ({ invalidate: mock.invalidate, state: { location: { pathname: "/" } } }),
  };
});
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/lovable-error-reporting", () => ({ reportLovableError: mock.report }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ data: { id: "u", isAdmin: true, isSuperadmin: false, orgBlocked: false }, isLoading: false }) }));
vi.mock("@/components/app/AppShell", () => ({ AppShell: ({ children }: { children: ReactNode }) => <div data-shell>{children}</div> }));
vi.mock("@/components/app/SuperadminGate", () => ({ SuperadminGate: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/app/page-glyph", () => ({ usePageGlyph: () => null, PageGlyphProvider: ({ children }: { children: ReactNode }) => <>{children}</>, PageTabsProvider: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/app/SectionTabs", () => ({ PageSectionTabs: () => null }));
vi.mock("@/components/superadmin/PartnerWebhookPanel", () => ({ PartnerWebhookPanel: () => null }));
vi.mock("@/components/superadmin/PartnerSandboxPanel", () => ({ PartnerSandboxPanel: () => null }));
vi.mock("@/components/superadmin/PartnerPortalDeleteButton", () => ({ PartnerPortalDeleteButton: () => null }));
vi.mock("@/components/superadmin/PartnerPortalDialog", () => ({ PartnerPortalDialog: () => null }));
vi.mock("@/components/superadmin/AddFeedPortalDialog", () => ({ AddFeedPortalDialog: () => null }));
vi.mock("@/components/superadmin/PortalPublicDescriptionEditor", () => ({ PortalPublicDescriptionEditor: () => null }));
vi.mock("@/lib/subscription-requests.functions", () => ({ getSubscriptionChoices: mock.answer("getSubscriptionChoices"), listSubscriptionRequests: mock.answer("listSubscriptionRequests"), submitSubscriptionRequest: vi.fn(), cancelSubscriptionRequest: vi.fn(), resolveSubscriptionRequest: vi.fn() }));
vi.mock("@/lib/generated-video-clips.functions", () => ({ getGeneratedClips: mock.answer("getGeneratedClips") }));
vi.mock("@/lib/site-feed/index-keys.functions", () => ({ listPortalIndexKeys: mock.answer("listPortalIndexKeys"), createPortalIndexKey: vi.fn(), revokePortalIndexKey: vi.fn() }));
vi.mock("@/lib/dynamic-feed-portals.functions", () => ({ updateDynamicFeedPortal: vi.fn() }));
vi.mock("@/lib/partner-api/admin.functions", () => ({ listPartnerPortals: mock.answer("listPartnerPortals"), listPartnerApiLogs: mock.answer("listPartnerApiLogs"), generatePartnerApiKey: vi.fn(), revokePartnerApiKey: vi.fn() }));

import { Route as Subscription } from "./abonament";
import { Route as Clips } from "./app.clipurile-mele";
import { Route as Requests } from "./superadmin.cereri-abonament";
import { Route as FeedPortals } from "./superadmin.portaluri-feed";
import { Route as ApiPortals } from "./superadmin.portaluri-api";

type Options = { component: () => ReactNode; errorComponent?: (props: { error: unknown }) => ReactNode; loader?: (context: unknown) => Promise<unknown> };
const options = (route: unknown) => (route as { options: Options }).options;
const request = (id: string, status: string) => ({ id, organization_id: "o", plan: "pro", term: "12m", status, note: null, rejection_reason: null, requested_at: "2027-01-10T08:00:00Z", requested_by: "u", resolved_at: null, resolved_by: null, email: null });

/** Ține locul routerului: o eroare din pagină ajunge la `errorComponent` al paginii, iar fără el la ecranul general. */
class Boundary extends Component<{ fallback: (error: unknown) => ReactNode; children: ReactNode }, { error: unknown }> {
  override state = { error: undefined as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  override render() { return this.state.error ? this.props.fallback(this.state.error) : this.props.children; }
}
const GENERAL = <p data-general-error>ecranul general de eroare</p>;
let root: ReturnType<typeof createRoot> | undefined;

async function open(route: unknown) {
  const { component: Page, errorComponent: Failed, loader } = options(route);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const fallback = (error: unknown) => (Failed ? <Failed error={error} /> : GENERAL);
  let failed: unknown;
  if (loader) await loader({ context: { queryClient: client }, deps: { page: 1 } }).catch((error: unknown) => { failed = error ?? new Error("eșec"); });
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(<QueryClientProvider client={client}><Suspense fallback={null}>{failed ? fallback(failed) : <Boundary fallback={fallback}><Page /></Boundary>}</Suspense></QueryClientProvider>);
    await Promise.resolve();
  });
  for (let turn = 0; turn < 50 && !host.textContent; turn++) await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  await act(async () => { await new Promise((done) => setTimeout(done, 40)); });
  return host;
}
const ok = (name: string, value: unknown) => { mock.answers[name] = () => Promise.resolve(value); };
const fail = (name: string) => { mock.answers[name] = () => Promise.reject(new Error('eroare tehnică inventată: relation "tabel_inventat" does not exist')); };

const PAGES = [
  {
    name: "Abonament", route: Subscription, read: "getSubscriptionChoices", title: "Alege abonamentul", failTitle: "Abonamentul nu a putut fi încărcat",
    data: { organizationId: "o", organizationName: "Agenția Inventată", plan: "pro", activeAgents: 4, activeAccounts: 5, status: "active", legacyPricePlan: null, requests: [request("r1", "pending")] }, dataText: "Cerere trimisă",
    empty: { organizationId: "o", organizationName: "Agenția Inventată", plan: "pro", activeAgents: 4, activeAccounts: 5, status: "active", legacyPricePlan: null, requests: [] }, emptyText: "Unlimited",
  },
  {
    name: "Clipurile mele", route: Clips, read: "getGeneratedClips", title: "Clipurile mele", failTitle: "Datele nu au putut fi încărcate",
    data: { total: 2, items: [
      { id: "c1", property_id: "p1", property_reference: "HB-101", property_title: "Apartament inventat", file_name: "clip-inventat-1.mp4", format: "vertical", duration_sec: 24, created_at: "2027-01-10T08:00:00Z", music_kind: "none", music_title: null, music_style: null, music_artist: null, music_license: null },
      // Un format pe care pagina nu îl cunoaște nu mai dărâmă lista.
      { id: "c2", property_id: null, property_reference: null, property_title: "Casă inventată", file_name: "clip-inventat-2.mp4", format: "format_necunoscut", duration_sec: 30, created_at: "2027-01-09T08:00:00Z", music_kind: "library", music_title: "Piesă inventată", music_style: null, music_artist: null, music_license: null },
    ] }, dataText: "clip-inventat-2.mp4",
    empty: { total: 0, items: [] }, emptyText: "Niciun clip înregistrat",
  },
  {
    name: "Cereri abonament", route: Requests, read: "listSubscriptionRequests", title: "Cereri abonament", failTitle: "Datele nu au putut fi încărcate",
    data: [{ ...request("r1", "pending"), organizationName: "Agenția Inventată Nord", legacyPricePlan: null, requestedByName: "Ana Inventată", organizations: { name: "Agenția Inventată Nord", legacy_price_plan: null, plan: "basic", subscription_expires_at: null } }], dataText: "Agenția Inventată Nord",
    empty: [], emptyText: "Nu există cereri în așteptare.",
  },
  {
    name: "Portaluri cu feed", route: FeedPortals, read: "listPortalIndexKeys", title: "Portaluri cu feed", failTitle: "Datele nu au putut fi încărcate",
    data: [{ portal: "portal-inventat", prefix: "pin", displayName: "Portal Inventat", dynamic: true, active: true, showPublic: false, xmlEnabled: false, propertybookXmlEnabled: false, indexUrl: "https://exemplu.invalid/index/{indexKey}", keys: [{ id: "k1", prefix: "pin", last4: "ab12", status: "active", created_at: "2027-01-01T00:00:00Z", last_used_at: null }], legacy: null }], dataText: "Portal Inventat",
    empty: [], emptyText: "Niciun portal cu feed încă.",
  },
  {
    name: "Portaluri API", route: ApiPortals, read: "listPartnerPortals", title: "Portaluri API", failTitle: "Datele nu au putut fi încărcate",
    data: { portals: [{ slug: "partener-inventat", display_name: "Partener Inventat", key_prefix: "par", website: null, logo_path: null, xml_enabled: false, propertybook_xml_enabled: false, active: true, show_public: false, integration_mode: "api", rate_limit_per_minute: 120 }], keys: [{ id: "k1", portal: "partener-inventat", prefix: "par_test", last4: "x1y2", environment: "test", status: "active", created_at: "2027-01-01T00:00:00Z", last_used_at: null }] }, dataText: "Partener Inventat",
    empty: { portals: [], keys: [] }, emptyText: "Niciun portal API încă.",
  },
] as const;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
  for (const name of Object.keys(mock.answers)) delete mock.answers[name];
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe.each(PAGES)("WB5 — $name", (page) => {
  it("cu date: arată pagina, fără nicio stare de eroare", async () => {
    ok(page.read, page.data);
    ok("listPartnerApiLogs", { rows: [], total: 0 });
    const host = await open(page.route);
    expect(host.textContent).toContain(page.title);
    expect(host.textContent).toContain(page.dataText);
    expect(host.querySelector('[data-testid="page-load-error"], [data-general-error]')).toBeNull();
    if (page.name === "Clipurile mele") expect(host.textContent).toContain("Format necunoscut");
  });

  it("fără date: arată starea goală, nu o eroare", async () => {
    ok(page.read, page.empty);
    ok("listPartnerApiLogs", { rows: [], total: 0 });
    const host = await open(page.route);
    expect(host.textContent).toContain(page.emptyText);
    expect(host.querySelector('[data-testid="page-load-error"], [data-general-error]')).toBeNull();
  });

  it("cu un răspuns eșuat: „Reîncearcă” în pagină, nu ecranul general, și nimic tehnic pe ecran", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fail(page.read);
    const host = await open(page.route);
    expect(host.querySelector("[data-general-error]")).toBeNull();
    const state = host.querySelector('[data-testid="page-load-error"]');
    expect(state).not.toBeNull();
    expect(state?.querySelector('[role="alert"]')?.textContent).toContain(page.failTitle);
    const retry = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Reîncearcă"));
    expect(retry).toBeDefined();
    expect(host.textContent).not.toContain("tabel_inventat");
    expect(host.textContent).not.toContain("eroare tehnică");
    for (const text of ["Pagina nu s-a încărcat", "Something went wrong", "Try again"]) expect(host.textContent).not.toContain(text);
    if (page.name === "Abonament") {
      // Cadrul paginii rămâne, iar „Reîncearcă” citește din nou și aduce pagina.
      expect(host.querySelector("[data-shell]")).not.toBeNull();
      ok(page.read, page.data);
      await act(async () => { retry?.click(); await new Promise((done) => setTimeout(done, 20)); });
      expect(host.querySelector('[data-testid="page-load-error"]')).toBeNull();
      expect(host.textContent).toContain(page.dataText);
    } else {
      expect(host.querySelector("h1")?.textContent).toBe(page.title);
      expect(log).toHaveBeenCalled();
      expect(mock.report).toHaveBeenCalledWith(expect.any(Error), { boundary: "page_load_error" });
      act(() => retry?.click());
      expect(mock.invalidate).toHaveBeenCalledTimes(1);
    }
  });
});
