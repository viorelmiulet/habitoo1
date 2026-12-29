// Verificarea răspunsurilor la lead-uri pe modelul real (HA3). Rulează numai la cerere: `bun run eval:leads`. Nu este în suita obișnuită.
import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: "node", include: ["src/lib/ai/lead-assist/lead-eval/*.eval.ts"], testTimeout: 300000, fileParallelism: false, sequence: { concurrent: false } },
});
