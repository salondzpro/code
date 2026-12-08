-- COMPTEUR DE CONTACTS PAR COMPTE (demande du propriétaire, 8 déc. 2026).
--
-- Le super administrateur voit, pour chaque compte, COMBIEN de contacts ce compte a dans son carnet :
-- importés depuis le téléphone (source = 'device') et saisis à la main (source = 'manual').
-- Il ne voit JAMAIS leur contenu : cette fonction ne renvoie que des compteurs, jamais un nom ni un numéro.
--
-- Appelée uniquement par l'API (clé de service). Révoquée pour le public, les anonymes et les comptes connectés.

create or replace function public.admin_contact_counts(p_ids uuid[])
returns table (user_id uuid, device_count bigint, manual_count bigint)
language sql stable security definer set search_path = public as $$
  select c.user_id,
    count(*) filter (where c.source = 'device'),
    count(*) filter (where c.source = 'manual')
  from public.user_contacts c
  where c.user_id = any(p_ids)
  group by c.user_id
$$;

revoke execute on function public.admin_contact_counts(uuid[]) from public, anon, authenticated;
