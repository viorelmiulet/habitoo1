-- DA4: descrierea publică DealAlert spune unde apar anunțurile. Nu schimbă nimic dacă propoziția veche nu mai există.
UPDATE public.dynamic_feed_portals
SET public_description = replace(
  public_description,
  'Fiecare anunț va apărea cu numele și datele de contact ale agenției tale.',
  'Anunțurile vor apărea pe site-ul și în aplicațiile DealAlert, în asistentul DealAlert de pe WhatsApp și în conectorul DealAlert pentru ChatGPT și Claude, cu pozele, numele și datele de contact ale agenției și ale agentului.'
)
WHERE slug = 'dealalert'
  AND position('Fiecare anunț va apărea cu numele și datele de contact ale agenției tale.' in public_description) > 0;