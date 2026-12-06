import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WHATSAPP_PROMPT_TEXT,
  WHATSAPP_SETTINGS_TAB,
  shouldShowWhatsappPrompt,
  whatsappPromptSnoozeUntil,
} from "./messages";
import { WHATSAPP_NOT_CONNECTED_MESSAGE } from "./templates";
import { visibleSettingsTabs } from "@/lib/settings-tabs";

const settings = readFileSync("src/routes/_authenticated/app.settings.tsx", "utf8");
function tabContent(value: string): string {
  const start = settings.indexOf(`value="${value}"`);
  expect(start).toBeGreaterThan(-1);
  const next = settings.indexOf("<TabsContent", start);
  return settings.slice(start, next === -1 ? undefined : next);
}

describe("locul cardului WhatsApp Business", () => {
  it("cardul apare în Integrări și nu mai apare în Profil", () => {
    expect(tabContent("integrations")).toContain("<WhatsappConnectionCard />");
    expect(tabContent("profile")).not.toContain("<WhatsappConnectionCard");
    expect(settings.match(/<WhatsappConnectionCard/g)).toHaveLength(1);
  });

  it("în Profil rămâne linkul scurt către Integrări", () => {
    expect(tabContent("profile")).toContain("WhatsApp Business → Integrări");
    expect(tabContent("profile")).toContain("selectTab(WHATSAPP_SETTINGS_TAB)");
    expect(WHATSAPP_SETTINGS_TAB).toBe("integrations");
  });

  it("fila Integrări e vizibilă și agentului, iar cardul nu depinde de rolul de administrator", () => {
    expect(visibleSettingsTabs({ role: "agent", isAdmin: false })).toContain("integrations");
    const content = tabContent("integrations");
    const card = content.indexOf("<WhatsappConnectionCard />");
    expect(content.slice(0, card)).not.toContain("isAdmin");
  });

  it("linkurile vechi spre Profil duc în Integrări", () => {
    expect(WHATSAPP_NOT_CONNECTED_MESSAGE).toBe("Conectează WhatsApp în Setări → Integrări");
    for (const file of [
      "src/components/app/whatsapp/WhatsappConversation.tsx",
      "src/routes/_authenticated/app.settings_.whatsapp-templates.tsx",
      "src/components/app/dashboard/WhatsappConnectPrompt.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain("tab: WHATSAPP_SETTINGS_TAB");
      expect(source).not.toContain('tab: "profile"');
    }
  });
});

describe("sugestia de conectare de pe Acasă", () => {
  const now = new Date("2026-12-06T09:00:00Z");
  const base = { configured: true, connected: false, snoozedUntil: null, now };

  it("apare doar pentru agentul neconectat, când integrarea e configurată", () => {
    expect(shouldShowWhatsappPrompt(base)).toBe(true);
    expect(shouldShowWhatsappPrompt({ ...base, connected: true })).toBe(false);
    expect(shouldShowWhatsappPrompt({ ...base, configured: false })).toBe(false);
  });

  it("„Nu acum” o ascunde 30 de zile, apoi reapare", () => {
    const until = whatsappPromptSnoozeUntil(now);
    expect(until).toBe("2027-01-05T09:00:00.000Z");
    expect(shouldShowWhatsappPrompt({ ...base, snoozedUntil: until })).toBe(false);
    expect(shouldShowWhatsappPrompt({ ...base, snoozedUntil: until, now: new Date("2027-01-05T08:59:59Z") })).toBe(false);
    expect(shouldShowWhatsappPrompt({ ...base, snoozedUntil: until, now: new Date("2027-01-05T09:00:00Z") })).toBe(true);
  });

  it("după conectare dispare chiar dacă nu a fost amânată", () => {
    expect(shouldShowWhatsappPrompt({ ...base, connected: true, snoozedUntil: null })).toBe(false);
  });

  it("are textul cerut", () => {
    expect(WHATSAPP_PROMPT_TEXT).toBe("Conectează WhatsApp Business și primește mesajele clienților direct în Habitoo");
  });
});
