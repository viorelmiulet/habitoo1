import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    setupFiles: ["./src/test/block-real-email.ts"],
    include: ["src/components/app/collaboration/CollaborationImport.test.tsx"],
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
