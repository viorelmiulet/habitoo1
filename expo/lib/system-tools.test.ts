// SA4 — the rules of the phone for the administrator's system tools: the screens carry the CRM's names, nothing with
// a question leaves without its confirmation, a switch sends the state it asks for, and the provider form holds only
// the text provider and the Muse model. Made-up data only: no model is called and nothing real is changed.
import { describe, expect, test } from "bun:test";

import { COMM_FAMILY } from "./comm-tools";
import { HOME_ICON_OF, HOME_ICONS, homeIcon } from "./home-icons";
import { PLATFORM_GROUPS } from "./platform";
import { PORTAL_FAMILY, type ToolItem, formRequest, formStart, itemRequest, parentTitle, targetOf, toolAsk } from "./portal-tools";
import { sampleSystemDeletes, sampleSystemTool, sampleSystemToolAct } from "./sample-system-tools";
import { SYSTEM_FAMILY, SYSTEM_TOOL_NAMES, isSystemTool, systemAsk, systemRequest } from "./system-tools";

const AGENCY = "00000000-0000-4000-8000-00000000f001";
const TRACK = "00000000-0000-4000-8000-00000000f101";
const target = (tool: string, id: string | null = null) => ({ tool: tool as never, id, agencyId: null });
const items = (tool: string, id?: string) => sampleSystemTool({ tool: tool as never, ...(id ? { id } : {}) }).sections.flatMap((section) => section.items);
const find = (tool: string, id: string | undefined, action: string, targetValue?: string): ToolItem => items(tool, id).find((item) => item.id === action && (targetValue === undefined || item.target === targetValue)) as ToolItem;

