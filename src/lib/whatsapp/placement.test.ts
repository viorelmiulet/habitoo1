import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  WHATSAPP_CONNECT_PATH,
  WHATSAPP_PROMPT_TEXT,
  isLegacyWhatsappSettingsLink,
  shouldShowWhatsappPrompt,
  whatsappPromptSnoozeUntil,
} from "./messages";
import { WHATSAPP_NOT_CONNECTED_MESSAGE } from "./templates";
import { WHATSAPP_CONNECT_HINT } from "./contact";
import { WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE } from "./gateway-limits";
import { visibleSettingsTabs } from "@/lib/settings-tabs";

const settings = readFileSync("src/routes/_authenticated/app.settings.tsx", "utf8");
function tabContent(value: string): string {
  const start = settings.indexOf(`value="${value}"`);
  expect(start).toBeGreaterThan(-1);
  const next = settings.indexOf("<TabsContent", start);
  return settings.slice(start, next === -1 ? undefined : next);
}

describe("locul conectării WhatsApp", () => {
  const page = readFileSync("src/routes/_authenticated/app.whatsapp.tsx", "utf8");

  it("conectarea stă în pagina WhatsApp, nu în Setări", () => {
    expect(page).toContain("<WhatsappConnectionCard />");
    expect(settings).not.toContain("WhatsappConnectionCard");
    expect(tabContent("integrations")).not.toMatch(/whatsapp/i);
    expect(tabContent("profile")).not.toContain("WhatsApp → Integrări");
    expect(WHATSAPP_CONNECT_PATH).toBe("/app/whatsapp");
  });

  it("fila Integrări rămâne doar pentru administratori (nu mai are nimic pentru agent)", () => {
    expect(visibleSettingsTabs({ role: "agent", isAdmin: false })).not.toContain("integrations");
    expect(visibleSettingsTabs({ role: "agency_admin", isAdmin: true })).toContain("integrations");
  });

  it("ancora veche #whatsapp-business redirecționează la /app/whatsapp", () => {
    expect(isLegacyWhatsappSettingsLink("#whatsapp-business")).toBe(true);
    expect(isLegacyWhatsappSettingsLink("whatsapp-business")).toBe(true);
    for (const other of ["", null, undefined, "#site-agentie", "#whatsapp"]) expect(isLegacyWhatsappSettingsLink(other)).toBe(false);
    expect(settings).toContain("if (isLegacyWhatsappSettingsLink(window.location.hash)) void navigate({ to: WHATSAPP_CONNECT_PATH");
  });

  it("toate trimiterile spre conectare duc la pagina WhatsApp, cu textul nou", () => {
    expect(WHATSAPP_NOT_CONNECTED_MESSAGE).toBe("Conectează WhatsApp din pagina WhatsApp");
    expect(WHATSAPP_CONNECT_HINT).toBe("Conectează WhatsApp din pagina WhatsApp ca să scrii direct din Habitoo");
    expect(WHATSAPP_GATEWAY_NOT_CONNECTED_MESSAGE).toBe("WhatsApp nu este conectat. Reconectează din pagina WhatsApp.");
    for (const file of [
      "src/components/app/whatsapp/WhatsappConversation.tsx",
      "src/routes/_authenticated/app.settings_.whatsapp-templates.tsx",
      "src/components/app/dashboard/WhatsappConnectPrompt.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain("to={WHATSAPP_CONNECT_PATH}");
      expect(source).not.toContain('to="/app/settings"');
    }
    for (const file of ["src/lib/whatsapp/meta-errors.ts", "src/lib/whatsapp/templates.ts", "src/lib/whatsapp/contact.ts", "src/lib/whatsapp/gateway-limits.ts", "src/components/app/whatsapp/WhatsappInbox.tsx"]) {
      expect(readFileSync(file, "utf8"), file).not.toContain("Setări → Integrări");
    }
  });

  it("pictograma WhatsApp din pagini e glifa proprie, în culoarea temei, nu bula generică", () => {
    const icon = readFileSync("src/components/icons/WhatsappIcon.tsx", "utf8");
    expect(icon).toContain('fill: "currentColor"');
    expect(icon).not.toMatch(/#25D366|#128C7E|#075E54/i);
    // WB1: în meniu, WhatsApp are desenul din modelul aprobat, ca toate celelalte intrări.
    const sidebar = readFileSync("src/components/app/AppSidebar.tsx", "utf8");
    expect(sidebar).toContain('{ label: "WhatsApp", to: "/app/whatsapp", icon: "wha" }');
    for (const file of [
      "src/components/app/dashboard/WhatsappConnectPrompt.tsx", "src/components/app/whatsapp/WhatsappInbox.tsx",
      "src/components/app/WhatsappConnectionCard.tsx", "src/components/app/MultiOfferButton.tsx", "src/components/app/LeadMatches.tsx",
      "src/routes/_authenticated/app.contacts.$id.tsx", "src/routes/_authenticated/app.contacts.index.tsx", "src/routes/_authenticated/app.whatsapp.tsx",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).toContain("WhatsappIcon");
      expect(source, file).not.toContain("MessageCircle");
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
    expect(WHATSAPP_PROMPT_TEXT).toBe("Conectează WhatsApp și primește mesajele clienților direct în Habitoo");
  });
});
