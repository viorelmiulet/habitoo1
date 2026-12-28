// @vitest-environment jsdom
// FX1 — în Studio AI, „Șterge” apare doar la rezultatele pe care cel conectat le poate șterge.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AiMediaItem } from "@/lib/ai/media/media.functions";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const fns = vi.hoisted(() => ({ list: vi.fn(), status: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/ai/media/media.functions", () => ({ AI_MEDIA_BUCKET: "ai-media", listAiMedia: fns.list, getAiMediaStatus: fns.status, deleteAiMedia: fns.remove, refreshAiMedia: vi.fn(), startAiMedia: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ data: { userId: "ana", organization: { id: "org-1" } } }) }));

import { AiMediaPanel } from "./AiMediaPanel";

const item = (over: Partial<AiMediaItem>): AiMediaItem => ({
  id: "g-1", kind: "marketing_image", prompt: "apartament luminos", status: "succeeded", model: "m", error: null, createdAt: "2026-12-20T10:00:00Z",
  outputUrl: "https://storage.test/g-1.png", sourceUrl: null, canDelete: true, ...over,
});
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.clearAllMocks();
  fns.status.mockResolvedValue({ configured: true, featureEnabled: true, credits: null });
  fns.remove.mockResolvedValue({ ok: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

it("rezultatul propriu are „Șterge”, al colegului doar „Descarcă”", async () => {
  fns.list.mockResolvedValue({ items: [item({ id: "al-meu", prompt: "al meu" }), item({ id: "al-colegului", prompt: "al colegului", canDelete: false })] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={client}><AiMediaPanel /></QueryClientProvider>); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const cards = [...host.querySelectorAll("li")];
  expect(cards).toHaveLength(2);
  const labels = (card: Element) => [...card.querySelectorAll("button, a")].map((b) => b.textContent?.trim());
  expect(labels(cards[0]!)).toEqual(["Descarcă", "Șterge"]);
  expect(labels(cards[1]!)).toEqual(["Descarcă"]);
  await act(async () => { [...cards[0]!.querySelectorAll("button")].find((b) => b.textContent?.includes("Șterge"))!.click(); });
  expect(fns.remove).toHaveBeenCalledWith({ data: { id: "al-meu" } });
  client.clear();
});
