-- lovable-cron-fallback-reviewed: armed on deposit, unscheduled when the table is empty; rows live at most 2 minutes and must be deleted at expiry
create table public.mobile_sign_in_handoffs (
  id uuid primary key default gen_random_uuid(),
  challenge text not null unique,
  link_hash text not null unique,
  short_hash text not null,
  session_cipher text not null,
  user_id uuid not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index mobile_sign_in_handoffs_expires_at_idx on public.mobile_sign_in_handoffs (expires_at);
grant all on public.mobile_sign_in_handoffs to service_role;
alter table public.mobile_sign_in_handoffs enable row level security;
comment on table public.mobile_sign_in_handoffs is
  'GL2: sesiunea obtinuta pe pagina de intrare, criptata, asteptand cel mult 2 minute telefonul care a pornit cererea. Fara politici: numai serverul.';

create or replace function public.mobile_handoff_sweep()
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.mobile_sign_in_handoffs where expires_at <= now();
  if not exists (select 1 from public.mobile_sign_in_handoffs) then
    begin
      perform cron.unschedule('mobile-handoff-sweep');
    exception when others then null;
    end;
  end if;
end $$;

create or replace function public.mobile_handoff_deposit(
  p_challenge text, p_link_hash text, p_short_hash text, p_cipher text, p_user_id uuid, p_ttl_seconds integer default 120
) returns timestamptz language plpgsql security definer set search_path = public as $$
declare _expires timestamptz;
begin
  delete from public.mobile_sign_in_handoffs where expires_at <= now() or challenge = p_challenge;
  insert into public.mobile_sign_in_handoffs (challenge, link_hash, short_hash, session_cipher, user_id, expires_at)
  values (p_challenge, p_link_hash, p_short_hash, p_cipher, p_user_id,
          now() + make_interval(secs => least(greatest(coalesce(p_ttl_seconds, 120), 1), 120)))
  returning expires_at into _expires;
  begin
    perform cron.schedule('mobile-handoff-sweep', '* * * * *', 'select public.mobile_handoff_sweep()');
  exception when others then null;
  end;
  return _expires;
end $$;

create or replace function public.mobile_handoff_redeem(p_challenge text, p_code_hash text, p_short boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _row public.mobile_sign_in_handoffs%rowtype; _attempts integer;
begin
  delete from public.mobile_sign_in_handoffs where expires_at <= now();
  if p_short then
    select * into _row from public.mobile_sign_in_handoffs where challenge = p_challenge for update;
  else
    select * into _row from public.mobile_sign_in_handoffs where link_hash = p_code_hash for update;
    if not found then
      select * into _row from public.mobile_sign_in_handoffs where challenge = p_challenge for update;
    end if;
  end if;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if (p_short and _row.short_hash = p_code_hash and _row.challenge = p_challenge)
     or (not p_short and _row.link_hash = p_code_hash and _row.challenge = p_challenge) then
    delete from public.mobile_sign_in_handoffs where id = _row.id;
    return jsonb_build_object('status', 'ok', 'cipher', _row.session_cipher, 'user_id', _row.user_id);
  end if;
  update public.mobile_sign_in_handoffs set attempts = attempts + 1 where id = _row.id returning attempts into _attempts;
  if _attempts >= 5 then
    delete from public.mobile_sign_in_handoffs where id = _row.id;
    return jsonb_build_object('status', 'locked');
  end if;
  return jsonb_build_object('status', 'wrong', 'left', 5 - _attempts);
end $$;

revoke all on function public.mobile_handoff_sweep() from public, anon, authenticated;
revoke all on function public.mobile_handoff_deposit(text, text, text, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.mobile_handoff_redeem(text, text, boolean) from public, anon, authenticated;
grant execute on function public.mobile_handoff_deposit(text, text, text, text, uuid, integer) to service_role;
grant execute on function public.mobile_handoff_redeem(text, text, boolean) to service_role;
