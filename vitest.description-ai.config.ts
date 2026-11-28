import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { include: ["src/lib/ai/description/description.test.ts", "src/components/app/ai/DescriptionAiButton.test.tsx"], testTimeout: 15000 },
});