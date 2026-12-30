ALTER TABLE public.ai_model_settings
  ADD COLUMN text_provider text NOT NULL DEFAULT 'gemini',
  ADD COLUMN muse_model text,
  ADD COLUMN muse_tested_model text,
  ADD COLUMN muse_tested_at timestamptz;
ALTER TABLE public.ai_model_settings
  ADD CONSTRAINT ai_model_settings_text_provider CHECK (text_provider IN ('gemini', 'muse')),
  ADD CONSTRAINT ai_model_settings_muse_standard CHECK (muse_model IS NULL OR muse_model !~* 'contributor');
COMMENT ON COLUMN public.ai_model_settings.text_provider IS 'MU1 — furnizorul funcțiilor AI de text: gemini (implicit) sau muse; contractele și actele rămân mereu pe Gemini';
COMMENT ON COLUMN public.ai_model_settings.muse_model IS 'MU1 — modelul Muse (Meta Model API), numai din nivelul Standard; NULL = cel implicit';
COMMENT ON COLUMN public.ai_model_settings.muse_tested_model IS 'MU1 — modelul Muse pentru care a reușit ultimul test din SuperAdmin; Muse se poate porni doar cu el';