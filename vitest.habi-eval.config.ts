// Evaluarea lui Habi pe modelul real (HA2v). Rulează numai la cerere: `bun run eval:habi`. Nu este în suita obișnuită.
import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: "node", include: ["src/lib/ai/assistant/habi-eval/*.eval.ts"], testTimeout: 420000, fileParallelism: false, sequence: { concurrent: false } },
});
