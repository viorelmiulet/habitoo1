-- Copiile cu watermark se pregătesc în pași mici și durabili, nu într-un singur job de publicare.
CREATE TABLE public.watermark_prepare_jobs (
  property_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'error')),
  attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  total_count integer NOT NULL DEFAULT 0,
  ready_count integer NOT NULL DEFAULT 0,
  unsupported_paths text[] NOT NULL DEFAULT '{}',
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX watermark_prepare_jobs_pending_idx ON public.watermark_prepare_jobs (updated_at) WHERE status = 'pending';
CREATE INDEX watermark_prepare_jobs_org_idx ON public.watermark_prepare_jobs (organization_id);
GRANT ALL ON public.watermark_prepare_jobs TO service_role;
ALTER TABLE public.watermark_prepare_jobs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.watermark_prepare_enqueue(_organization_id uuid, _property_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  _n integer;
begin
  insert into public.watermark_prepare_jobs (property_id, organization_id)
  select p.id, p.organization_id
    from public.properties p
   where p.id = any(_property_ids) and p.organization_id = _organization_id
  on conflict (property_id) do update
     set status = 'pending', attempts = 0, last_error = null, updated_at = now();
  get diagnostics _n = row_count;
  return _n;
end;
$$;

-- Preia joburi; cele cu 5 pași consecutivi fără progres se închid cu eroare.
CREATE OR REPLACE FUNCTION public.claim_watermark_prepare_jobs(_limit integer, _lease_seconds integer)
RETURNS SETOF public.watermark_prepare_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  update public.watermark_prepare_jobs
     set status = 'error', locked_until = null, updated_at = now(),
         last_error = 'Pregătirea copiilor cu watermark s-a oprit de 5 ori fără progres.'
   where status = 'pending' and attempts >= 5 and (locked_until is null or locked_until < now());
  return query
  update public.watermark_prepare_jobs j
     set locked_until = now() + make_interval(secs => greatest(_lease_seconds, 1)),
         attempts = j.attempts + 1,
         updated_at = now()
   where j.property_id in (
     select w.property_id from public.watermark_prepare_jobs w
      where w.status = 'pending'
        and w.attempts < 5
        and (w.locked_until is null or w.locked_until < now())
      order by w.updated_at, w.property_id
      limit greatest(least(_limit, 10), 1)
      for update skip locked
   )
  returning j.*;
end;
$$;

-- Schimbarea setărilor de watermark (sau a logo-ului) ale oricărei agenții pornește pregătirea
-- pentru proprietățile ei bifate pe cel puțin un portal.
CREATE OR REPLACE FUNCTION public.watermark_prepare_on_org_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  begin
    insert into public.watermark_prepare_jobs (property_id, organization_id)
    select p.id, p.organization_id
      from public.properties p
     where p.organization_id = new.id
       and p.deleted_at is null
       and exists (select 1 from public.portal_publications pp where pp.property_id = p.id and pp.enabled)
    on conflict (property_id) do update
       set status = 'pending', attempts = 0, last_error = null, updated_at = now();
  exception when others then
    raise warning 'watermark_prepare_on_org_change: %', sqlerrm;
  end;
  return null;
end;
$$;

CREATE TRIGGER t_org_watermark_prepare
AFTER UPDATE OF logo_path, watermark_enabled, watermark_position, watermark_scale_percent, watermark_opacity_percent, watermark_margin_percent
ON public.organizations
FOR EACH ROW
WHEN (
  new.watermark_enabled IS TRUE AND new.logo_path IS NOT NULL AND (
    old.logo_path, old.watermark_enabled, old.watermark_position, old.watermark_scale_percent, old.watermark_opacity_percent, old.watermark_margin_percent
  ) IS DISTINCT FROM (
    new.logo_path, new.watermark_enabled, new.watermark_position, new.watermark_scale_percent, new.watermark_opacity_percent, new.watermark_margin_percent
  )
)
EXECUTE FUNCTION public.watermark_prepare_on_org_change();

-- Înainte de trimitere: orice job de publicare înscris pornește pregătirea copiilor proprietății.
CREATE OR REPLACE FUNCTION public.watermark_prepare_on_publish_job()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
begin
  begin
    if exists (select 1 from public.organizations o where o.id = new.organization_id and o.watermark_enabled is true and o.logo_path is not null) then
      insert into public.watermark_prepare_jobs (property_id, organization_id)
      values (new.property_id, new.organization_id)
      on conflict (property_id) do update
         set status = 'pending', attempts = 0, last_error = null, updated_at = now()
       where public.watermark_prepare_jobs.status <> 'pending';
    end if;
  exception when others then
    raise warning 'watermark_prepare_on_publish_job: %', sqlerrm;
  end;
  return null;
end;
$$;

CREATE TRIGGER t_publish_job_watermark_prepare
AFTER INSERT ON public.portal_publish_jobs
FOR EACH ROW
WHEN (new.enabled IS TRUE)
EXECUTE FUNCTION public.watermark_prepare_on_publish_job();

REVOKE ALL ON FUNCTION public.watermark_prepare_enqueue(uuid, uuid[]), public.claim_watermark_prepare_jobs(integer, integer), public.watermark_prepare_on_org_change(), public.watermark_prepare_on_publish_job() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.watermark_prepare_enqueue(uuid, uuid[]), public.claim_watermark_prepare_jobs(integer, integer) TO service_role;