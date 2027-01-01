# Database migrations

- SECURITY DEFINER functions: `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, then `GRANT EXECUTE` only to callers (PUBLIC includes both roles, so revoking from them alone changes nothing); internal, cron and queue functions are `service_role` only; an `anon` grant needs a reasoned entry in the allowlist of `src/test/sec1-function-grants.test.ts`. New functions get no default EXECUTE for PUBLIC or `anon`, so public RPCs and RLS helpers on anon-readable tables spell out their grant. Why: SEC1, inbox search was callable without sign-in.
