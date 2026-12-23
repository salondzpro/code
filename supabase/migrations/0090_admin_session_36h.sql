-- 0090 — SESSION D'ADMINISTRATION DU PROPRIÉTAIRE : 36 H GLISSANTES (23 déc. 2026)
--
-- Chaque requête d'administration repousse l'échéance de 36 h. Il faut donc retenir la dernière
-- activité de chaque connexion : le jeton Supabase ne la porte pas, et la mémoire de l'API se vide
-- à chaque déploiement. Lue et écrite par l'API seulement (`requireAdmin`).

create table if not exists public.admin_sessions (
  session_id uuid primary key,
  user_id    uuid not null references public.platform_admins (user_id) on delete cascade,
  last_seen  timestamptz not null default now()
);
create index if not exists admin_sessions_user_idx on public.admin_sessions (user_id);

alter table public.admin_sessions enable row level security;
revoke all on public.admin_sessions from anon, authenticated;
