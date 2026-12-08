-- « MES CONTACTS » : renommer un contact DANS l'application, sans toucher au répertoire du téléphone.
--
-- `display_name` reste le nom EXACT du répertoire (rafraîchi à chaque synchronisation) ; `custom_name`
-- est le nom choisi par la personne dans Salon DZ. Une nouvelle synchronisation ne l'efface jamais :
-- elle retrouve le contact par son numéro (comparaison internationale, côté API) et ne met à jour que
-- le nom du répertoire. Vide = on affiche le nom du répertoire. Même RLS que le reste de la table.
alter table public.user_contacts add column if not exists custom_name text;
