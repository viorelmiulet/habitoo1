-- Anunțurile dintr-un ansamblu își aleg portalurile ca orice anunț; bifa de la ansamblu rămâne o selecție separată.
DROP TRIGGER IF EXISTS guard_development_portal_choice ON public.portal_publications;
DROP FUNCTION IF EXISTS public.guard_development_portal_choice();