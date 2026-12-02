-- APPAREIL DÉCONNECTÉ = PLUS AUCUNE NOTIFICATION (2 déc. 2026, demande du propriétaire).
-- Chaque appareil inscrit aux notifications est lié à la SESSION Supabase qui l'a inscrit. Se
-- déconnecter supprime la session (auth.sessions) ; l'envoi écarte alors l'appareil puis le retire,
-- même si le retrait du jeton n'a pas pu partir au moment de la déconnexion.

alter table public.push_tokens add column if not exists session_id uuid;

-- Parmi ces sessions, lesquelles sont encore ouvertes ? Lue par l'API seule (clé secrète).
create or replace function public.push_sessions_alive(p_ids uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = auth, public
as $$
  select s.id
  from auth.sessions s
  where s.id = any(p_ids)
    and (s.not_after is null or s.not_after > now());
$$;

revoke execute on function public.push_sessions_alive(uuid[]) from public, anon, authenticated;
grant execute on function public.push_sessions_alive(uuid[]) to service_role;
