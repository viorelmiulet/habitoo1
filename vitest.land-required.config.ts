import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: [
      "src/lib/property-land-required.test.ts",
      "src/components/app/tests/property-land-fields.test.tsx",
      "src/lib/portals/vrexa/mapper.test.ts",
      "src/lib/portals/lacheie/tests/mapper.test.ts",
    ],
    testTimeout: 15000,
  },
});
