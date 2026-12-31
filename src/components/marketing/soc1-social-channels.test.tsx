// SOC1 — Facebook, Instagram și TikTok peste tot unde Habitoo își arată canalele.
// Niciun e-mail nu pleacă din aceste teste: șabloanele sunt doar redate.
import { readFileSync } from "node:fs";
import { render } from "@react-email/render";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FollowHabitoo } from "@/components/app/FollowHabitoo";
import { renderAnnouncementEmail } from "@/lib/announcements/content";
import { buildLlmsTxt } from "@/lib/blog-discovery";
import { template as contractSigned } from "@/lib/email-templates/contract-signed";
import { SignupEmail } from "@/lib/email-templates/signup";
import { ContactChannels } from "./ContactChannels";
import { PublicFooter } from "./PublicFooter";
import { FACEBOOK_URL, INSTAGRAM_URL, SOCIAL_CHANNELS, SOCIAL_FOLLOW_LABEL, TIKTOK_URL } from "./public-identity";
import { homeIdentityJsonLd } from "./structured-data";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

const URLS = [
  "https://www.facebook.com/profile.php?id=61594347749722",
  "https://www.instagram.com/habitoo.crm.ai/",
  "https://www.tiktok.com/@habitoo.crm.imobil",
] as const;
const LABELS = ["Habitoo pe Facebook", "Habitoo pe Instagram", "Habitoo pe TikTok"];

/** Fiecare link extern către un canal are filă nouă și `rel="noopener noreferrer"`. */
function expectSafeLinks(html: string) {
  for (const url of URLS) {
    const tag = html.match(new RegExp(`<a[^>]*href="${url.replace(/[.?/]/g, "\\$&")}"[^>]*>`))?.[0];
    expect(tag, url).toBeTruthy();
    expect(tag).toContain('target="_blank"');
    expect(tag).toContain('rel="noopener noreferrer"');
  }
}

describe("SOC1 — sursa unică", () => {
  it("are cele trei adrese exacte, fără parametri adăugați, în ordinea Facebook, Instagram, TikTok", () => {
    expect([FACEBOOK_URL, INSTAGRAM_URL, TIKTOK_URL]).toEqual([...URLS]);
    expect(SOCIAL_CHANNELS.map((c) => c.url)).toEqual([...URLS]);
    expect(SOCIAL_CHANNELS.map((c) => c.name)).toEqual(["Facebook", "Instagram", "TikTok"]);
  });
});

describe("SOC1 — site-ul public", () => {
  it("subsolul are cele trei iconițe cu etichete, în ordine, urmate de Google, toate cu zona de 44 px", () => {
    const html = renderToStaticMarkup(<PublicFooter />);
    expectSafeLinks(html);
    const order = [...LABELS, "Habitoo pe Google"].map((label) => html.indexOf(`aria-label="${label}"`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.match(/aria-label="Habitoo pe [^"]+" class="grid size-11 place-items-center"/g)).toHaveLength(4);
    expect(html).not.toMatch(/<script|<iframe|<img[^>]+(facebook|instagram|tiktok)/i);
  });

  it("pagina Contact are cele trei butoane, în același stil", () => {
    const html = renderToStaticMarkup(<ContactChannels />);
    expectSafeLinks(html);
    for (const label of LABELS) expect(html).toContain(label);
    const classes = URLS.map((url) => html.split(`href="${url}"`)[1]?.match(/class="([^"]+)"/)?.[1]);
    expect(new Set(classes).size).toBe(1);
  });

  it("textul paginii Contact pentru asistenți are aceleași trei linkuri", () => {
    const md = readFileSync("src/lib/marketing/content/contact.md", "utf8");
    LABELS.forEach((label, i) => expect(md).toContain(`[${label}](${URLS[i]})`));
  });

  it("Organization.sameAs și llms.txt cuprind cele trei adrese", () => {
    const org = homeIdentityJsonLd("x").find((n) => n["@type"] === "Organization");
    expect((org?.["sameAs"] as string[]).slice(0, 3)).toEqual([...URLS]);
    const llms = buildLlmsTxt([], new Date("2026-12-31T12:00:00Z"), false, null);
    expect(llms).toContain(`- Facebook: ${URLS[0]}\n- Instagram: ${URLS[1]}\n- TikTok: ${URLS[2]}\n`);
  });
});

describe("SOC1 — e-mailuri", () => {
  it("e-mailul Habitoo are rândul „Facebook · Instagram · TikTok”, numai ca linkuri text", async () => {
    const html = await render(<SignupEmail siteName="Habitoo" siteUrl="https://habitoo.ro" recipient="ana@example.com" confirmationUrl="https://habitoo.ro/x" />);
    expectSafeLinks(html);
    const row = html.slice(html.indexOf(URLS[0]) - 200);
    expect(row.replace(/<[^>]+>/g, "")).toMatch(/Facebook\s*·\s*Instagram\s*·\s*TikTok/);
    expect(html.match(/<img /g)).toHaveLength(1);
  });

  it("e-mailul către clientul unei agenții (contractul semnat) nu are rândul", async () => {
    const Contract = contractSigned.component;
    const html = await render(<Contract {...contractSigned.previewData} />);
    for (const url of URLS) expect(html).not.toContain(url);
    expect(html).not.toMatch(/Instagram|TikTok|Facebook/);
  });

  it("newsletterul are rândul în subsol și în varianta text; comunicarea veche, fără secțiuni, rămâne neschimbată", () => {
    const base = { subject: "Portal nou", body: "Text de exemplu.", buttonLabel: "", buttonUrl: "" };
    const mail = renderAnnouncementEmail({ category: "features", ...base, sections: [{ type: "titlu", label: "Nou", title: "Titlu de exemplu", subtitle: "", habi: false }, { type: "text", text: "Text de exemplu." }] });
    expectSafeLinks(mail.html);
    expect(mail.html.slice(mail.html.indexOf(URLS[0]) - 150).replace(/<[^>]+>/g, "")).toMatch(/Facebook · Instagram · TikTok/);
    for (const url of URLS) expect(mail.text).toContain(url);
    const old = renderAnnouncementEmail({ category: "features", ...base });
    for (const url of URLS) expect(old.html + old.text).not.toContain(url);
  });
});

describe("SOC1 — CRM", () => {
  it("pagina de suport are rândul „Urmărește Habitoo” cu cele trei linkuri", () => {
    const html = renderToStaticMarkup(<FollowHabitoo />);
    expect(html).toContain(SOCIAL_FOLLOW_LABEL);
    expect(SOCIAL_FOLLOW_LABEL).toBe("Urmărește Habitoo");
    expectSafeLinks(html);
    for (const label of LABELS) expect(html).toContain(`aria-label="${label}"`);
    expect(readFileSync("src/routes/_authenticated/app.support.tsx", "utf8")).toContain("<FollowHabitoo />");
  });
});
