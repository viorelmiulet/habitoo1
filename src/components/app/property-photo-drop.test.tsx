// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ insert: vi.fn(async (_row: unknown) => ({ error: null })), upload: vi.fn(async () => undefined), errors: vi.fn() }));
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: () => true }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/ai/listing-autofill/autofill.functions", () => ({ autofillListing: vi.fn() }));
vi.mock("@/lib/property-images/bulk-delete.functions", () => ({ deletePropertyImages: vi.fn() }));
vi.mock("@/components/app/ai/PhotoReviewPanel", () => ({ PhotoReviewPanel: () => null }));
vi.mock("@/lib/property-photo-upload", () => ({ reorderPropertyPhotos: vi.fn() }));
vi.mock("@/lib/portals/properstar-cache", () => ({ notifyProperstarFeedChanged: vi.fn() }));
vi.mock("@/components/ui/sonner", () => ({ toast: { error: mocks.errors, success: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/errors", () => ({ toastError: mocks.errors }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert: mocks.insert }) } }));
vi.mock("@/lib/storage", () => ({
  MEDIA_BUCKET: "media", compressImage: vi.fn(async (file: File) => ({ blob: file, width: 100, height: 100 })),
  mediaPath: (_org: string, _property: string, name: string) => name,
  signedUrls: async () => ({ cover: "https://example.test/cover.jpg" }), uploadToBucket: mocks.upload,
  removeFromBucket: vi.fn(), rotateImageBlob: vi.fn(),
}));

import { ListingAutofillCard } from "./ai/ListingAutofillCard";
import { PropertyMediaManager } from "./PropertyMediaManager";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => {
  vi.clearAllMocks();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:photo") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});
afterEach(async () => { for (const fn of cleanups.splice(0)) await fn(); });

async function render(content: React.ReactNode) {
  const el = document.createElement("div"); document.body.appendChild(el);
  const root = createRoot(el);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(["property-images", "property"], [{ id: "cover", storage_path: "cover", position: 0, is_primary: true }]);
  vi.spyOn(client, "invalidateQueries").mockResolvedValue();
  await act(async () => root.render(<QueryClientProvider client={client}>{content}</QueryClientProvider>));
  cleanups.push(async () => { await act(async () => root.unmount()); client.clear(); el.remove(); });
  return el;
}

async function drop(target: Element, files: File[], types = ["Files"]) {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { types, files } });
  await act(async () => { target.dispatchEvent(event); await new Promise((resolve) => setTimeout(resolve, 20)); });
}
function required(el: ParentNode, selector: string) {
  const target = el.querySelector(selector); if (!target) throw new Error(`Missing ${selector}`); return target;
}
const photo = (name: string) => new File([name], name, { type: "image/jpeg" });

describe("property photo drop paths", () => {
  it("new listing drop and picker append in the same order without replacing the cover", async () => {
    const cover = photo("cover.jpg"); const added = [photo("b.jpg"), photo("a.jpg")];
    const onPhotosChange = vi.fn();
    const el = await render(<ListingAutofillCard mode="new" photos={[cover]} onPhotosChange={onPhotosChange} onProposal={(p) => p} marked={[]} onRemoveField={() => undefined} onAcceptAll={() => undefined} missing={[]} />);
    await drop(required(el, "[data-testid='listing-photo-drop'] button"), added);
    expect(onPhotosChange).toHaveBeenCalledExactlyOnceWith([cover, ...added]);
    onPhotosChange.mockClear();
    const input = required(el, "input[type=file]");
    Object.defineProperty(input, "files", { configurable: true, value: added });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(onPhotosChange).toHaveBeenCalledExactlyOnceWith([cover, ...added]);
  });
  it("new listing rejects non-images and over 15 MB before adding accepted files", async () => {
    const onPhotosChange = vi.fn();
    const el = await render(<ListingAutofillCard mode="new" photos={[]} onPhotosChange={onPhotosChange} onProposal={(p) => p} marked={[]} onRemoveField={() => undefined} onAcceptAll={() => undefined} missing={[]} />);
    const valid = photo("valid.jpg");
    const large = photo("large.jpg"); Object.defineProperty(large, "size", { value: 15 * 1024 * 1024 + 1 });
    await drop(required(el, "[data-testid='listing-photo-drop']"), [new File(["x"], "x.txt", { type: "text/plain" }), large, valid]);
    expect(onPhotosChange).toHaveBeenCalledExactlyOnceWith([valid]);
    expect(mocks.errors).toHaveBeenCalledTimes(2);
  });
  it.each(["[data-tour='media-upload']", "[data-tour='media-grid'] button"])("existing gallery drop on %s appends once after existing cover", async (selector) => {
    const el = await render(<PropertyMediaManager propertyId="property" orgId="org" userId="user" />);
    await drop(required(el, selector), [photo("b.jpg"), photo("a.jpg")]);
    expect(mocks.upload).toHaveBeenCalledTimes(2);
    expect(mocks.insert).toHaveBeenCalledTimes(2);
    expect(mocks.insert).toHaveBeenNthCalledWith(1, expect.objectContaining({ storage_path: "b.jpg", position: 1, is_primary: false }));
    expect(mocks.insert).toHaveBeenNthCalledWith(2, expect.objectContaining({ storage_path: "a.jpg", position: 2, is_primary: false }));
  });
  it("existing gallery ignores internal image drags and rejects invalid external files", async () => {
    const el = await render(<PropertyMediaManager propertyId="property" orgId="org" userId="user" />);
    const target = required(el, "[data-tour='media-grid']");
    await drop(target, [photo("internal.jpg")], ["text/uri-list"]);
    await drop(target, [new File(["x"], "x.pdf", { type: "application/pdf" })]);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});