import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: ["src/lib/facebook-cleanup.test.ts", "src/lib/acp/report/demand.test.ts", "src/lib/acp/report/pdf.test.ts"],
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});