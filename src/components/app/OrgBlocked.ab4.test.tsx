// AB4 — ecranul de blocare pentru abonament expirat și perioadă gratuită încheiată, văzut de administrator și de agent.
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CONTACT_PHONE, WHATSAPP_URL } from "@/components/marketing/structured-data";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  return { ...actual, Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>, useNavigate: () => () => {} };
});
vi.mock("@/hooks/use-theme", () => ({ useApplyPublicTheme: () => {} }));
vi.mock("@/components/marketing/PublicLogo", () => ({ PublicLogo: () => null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-session", () => ({ useCurrentUser: () => ({ data: null }) }));

import { ExpiredAccessPanel } from "./OrgBlocked";

const EXPIRED_AT = "2026-12-28T21:30:00.000Z";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const render = (props: Partial<Parameters<typeof ExpiredAccessPanel>[0]>) =>
  renderToStaticMarkup(<ExpiredAccessPanel trial={false} expiresAt={EXPIRED_AT} isAdmin onSignOut={() => {}} {...props} />);

describe("AB4: ecranul de abonament expirat", () => {
  it("administratorul vede ce s-a întâmplat, data, telefonul cu apelare, WhatsApp și cererea de abonament", () => {
    const html = render({ action: <a href="/abonament">Alege abonamentul</a> });
    const plain = text(html);
    expect(plain).toContain("Abonamentul a expirat");
    expect(plain).toContain("Abonamentul agenției a expirat pe 28.12.2026. Accesul la aplicație este oprit. Datele agenției sunt păstrate.");
    expect(plain).toContain("Sună la 0767 941 512 pentru activare");
    expect(html).toContain(`href="tel:${CONTACT_PHONE}"`);
    expect(html).toContain(`href="${WHATSAPP_URL}"`);
    expect(plain).toContain("Scrie pe WhatsApp");
    expect(plain).toContain("Alege abonamentul");
    expect(plain).not.toContain("Anunță administratorul agenției.");
    expect(plain).toContain("Deconectare");
    expect(plain).not.toMatch(/5 zile|rămâne funcțional/);
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("agentul vede același ecran, fără cererea de abonament, și „Anunță administratorul agenției.”", () => {
    const plain = text(render({ isAdmin: false }));
    expect(plain).toContain("Abonamentul agenției a expirat pe 28.12.2026.");
    expect(plain).toContain("Sună la 0767 941 512 pentru activare");
    expect(plain).toContain("Anunță administratorul agenției.");
    expect(plain).not.toContain("Alege abonamentul");
  });

  it("perioada gratuită încheiată are titlul și textul ei", () => {
    const plain = text(render({ trial: true }));
    expect(plain).toContain("Perioada gratuită s-a încheiat");
    expect(plain).toContain("Perioada gratuită a agenției s-a încheiat pe 28.12.2026. Accesul la aplicație este oprit. Datele agenției sunt păstrate.");
    expect(plain).toContain("Sună la 0767 941 512 pentru activare");
  });
});
