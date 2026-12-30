create table public.mobile_sign_in_step_counts (
  bucket text primary key,
  hits integer not null default 0,
  expires_at timestamptz not null
);
grant all on public.mobile_sign_in_step_counts to service_role;
alter table public.mobile_sign_in_step_counts enable row level security;
comment on table public.mobile_sign_in_step_counts is
  'GL3: numaratori temporare pentru limita de cereri a jurnalului intrarii cu Google de pe telefon. Fara politici: numai serverul.';

create or replace function public.mobile_handoff_step_allow(p_attempt text)
returns boolean language plpgsql security definer set search_path = public as $$
declare _all integer; _one integer;
begin
  if p_attempt is null or p_attempt !~ '^[0-9a-f]{8}$' then
    return false;
  end if;
  delete from public.mobile_sign_in_step_counts where expires_at <= now();
  insert into public.mobile_sign_in_step_counts (bucket, hits, expires_at)
  values ('all:' || to_char(date_trunc('minute', now()), 'YYYYMMDDHH24MI'), 1, now() + interval '2 minutes')
  on conflict (bucket) do update set hits = public.mobile_sign_in_step_counts.hits + 1
  returning hits into _all;
  if _all > 300 then
    return false;
  end if;
  insert into public.mobile_sign_in_step_counts (bucket, hits, expires_at)
  values ('t:' || p_attempt, 1, now() + interval '10 minutes')
  on conflict (bucket) do update set hits = public.mobile_sign_in_step_counts.hits + 1
  returning hits into _one;
  return _one <= 40;
end $$;

revoke all on function public.mobile_handoff_step_allow(text) from public, anon, authenticated;
grant execute on function public.mobile_handoff_step_allow(text) to service_role;