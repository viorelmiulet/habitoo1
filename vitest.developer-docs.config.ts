import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: {alias: {"@": new URL("./src", import.meta.url).pathname}},
  test: { setupFiles: ["./src/test/block-real-email.ts"],environment: "node", include: ["tests/developer-docs.test.ts", "tests/partner-developer-docs.test.ts"], testTimeout: 15000},
});