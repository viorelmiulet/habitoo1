# Habitoo phone app

- Expo Router + NativeWind; screens read and change data only through `useStore()` (`lib/store.tsx`); example data in `lib/data.ts`, pure time rules in `lib/schedule.ts` (`bun test`). Why: one seam to swap for live CRM data.
- CRM data reaches the phone only via `apiHandlers` operations under `src/routes/api/public/` with the caller's RLS. Why: installed builds depend on a stable contract and the same access rules as the web CRM.
- Copy is Romanian; brand tokens (navy, brass, Manrope) live in `global.css`, `lib/theme.ts` and `tailwind.config.ts`. Why: match the Habitoo CRM identity.
