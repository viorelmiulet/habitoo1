import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: [
      "src/lib/portals/homezz/promotions.test.ts",
      "src/components/app/HomezzAgentsPanel.test.tsx",
      "src/components/app/HomezzPromotionsPanel.test.tsx",
    ],
    testTimeout: 15000,
  },
});
