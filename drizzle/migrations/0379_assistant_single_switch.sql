-- Asistentul AI unic: comutatorul `ai_assistant` preia cele patru funcții vechi
-- (ai_manager, ai_crm, ai_marketing, ai_assistant). Lipsa unui rând înseamnă
-- „activ”, deci se corectează doar rândurile `ai_assistant` oprite explicit la
-- agențiile care aveau activă cel puțin una dintre celelalte trei funcții.
UPDATE public.organization_ai_features AS a
SET enabled = true
WHERE a.feature_key = 'ai_assistant'
  AND a.enabled = false
  AND (
    SELECT count(*)
    FROM public.organization_ai_features AS o
    WHERE o.organization_id = a.organization_id
      AND o.feature_key IN ('ai_manager', 'ai_crm', 'ai_marketing')
      AND o.enabled = false
  ) < 3;