// SA4 — the platform administrator's system tools („Funcții AI”, „Reclame”, „Muzică video”, „Nomenclator localități”,
// the calculator's rates and the account-deletion requests), without interface. They are drawn by the same two
// screens as the portal and communication tools, from what the CRM sends (`getMobilePlatformSystemTool`); here is
// only what this family calls its screens. No React Native imports.
import type { ActMobilePlatformSystemToolInput, ActMobilePlatformSystemToolOutput, GetMobilePlatformSystemToolInput, GetMobilePlatformSystemToolOutput } from "./api.gen";
import type { AnyToolAct, AnyToolView, ToolAsk, ToolFamily, ToolRequest } from "./portal-tools";

export type SystemToolName = GetMobilePlatformSystemToolInput["tool"];
export const SYSTEM_TOOL_NAMES: readonly SystemToolName[] = ["ai", "ai-agencies", "ai-agency", "ads", "music", "music-item", "nomenclature", "calculator", "deletion-requests"];
export const isSystemTool = (value: unknown): value is SystemToolName => typeof value === "string" && (SYSTEM_TOOL_NAMES as readonly string[]).includes(value);

export const SYSTEM_FAMILY: ToolFamily = {
  root: "Sistem",
  isTool: (value) => isSystemTool(value),
  homeKey: { ai: "platform-ai", ads: "platform-ads", music: "platform-music", nomenclature: "platform-nomenclature", calculator: "platform-calculator", "deletion-requests": "platform-deletion-requests" },
  // Beside „Înapoi” stands the tool, not an agency's or a track's name, which would be cut.
  parent: { "ai-agencies": "Funcții AI", "ai-agency": "Funcții AI", "music-item": "Muzică video" },
  listPath: "/platform/system-tools/[tool]",
  formPath: "/platform/system-form",
};

/**
 * The shared screens speak the portal tools' shapes; the system tools have the same ones, with other screen names
 * and without an agency. These turn one into the other at the only place they meet, the store.
 */
export function systemAsk(ask: ToolAsk): GetMobilePlatformSystemToolInput {
  const { agencyId: _agency, tool, ...rest } = ask;
  return { ...rest, tool: tool as unknown as SystemToolName };
}
export function systemRequest(request: ToolRequest): ActMobilePlatformSystemToolInput {
  const { agencyId: _agency, logoPath: _logo, tool, ...rest } = request;
  return { ...rest, tool: tool as unknown as SystemToolName };
}
export const systemView = (view: GetMobilePlatformSystemToolOutput): AnyToolView => view as unknown as AnyToolView;
export const systemAct = (result: ActMobilePlatformSystemToolOutput): AnyToolAct => result as unknown as AnyToolAct;