describe("uneltele de sistem pe telefon", () => {
  test("ecranele au numele celor din CRM și fiecare ecran de pe Acasă are desenul lui", () => {
    expect([...SYSTEM_TOOL_NAMES]).toEqual(["ai", "ai-agencies", "ai-agency", "ads", "music", "music-item", "nomenclature", "calculator", "deletion-requests"]);
    expect(isSystemTool("music-item")).toBe(true);
    expect([PORTAL_FAMILY.isTool("ai"), COMM_FAMILY.isTool("ai"), SYSTEM_FAMILY.isTool("mail")]).toEqual([false, false, false]);
    expect(Object.entries(SYSTEM_FAMILY.homeKey).map(([tool, key]) => [tool, HOME_ICON_OF[key]])).toEqual([["ai", "habi"], ["ads", "rec"], ["music", "muz"], ["nomenclature", "pin"], ["calculator", "com"], ["deletion-requests", "cos"]]);
    for (const key of Object.values(SYSTEM_FAMILY.homeKey)) expect(homeIcon(key)?.layers.length).toBeGreaterThan(0);
    // Every home key of the family stands on Acasă, at the family's own screen.
    const grid = PLATFORM_GROUPS.flatMap((group) => group.items);
    for (const [tool, key] of Object.entries(SYSTEM_FAMILY.homeKey)) expect([key, grid.find((entry) => entry.key === key)?.target]).toEqual([key, { screen: `/platform/system-tools/${tool}` }]);
    expect(targetOf({ tool: "music-item", id: TRACK }, SYSTEM_FAMILY.isTool)).toEqual({ tool: "music-item" as never, id: TRACK, agencyId: null });
    expect(targetOf({ tool: "music-item", id: TRACK })).toBeNull();
    expect(parentTitle(SYSTEM_FAMILY, "ai-agency", "Un nume lung de agenție")).toBe("Funcții AI");
    expect(parentTitle(SYSTEM_FAMILY, "music-item", "Un titlu lung de piesă")).toBe("Muzică video");
    expect(parentTitle(SYSTEM_FAMILY, "ceva-nou", null)).toBe("Sistem");
  });

  test("desenele noi sunt ale modelului site-ului: culorile și traseele neschimbate", () => {
    expect([HOME_ICONS.rec.c1, HOME_ICONS.rec.c2, HOME_ICONS.rec.layers[1]]).toMatchObject(["#e4e06a", "#8f8a12", { motion: "pop", shapes: [{ d: "m10 6.500 6 3.500-6 3.500z" }] }]);
    expect([HOME_ICONS.muz.c1, HOME_ICONS.muz.c2, HOME_ICONS.muz.layers[0]]).toMatchObject(["#cf9bff", "#7a3bc4", { motion: "ring", shapes: [{ d: "M8 3.500 21 1.500V16h-2.500V7l-8 1.300V19H8z" }] }]);
    expect([HOME_ICONS.pin.c1, HOME_ICONS.pin.c2, HOME_ICONS.pin.layers[0]]).toMatchObject(["#ff7f6e", "#bf2f22", { motion: "up", shapes: [{ d: "M12 1.500a7.500 7.500 0 0 1 7.500 7.500c0 5-7.500 12.500-7.500 12.500S4.500 14 4.500 9A7.500 7.500 0 0 1 12 1.500z" }] }]);
  });

  test("cererea către CRM nu poartă agenție sau siglă, iar căutarea goală nu pleacă", () => {
    expect(systemAsk(toolAsk(target("nomenclature"), { search: "  " }))).toEqual({ tool: "nomenclature" });
    expect(systemAsk({ tool: "ai-agency" as never, id: AGENCY, agencyId: "x", form: "bonus" })).toEqual({ tool: "ai-agency", id: AGENCY, form: "bonus" });
    expect(systemRequest({ tool: "music-item" as never, id: TRACK, agencyId: "x", logoPath: "a/b.jpg", action: "delete", confirmed: true })).toEqual({ tool: "music-item", id: TRACK, action: "delete", confirmed: true });
  });

  test("regula Gemini: formularul furnizorului are numai furnizorul pentru text și modelul Muse, cu regula scrisă", async () => {
    const form = sampleSystemTool({ tool: "ai" as never, form: "provider" }).form!;
    expect(form.sections.flatMap((section) => section.fields.map((field) => field.key))).toEqual(["textProvider", "museModel"]);
    expect(form.sections[0]?.fields[0]?.hint).toContain("Actele de identitate și contractele rămân întotdeauna pe Gemini");
    expect(items("ai").find((item) => item.id === "rule")?.label).toContain("Actele de identitate și contractele rămân întotdeauna pe Gemini, indiferent de alegere.");
    // What leaves is only what the form holds; a refusal from the CRM changes nothing on the screen.
    const request = formRequest(target("ai"), form, { ...formStart(form), textProvider: "muse" }, null);
    expect(request).toEqual({ tool: "ai" as never, action: "provider", values: { textProvider: "muse", museModel: "" } });
    const refused = await sampleSystemToolAct(request!);
    expect([refused.done, refused.message]).toEqual([false, "Cheia Meta Model API nu este configurată."]);
    expect(items("ai").find((item) => item.label === "Furnizor")?.value).toBe("Gemini");
  });

  test("ștergerea unei piese pleacă numai după confirmarea care o numește", async () => {
    const remove = find("music-item", TRACK, "delete");
    expect(remove).toMatchObject({ danger: true, ask: { question: "Ștergi piesa „Dimineață liniștită (exemplu)”?", confirm: "Șterge" } });
    expect(itemRequest(target("music-item", TRACK), remove, {})).toBeNull();
    expect(itemRequest(target("music-item", TRACK), remove, {}, { confirmed: false })).toBeNull();
    expect(sampleSystemDeletes.track).toBe(0);
    const request = itemRequest(target("music-item", TRACK), remove, {}, { confirmed: true });
    expect(request).toEqual({ tool: "music-item" as never, id: TRACK, action: "delete", confirmed: true });
    const done = await sampleSystemToolAct(request!);
    expect([done.gone, done.view, sampleSystemDeletes.track]).toEqual([true, null, 1]);
  });

  test("celelalte acțiuni cu întrebare nu pleacă fără confirmare; un rând cu refuz nu pleacă deloc", () => {
    const asked: [string, string | undefined, string, string | undefined][] = [
      ["ai-agency", AGENCY, "all", "all:off"], ["nomenclature", undefined, "import", undefined], ["nomenclature", undefined, "postal", undefined], ["calculator", undefined, "reset", undefined], ["deletion-requests", undefined, "cancel", undefined],
    ];
    for (const [tool, id, action, targetValue] of asked) {
      const row = find(tool, id, action, targetValue);
      expect([tool, action, row.ask !== null]).toEqual([tool, action, true]);
      expect(itemRequest(target(tool, id ?? null), row, {})).toBeNull();
      expect(itemRequest(target(tool, id ?? null), row, {}, { confirmed: true })).toMatchObject({ action, confirmed: true });
    }
    expect(find("deletion-requests", undefined, "cancel").ask?.question).toBe("Anulezi cererea de ștergere a contului Ana Exemplu?");
    const run = find("nomenclature", undefined, "collector-run");
    expect(run.refusal).toBe("Activează sursa înainte de a o rula.");
    expect(itemRequest(target("nomenclature"), run, {}, { confirmed: true })).toBeNull();
    // Generarea unei piese cu AI are întrebarea ei, pe formular.
    const generate = sampleSystemTool({ tool: "music" as never, form: "generate" }).form!;
    expect(generate.ask?.question).toBe("Generezi piesa cu AI?");
    expect(formRequest(target("music"), generate, { title: "Probă", style: "Calm", description: "", durationSec: "60" }, null)).toBeNull();
    expect(formRequest(target("music"), generate, { title: "Probă", style: "Calm", description: "", durationSec: "60" }, null, true)).toMatchObject({ action: "generate", confirmed: true });
  });

  test("un comutator trimite starea pe care o cere, nu pe cea de acum", async () => {
    const voice = items("ai-agency", AGENCY).find((item) => item.label === "Voce AI în video") as ToolItem;
    expect([voice.kind, voice.on, voice.target]).toEqual(["switch", false, "ai_video_voice:on"]);
    const done = await sampleSystemToolAct(itemRequest(target("ai-agency", AGENCY), voice, {})!);
    expect(done.message).toBe("Funcția a fost activată.");
    const after = done.view?.sections.flatMap((section) => section.items).find((item) => item.label === "Voce AI în video");
    expect([after?.on, after?.target]).toEqual([true, "ai_video_voice:off"]);
  });
});
