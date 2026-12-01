// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useExternalFileDrop, usePreventFileNavigation } from "./use-external-file-drop";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const fn of cleanup.splice(0)) await fn(); });

function drag(target: EventTarget, type: string, files: File[] = [], types = ["Files"]) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { files, types, dropEffect: "none" } });
  target.dispatchEvent(event);
  return event;
}

async function render(onFiles = vi.fn(), enabled = true) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  function Harness() {
    usePreventFileNavigation();
    const { dragOver, dropHandlers } = useExternalFileDrop(onFiles, enabled);
    return <section data-active={String(dragOver)} {...dropHandlers}><span>child</span></section>;
  }
  await act(async () => root.render(<Harness />));
  cleanup.push(async () => { await act(async () => root.unmount()); el.remove(); });
  const zone = el.querySelector("section");
  const child = el.querySelector("span");
  if (!zone || !child) throw new Error("Missing drop target");
  return { zone, child, root };
}

describe("external file drop", () => {
  it("ignores internal photo and text drags entirely", async () => {
    const onFiles = vi.fn();
    const { zone } = await render(onFiles);
    for (const types of [[], ["text/plain"], ["text/uri-list"]]) {
      let event: Event | undefined;
      await act(async () => { drag(zone, "dragenter", [], types); event = drag(zone, "drop", [], types); });
      expect(event?.defaultPrevented).toBe(false);
      expect(zone.dataset["active"]).toBe("false");
    }
    expect(onFiles).not.toHaveBeenCalled();
  });
  it("stays highlighted when entering and leaving children, clears on exit", async () => {
    const { zone, child } = await render();
    await act(async () => { drag(zone, "dragenter"); drag(child, "dragenter"); drag(child, "dragleave"); });
    expect(zone.dataset["active"]).toBe("true");
    await act(async () => { drag(zone, "dragleave"); });
    expect(zone.dataset["active"]).toBe("false");
  });
  it("a drop on a child adds the files exactly once and clears highlight", async () => {
    const onFiles = vi.fn();
    const files = [new File(["a"], "a.jpg", { type: "image/jpeg" })];
    const { zone, child } = await render(onFiles);
    await act(async () => { drag(zone, "dragenter"); drag(child, "drop", files); });
    expect(onFiles).toHaveBeenCalledExactlyOnceWith(files);
    expect(zone.dataset["active"]).toBe("false");
  });
  it("outside drops prevent browser navigation but never add files; cleanup restores default", async () => {
    const onFiles = vi.fn();
    const { root } = await render(onFiles);
    const files = [new File(["a"], "a.jpg", { type: "image/jpeg" })];
    expect(drag(document.body, "dragover", files).defaultPrevented).toBe(true);
    expect(drag(document.body, "drop", files).defaultPrevented).toBe(true);
    expect(onFiles).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    expect(drag(document.body, "drop", files).defaultPrevented).toBe(false);
  });
  it("does not accept drops while disabled", async () => {
    const onFiles = vi.fn();
    const { zone } = await render(onFiles, false);
    await act(async () => { drag(zone, "drop", [new File(["a"], "a.jpg", { type: "image/jpeg" })]); });
    expect(onFiles).not.toHaveBeenCalled();
  });
});