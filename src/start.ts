import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  const pathname = new URL(request.url).pathname;
  // Rutele /lovable/* (webhook-uri, preview email) și feedul public de portaluri
  // (/api/public/*) se autentifică singure și răspund JSON, nu pagina HTML de eroare.
  if (pathname.startsWith("/lovable/") || pathname.startsWith("/api/public/")) {
    return next();
  }

  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// Lista de portaluri a cererii (cele din cod plus cele adăugate din SuperAdmin), după adresă: funcțiile de server,
// operațiile telefonului și lucrătorii de publicare primesc lista completă, paginile publice pe cea publică.
const feedRegistryMiddleware = createMiddleware().server(async ({ next, request }) => {
  const { withRequestPortalCatalog } = await import("./lib/portal-catalog.server");
  return withRequestPortalCatalog(new URL(request.url).pathname, () => next());
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware, feedRegistryMiddleware],
}));
