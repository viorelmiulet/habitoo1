CREATE TRIGGER property_portal_texts_partner_sync
AFTER INSERT OR UPDATE OR DELETE ON public.property_portal_texts
FOR EACH ROW EXECUTE FUNCTION public.partner_api_enqueue_from_row();