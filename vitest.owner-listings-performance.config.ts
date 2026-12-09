import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    environment: "node", testTimeout: 15_000, hookTimeout: 15_000,
    include: ["src/lib/owner-listings-performance.test.ts", "src/lib/owner-listings-timeout.test.ts", "src/components/app/OwnerListingsLoadError.test.tsx", "src/lib/private-listings-places.handler-test.ts"],
  },
});