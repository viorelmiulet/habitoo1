import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: "node", include: ["src/lib/video-narration*.test.ts", "src/lib/property-video.test.ts"] },
});