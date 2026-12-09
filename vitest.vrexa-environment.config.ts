import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: ["src/lib/portals/vrexa/environment.test.ts", "src/lib/portals/tests/agency-portal-setup.test.ts", "src/components/app/VrexaEnvironmentField.test.tsx"],
    testTimeout: 15000,
  },
});