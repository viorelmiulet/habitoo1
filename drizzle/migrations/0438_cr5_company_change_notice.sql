-- CR5: verificarea periodică a firmei la ANAF. Amprenta diferențelor despre care adminul agenției a fost deja
-- anunțat (sau pe care le-a văzut la „Reîncarcă datele din ANAF”), ca aceeași diferență să dea o singură notificare.
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS company_change_notice text;
COMMENT ON COLUMN public.organizations.company_change_notice IS 'CR5: amprenta diferențelor față de ANAF deja anunțate adminului agenției; null când nu există diferențe. Scrisă doar de server.';