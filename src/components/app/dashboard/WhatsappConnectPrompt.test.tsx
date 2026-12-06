// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { state, getWhatsappPrompt, dismissWhatsappPrompt } = vi.hoisted(() => {
  const state = { show: true };
  return {
    state,
    getWhatsappPrompt: vi.fn(async () => ({ show: state.show })),
    dismissWhatsappPrompt: vi.fn(async () => {
      state.show = false;
      return { ok: true as const };
    }),
  };
});

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ to, search, hash, children, ...rest }: Record<string, unknown>) =>
      React.createElement(
        "a",
        { href: `${String(to)}?tab=${(search as { tab: string }).tab}#${String(hash)}`, ...rest },
        children as React.ReactNode,
      ),
  };
});
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/whatsapp/whatsapp.functions", () => ({ getWhatsappPrompt, dismissWhatsappPrompt }));

import { WHATSAPP_PROMPT_QUERY_KEY, WhatsappConnectPrompt } from "./WhatsappConnectPrompt";

let root: ReturnType<typeof createRoot> | null = null;
let client: QueryClient;

/** Lasă interogarea și reafișarea să se termine. */
async function settle() {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

async function render() {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  await act(async () => {
    root?.render(
      <QueryClientProvider client={client}>
        <WhatsappConnectPrompt />
      </QueryClientProvider>,
    );
  });
  await settle();
  return host;
}
const prompt = (c: HTMLElement) => c.querySelector("[data-whatsapp-prompt]");

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  state.show = true;
  vi.clearAllMocks();
});

describe("sugestia WhatsApp de pe Acasă", () => {
  it("agentul neconectat vede textul și butonul „Conectează” spre cardul din Integrări", async () => {
    const c = await render();
    expect(prompt(c)?.textContent).toContain("Conectează WhatsApp Business și primește mesajele clienților direct în Habitoo");
    const link = [...c.querySelectorAll("a")].find((a) => a.textContent === "Conectează");
    expect(link?.getAttribute("href")).toBe("/app/settings?tab=integrations#whatsapp-business");
  });

  it("nu apare pentru agentul conectat sau când integrarea nu e configurată", async () => {
    state.show = false;
    const c = await render();
    expect(prompt(c)).toBeNull();
  });

  it("„Nu acum” salvează alegerea și ascunde sugestia", async () => {
    const c = await render();
    const later = [...c.querySelectorAll("button")].find((b) => b.textContent === "Nu acum")!;
    await act(async () => { later.click(); });
    await settle();
    expect(dismissWhatsappPrompt).toHaveBeenCalledTimes(1);
    expect(prompt(c)).toBeNull();
  });

  it("după conectare sugestia dispare", async () => {
    const c = await render();
    expect(prompt(c)).not.toBeNull();
    // Cardul din Integrări reîmprospătează cheia „whatsapp-overview” la conectare.
    state.show = false;
    await act(async () => { await client.invalidateQueries({ queryKey: ["whatsapp-overview"] }); });
    await settle();
    expect(WHATSAPP_PROMPT_QUERY_KEY[0]).toBe("whatsapp-overview");
    expect(prompt(c)).toBeNull();
  });
});
