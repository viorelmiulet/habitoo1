import { describe, expect, it } from "vitest";
import { faqPageJsonLd } from "@/components/marketing/FaqSection";
import { homeFaq, homePortalsAnswer } from "@/components/marketing/home/home-content";
import { partnerProgramSections } from "@/components/marketing/partner-agencies-content";
import { buildLlmsTxt } from "@/lib/blog-discovery";
import { contentModified } from "@/lib/marketing/content-revisions";
import { buildLlmsFullTxt } from "@/lib/marketing/llms-full";
import { publicFaqGroups } from "@/lib/marketing/public-faq";
import { Route as Home } from "@/routes/index";
import {
  dynamicIntegrationPages, INTEGRATION_PAGES, portalsLabel, publicNonPortalNames, publicPortalCount, publicPortalIds, publicPortalListText, publicPortalNames,
} from "./integration-pages";
import type { PortalDefinition } from "./registry";

/** Portal fictiv, ca unul adăugat din SuperAdmin și afișat public. */
const added = {
  id: "portal-de-test", display_name: "PortalDeTest.ro", description: "Portal de test", logo: "PT", status: "available",
  activation: "approval", directions: ["habitoo_to_portal"], authentication: ["none"],
  capabilities: ["feed_pull", "update_listing", "withdraw_listing"], configuration_schema: { fields: [] },
  dynamic_feed: true, show_public: true,
} as unknown as PortalDefinition;
const hidden = { ...added, id: "portal-ascuns", display_name: "PortalAscuns.ro", show_public: false } as PortalDefinition;
const dynamic = [added, hidden];
const sentence = publicPortalListText(dynamic);

describe("lista publică a portalurilor", () => {
  it("conține fiecare portal public o singură dată și are lungimea numărului afișat", () => {
    for (const list of [[], dynamic]) {
      const names = publicPortalNames(list);
      expect(names).toHaveLength(publicPortalCount(list));
      expect(new Set(names).size).toBe(names.length);
      expect(names.every((name) => name.trim().length > 0)).toBe(true);
    }
    expect(publicPortalNames(dynamic)).toHaveLength(publicPortalIds([]).length + 1);
  });

  it("include portalul adăugat din SuperAdmin, dar nu pe cel neafișat public", () => {
    expect(publicPortalNames(dynamic)).toContain("PortalDeTest.ro");
    expect(publicPortalNames(dynamic)).not.toContain("PortalAscuns.ro");
    expect(publicPortalNames([])).not.toContain("PortalDeTest.ro");
  });

  it("începe cu Imobiliare.ro și Storia și lasă deoparte paginile care nu sunt portaluri", () => {
    expect(publicPortalNames(dynamic).slice(0, 3)).toEqual(["Imobiliare.ro", "Storia.ro", "OLX"]);
    expect(publicNonPortalNames()).toEqual(["Catalogul Facebook (Meta)"]);
    expect(publicPortalNames(dynamic).join(" ")).not.toContain("Facebook");
    expect(INTEGRATION_PAGES.some((page) => page.portalId === "facebook_catalog")).toBe(true);
  });

  it("numărul din text este egal cu lungimea listei", () => {
    const [label, list] = sentence.split(": ");
    expect(label).toBe(portalsLabel(publicPortalCount(dynamic)));
    expect(list?.split(/, | și /)).toEqual(publicPortalNames(dynamic));
  });

  it("aceeași listă în toate textele publice", () => {
    expect(homePortalsAnswer(dynamic)).toContain(`poți publica pe ${sentence}. Alegi pentru fiecare anunț`);
    expect(homePortalsAnswer(dynamic)).toContain("Poți trimite anunțurile și în Catalogul Facebook (Meta), pentru reclame");
    const faq = publicFaqGroups(dynamic).flatMap((group) => group.faqs).find((item) => item.q === "Pe ce portaluri pot publica din Habitoo?");
    expect(faq?.a).toBe(`Poți publica pe ${sentence}. Fiecare portal se activează separat pentru agenție. Lista completă, cu modul în care funcționează fiecare portal, este pe pagina Integrări.`);
    expect(partnerProgramSections(dynamic).map((section) => section.text).join(" ")).toContain(`anunțurile din Habitoo pe ${sentence}. Prețul`);
    const llms = buildLlmsTxt([], new Date("2026-12-25T10:00:00Z"), false, null, dynamicIntegrationPages(dynamic));
    expect(llms).toContain(`- Publicare pe ${sentence}; separat, Catalogul Facebook (Meta)\n`);
    expect(llms).toContain("- Ansambluri rezidențiale: unități, investiții pe Storia și portaluri alese pe ansamblu\n");
    expect(llms).toContain("- WhatsApp: conversațiile cu clienții, în același loc\n");
    const full = buildLlmsFullTxt(null, "2026-12-25T10:00:00Z", dynamic);
    expect(full).toContain(homePortalsAnswer(dynamic));
    expect(full).toContain(`Poți publica pe ${sentence}. Fiecare portal`);
    expect(full).not.toContain("{{HOME_PORTALS_ANSWER}}");
  });

  it("răspunsul vizibil de pe prima pagină este identic cu cel din JSON-LD", () => {
    const question = "Pe ce portaluri imobiliare pot publica anunțurile din Habitoo?";
    const visible = homeFaq(dynamic).find((item) => item.q === question)?.a;
    const head = (Home.options.head as unknown as (context: { loaderData: PortalDefinition[] }) => { scripts: { children: string }[] })({ loaderData: dynamic });
    const nodes = head.scripts.flatMap((script) => {
      const value = JSON.parse(script.children) as Record<string, unknown>;
      return (value["@graph"] as Record<string, unknown>[] | undefined) ?? [value];
    });
    const entries = (nodes.find((node) => node["@type"] === "FAQPage")?.["mainEntity"] ?? []) as { name: string; acceptedAnswer: { text: string } }[];
    expect(visible).toBe(homePortalsAnswer(dynamic));
    expect(entries.find((entry) => entry.name === question)?.acceptedAnswer.text).toBe(visible);
    expect(entries.map((entry) => entry.acceptedAnswer.text)).toEqual(homeFaq(dynamic).map((item) => item.a));
    expect(JSON.stringify(faqPageJsonLd(homeFaq(dynamic)))).toContain("PortalDeTest.ro");
  });

  it("are data ultimei schimbări de text pe paginile schimbate", () => {
    for (const path of ["/", "/intrebari-frecvente"]) expect(contentModified(path)).toBe("2026-12-29");
    expect(contentModified("/agentii")).toBe("2026-12-30");
  });
});
