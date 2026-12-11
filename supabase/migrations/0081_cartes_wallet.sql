-- CARTES WALLET (11 déc. 2026, demande du propriétaire : « à la confirmation, ajouter la carte de fidélité
-- dans Apple Wallet, avec un QR code, et pouvoir envoyer des notifications à cette carte »).
--
-- Une CARTE = une cliente chez un salon. Elle porte la progression du programme fidélité (recalculée,
-- jamais stockée), le prochain rendez-vous et le dernier message du salon. Apple la redemande à notre
-- service web quand on la signale modifiée (notification APNs vide, certificat du type de carte).
--   - `serial`     : numéro de série de la carte (aussi dans le QR code) ;
--   - `auth_token` : secret partagé avec Wallet (« ApplePass <jeton> ») et lien de téléchargement ;
--   - `content_hash` : empreinte du contenu affiché — on ne réveille les iPhone que s'il a changé.
-- Les APPAREILS inscrits (un iPhone, une montre…) sont dans `wallet_registrations`.

create table if not exists public.wallet_passes (
  id uuid primary key default gen_random_uuid(),
  serial text not null unique,
  auth_token text not null,
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content_hash text,
  google_saved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (salon_id, user_id)
);
create index if not exists wallet_passes_user_idx on public.wallet_passes (user_id);
create index if not exists wallet_passes_updated_idx on public.wallet_passes (updated_at);

create table if not exists public.wallet_registrations (
  device_id text not null,
  pass_id uuid not null references public.wallet_passes(id) on delete cascade,
  push_token text not null,
  created_at timestamptz not null default now(),
  primary key (device_id, pass_id)
);
create index if not exists wallet_registrations_pass_idx on public.wallet_registrations (pass_id);

alter table public.wallet_passes enable row level security;
alter table public.wallet_registrations enable row level security;
revoke all on public.wallet_passes from anon, authenticated;
revoke all on public.wallet_registrations from anon, authenticated;
grant all on public.wallet_passes to service_role;
grant all on public.wallet_registrations to service_role;
