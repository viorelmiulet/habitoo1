import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: [
      "src/components/app/PropertyPortalTextEditor.test.tsx",
      "src/components/app/property-portal-grid.test.ts",
      "src/lib/property-portal-texts.server.test.ts",
      "src/lib/property-portal-texts-db.test.ts",
      "src/lib/ai/description/description.test.ts",
      "src/lib/ai/description/portal-generation.test.ts",
    ],
    testTimeout: 15000,
  },
});
