import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    include: ["src/hooks/use-external-file-drop.test.tsx", "src/lib/property-photo-files.test.ts", "src/components/app/property-photo-drop.test.tsx"],
    testTimeout: 15000,
  },
});