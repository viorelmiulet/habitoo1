import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: [
      "src/lib/portals/promotions/tests/limits.test.ts",
      "src/lib/portals/promotions/tests/allocation.test.ts",
      "src/lib/portals/homezz/promotions.test.ts",
      "src/components/app/PortalPromotionLimitsCard.test.tsx",
      "src/components/app/HomezzAgentsPanel.test.tsx",
    ],
    testTimeout: 15000,
  },
});
