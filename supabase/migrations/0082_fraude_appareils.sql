-- BOUCLIER ANTI-FRAUDE DES APPAREILS (11 déc. 2026, demande du propriétaire après un faux compte
-- pro « Salon maria ») : bloquer un fraudeur, son compte ET l'appareil qui s'en sert — application
-- Salon DZ, Salon DZ Pro et navigateurs — et tout nouveau compte qui naîtrait de cet appareil.
--
-- Identités d'un appareil, envoyées par l'application dans `X-Salondz-Device` :
--   n:<id natif>   identifiant du trousseau iPhone / Android (survit à la désinstallation) ;
--   v:<visiteur>   identifiant de mesure d'audience du navigateur / de la vue web (localStorage) ;
--   f:<empreinte>  empreinte matérielle (écran, processeurs, fuseau, carte graphique…) — commune à
--                  toutes les applications et navigateurs d'un même téléphone, mais partagée par des
--                  téléphones identiques : elle ne bloque QU'AVEC une adresse IP déjà vue du fraudeur.

create table if not exists public.fraud_bans (
  id uuid primary key default gen_random_uuid(),
  -- device = n:… ou v:… ; fingerprint = f:… (avec `ips`) ; user = compte ; email = adresse
  -- normalisée ; phone = E.164 ; ip = adresse (création de compte seulement, temporaire).
  kind text not null check (kind in ('device', 'fingerprint', 'user', 'email', 'phone', 'ip')),
  value text not null,
  reason text not null,
  -- Compte du fraudeur d'origine : un blocage en chaîne garde la trace de qui l'a causé.
  source_user_id uuid,
  ips text[] not null default '{}',
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  lifted_at timestamptz,
  lifted_by uuid,
  lift_reason text
);
create unique index if not exists fraud_bans_actif on public.fraud_bans (kind, value) where lifted_at is null;
create index if not exists fraud_bans_source on public.fraud_bans (source_user_id);

-- Qui a été vu, avec quoi, d'où. Une ligne par appareil ET compte (compte nul = visiteur anonyme).
create table if not exists public.device_sightings (
  device text not null,
  user_key uuid not null default '00000000-0000-0000-0000-000000000000',
  fingerprint text,
  ip text,
  ips text[] not null default '{}',
  ua text,
  app text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  hits integer not null default 1,
  primary key (device, user_key)
);
create index if not exists device_sightings_user on public.device_sightings (user_key);
create index if not exists device_sightings_fp on public.device_sightings (fingerprint);
create index if not exists device_sightings_last on public.device_sightings (last_seen desc);

-- Tentatives refusées : ce que le fraudeur essaie après coup (nouvelles adresses, nouveaux comptes).
create table if not exists public.fraud_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  ban_id uuid,
  user_id uuid,
  devices text[] not null default '{}',
  fingerprint text,
  ip text,
  path text,
  ua text
);
create index if not exists fraud_events_at on public.fraud_events (at desc);

alter table public.fraud_bans enable row level security;
alter table public.device_sightings enable row level security;
alter table public.fraud_events enable row level security;
revoke all on public.fraud_bans, public.device_sightings, public.fraud_events from anon, authenticated;
revoke all on sequence public.fraud_events_id_seq from anon, authenticated;

-- Enregistrer un passage (une seule instruction, sans course entre deux requêtes).
create or replace function public.fraud_seen(
  p_device text, p_user uuid, p_fingerprint text, p_ip text, p_ua text, p_app text
) returns void
language sql security definer set search_path = public as $$
  insert into public.device_sightings as s (device, user_key, fingerprint, ip, ips, ua, app)
  values (p_device, coalesce(p_user, '00000000-0000-0000-0000-000000000000'), p_fingerprint, p_ip,
          case when p_ip is null then '{}' else array[p_ip] end, left(p_ua, 300), p_app)
  on conflict (device, user_key) do update set
    last_seen = now(),
    hits = s.hits + 1,
    fingerprint = coalesce(excluded.fingerprint, s.fingerprint),
    ip = coalesce(excluded.ip, s.ip),
    ips = case
      when excluded.ip is null or excluded.ip = any(s.ips) then s.ips
      else (array[excluded.ip] || s.ips)[1:20]
    end,
    ua = coalesce(excluded.ua, s.ua),
    app = coalesce(excluded.app, s.app);
$$;

-- Adresses IP et navigateurs des sessions d'un compte (auth.sessions n'est pas lisible par l'API).
create or replace function public.fraud_user_sessions(p_user uuid)
returns table (ip text, user_agent text, created_at timestamptz)
language sql security definer set search_path = public, auth as $$
  select host(s.ip), s.user_agent, s.created_at from auth.sessions s where s.user_id = p_user
  order by s.created_at desc limit 50;
$$;

-- Comptes nés d'une même adresse IP (sessions) : multi-comptes depuis un même accès.
create or replace function public.fraud_users_by_ip(p_ip text)
returns table (user_id uuid, email text, created_at timestamptz)
language sql security definer set search_path = public, auth as $$
  select distinct on (u.id) u.id, u.email::text, u.created_at
  from auth.sessions s join auth.users u on u.id = s.user_id
  where host(s.ip) = p_ip
  order by u.id, u.created_at desc limit 50;
$$;

-- Fermer TOUTES les sessions d'un compte (tous ses appareils) : le jeton en cours meurt à son
-- échéance, mais il ne se renouvelle plus.
create or replace function public.fraud_kill_sessions(p_user uuid)
returns integer
language plpgsql security definer set search_path = public, auth as $$
declare n integer;
begin
  delete from auth.sessions where user_id = p_user;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Appareils reliés à plusieurs comptes sur 30 jours (le signal du multi-compte).
create or replace function public.fraud_multi_accounts(p_min integer default 2)
returns table (device text, comptes integer, user_ids uuid[], last_seen timestamptz, ip text, app text)
language sql security definer set search_path = public as $$
  select s.device, count(*)::int, array_agg(s.user_key order by s.last_seen desc), max(s.last_seen),
         (array_agg(s.ip order by s.last_seen desc))[1], (array_agg(s.app order by s.last_seen desc))[1]
  from public.device_sightings s
  where s.user_key <> '00000000-0000-0000-0000-000000000000' and s.last_seen > now() - interval '30 days'
  group by s.device having count(*) >= p_min
  order by max(s.last_seen) desc limit 100;
$$;

revoke execute on function public.fraud_seen(text, uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.fraud_user_sessions(uuid) from public, anon, authenticated;
revoke execute on function public.fraud_users_by_ip(text) from public, anon, authenticated;
revoke execute on function public.fraud_kill_sessions(uuid) from public, anon, authenticated;
revoke execute on function public.fraud_multi_accounts(integer) from public, anon, authenticated;
