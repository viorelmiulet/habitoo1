import { createFileRoute } from "@tanstack/react-router";
import { withFeedAuth, errorResponse } from "@/lib/site-feed/auth.server";
import { incompleteFeedResponse } from "@/lib/site-feed/complete-read.server";
import { PROPERTYBOOK_HEADERS, propertybookDocument } from "@/lib/portals/propertybook/xml";
/** Feedul XML PropertyBook v1.4 al agenției din token; aceeași cheie ca feedul JSON al portalului. */
export const Route = createFileRoute("/api/public/portal/v1/$portal/propertybook.xml")({ server: { handlers: {
  GET: async ({ request, params }) => {
    try {
      const { resolveIndexPortal } = await import("@/lib/dynamic-feed-portals.server");
      const config = await resolveIndexPortal(params.portal);
      if (!config?.active || !("propertybookPath" in config)) return errorResponse(401, "Invalid or disabled XML portal.");
      return await withFeedAuth(request, `portal.${params.portal}.propertybook_xml`, async auth => {
        if (auth.portal !== params.portal || !auth.scopes.includes("feed:read")) return { response: errorResponse(403, "Token must belong to this portal."), items: 0 };
        if (auth.indexStatus === "grace") return { response: new Response(propertybookDocument({ generatedAt: new Date(), agency: null, brokers: [], listings: [] }), { headers: PROPERTYBOOK_HEADERS }), items: 0 };
        const { buildPropertyBookFeed } = await import("@/lib/portals/propertybook/feed.server");
        const result = await buildPropertyBookFeed({ organizationId: auth.organizationId, requestUrl: request.url, portal: params.portal });
        return { response: new Response(result.xml, { headers: PROPERTYBOOK_HEADERS }), items: result.listings };
      }, { allowQueryToken: true, indexPortal: params.portal, inventory: true });
    } catch { return incompleteFeedResponse(); }
  },
} } });
