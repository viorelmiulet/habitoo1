import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildAiSystemPrompt } from "@/lib/ai/prompts/system";
import { buildCrmSystemPrompt } from "@/lib/ai/agents/crm/instructions";
import { AI_FEATURES, AI_FEATURE_LABELS } from "@/lib/ai/features/keys";
import { agencyNav } from "@/components/app/AppSidebar";
import { AI_CARDS, HOME_FAQ } from "@/components/marketing/home/home-content";
import { PUBLIC_FAQ_GROUPS } from "@/lib/marketing/public-faq";
import { buildLlmsTxt } from "@/lib/blog-discovery";

const OLD_NAME = /agent(ul)? AI|asistent AI(?! Habitoo)/i;
const read = (path: string) => readFileSync(path, "utf8");

describe("Habi – numele asistentului AI", () => {
  it("promptul de sistem îl prezintă ca „Habi – asistentul AI Habitoo”", () => {
    for (const prompt of [buildAiSystemPrompt([]), buildCrmSystemPrompt([])]) {
      expect(prompt).toContain("Ești Habi – asistentul AI Habitoo");
      expect(prompt).toContain("te prezinți ca „Habi – asistentul AI Habitoo”");
      expect(prompt).not.toContain("Habitoo CRM Agent");
    }
  });

  it("eticheta din SuperAdmin și din setările agenției este „Habi – asistentul AI”, cheia rămâne ai_assistant", () => {
    expect(AI_FEATURES.find((feature) => feature.key === "ai_assistant")?.label).toBe("Habi – asistentul AI");
    expect(AI_FEATURE_LABELS.ai_assistant).toBe("Habi – asistentul AI");
  });

  it("pagina principală publică și FAQ-ul nu mai folosesc „Agent AI” ca nume al asistentului", () => {
    const home = [
      read("src/components/marketing/home/HomeContent.tsx"),
      read("src/lib/marketing/content/home.md"),
      JSON.stringify(HOME_FAQ),
      AI_CARDS.map((card) => card.title).join("\n"),
    ];
    for (const text of home) expect(text).not.toMatch(OLD_NAME);
    expect(JSON.stringify(PUBLIC_FAQ_GROUPS)).not.toMatch(OLD_NAME);
    expect(AI_CARDS.map((card) => card.title)).toContain("Habi – asistentul AI");
    expect(JSON.stringify(HOME_FAQ)).toContain("Habi – asistentul AI răspunde");
    expect(read("src/routes/preturi.tsx")).toContain("Studio AI și Habi – asistentul AI");
  });

  it("llms.txt numește asistentul Habi", () => {
    const llms = buildLlmsTxt([], new Date("2026-12-05T00:00:00Z"), false, null);
    expect(llms).toContain("Habi – asistentul AI (");
    expect(llms).not.toMatch(OLD_NAME);
  });

  it("„Studio AI” rămâne neschimbat în meniu și pe site-ul public", () => {
    const labels = agencyNav.flatMap((group) => [group.title, ...group.items.map((item) => item.label)]);
    expect(labels).toContain("Studio AI");
    expect(labels.join(" ")).not.toContain("Habi");
    expect(AI_CARDS.map((card) => card.title)).toContain("Studio AI");
    expect(read("src/lib/marketing/content/home.md")).toContain("### Studio AI");
  });
});
