-- « MES CONTACTS » (6 déc. 2026, demande du propriétaire) : un carnet PRIVÉ, rangé sous le compte de
-- la personne, pour qu'elle le retrouve sur tous ses appareils (téléphone, PC) après déconnexion.
--
-- RÈGLES POSÉES PAR LE PROPRIÉTAIRE, inscrites ici pour qu'elles ne se perdent pas :
--   • Visible UNIQUEMENT par le titulaire du compte, côté client comme côté pro.
--   • JAMAIS accessible au super administrateur : aucune route d'administration ne lit cette table,
--     et la RLS ci-dessous ne laisse lire QUE ses propres lignes (la clé publique du navigateur ne
--     voit rien d'autre). L'API écrit avec la clé de service, scoppée par `user_id`.
--   • Supprimé en cascade avec le compte (droit à l'effacement) : clé étrangère ON DELETE CASCADE.
--
-- Un contact appartient à un carnet personnel : on ne stocke ni « emplacement » ni autre donnée de
-- la personne listée — seulement ce qu'un carnet contient (nom, numéros, e-mails) et la date d'import.

create table public.user_contacts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  display_name  text not null,
  phones        text[] not null default '{}',
  emails        text[] not null default '{}',
  -- D'où vient la ligne : 'device' = répertoire du téléphone, 'manual' = saisie à la main.
  source        text not null default 'device',
  imported_at   timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

-- Le carnet d'une personne se lit d'un bloc, trié par nom : un seul index par compte suffit.
create index user_contacts_user_idx on public.user_contacts (user_id);

alter table public.user_contacts enable row level security;

-- LECTURE : seulement ses propres contacts. Pas de politique d'ÉCRITURE : un compte connecté
-- (clé publique) ne peut rien insérer, modifier ni supprimer directement — seule l'API (clé de
-- service) écrit, après avoir vérifié l'identité de l'appelant. C'est plus strict que `favorites`,
-- volontairement, parce qu'il s'agit de données de tierces personnes.
create policy "user_contacts: lire les siens" on public.user_contacts
  for select using (auth.uid() = user_id);
