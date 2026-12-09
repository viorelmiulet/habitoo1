import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: [
      "src/lib/property-duplicate.test.ts",
      "src/lib/property-duplicate.functions.test.ts",
      "src/components/app/properties/ClonePropertyMenuItem.test.tsx",
    ],
    testTimeout: 15000,
  },
});
