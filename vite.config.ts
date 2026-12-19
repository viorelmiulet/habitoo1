// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
/// <reference types="vitest/config" />
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";

import { apiContractPlugin } from "./scripts/api-contract";

Object.assign(process.env, loadEnv(process.env["NODE_ENV"] ?? "development", process.cwd(), ""));

export default defineConfig({
  vite: {
    // Generează clientul tipizat al aplicației de telefon din rutele declarate cu apiHandlers.
    plugins: [apiContractPlugin()],
    // Permite testarea locală a separării de domenii (site public vs subdomeniul CRM).
    server: { allowedHosts: ["habitoo.ro", "www.habitoo.ro", "crm.habitoo.ro"] },
    // Niciun test nu trimite emailuri reale: orice trimitere nesimulată pică testul.
    test: { setupFiles: ["./src/test/block-real-email.ts"] },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
