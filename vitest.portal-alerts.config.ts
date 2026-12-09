import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], include: ["src/lib/daily-brief/tests/portal-alerts-sql.test.ts", "src/lib/portals/failure-notification.test.ts", "src/lib/portals/vrexa/publish.test.ts", "src/lib/portals/housera/events.test.ts", "src/lib/portals/publish-jobs.test.ts", "src/components/app/PortalFailureDetails.test.tsx"], testTimeout: 15000 },
});