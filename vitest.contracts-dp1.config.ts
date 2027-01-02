import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    setupFiles: ["./src/test/block-real-email.ts"],
    environment: "node",
    include: [
      "src/lib/contracts/co-parties.test.ts",
      "src/lib/contracts/co-parties.server.test.ts",
      "src/lib/contracts/sign-confirmation.server.test.ts",
      "src/components/app/contracts/NewContractDialog.second-person.test.tsx",
    ],
    testTimeout: 15000,
  },
});
