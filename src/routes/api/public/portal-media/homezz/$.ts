import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/portal-media/homezz/$")({
  server: { handlers: { GET: async ({ params, request }) => {
    if (new URL(request.url).search) return new Response("Not found", { status: 404 });
    const { serveHomezzMedia } = await import("@/lib/portal-media/homezz-media.server");
    return serveHomezzMedia(params._splat ?? "");
  } } },
});