-- CR1 (D01): numărul tipărit al unui contract este unic pe agenție, tip, serie și număr
-- (contracts_c2_document_number_uidx). Indexul vechi, unic doar pe agenție și număr, refuza numărul 1
-- al celui de-al doilea tip de contract. Nu se schimbă niciun rând.
DROP INDEX IF EXISTS public.contracts_org_contract_number_uidx;