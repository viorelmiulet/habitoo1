import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    environment: "node",
    include: [
      "src/lib/portals/tests/location-privacy.test.ts",
      "src/lib/portals/tests/primulanunt-mapper.test.ts",
      "src/lib/portals/tests/romimo-mapper.test.ts",
      "src/lib/portals/housera/mapper.test.ts",
      "src/lib/portals/imove/mapper.test.ts",
      "src/lib/portals/vrexa/mapper.test.ts",
    ],
    testTimeout: 15000,
  },
});