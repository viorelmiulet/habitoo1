// SA3 — the platform administrator's communication tools („Email”, „Campanii email”, „Newsletter”, „Noutăți”, „Blog”),
// without interface. They are drawn by the same two screens as the portal tools, from what the CRM sends
// (`getMobilePlatformCommTool`); here is only what this family calls its screens. No React Native imports.
import type { ActMobilePlatformCommToolInput, ActMobilePlatformCommToolOutput, GetMobilePlatformCommToolInput, GetMobilePlatformCommToolOutput } from "./api.gen";
import type { AnyToolAct, AnyToolView, ToolAsk, ToolFamily, ToolRequest } from "./portal-tools";

export type CommToolName = GetMobilePlatformCommToolInput["tool"];
export const COMM_TOOL_NAMES: readonly CommToolName[] = [
  "mail", "mail-thread", "outreach", "outreach-list", "outreach-recipient", "outreach-preview", "newsletter", "newsletter-item", "newsletter-section", "newsletter-recipients", "newsletter-preview",
  "news", "news-item", "blog", "blog-post", "blog-preview",
];
export const isCommTool = (value: unknown): value is CommToolName => typeof value === "string" && (COMM_TOOL_NAMES as readonly string[]).includes(value);

export const COMM_FAMILY: ToolFamily = {
  root: "Comunicare",
  isTool: (value) => isCommTool(value),
  homeKey: { mail: "platform-mail", outreach: "platform-outreach", newsletter: "platform-newsletter", news: "platform-news", blog: "platform-blog" },
  // Beside „Înapoi” stands the tool, not a long subject or list name, which would be cut.
  parent: {
    "mail-thread": "Email", "outreach-list": "Campanii email", "outreach-recipient": "Campanii email", "outreach-preview": "Campanii email",
    "newsletter-item": "Newsletter", "newsletter-section": "Newsletter", "newsletter-recipients": "Newsletter", "newsletter-preview": "Newsletter",
    "news-item": "Noutăți", "blog-post": "Blog", "blog-preview": "Blog",
  },
  listPath: "/platform/comm-tools/[tool]",
  formPath: "/platform/comm-form",
};

/**
 * The shared screens speak the portal tools' shapes; the communication tools have the same ones, with other screen
 * names and without an agency. These two turn one into the other at the only place they meet, the store.
 */
export function commAsk(ask: ToolAsk): GetMobilePlatformCommToolInput {
  const { agencyId: _agency, tool, ...rest } = ask;
  return { ...rest, tool: tool as unknown as CommToolName };
}
export function commRequest(request: ToolRequest): ActMobilePlatformCommToolInput {
  const { agencyId: _agency, logoPath: _logo, tool, ...rest } = request;
  return { ...rest, tool: tool as unknown as CommToolName };
}
export const commView = (view: GetMobilePlatformCommToolOutput): AnyToolView => view as unknown as AnyToolView;
export const commAct = (result: ActMobilePlatformCommToolOutput): AnyToolAct => result as unknown as AnyToolAct;
