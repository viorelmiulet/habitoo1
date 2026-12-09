import {defineConfig} from 'vitest/config';
import {fileURLToPath} from 'node:url';
export default defineConfig({resolve:{alias:{'@':fileURLToPath(new URL('./src',import.meta.url))}},test:{ setupFiles: ["./src/test/block-real-email.ts"],include:['src/lib/portals/storia/investment.test.ts','src/lib/portals/storia/investment-db.test.ts','src/lib/portals/storia/investment-readiness.test.ts','src/lib/portals/storia/investment-readiness-functions.test.ts','src/components/app/developments/DevelopmentPublishing.test.tsx'],testTimeout:15000,hookTimeout:15000}});
