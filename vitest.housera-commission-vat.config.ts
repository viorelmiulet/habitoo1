import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    setupFiles: ["./src/test/block-real-email.ts"],
    environment: "node",
    include: ["src/lib/portals/housera/mapper.test.ts", "src/lib/portals/housera/listing-commission-vat.test.ts"],
    testTimeout: 15000,
    maxWorkers: 2,
  },
});