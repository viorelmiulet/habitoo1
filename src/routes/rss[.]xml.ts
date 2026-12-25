import { createFileRoute } from "@tanstack/react-router";

/** Adresa veche a fluxului: mutare permanentă către /blog/rss.xml. */
export const Route = createFileRoute("/rss.xml")({
  server: { handlers: { GET: ({ request }) => new Response(null, {
    status: 301,
    headers: { Location: new URL("/blog/rss.xml", request.url).toString(), "Cache-Control": "public, max-age=3600" },
  }) } },
});
