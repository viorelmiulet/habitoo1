import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async (orig) => {
  const actual = await orig<typeof import("@tanstack/react-router")>();
  const Link = ({ children, to, params: _p, search: _s, ...rest }: Record<string, unknown>) => <a href={String(to)} {...rest}>{children as never}</a>;
  return { ...actual, Link, useLocation: () => ({ pathname: "/intrebari-frecvente" }) };
});
vi.mock("@/components/marketing/CrmLink", () => ({ CrmLink: ({ children, to }: { children: unknown; to: string }) => <a href={to}>{children as never}</a> }));
vi.mock("@/components/marketing/PublicLayout", () => ({ PublicLayout: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

import { contentModified } from "@/lib/marketing/content-revisions";
import { PUBLIC_FAQ_GROUPS } from "@/lib/marketing/public-faq";
import { Route } from "@/routes/intrebari-frecvente";

type Node = Record<string, unknown>;
type Head = { scripts: { children: string }[] };

// The route component is code-split, so load it before the synchronous server render.
const Page = Route.options.component as unknown as (() => React.JSX.Element) & { preload?: () => Promise<unknown> };
await Page.preload?.();
// Fără portaluri adăugate din SuperAdmin: aceeași listă ca PUBLIC_FAQ_GROUPS.
(Route as unknown as { useLoaderData: () => unknown[] }).useLoaderData = () => [];
const html = renderToString(<Page />);
const text = (fragment: string) =>
  fragment.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const head = (Route.options.head as unknown as (context: { loaderData: unknown[] }) => Head)({ loaderData: [] });
const graph: Node[] = head.scripts.flatMap((script) => {
  const value = JSON.parse(script.children) as Node;
  return (value["@graph"] as Node[] | undefined) ?? [value];
});
const faqNode = graph.find((node) => node["@type"] === "FAQPage");
const jsonLdQuestions = (faqNode?.["mainEntity"] ?? []) as { name: string; acceptedAnswer: { text: string } }[];
const allFaqs = PUBLIC_FAQ_GROUPS.flatMap((group) => group.faqs);

describe("/intrebari-frecvente (SSR)", () => {
  it("are textul fiecărui răspuns în HTML, și cu întrebările închise", () => {
    const plain = text(html);
    expect(allFaqs.length).toBeGreaterThan(0);
    for (const faq of allFaqs) expect(plain, faq.q).toContain(faq.a);
    expect(html).not.toContain('data-state="open"');
    expect(html).not.toMatch(/<div[^>]*role="region"[^>]*\shidden=/);
  });

  it("are același număr de întrebări ca JSON-LD, în aceeași ordine", () => {
    const h3 = [...html.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((match) => text(match[1] ?? ""));
    expect(h3).toEqual(allFaqs.map((faq) => faq.q));
    expect(h3).toHaveLength(jsonLdQuestions.length);
    expect(jsonLdQuestions.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(allFaqs.map((faq) => [faq.q, faq.a]));
  });

  it("are un h2 pe grup, înaintea întrebărilor lui, și răspunsurile închise ascunse", () => {
    const h2 = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((match) => text(match[1] ?? ""));
    expect(h2.slice(0, PUBLIC_FAQ_GROUPS.length)).toEqual(PUBLIC_FAQ_GROUPS.map((group) => group.title));
    for (const group of PUBLIC_FAQ_GROUPS) {
      const first = group.faqs[0];
      if (first) expect(html.indexOf(`>${group.title}</h2>`)).toBeLessThan(html.indexOf(first.a.slice(0, 20)));
    }
    // Lista care se deschide din model: câte un `details` închis pe întrebare, cu răspunsul în el.
    expect(html.match(/<details>/g)).toHaveLength(allFaqs.length);
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(html.match(/<summary><h3/g)).toHaveLength(allFaqs.length);
    expect(html.match(/class="sp-cv"/g)).toHaveLength(1);
  });

  it("are data de modificare 2026-12-30 (TX4)", () => {
    expect(contentModified("/intrebari-frecvente")).toBe("2026-12-30");
  });
});
