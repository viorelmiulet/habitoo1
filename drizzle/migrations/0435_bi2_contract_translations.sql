-- BI2: traduceri păstrate ale textelor de contract cu marcaje (fără valori din contracte).
CREATE TABLE public.contract_translations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_hash text NOT NULL,
  language text NOT NULL,
  prompt_version integer NOT NULL,
  segments jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contract_translations_key UNIQUE (source_hash, language, prompt_version)
);

REVOKE ALL ON public.contract_translations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.contract_translations TO service_role;

-- Fără politici: numai serverul (service_role) citește și scrie.
ALTER TABLE public.contract_translations ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.contract_translations IS
  'BI2: traducerile paragrafelor de contract, după amprenta textului cu marcaje, limbă și versiunea instrucțiunii. Nu conține valori din contracte sau texte scrise liber de agent.';