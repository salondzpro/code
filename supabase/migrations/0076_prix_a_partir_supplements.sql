-- PRIX « À PARTIR DE » ET SUPPLÉMENTS (10 déc. 2026, demande d'une professionnelle).
-- services.price_from : le prix affiché est un minimum (« à partir de 1 500 DA »).
-- services.options    : suppléments facultatifs que la cliente coche en réservant,
--                       [{ "id": uuid, "name": "Avec motif", "priceDa": 500 }] — prix seulement, la durée
--                       du rendez-vous ne change pas (les créneaux restent calculés par les fonctions SQL).
-- bookings.price_from : le rendez-vous a été pris sur un prix minimum.
-- bookings.options    : suppléments retenus au moment de la réservation (figés, comme le prix).
alter table public.services
  add column if not exists price_from boolean not null default false,
  add column if not exists options jsonb not null default '[]'::jsonb;

alter table public.bookings
  add column if not exists price_from boolean not null default false,
  add column if not exists options jsonb;
