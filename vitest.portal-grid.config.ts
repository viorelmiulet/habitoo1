import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: [
      "src/lib/portals/portal-grid.test.ts",
      "src/components/app/AgencyPortalCatalogCard.layout.test.tsx",
      "src/components/superadmin/PortalsCard.mobile-layout.test.ts",
      "src/lib/portals/tests/agency-portal-setup.test.ts",
      "src/lib/portals/agency-grid-state.test.ts",
    ],
    testTimeout: 15000,
  },
});
