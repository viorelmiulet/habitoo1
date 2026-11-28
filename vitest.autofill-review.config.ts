import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: { environment: "node", include: ["src/lib/ai/listing-autofill/review.test.ts", "src/components/app/ai/ListingAutofillCard.test.tsx"], testTimeout: 15000 },
});