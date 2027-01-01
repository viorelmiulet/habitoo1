-- RZ2B: formularul „Contract de rezervare” există, deci șablonul Habitoo al tipului devine activ.
-- Un singur rând (șablonul platformei); textul lui, contractele și șabloanele agențiilor rămân neatinse.
UPDATE public.contract_templates
   SET is_active = true
 WHERE organization_id IS NULL
   AND standard_code = 'rz2_reservation'
   AND is_active = false;