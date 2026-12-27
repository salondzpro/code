-- SUIVI DES FLYERS, UN PAR UN (27 déc. 2026, demande du propriétaire : « tracer chaque flyer, comme Uber Eats »).
--
-- Un LOT = une commande à l'imprimeur : un modèle (hommes / femmes), une quantité, une zone, un distributeur.
-- Chaque flyer du lot porte un CODE unique (QR `salondz.com/f/<code>`) et un NUMÉRO imprimé (« 7-0123 »).
-- Parcours suivi : distribué (commercial, GPS, salon visité) → scanné → pro inscrite → salon en ligne → 1er RDV.
-- Lecture et écriture par l'API seulement (clé secrète) : RLS active, aucune politique, droits retirés.

create table if not exists public.flyer_lots (
  id uuid primary key default gen_random_uuid(),
  numero serial unique,
  modele text not null check (modele in ('hommes', 'femmes')),
  quantite integer not null check (quantite between 1 and 20000),
  wilaya_code smallint,
  commune text,
  zone text,
  distributeur_nom text,
  distributeur_tel text,
  terrain_token text not null unique,
  note text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.flyer_codes (
  code text primary key,
  lot_id uuid not null references public.flyer_lots (id) on delete cascade,
  numero integer not null,
  distribue_at timestamptz,
  distribue_lat double precision,
  distribue_lng double precision,
  distribue_salon text,
  scans integer not null default 0,
  premier_scan_at timestamptz,
  dernier_scan_at timestamptz,
  pro_id uuid references auth.users (id) on delete set null,
  attribue_par text check (attribue_par in ('appareil', 'salon', 'numero', 'admin')),
  attribue_at timestamptz,
  unique (lot_id, numero)
);
create index if not exists flyer_codes_lot on public.flyer_codes (lot_id);
create index if not exists flyer_codes_pro on public.flyer_codes (pro_id) where pro_id is not null;

create table if not exists public.flyer_scans (
  id bigserial primary key,
  code text not null references public.flyer_codes (code) on delete cascade,
  at timestamptz not null default now(),
  os text,
  ip text,
  ua text
);
create index if not exists flyer_scans_code on public.flyer_scans (code, at desc);
create index if not exists flyer_scans_at on public.flyer_scans (at desc);

alter table public.flyer_lots enable row level security;
alter table public.flyer_codes enable row level security;
alter table public.flyer_scans enable row level security;
revoke all on public.flyer_lots, public.flyer_codes, public.flyer_scans from public, anon, authenticated;
revoke all on sequence public.flyer_lots_numero_seq, public.flyer_scans_id_seq from public, anon, authenticated;

-- Un scan = une ligne + compteurs du flyer, en UN aller-retour (la redirection vers le store attend cette réponse).
create or replace function public.flyer_scan(p_code text, p_os text, p_ip text, p_ua text)
returns text language sql security definer set search_path = public as $$
  with c as (
    update flyer_codes
       set scans = scans + 1,
           premier_scan_at = coalesce(premier_scan_at, now()),
           dernier_scan_at = now()
     where code = p_code
     returning code, lot_id
  ), s as (
    insert into flyer_scans (code, os, ip, ua) select code, p_os, p_ip, left(p_ua, 300) from c
  )
  select l.modele from c join flyer_lots l on l.id = c.lot_id;
$$;
revoke all on function public.flyer_scan(text, text, text, text) from public, anon, authenticated;
grant execute on function public.flyer_scan(text, text, text, text) to service_role;
