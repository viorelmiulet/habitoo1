import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: "node", include: ["src/lib/lead-pipeline-table.test.ts", "src/components/app/LeadStageTable.test.tsx"], testTimeout: 15000 },
});
