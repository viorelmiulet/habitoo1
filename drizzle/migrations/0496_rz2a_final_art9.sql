-- RZ2A-final: corectură de scriere aprobată la art. 9 din șablonul Habitoo al contractului de rezervare
-- („inserază” → „inserează”). Niciun alt cuvânt nu se schimbă; copiile agențiilor și contractele nu sunt atinse.
UPDATE public.contract_templates
   SET body = replace(body, 'părțile inserază următoarele clauze penale', 'părțile inserează următoarele clauze penale')
 WHERE organization_id IS NULL
   AND standard_code = 'rz2_reservation'
   AND body LIKE '%părțile inserază următoarele clauze penale%';
