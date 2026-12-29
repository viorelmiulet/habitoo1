-- TV3: sediul social complet al agenției, așa cum vine de la ANAF, separat de orașul și adresa biroului.
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS registered_seat text;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS registered_city text;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS registered_county text;
COMMENT ON COLUMN public.organizations.registered_seat IS 'TV3: sediul social complet de la ANAF (stradă, număr, detalii, localitate, județ, cod poștal), într-o singură formă. Scris numai de server.';
COMMENT ON COLUMN public.organizations.registered_city IS 'TV3: localitatea sediului social, din răspunsul ANAF; separată de orașul biroului (city).';
COMMENT ON COLUMN public.organizations.registered_county IS 'TV3: județul sediului social, din răspunsul ANAF; separat de județul biroului (county).';
COMMENT ON COLUMN public.organizations.registered_address IS 'Strada și numărul sediului social, trimise separat către portaluri și API. Sediul complet este în registered_seat.';

CREATE OR REPLACE FUNCTION public.guard_org_registered_seat()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $fn$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.registered_seat := NULL;
      NEW.registered_city := NULL;
      NEW.registered_county := NULL;
    ELSIF NEW.registered_seat IS DISTINCT FROM OLD.registered_seat
       OR NEW.registered_city IS DISTINCT FROM OLD.registered_city
       OR NEW.registered_county IS DISTINCT FROM OLD.registered_county THEN
      RAISE EXCEPTION 'Sediul social vine de la ANAF și nu poate fi modificat.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS t_org_registered_seat ON public.organizations;
CREATE TRIGGER t_org_registered_seat BEFORE INSERT OR UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.guard_org_registered_seat();

