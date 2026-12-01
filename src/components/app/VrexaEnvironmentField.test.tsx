// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgencyPortalSetup } from "@/lib/agency-portal-setup.functions";
import type { VrexaEnv } from "@/lib/portals/vrexa/config";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let savedEnv: VrexaEnv = "test";
const save = vi.fn(async ({ data }: { data: { vrexaEnv?: VrexaEnv } }) => { if (data.vrexaEnv) savedEnv = data.vrexaEnv; return { ok: true }; });
vi.mock("@tanstack/react-start", async (original) => ({ ...await original<typeof import("@tanstack/react-start")>(), useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ isLoading: false, data: { roles: ["agency_admin"], organization: { id: "org" } } }) }));
vi.mock("@/lib/agency-portal-setup.functions", () => ({
  getAgencyPortalSetup: async (): Promise<AgencyPortalSetup> => ({
    id: "vrexa", displayName: "Vrexa.ro", description: "", accessSource: "", website: null, docs: null,
    activation: "approval", oauth: false, fields: [{ key: "credential", target: "credentials", label: "Client secret", secret: true }],
    usesHabitooKey: false, supportsConnectionTest: false, feedOnly: false, feedUrl: null, feedUrlCsv: null, feedKeyHint: null, instructions: null, keys: [],
    connection: { activated: false, status: "connected", hasPortalCredential: true, hasWebhookSecret: false, keyMode: null, externalAccountId: "fixture", endpointUrl: null, lastSyncAt: null, lastSyncError: null, vrexaEnv: savedEnv },
  }),
  saveAgencyPortalConnection: (input: Parameters<typeof save>[0]) => save(input), issueAgencyPortalApiKey: vi.fn(), revokeAgencyPortalApiKey: vi.fn(), setAgencyPortalActive: vi.fn(), testAgencyPortalConnection: vi.fn(),
}));
vi.mock("@/lib/portal-activation.functions", () => ({ getAgencyPortalCatalog: async () => [], requestPortalActivation: vi.fn(), selfActivatePortal: vi.fn() }));
vi.mock("@/lib/portals/storia.functions", () => ({ startStoriaAuthorization: vi.fn() }));
vi.mock("@/lib/portals/olx.functions", () => ({ startOlxAuthorization: vi.fn() }));
vi.mock("@/lib/portals/zup.functions", () => ({ startZupAuthorization: vi.fn(), revokeZupAuthorization: vi.fn(), testZupAuthorization: vi.fn() }));
vi.mock("@/components/app/StoriaAccountControls", () => ({ StoriaAccountControls: () => null }));
vi.mock("@/components/app/ImobiliarePromotionsAdminCard", () => ({ ImobiliarePromotionsAdminCard: () => null }));
vi.mock("@/components/app/PortalPromotionLimitsCard", () => ({ PortalPromotionLimitsCard: () => null, portalHasPromotionLimits: () => false }));
vi.mock("@/components/app/PortalAgentContactsCard", () => ({ PortalAgentContactsCard: () => null }));
vi.mock("@/components/app/PortalSlotsCard", () => ({ PortalSlotsCard: () => null }));
vi.mock("@/components/app/ImopediaPackageBoostInfo", () => ({ ImopediaPackageBoostInfo: () => null }));
vi.mock("@/components/app/LaCheieActivationPanel", () => ({ LaCheieActivationPanel: () => null }));
vi.mock("@/components/app/HomezzAgentsPanel", () => ({ HomezzAgentsPanel: () => null }));
vi.mock("@/components/app/PortalLogo", () => ({ PortalLogoStack: () => null }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/errors", () => ({ toastError: vi.fn() }));

import { AgencyPortalSetupPage } from "./AgencyPortalSetupPage";
let root: ReturnType<typeof createRoot> | null = null;
let client: QueryClient | null = null;
async function flush() { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); }
async function renderPage() {
  const host = document.createElement("div"); document.body.appendChild(host);
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root?.render(<QueryClientProvider client={client as QueryClient}><AgencyPortalSetupPage portalId="vrexa" embedded /></QueryClientProvider>); });
  await flush();
}
beforeEach(() => {
  savedEnv = "test"; save.mockClear();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
afterEach(async () => { await act(async () => { root?.unmount(); }); client?.clear(); root = null; document.body.innerHTML = ""; });

describe("alegerea mediului în configurarea Vrexa", () => {
  it("salvează producția o singură dată și o recitește după reîncărcarea formularului", async () => {
    await renderPage();
    const select = document.querySelector<HTMLButtonElement>("[role=combobox]");
    if (!select) throw new Error("Selector absent");
    await act(async () => { select.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    await flush();
    const option = document.querySelector<HTMLElement>('[role="option"][data-state="unchecked"]');
    if (!option) throw new Error("Opțiune absentă");
    await act(async () => { option.click(); });
    const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes("Salvează datele"));
    if (!button) throw new Error("Buton absent");
    await act(async () => { button.click(); }); await flush();
    expect(save).toHaveBeenCalledExactlyOnceWith({ data: { portalId: "vrexa", vrexaEnv: "production" } });
    expect(client?.getQueryData<AgencyPortalSetup>(["agency-portal-setup", "vrexa"])?.connection.vrexaEnv).toBe("production");
  });
});