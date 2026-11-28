import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    include: [
      "src/lib/ai/development-description/research.test.ts",
      "src/lib/ai/development-description/generate.test.ts",
      "src/components/app/developments/DevelopmentDescriptionAiButton.test.tsx",
    ],
    testTimeout: 15000,
  },
});
