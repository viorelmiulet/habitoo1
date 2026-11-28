// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OwnerListingsLoadError } from "./OwnerListingsLoadError";

it("lets a failed or timed-out request retry and clear the filters", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const retry = vi.fn(); const clear = vi.fn();
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<OwnerListingsLoadError error={new Error("Încărcarea a depășit 15 secunde.")} onRetry={retry} onClear={clear} />));
    const buttons = host.querySelectorAll("button");
    const retryButton = buttons.item(0); const clearButton = buttons.item(1);
    if (!retryButton || !clearButton) throw new Error("Missing recovery controls");
    await act(async () => retryButton.click());
    expect(retry).toHaveBeenCalledTimes(1);
    await act(async () => clearButton.click());
    expect(clear).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount()); host.remove();
  }
});