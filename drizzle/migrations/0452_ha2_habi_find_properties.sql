-- HA2 — căutarea de anunțuri a lui Habi.
-- Rulează cu drepturile utilizatorului (security invoker): vede exact rândurile pe care i le arată lista Proprietăți.
-- Agenția se dă explicit, în plus față de regulile de acces. Textele se compară fără diacritice și fără semne,
-- iar totalul se numără pe toate rândurile găsite, nu doar pe cele întoarse. Funcția doar citește.
create or replace function public.ai_find_properties(_org uuid, _f jsonb)
returns jsonb
language sql
stable
security invoker
set search_path to 'public'
as $$
  with f as (
    select
      nullif(public.ro_normalize_name(_f->>'query'), '') as q,
      nullif(public.ro_normalize_name(_f->>'zone'), '') as zone,
      nullif(public.ro_normalize_name(_f->>'reference'), '') as ref,
      nullif(public.ro_normalize_name(_f->>'development'), '') as dev,
      nullif(_f->>'developmentId', '')::uuid as dev_id,
      nullif(_f->>'transaction', '') as tx,
      nullif(_f->>'status', '') as status,
      case when jsonb_typeof(_f->'propertyTypes') = 'array' and jsonb_array_length(_f->'propertyTypes') > 0
        then array(select jsonb_array_elements_text(_f->'propertyTypes')) end as types,
      nullif(_f->>'roomsMin', '')::int as rooms_min,
      nullif(_f->>'roomsMax', '')::int as rooms_max,
      nullif(_f->>'minPrice', '')::numeric as price_min,
      nullif(_f->>'maxPrice', '')::numeric as price_max,
      nullif(_f->>'surfaceMin', '')::numeric as surface_min,
      nullif(_f->>'surfaceMax', '')::numeric as surface_max,
      coalesce(nullif(_f->>'mine', '')::boolean, false) as mine,
      coalesce(nullif(_f->>'includeDevelopmentUnits', '')::boolean, false) as with_units,
      least(greatest(coalesce(nullif(_f->>'limit', '')::int, 10), 1), 20) as lim
  ),
  base as (
    select
      p.id, p.reference, p.title, p.property_type, p.transaction_kind, p.status, p.rooms, p.floor, p.floor_label,
      p.city, p.district, p.development_id, p.assigned_to, p.public_slug, p.publish_status, p.archived_at, p.updated_at,
      d.name as development_name,
      coalesce(p.usable_surface, p.surface) as surface,
      case f.tx
        when 'rent' then coalesce(p.rent_price, case when p.transaction_kind::text = 'rent' then p.price end)
        when 'sale' then coalesce(p.sale_price, case when p.transaction_kind::text = 'sale' then p.price end)
        else p.price
      end as shown_price,
      case f.tx
        when 'rent' then coalesce(p.rent_currency, p.currency)
        when 'sale' then coalesce(p.sale_currency, p.currency)
        else p.currency
      end as shown_currency,
      -- Ca lista Proprietăți: unitățile din ansambluri apar numai la cerere, la un ansamblu anume sau la o referință.
      (p.development_id is null or f.with_units or f.dev_id is not null or f.dev is not null or f.ref is not null) as visible
    from public.properties p
    cross join f
    left join public.developments d on d.id = p.development_id
    where p.organization_id = _org
      and p.deleted_at is null
      and (case when f.status is null then p.status::text <> 'archived' else p.status::text = f.status end)
      and (f.tx is null or p.transaction_kind::text = f.tx or (f.tx = 'sale' and p.for_sale is true) or (f.tx = 'rent' and p.for_rent is true))
      and (f.types is null or p.property_type = any (f.types))
      and (f.rooms_min is null or p.rooms >= f.rooms_min)
      and (f.rooms_max is null or p.rooms <= f.rooms_max)
      and (f.surface_min is null or coalesce(p.usable_surface, p.surface) >= f.surface_min)
      and (f.surface_max is null or coalesce(p.usable_surface, p.surface) <= f.surface_max)
      and (not f.mine or p.assigned_to = auth.uid())
      and (f.dev_id is null or p.development_id = f.dev_id)
      and (f.dev is null or not exists (
        select 1 from unnest(string_to_array(f.dev, ' ')) w where position(w in public.ro_normalize_name(d.name)) = 0))
      and (f.ref is null
        or position(f.ref in public.ro_normalize_name(p.reference)) > 0
        or position(f.ref in public.ro_normalize_name(p.external_reference)) > 0)
      and (f.q is null or not exists (
        select 1 from unnest(string_to_array(f.q, ' ')) w
        where position(w in public.ro_normalize_name(concat_ws(' ', p.title, p.reference, p.address, p.street, p.district, p.city, d.name))) = 0))
      and (f.zone is null or not exists (
        select 1 from unnest(string_to_array(f.zone, ' ')) w
        where position(w in public.ro_normalize_name(concat_ws(' ', p.district, p.city, p.county, p.address, p.street))) = 0))
  ),
  priced as (
    select b.* from base b cross join f
    where (f.price_min is null or b.shown_price >= f.price_min)
      and (f.price_max is null or b.shown_price <= f.price_max)
  )
  select jsonb_build_object(
    'total', (select count(*) from priced where visible),
    'inDevelopments', (select count(*) from priced where not visible),
    'items', coalesce((
      select jsonb_agg(to_jsonb(t))
      from (
        select id, reference, title, property_type, transaction_kind, status, rooms, floor, floor_label, city, district,
               development_id, development_name, assigned_to, public_slug, publish_status, archived_at, updated_at,
               surface, shown_price as price, shown_currency as currency
        from priced
        where visible
        order by updated_at desc, id
        limit (select lim from f)
      ) t
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.ai_find_properties(uuid, jsonb) from public, anon;
grant execute on function public.ai_find_properties(uuid, jsonb) to authenticated, service_role;
