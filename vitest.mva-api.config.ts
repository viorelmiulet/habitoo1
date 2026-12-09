import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"], environment: 'node', include: ['src/lib/portals/mvaimobiliare/*.test.ts', 'src/lib/site-feed/mva-activation.test.ts'], testTimeout: 15000 },
});
