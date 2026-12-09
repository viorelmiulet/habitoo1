import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { setupFiles: ["./src/test/block-real-email.ts"],
    include: ["src/hooks/use-theme.test.tsx", "src/hooks/theme-bootstrap.test.ts", "src/components/app/AppSidebar.render.test.tsx", "src/components/marketing/PublicThemeSwitch.test.tsx"],
    testTimeout: 15000,
  },
});