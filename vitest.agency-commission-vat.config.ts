import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    setupFiles: ["./src/test/block-real-email.ts"],
    include: ["src/lib/agency-commission-defaults-db.test.ts", "src/lib/settings-tabs.test.ts"],
    testTimeout: 15000,
    hookTimeout: 30000,
    maxWorkers: 2,
  },
});