-- Regula din `src/lib/company-seat.ts`, pentru răspunsurile ANAF păstrate. Funcțiile se șterg la sfârșit.
CREATE OR REPLACE FUNCTION public.tv3_lower(_t text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT translate(lower(_t), 'ĂÂÎȘȚ', 'ăâîșț')
$fn$;
CREATE OR REPLACE FUNCTION public.tv3_upper(_t text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT translate(upper(_t), 'ăâîșț', 'ĂÂÎȘȚ')
$fn$;
CREATE OR REPLACE FUNCTION public.tv3_fold(_t text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT translate(public.tv3_lower(_t), 'ăâîșț', 'aaist')
$fn$;
CREATE OR REPLACE FUNCTION public.tv3_tidy(_t text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT btrim(regexp_replace(translate(coalesce(_t, ''), 'ŞşŢţ', 'ȘșȚț'), '\s+', ' ', 'g'))
$fn$;

-- „ROȘIORI DE VEDE” → „Roșiori de Vede”; fiecare parte a unui nume cu cratimă primește majusculă.
CREATE OR REPLACE FUNCTION public.tv3_title(_t text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  _out text := '';
  _word text := '';
  _ch text;
  _first boolean := true;
  _i integer;
  _src text := public.tv3_lower(_t) || ' ';
BEGIN
  FOR _i IN 1..length(_src) LOOP
    _ch := substr(_src, _i, 1);
    IF _ch ~ '[\s\-.,/()''"0-9]' THEN
      IF _word <> '' THEN
        IF NOT _first AND _word IN ('de', 'din', 'la', 'cu', 'pe', 'sub', 'lui') THEN
          _out := _out || _word;
        ELSE
          _out := _out || public.tv3_upper(substr(_word, 1, 1)) || substr(_word, 2);
        END IF;
        _first := false;
        _word := '';
      END IF;
      _out := _out || _ch;
    ELSE
      _word := _word || _ch;
    END IF;
  END LOOP;
  RETURN left(_out, length(_out) - 1);
END;
$fn$;

-- O bucată a adresei (între virgule): prescurtări cu literă mică, cuvintele scrise numai cu majuscule în forma obișnuită.
CREATE OR REPLACE FUNCTION public.tv3_part(_part text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  _text text := _part;
  _short text;
  _tokens text[];
  _token text;
  _m text[];
  _word text;
  _lower text;
  _out text[] := '{}';
  _i integer;
BEGIN
  FOREACH _short IN ARRAY ARRAY['nr', 'bl', 'sc', 'et', 'ap'] LOOP
    _text := regexp_replace(_text, '(^|[\s.,])' || _short || '(\.\s*|\s+)(?=\S)', '\1' || _short || '. ', 'gi');
  END LOOP;
  _tokens := string_to_array(_text, ' ');
  FOR _i IN 1..coalesce(array_length(_tokens, 1), 0) LOOP
    _token := _tokens[_i];
    _m := regexp_match(_token, '^([^\s0-9.,/()]+)(\.?)$');
    IF _m IS NULL THEN
      _out := _out || _token;
      CONTINUE;
    END IF;
    _word := _m[1];
    _lower := public.tv3_lower(_word);
    IF _lower = ANY (ARRAY[
      'nr', 'bl', 'bloc', 'sc', 'scara', 'et', 'etaj', 'ap', 'apartament', 'apartamentul', 'camera', 'cam', 'compartiment', 'compartimentul',
      'birou', 'biroul', 'corp', 'corpul', 'parter', 'mansarda', 'mansardă', 'demisol', 'subsol', 'lot', 'lotul', 'parcela', 'tarla',
      'spatiu', 'spațiu', 'spatiul', 'spațiul', 'modul', 'modulul', 'hala', 'cladire', 'clădire', 'cladirea', 'clădirea',
      'incapere', 'încăpere', 'incaperea', 'încăperea', 'tronson', 'tronsonul']) THEN
      _out := _out || (_lower || _m[2]);
    ELSIF _word <> public.tv3_upper(_word) OR _word = _lower THEN
      _out := _out || _token;
    ELSIF _i > 1 AND _lower IN ('de', 'din', 'la', 'cu', 'pe', 'sub', 'lui') THEN
      _out := _out || (_lower || _m[2]);
    ELSIF length(_word) >= 3 THEN
      _out := _out || (public.tv3_title(_word) || _m[2]);
    ELSE
      _out := _out || _token;
    END IF;
  END LOOP;
  RETURN array_to_string(_out, ' ');
END;
$fn$;

-- Sediul complet, localitatea și județul lui, din adresa, localitatea, județul și codul poștal ale unui răspuns păstrat.
CREATE OR REPLACE FUNCTION public.tv3_company_seat(_address text, _city text, _county text, _postal text)
RETURNS TABLE (seat text, seat_city text, seat_county text)
LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  _unit constant text := '^(mun\.?|municipiul|or[sșȘ]\.?|ora[sșȘ](ul)?|com\.?|comuna|sat)\s+';
  _county_prefix constant text := '^(jud\.?|jude[tțȚ]ul)\s+';
  _street text[] := '{}';
  _sector text;
  _bucharest boolean := false;
  _text_city text;
  _text_county text;
  _part text;
  _m text[];
  _c text;
  _county_raw text;
  _postal_text text;
  _village text;
  _commune text;
  _name text;
  _place text;
  _stored text;
  _county_out text;
BEGIN
  FOREACH _part IN ARRAY string_to_array(public.tv3_tidy(_address), ',') LOOP
    _part := btrim(_part);
    CONTINUE WHEN _part = '';
    _m := regexp_match(_part, '^sector(ul)?\s*(\d)$', 'i');
    IF _m IS NOT NULL THEN
      _sector := coalesce(_sector, _m[2]);
      _bucharest := true;
    ELSIF public.tv3_fold(_part) ~ '^(municipiul\s+)?bucure\S*$' THEN
      _bucharest := true;
    ELSIF _part ~* _county_prefix THEN
      _text_county := coalesce(_text_county, btrim(regexp_replace(_part, _county_prefix, '', 'i')));
    ELSIF _part ~* '^(mun\.?|municipiul|or[sșȘ]\.?|ora[sșȘ](ul)?|com\.?|comuna|sat(ul)?|loc\.?|localitatea)\s+' THEN
      _text_city := coalesce(_text_city, _part);
    ELSE
      _street := _street || public.tv3_part(_part);
    END IF;
  END LOOP;
  _c := coalesce(nullif(public.tv3_tidy(_city), ''), _text_city, '');
  _county_raw := btrim(regexp_replace(coalesce(nullif(public.tv3_tidy(_county), ''), _text_county, ''), _county_prefix, '', 'i'));
  _postal_text := CASE WHEN btrim(coalesce(_postal, '')) ~ '^\d{6}$' THEN 'cod poștal ' || btrim(_postal) END;

  IF _bucharest OR public.tv3_fold(_c) LIKE '%bucure%' OR public.tv3_fold(_county_raw) LIKE '%bucure%' OR _c ~* '^sector(ul)?\s*\d' THEN
    IF coalesce(array_length(_street, 1), 0) = 0 THEN RETURN; END IF;
    seat := array_to_string(ARRAY['București', CASE WHEN _sector IS NOT NULL THEN 'Sector ' || _sector END] || _street || ARRAY[_postal_text], ', ');
    seat_city := 'București';
    seat_county := 'București';
    RETURN NEXT;
    RETURN;
  END IF;

  IF _c <> '' THEN
    _m := regexp_match(_c, '^(.+?)[\s,]+(?:com\.?|comuna)\s+(.+)$', 'i');
    IF _m IS NOT NULL THEN
      _village := public.tv3_title(btrim(regexp_replace(_m[1], _unit, '', 'i')));
      _commune := public.tv3_title(btrim(_m[2]));
      IF _village <> '' AND _commune <> '' AND public.tv3_fold(_village) <> public.tv3_fold(_commune) THEN
        _place := 'sat ' || _village || ', com. ' || _commune;
        _stored := _village || ', com. ' || _commune;
      ELSE
        _name := coalesce(nullif(_commune, ''), nullif(_village, ''));
      END IF;
    ELSE
      _name := nullif(public.tv3_title(btrim(regexp_replace(_c, _unit, '', 'i'))), '');
    END IF;
  END IF;
  _place := coalesce(_place, _name);
  _stored := coalesce(_stored, _name);
  _county_out := nullif(public.tv3_title(_county_raw), '');
  IF coalesce(array_length(_street, 1), 0) = 0 AND _place IS NULL THEN RETURN; END IF;
  seat := array_to_string(_street || ARRAY[_place, CASE WHEN _county_out IS NOT NULL THEN 'jud. ' || _county_out END, _postal_text], ', ');
  seat_city := _stored;
  seat_county := _county_out;
  RETURN NEXT;
END;
$fn$;

-- Completarea pentru agențiile existente, din ultimul răspuns ANAF păstrat; fără anunțuri și fără a atinge updated_at.
-- Orașul, județul, codul poștal și adresa biroului rămân neatinse; un sediu deja completat nu se rescrie.
DO $do$
DECLARE
  _touch boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.organizations'::regclass AND tgname = 't_org' AND NOT tgisinternal
  ) INTO _touch;
  IF _touch THEN ALTER TABLE public.organizations DISABLE TRIGGER t_org; END IF;

  UPDATE public.organizations o
     SET registered_seat = s.seat, registered_city = s.seat_city, registered_county = s.seat_county
    FROM public.company_lookup_cache c
   CROSS JOIN LATERAL public.tv3_company_seat(c.result->>'address', c.result->>'city', c.result->>'county', c.result->>'postalCode') s
   WHERE c.found
     AND jsonb_typeof(c.result) = 'object'
     AND c.cui = regexp_replace(regexp_replace(upper(coalesce(o.cui, '')), '[\s.\-]', '', 'g'), '^RO', '')
     AND o.registered_seat IS NULL
     AND s.seat IS NOT NULL;

  IF _touch THEN ALTER TABLE public.organizations ENABLE TRIGGER t_org; END IF;
END;
$do$;

DROP FUNCTION public.tv3_company_seat(text, text, text, text);
DROP FUNCTION public.tv3_part(text);
DROP FUNCTION public.tv3_title(text);
DROP FUNCTION public.tv3_tidy(text);
DROP FUNCTION public.tv3_fold(text);
DROP FUNCTION public.tv3_upper(text);
DROP FUNCTION public.tv3_lower(text);
