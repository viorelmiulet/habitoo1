import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  redirect,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import {
  STALE_EVENT,
  installStaleChunkHandler,
  setIntendedHref,
} from "@/lib/stale-chunk-reload";

import appCss from "../styles.css?url";
import appFont from "@/assets/fonts/onest.woff2?url";
import { RootError } from "@/components/app/ErrorScreen";
import { Toaster } from "@/components/ui/sonner";
import { PublicTrackers } from "@/components/marketing/PublicTrackers";
import { getCurrentHostname } from "@/lib/current-host";
import { getCrmUrl, isCrmPath, isPublicHostname } from "@/lib/host";
import { CRM_THEME_BOOTSTRAP } from "@/hooks/theme-bootstrap";

const PublicNotFound = lazy(() => import("@/components/marketing/PublicNotFound"));

function NotFoundComponent() {
  const links = [
    { to: "/", label: "Pagina principală" },
    { to: "/functionalitati", label: "Funcționalități" },
    { to: "/preturi", label: "Prețuri" },
    { to: "/blog", label: "Blog" },
  ] as const;
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // Pe site-ul public, pagina lipsă primește cadrul lui (antet, subsol, culori); în platformă rămâne cea simplă.
  if (!isCrmPath(pathname)) return <Suspense fallback={null}><PublicNotFound /></Suspense>;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <p className="text-7xl font-bold text-foreground">404</p>
        <h1 className="mt-4 text-xl font-semibold text-foreground">Pagina nu a fost găsită</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Pagina căutată nu există sau a fost mutată.
        </p>
        <nav aria-label="Linkuri utile" className="mt-6 flex flex-wrap justify-center gap-2">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

function StaleVersionBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(true);
    window.addEventListener(STALE_EVENT, on);
    return () => window.removeEventListener(STALE_EVENT, on);
  }, []);
  if (!show) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[100] flex flex-wrap items-center justify-center gap-3 border-b border-border bg-card px-4 py-3 text-sm text-card-foreground shadow-md">
      <span className="font-semibold">A apărut o versiune nouă a aplicației.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Reîncarcă
      </button>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // Domeniile publice (habitoo.ro / www.habitoo.ro) servesc doar marketingul:
  // orice rută CRM/auth este redirectată pe crm.habitoo.ro, cu query + hash.
  beforeLoad: ({ location }) => {
    // Rutele server /lovable/* (webhook-uri email, preview) nu trec prin redirecturi.
    if (location.pathname.startsWith("/lovable/")) return;
    const host = getCurrentHostname();
    if (isPublicHostname(host) && isCrmPath(location.pathname)) {
      throw redirect({
        href: getCrmUrl(
          `${location.pathname}${location.searchStr ?? ""}${location.hash ? `#${location.hash}` : ""}`,
        ),
      });
    }
  },
  head: ({ matches }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "google-site-verification", content: "wJfWVfZiGs4Tl0iih3cb1TotB3Fd1nt86hCkmqohNus" },
      ...(matches.some(m => m.pathname.startsWith('/o/')) ? [] : [{ name: "author", content: "Habitoo" }]),
      ...(matches.some(m => m.pathname.startsWith('/o/')) ? [] : [
      // Sitewide default — folosit doar de paginile fără titlu propriu.
      // Paginile publice își definesc titlul prin publicHead().
      { title: "Habitoo CRM — CRM imobiliar pentru agenții din România" },
      {
        name: "description",
        content:
          "Habitoo CRM organizează proprietățile, clienții, cererile și lead-urile agenției tale, cu matching automat, pipeline vizual, calendar și rapoarte. Creează agenția în câteva minute.",
      },
      { property: "og:title", content: "Habitoo CRM — CRM imobiliar pentru agenții din România" },
      {
        property: "og:description",
        content:
          "Habitoo CRM organizează proprietățile, clienții, cererile și lead-urile agenției tale, cu matching automat, pipeline vizual, calendar și rapoarte. Creează agenția în câteva minute.",
      },
      ]),
      // Doar ruta rădăcină potrivită = URL inexistent (404 global).
      ...(matches.length === 1
        ? [
            { title: "Pagina nu a fost găsită — Habitoo CRM" },
            { name: "robots", content: "noindex" },
          ]
        : []),
    ],
    links: [
      // FN1: fontul interfeței vine din proiect, pe orice pagină; preîncărcat ca textul să nu aștepte foaia de stil.
      { rel: "preload", as: "font", type: "font/woff2", href: appFont, crossOrigin: "anonymous" as const },
      {
        rel: "stylesheet",
        href: appCss,
      },
      ...(matches.some(m => m.pathname.startsWith('/o/')) ? [{ rel: "icon", href: "data:," }] : [{ rel: "icon", href: "/favicon.png", type: "image/png", sizes: "64x64" }, { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" }]),
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: RootError,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ro" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CRM_THEME_BOOTSTRAP }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const neutral = useRouterState({ select: state => state.location.pathname.startsWith('/o/') });
  const router = useRouter();
  useEffect(() => {
    installStaleChunkHandler();
    return router.subscribe("onBeforeLoad", (e) => {
      setIntendedHref(window.location.origin + e.toLocation.href);
    });
  }, [router]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster position="top-right" richColors />
      <StaleVersionBanner />
      {!neutral && <PublicTrackers />}
    </QueryClientProvider>
  );
}
