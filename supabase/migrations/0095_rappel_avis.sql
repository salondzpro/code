-- 0095 — Rappel d'avis, 24 h après la visite (27 déc. 2026, demande du propriétaire).
-- (0094 est réservé aux modèles de flyers, sur une autre branche.)
--
-- La colonne dit « ce rendez-vous est traité » : une seule relance par visite, jamais deux. Le cron
-- ne regarde que les rendez-vous terminés depuis 24 à 36 h : aucun envoi pour l'historique.
-- AUCUN avis n'est jamais créé sans la personne : un silence reste un silence.
-- Retour arrière : `alter table public.bookings drop column review_reminder_sent_at`.
alter table public.bookings add column if not exists review_reminder_sent_at timestamptz;
