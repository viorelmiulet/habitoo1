import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    setupFiles: ["./src/test/block-real-email.ts"],
    environment: "node",
    include: [
      "src/lib/contracts/manual-rental.test.ts",
      "src/components/app/contracts/NewContractDialog.manual-rental.test.tsx",
    ],
    testTimeout: 15000,
  },
});
