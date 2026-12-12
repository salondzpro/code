-- TRACE DES COMPTES SUPPRIMÉS (12 déc. 2026, demande du propriétaire : « laisse la trace comme quoi il
-- est inscrit, l'adresse IP, les données de l'appareil » — un concurrent tente d'accéder frauduleusement
-- à Salon DZ). Complète le bouclier des appareils (0082).
--
-- Quand un compte client ou pro est supprimé (par son titulaire ou par l'administration), une FICHE
-- reste 2 ans : dates d'inscription et de suppression, rôle, salon, suspension, et ce qui permet de le
-- reconnaître s'il revient — EMPREINTES (HMAC, non réversibles) de l'adresse e-mail et du numéro,
-- versions MASQUÉES pour l'œil (m***a@gmail.com), identifiants d'appareils, empreintes matérielles,
-- adresses IP. Ni mot de passe, ni rendez-vous, ni message : le compte reste réellement supprimé.
-- Annoncé dans la politique de confidentialité (loi 18-07 : finalité « prévention de la fraude »,
-- durée limitée).

create table if not exists public.deleted_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role text,
  email_hash text,
  phone_hash text,
  email_masque text,
  phone_masque text,
  nom_masque text,
  salon_name text,
  salon_slug text,
  signup_at timestamptz,
  deleted_at timestamptz not null default now(),
  -- 'titulaire' (depuis l'application) ou 'admin' ; `deleted_by` = administrateur le cas échéant.
  deleted_via text not null default 'titulaire' check (deleted_via in ('titulaire', 'admin')),
  deleted_by uuid,
  suspended_reason text,
  banned boolean not null default false,
  devices text[] not null default '{}',
  fingerprints text[] not null default '{}',
  ips text[] not null default '{}',
  ua text,
  purge_after timestamptz not null default now() + interval '2 years'
);
create index if not exists deleted_accounts_email on public.deleted_accounts (email_hash);
create index if not exists deleted_accounts_phone on public.deleted_accounts (phone_hash);
create index if not exists deleted_accounts_devices on public.deleted_accounts using gin (devices);
create index if not exists deleted_accounts_ips on public.deleted_accounts using gin (ips);
create index if not exists deleted_accounts_at on public.deleted_accounts (deleted_at desc);

-- Un compte supprimé qui revient : nouvelle inscription reconnue (même adresse, numéro, appareil ou IP).
create table if not exists public.deleted_account_returns (
  id bigserial primary key,
  at timestamptz not null default now(),
  deleted_id uuid not null references public.deleted_accounts (id) on delete cascade,
  new_user_id uuid not null,
  matched_on text[] not null default '{}',
  unique (deleted_id, new_user_id)
);
create index if not exists deleted_account_returns_at on public.deleted_account_returns (at desc);

alter table public.deleted_accounts enable row level security;
alter table public.deleted_account_returns enable row level security;
revoke all on public.deleted_accounts from public, anon, authenticated;
revoke all on public.deleted_account_returns from public, anon, authenticated;
revoke all on sequence public.deleted_account_returns_id_seq from public, anon, authenticated;
