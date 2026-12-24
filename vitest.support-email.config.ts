import { defineConfig } from "vitest/config";

// Run handler mocks without the application's server-function transport transform.
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: "node", include: ["src/lib/support-ticket-email.handler-test.ts"], testTimeout: 15000 },
});
