import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RoutePending } from "@/components/app/LoadingState";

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
  });

  return router;
};
