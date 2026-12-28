-- BI4: aceeași cerere de creare (a doua apăsare sau reîncercare) nu poate crea două contracte.
CREATE UNIQUE INDEX IF NOT EXISTS contracts_create_request_uidx
  ON public.contracts (organization_id, ((data->>'createRequestId')))
  WHERE data ? 'createRequestId';