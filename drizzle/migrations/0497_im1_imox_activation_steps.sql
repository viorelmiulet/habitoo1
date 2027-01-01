-- IM1: pașii de activare și nota aprobate de imox.ro, în setările portalului. Numai cheile noi; restul setărilor rămân.
UPDATE public.dynamic_feed_portals
SET activation_config = activation_config || jsonb_build_object(
  'activation_steps', jsonb_build_array(
    'Agenția își face cont pe imox.ro și cere verificarea firmei.',
    'După verificare, alege „Habitoo” în contul imox.ro, la „Import anunțuri”.',
    'Administratorul activează imox.ro din Setări → Portaluri.',
    'Fără cont verificat, anunțurile nu pot fi preluate.'
  ),
  'activation_notes', jsonb_build_array(
    'Publicarea pe imox.ro este gratuită. Anunțurile noi și modificările apar în cel mult 6 ore.'
  ),
  'panel_step', 2
)
WHERE slug = 'imox' AND activation_mode = 'portal_confirmation';