import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RoutePending } from "@/components/app/LoadingState";
import { RouteError } from "@/components/app/ErrorScreen";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    // Rutele cu loader arată un skeleton, nu un ecran gol, dacă datele întârzie.
    defaultPendingComponent: RoutePending,
    defaultPendingMs: 300,
    // WB5: o pagină care cade arată ecranul de eroare în română, în cadrul ei, nu textul implicit al routerului.
    defaultErrorComponent: RouteError,
  });

  return router;
};
