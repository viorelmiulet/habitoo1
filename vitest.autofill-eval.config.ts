// Verificarea „Completează cu AI” pe modelul real (HA4). Rulează numai la cerere: `bun run eval:autofill`. Nu este în suita obișnuită.
import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: "node", include: ["src/lib/ai/listing-autofill/listing-eval/*.eval.ts"], testTimeout: 300000, fileParallelism: false, sequence: { concurrent: false } },
});
