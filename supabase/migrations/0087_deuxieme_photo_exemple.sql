-- DEUXIÈME PHOTO D'EXEMPLE (22 déc. 2026, demande du propriétaire : « une à deux photos de référence »).
-- Même seau privé et mêmes règles que la première (0086). Présente seulement si la première l'est.
alter table public.bookings
  add column if not exists second_reference_photo_path text check (char_length(second_reference_photo_path) <= 200);
