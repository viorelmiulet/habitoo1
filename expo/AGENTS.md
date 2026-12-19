# Habitoo phone app

- Expo Router + NativeWind; screens read and change data only through `useStore()` (`lib/store.tsx`), which calls the generated operations in `lib/api.gen.ts`; shapes and labels in `lib/data.ts`, pure time rules in `lib/schedule.ts` (`bun test`). Why: one seam between screens and the CRM.
- CRM data reaches the phone only via `apiHandlers` operations under `src/routes/api/public/mobile/` (schemas in `src/lib/api-schemas/mobile.ts`, shared reads in `src/lib/mobile-api.server.ts`), always through the caller's client so RLS decides; leads and viewings add the CRM's own-view filter (`ownLeadsFilter`). Why: installed builds depend on a stable contract and the same access rules as the web CRM.
- Sign-in is Supabase Auth email + password (`lib/supabase-auth.ts`), required at launch via `Stack.Protected`; no sign-up in the app. Why: agents use the accounts created on the site.
- Links to web pages come from `getMobileLinks`, never a hardcoded host. Why: store builds must open the published site.
- Copy is Romanian; brand tokens (navy, brass, Manrope) live in `global.css`, `lib/theme.ts` and `tailwind.config.ts`. Why: match the Habitoo CRM identity.
