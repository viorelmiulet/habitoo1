import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PortalChip } from "@/routes/integrari";
import { hasPortalLogo, publicPortalLogoSrc } from "@/components/app/PortalLogo";
import { INTEGRATION_PAGES } from "@/lib/portals/integration-pages";
import { getPortalDefinition } from "@/lib/portals/registry";

const MVA_LOGO = "/api/public/feed/mvaimobiliare/logo";

describe("logo-ul portalurilor pe /integrari", () => {
  it("mvaimobiliare.ro are logo-ul real pe plăcuță, aceeași sursă ca pagina lui", () => {
    expect(hasPortalLogo("mvaimobiliare")).toBe(false);
    expect(getPortalDefinition("mvaimobiliare")?.logo_url).toBe(MVA_LOGO);
    const html = renderToStaticMarkup(<PortalChip portalId="mvaimobiliare" name="mvaimobiliare.ro" />);
    expect(html).toContain("data-logo-plate");
    expect(html).toContain(`src="${MVA_LOGO}"`);
    expect(html).toContain('alt="Logo mvaimobiliare.ro"');
  });

  it("un portal fără niciun logo rămâne cu chip text", () => {
    expect(publicPortalLogoSrc("portal-inexistent")).toBeUndefined();
    const html = renderToStaticMarkup(<PortalChip portalId="portal-inexistent" name="Portal fără logo" />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("data-logo-plate");
    expect(html).toContain("Portal fără logo");
  });

  it("logo-ul din lista fixă are prioritate, iar cel primit explicit rămâne primul", () => {
    const fixed = INTEGRATION_PAGES.find((page) => hasPortalLogo(page.portalId));
    if (!fixed) throw new Error("lipsește un portal cu logo local");
    expect(publicPortalLogoSrc(fixed.portalId)).toBeTruthy();
    expect(renderToStaticMarkup(<PortalChip portalId="mvaimobiliare" name="x" logoUrl="/explicit.png" />)).toContain('src="/explicit.png"');
  });

  it("orice portal din INTEGRATION_PAGES cu logo local sau dinamic primește plăcuța", () => {
    for (const page of INTEGRATION_PAGES) {
      const html = renderToStaticMarkup(<PortalChip portalId={page.portalId} name={page.name} />);
      expect(html.includes("<img"), page.slug).toBe(Boolean(publicPortalLogoSrc(page.portalId)));
    }
  });
});

import { IntegratedPortalsSection } from "@/components/marketing/IntegratedPortalsSection";
import { homepagePortals, integrationSlugFor } from "@/lib/portals/integration-pages";
import { vi } from "vitest";

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: ({ children, to, params }: { children: React.ReactNode; to: string; params?: { slug?: string } }) => (
    <a href={to.replace("$slug", params?.slug ?? "")}>{children}</a>
  ),
}));

describe("mvaimobiliare.ro pe pagina principală", () => {
  it("apare în lista de portaluri, cu logo și link către pagina lui", () => {
    expect(integrationSlugFor("mvaimobiliare")).toBe("mvaimobiliare");
    expect(homepagePortals().some(({ portal }) => portal.id === "mvaimobiliare")).toBe(true);
    const html = renderToStaticMarkup(<IntegratedPortalsSection />);
    expect(html).toContain(`src="${MVA_LOGO}"`);
    expect(html).toContain('alt="Logo mvaimobiliare.ro"');
    expect(html).toContain('href="/integrari/mvaimobiliare"');
  });
});
