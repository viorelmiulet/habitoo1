// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const firstFact = { text: "Parcul Central este în apropiere.", sources: [{ url: "https://developer.example/aurora", title: "Sursa oficială" }] };
const secondFact = { text: "Stația de autobuz este în zonă.", sources: [{ url: "https://transport.example/aurora", title: "Transport public" }] };
const responses = [
  { ok: true, valid: true, warnings: [], researchMessage: null, researchFacts: [firstFact, secondFact], content: { description: "Descriere propusă", visuals: [] } },
  { ok: true, valid: true, warnings: [], researchMessage: null, researchFacts: [secondFact], content: { description: "Descriere regenerată", visuals: [] } },
];
let callIndex = 0;
const generate = vi.fn(async (..._args: unknown[]) => responses[Math.min(callIndex++, responses.length - 1)]!);
vi.mock("@/hooks/use-ai-features", () => ({ useAiFeatures: () => ({ isLoading: false, isEnabled: (key: string) => key === "ai_description" }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/ai/development-description/development-description.functions", () => ({ generateDevelopmentDescription: (...args: unknown[]) => generate(...args) }));
vi.mock("@/lib/developments", () => ({ developmentPhotos: vi.fn(async () => []) }));
import { DevelopmentDescriptionAiButton } from "./DevelopmentDescriptionAiButton";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); vi.clearAllMocks(); });
async function click(text: string) {
  const button = [...document.querySelectorAll("button")].find(item => item.textContent?.trim() === text);
  if (!button) throw new Error(`Buton lipsă: ${text}`);
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

describe("dialogul descrierii AI pentru ansamblu", () => {
  it("arată sursele separat, permite excludere/regenerare și nu aplică automat", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const element = document.createElement("div"); document.body.appendChild(element);
    const root = createRoot(element); const onApply = vi.fn();
    await act(async () => root.render(<DevelopmentDescriptionAiButton description="Descriere veche" getValues={() => ({ name: "Aurora", developer_name: "Dezvoltator Aurora", city: "Brașov" })} onApply={onApply} />));
    cleanups.push(async () => { await act(async () => root.unmount()); element.remove(); });
    await click("Generează descriere cu AI");
    expect(document.querySelector<HTMLInputElement>("#development-ai-research")?.getAttribute("aria-checked")).toBe("true");
    await click("Generează · 10 credite");
    expect(onApply).not.toHaveBeenCalled();
    expect(document.querySelector('a[href="https://developer.example/aurora"]')).not.toBeNull();
    expect(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Descriere propusă"]')?.value).toBe("Descriere propusă");
    const checkbox = document.querySelector('[aria-label="Folosește informația 1"]') as HTMLElement;
    await act(async () => checkbox.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await click("Regenerează · 10 credite");
    expect(generate.mock.calls[1]?.[0]).toMatchObject({ data: { researchMode: "reuse", researchFacts: [secondFact] } });
    await click("Înlocuiește");
    expect(onApply).toHaveBeenCalledExactlyOnceWith("Descriere regenerată");
  });
});
