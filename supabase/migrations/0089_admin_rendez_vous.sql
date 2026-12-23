-- 0089 — ADMINISTRATION : RENDEZ-VOUS DANS L'ORDRE DU TEMPS, ET « NON VU PAR LE PRO » (23 déc. 2026)
--
-- Le propriétaire veut voir les DERNIÈRES RÉSERVATIONS PRISES en premier. `admin_bookings_page` trie
-- par date du rendez-vous, la plus lointaine d'abord : une réservation faite à l'instant s'y noyait.
--
-- « Non vu » ne se dit que sur une PREUVE : la notification du pro est encore non lue, ou elle est
-- partie à un autre compte que le propriétaire actuel (salon en double). Notification effacée ou
-- purgée = on ne sait pas, donc on ne dit rien.
--
-- Les salons masqués par la plateforme (vitrine, démonstration, fraude) sortent des listes et des
-- chiffres ; une recherche écrite les retrouve toujours.

create or replace function public.admin_rdv_page(
  p_q text default null,
  p_vue text default 'recents',
  p_status public.booking_status default null,
  p_limit int default 30,
  p_offset int default 0
)
returns table (
  id uuid, starts_at timestamptz, ends_at timestamptz, status public.booking_status,
  service_name text, price_da int, source public.booking_source, origin text,
  client_name text, client_phone text, client_id uuid,
  salon_id uuid, salon_name text, salon_slug text, salon_phone text, staff_name text,
  cancelled_at timestamptz, cancelled_by public.cancelled_by, cancellation_reason text,
  created_at timestamptz, non_vu boolean, total_count bigint
)
language sql stable security definer set search_path = public
as $$
  with f as (
    select b.*, s.name as s_name, s.slug as s_slug, s.phone as s_phone,
      (b.source = 'online' and b.status in ('pending', 'confirmed') and b.ends_at > now()
        and b.pro_responded_at is null
        and exists (select 1 from notifications n where n.booking_id = b.id and n.type = 'booking_created'
                    and n.user_id is distinct from b.client_id)
        and not exists (select 1 from notifications n where n.booking_id = b.id and n.type = 'booking_created'
                        and n.user_id = s.owner_id and n.read_at is not null)) as nv
    from bookings b join salons s on s.id = b.salon_id
    where (p_status is null or b.status = p_status)
      and (coalesce(p_q, '') <> '' or s.suspension_level is distinct from 'hidden')
      and (coalesce(p_q, '') = ''
           or f_unaccent(b.client_name) ilike '%' || f_unaccent(p_q) || '%'
           or f_unaccent(s.name) ilike '%' || f_unaccent(p_q) || '%'
           -- Un numéro se cherche tel qu'on le dicte : « 0558 29 78 63 » retrouve « +213558297863 ».
           or (p_q ~ '^[0-9+ .-]{4,}$'
               and coalesce(b.client_phone, '') like '%' || regexp_replace(regexp_replace(p_q, '[^0-9]', '', 'g'), '^(00213|213|0)', '') || '%'))
  ), v as (
    select f.* from f
    where case p_vue
      when 'a_venir' then f.starts_at >= now() and f.status in ('pending', 'confirmed')
      when 'non_vus' then f.nv and f.created_at < now() - interval '1 hour'
      when 'annules' then f.status = 'cancelled'
      else true end
  )
  select v.id, v.starts_at, v.ends_at, v.status, v.service_name, v.price_da, v.source, v.origin,
    v.client_name, v.client_phone, v.client_id,
    v.salon_id, v.s_name, v.s_slug, v.s_phone,
    (select st.display_name from staff st where st.id = v.staff_id),
    v.cancelled_at, v.cancelled_by, v.cancellation_reason, v.created_at, v.nv,
    count(*) over ()
  from v
  order by
    case when p_vue in ('a_venir', 'non_vus') then v.starts_at end asc,
    case when p_vue = 'annules' then coalesce(v.cancelled_at, v.updated_at) end desc,
    v.created_at desc, v.id
  limit greatest(1, least(coalesce(p_limit, 30), 100)) offset greatest(0, coalesce(p_offset, 0))
$$;
revoke execute on function public.admin_rdv_page(text, text, public.booking_status, int, int) from public, anon, authenticated;
grant execute on function public.admin_rdv_page(text, text, public.booking_status, int, int) to service_role;

-- Chiffres de l'accueil : mêmes définitions, sans les réservations des salons masqués.
CREATE OR REPLACE FUNCTION public.admin_overview()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with
  j as (select (now() at time zone 'Africa/Algiers')::date as jour),
  jour_debut as (select ((select jour from j)::timestamp at time zone 'Africa/Algiers') as d),
  b_vrais as (
    select b.* from public.bookings b join public.salons s on s.id = b.salon_id
    where s.suspension_level is distinct from 'hidden'
  ),
  b30 as (
    select * from b_vrais where created_at >= now() - interval '30 days'
  )
  select jsonb_build_object(
    'today', jsonb_build_object(
      'bookings',  (select count(*) from b_vrais where created_at >= (select d from jour_debut)),
      'cancelled', (select count(*) from b_vrais where cancelled_at >= (select d from jour_debut)),
      'noShows',   (select count(*) from b_vrais where status = 'no_show' and starts_at >= (select d from jour_debut)),
      'salons',    (select count(*) from public.salons where created_at >= (select d from jour_debut)),
      'signups',   (select count(*) from public.profiles where created_at >= (select d from jour_debut))
    ),
    'last30', jsonb_build_object(
      'bookings',   (select count(*) from b30),
      'revenueDa',  (select coalesce(sum(price_da), 0)::bigint from b30 where status = 'completed'),
      'cancelRate', (select case when count(*) = 0 then 0
                       else round(100.0 * count(*) filter (where status = 'cancelled') / count(*)) end from b30),
      'noShowRate', (select case when count(*) = 0 then 0
                       else round(100.0 * count(*) filter (where status = 'no_show') / count(*)) end from b30)
    ),
    'marketplace', jsonb_build_object(
      'salons',          (select count(*) from public.salons),
      'salonsPublished', (select count(*) from public.salons where is_published and suspended_at is null),
      'services',        (select count(*) from public.services where is_active),
      'pros',            (select count(*) from public.profiles where role = 'pro'),
      'clients',         (select count(*) from public.profiles where role = 'client'),
      'reviews',         (select count(*) from public.reviews),
      'reviewsNoReply',  (select count(*) from public.reviews where reply is null)
    ),
    'health', jsonb_build_object(
      'lastCronTick',    (select value from public.app_settings where key = 'cron_last_tick'),
      'lastBookingAt',   (select max(created_at) from b_vrais),
      'pendingOverdue',  (select count(*) from b_vrais where status = 'pending' and starts_at < now())
    )
  )
$function$;
