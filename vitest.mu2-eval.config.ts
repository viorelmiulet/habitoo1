// MU2 — cazurile noi ale comparației Muse–Gemini pe modelul real. Rulează numai la cerere: `bun run eval:mu2`.
import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: "node", include: ["src/lib/ai/tests/mu2/*.eval.ts"], testTimeout: 240000, fileParallelism: false, sequence: { concurrent: false } },
});
