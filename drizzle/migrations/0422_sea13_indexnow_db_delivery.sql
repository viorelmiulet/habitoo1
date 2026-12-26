-- SEA13: IndexNow deliveries leave from the database (pg_net), not from the app hosting's shared egress IP.
-- Additive only: one internal table and two service-role functions. No key is stored here.

CREATE TABLE public.seo_indexnow_requests (
  request_id bigint PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.seo_indexnow_requests IS 'pg_net request ids created by seo_indexnow_post; lets seo_indexnow_response refuse every other response in net._http_response. Reached only through those two functions.';
ALTER TABLE public.seo_indexnow_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seo_indexnow_requests FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.seo_indexnow_post(_endpoint text, _body jsonb) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _urls jsonb := _body -> 'urlList';
  _id bigint;
BEGIN
  IF _endpoint IS NULL OR _endpoint NOT IN ('https://api.indexnow.org/indexnow', 'https://www.bing.com/indexnow') THEN
    RAISE EXCEPTION 'indexnow: endpoint not allowed';
  END IF;
  IF _body IS NULL OR (_body ->> 'host') IS DISTINCT FROM 'www.habitoo.ro' THEN
    RAISE EXCEPTION 'indexnow: host not allowed';
  END IF;
  IF _urls IS NULL OR jsonb_typeof(_urls) <> 'array' OR jsonb_array_length(_urls) = 0 THEN
    RAISE EXCEPTION 'indexnow: urlList missing';
  END IF;
  IF jsonb_array_length(_urls) > 1000 THEN
    RAISE EXCEPTION 'indexnow: too many urls';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_urls) AS e(item)
    WHERE jsonb_typeof(e.item) <> 'string' OR NOT starts_with(e.item #>> '{}', 'https://www.habitoo.ro/')
  ) THEN
    RAISE EXCEPTION 'indexnow: url outside the site';
  END IF;
  DELETE FROM public.seo_indexnow_requests WHERE created_at < now() - interval '1 day';
  -- pg_net accepts only the exact "application/json" content type for a JSON body; the body itself is sent as UTF-8.
  _id := net.http_post(
    url := _endpoint,
    body := _body,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 8000
  );
  INSERT INTO public.seo_indexnow_requests(request_id) VALUES (_id) ON CONFLICT (request_id) DO NOTHING;
  RETURN _id;
END;
$$;

CREATE FUNCTION public.seo_indexnow_response(_id bigint)
RETURNS TABLE(arrived boolean, status integer, retry_after text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.seo_indexnow_requests q WHERE q.request_id = _id) THEN
    RAISE EXCEPTION 'indexnow: unknown request';
  END IF;
  RETURN QUERY
    SELECT true, r.status_code,
      (SELECT h.value FROM jsonb_each_text(coalesce(r.headers, '{}'::jsonb)) AS h(key, value) WHERE lower(h.key) = 'retry-after' LIMIT 1)
    FROM net._http_response r WHERE r.id = _id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::integer, NULL::text;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.seo_indexnow_post(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seo_indexnow_response(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seo_indexnow_post(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.seo_indexnow_response(bigint) TO service_role;