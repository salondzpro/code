-- PASSAGES AU COMPTOIR (12 déc. 2026, demande du propriétaire : « scanner la carte fidélité de la cliente,
-- lui incrémenter le passage ou la promotion, confirmer le passage sur place même sans rendez-vous pris
-- sur l'application »).
--
-- Un PASSAGE est une visite constatée par le pro en SCANNANT la carte Wallet de la cliente (preuve de
-- présence : le QR code est sur son téléphone). Il compte dans le programme fidélité comme un rendez-vous
-- terminé pris sur Salon DZ (`lib/loyalty.ts`, `visitsOf`) : passages, points (montant encaissé), cadeau
-- consommé par une visite d'au moins l'achat minimum. Un par jour et par cliente chez un salon ; annulable
-- par le salon pendant 15 minutes (erreur de comptoir). `booking_id` : le rendez-vous du jour validé au
-- passage quand il n'était pas pris en ligne (sinon le rendez-vous terminé compte déjà, pas de doublon).

create table if not exists public.loyalty_stamps (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null default 0 check (amount between 0 and 10000000),
  booking_id uuid references public.bookings(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  day date not null default ((now() at time zone 'Africa/Algiers')::date),
  created_at timestamptz not null default now(),
  unique (salon_id, user_id, day)
);
create index if not exists loyalty_stamps_user_idx on public.loyalty_stamps (user_id, salon_id);
create index if not exists loyalty_stamps_salon_idx on public.loyalty_stamps (salon_id, created_at desc);

alter table public.loyalty_stamps enable row level security;
revoke all on public.loyalty_stamps from anon, authenticated;
grant all on public.loyalty_stamps to service_role;
