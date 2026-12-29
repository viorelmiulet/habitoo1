import { defineConfig } from "vitest/config";

// CV0: suita de verificare a contractelor și a datelor ANAF. Se rulează separat:
//   bunx vitest run --config vitest.contracts-cv0.config.ts
// Modulele care ating exteriorul sunt înlocuite aici, prin alias, cu fișierele din `src/lib/contracts/cv0/stubs/`.
const stub = (name: string) => new URL(`./src/lib/contracts/cv0/stubs/${name}.ts`, import.meta.url).pathname;

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@tanstack\/react-start$/, replacement: stub("react-start") },
      { find: /^@tanstack\/react-start\/server$/, replacement: stub("react-start-server") },
      { find: /^@\/integrations\/supabase\/client\.server$/, replacement: stub("client-server") },
      { find: /^@\/integrations\/supabase\/auth-middleware$/, replacement: stub("auth-middleware") },
      { find: /^@lovable\.dev\/email-js$/, replacement: stub("email-js") },
      { find: /^@\/lib\/email-templates\/send-email$/, replacement: stub("send-email") },
      { find: /^@\/lib\/ai\/providers\/registry\.server$/, replacement: stub("ai-registry") },
      { find: /^@\/lib\/ai\/providers\/fallback\.server$/, replacement: stub("ai-fallback") },
      { find: /^@\/lib\/ai\/usage\/tracking\.server$/, replacement: stub("ai-usage") },
      { find: /^@\/lib\/ai\/features\/features\.server$/, replacement: stub("ai-features") },
      { find: /^@\/lib\/portals\/imospot-key-request\.server$/, replacement: stub("imospot") },
      { find: "@", replacement: new URL("./src", import.meta.url).pathname },
    ],
  },
  test: {
    setupFiles: ["./src/test/block-real-email.ts"].concat("./src/lib/contracts/cv0/mocks.ts"),
    environment: "node",
    include: ["src/lib/contracts/cv0/*.cv0.ts"],
    testTimeout: 60000,
    hookTimeout: 120000,
    fileParallelism: false,
  },
});
