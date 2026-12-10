-- MOTEUR DE CROISSANCE, 2e lot (11 déc. 2026) : opposition aux suggestions, temps de réponse des pros,
-- alternatives après une demande refusée ou expirée, liquidité par zone, suivi des pros, segments des
-- clientes, trafic par canal. Lecture seule pour tout sauf `growth_optouts` (écrit par l'API) et
-- `bookings.pro_responded_at` (posé par un déclencheur). Fonctions réservées à `service_role`.

-- ------------------------------------------------------------------ opposition (loi 18-07)
-- « Suggestions personnalisées » coupées par la cliente (Réglages) : plus AUCUN message du moteur.
create table if not exists public.growth_optouts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.growth_optouts enable row level security;
revoke all on public.growth_optouts from anon, authenticated;
grant all on public.growth_optouts to service_role;

-- ------------------------------------------------------------------ temps de réponse du pro
-- Posé une seule fois, quand une demande en attente reçoit sa réponse du salon (confirmée ou refusée).
-- Une expiration (`system`), une annulation par la cliente ou la plateforme n'est pas une réponse.
alter table public.bookings add column if not exists pro_responded_at timestamptz;

create or replace function public.booking_pro_responded()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'pending' and new.status <> 'pending' and new.pro_responded_at is null
     and (new.status = 'confirmed' or (new.status = 'cancelled' and new.cancelled_by = 'salon')) then
    new.pro_responded_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists bookings_pro_responded on public.bookings;
create trigger bookings_pro_responded before update of status on public.bookings
  for each row execute function public.booking_pro_responded();

-- ------------------------------------------------------------------ candidats : opposition respectée
create or replace function public.growth_rebook_candidates(p_rythmes jsonb, p_defaut integer default 30)
returns table (
  user_id uuid, salon_id uuid, slug text, salon_name text, market text, locale text,
  service_id uuid, service_name text, category_id text, price_da integer,
  last_visit timestamptz, visits integer, rythme_jours numeric, ratio numeric, min_duration integer
)
language sql
stable
security definer
set search_path = public
as $$
  with faits as (
    select b.client_id, b.salon_id, b.starts_at, b.service_id, b.service_name, b.price_da, sv.category_id,
           row_number() over (partition by b.client_id, b.salon_id order by b.starts_at desc) as rang,
           lag(b.starts_at) over (partition by b.client_id, b.salon_id order by b.starts_at) as precedent
    from bookings b
    left join services sv on sv.id = b.service_id
    where b.status = 'completed' and b.client_id is not null
  ),
  par_salon as (
    select f.client_id, f.salon_id, count(*)::int as visites, max(f.starts_at) as derniere,
           percentile_cont(0.5) within group (order by extract(epoch from (f.starts_at - f.precedent)) / 86400.0)
             filter (where f.precedent is not null) as ecart
    from faits f
    group by f.client_id, f.salon_id
  ),
  rythmes as (
    select p.*, d.service_id, d.service_name, d.category_id, d.price_da,
      case
        when d.category_id is not null and p_rythmes ? d.category_id and (p_rythmes ->> d.category_id) is null then null
        else coalesce((p_rythmes ->> d.category_id)::numeric, p_defaut)
      end as defaut_j
    from par_salon p
    join faits d on d.client_id = p.client_id and d.salon_id = p.salon_id and d.rang = 1
  ),
  calcul as (
    select r.*,
      case when r.ecart is null then r.defaut_j
           else least(1.0, (r.visites - 1) / 3.0) * greatest(7, least(120, r.ecart))
              + (1 - least(1.0, (r.visites - 1) / 3.0)) * r.defaut_j end as rythme
    from rythmes r
    where r.defaut_j is not null
  )
  select c.client_id, c.salon_id, s.slug, s.name, coalesce(p.market, s.gender_target::text), coalesce(p.locale, 'fr'),
         c.service_id, c.service_name, c.category_id, c.price_da,
         c.derniere, c.visites, round(c.rythme::numeric, 1),
         round((extract(epoch from (now() - c.derniere)) / 86400.0 / c.rythme)::numeric, 2),
         coalesce((select min(sv.duration_minutes) from services sv where sv.salon_id = c.salon_id and sv.is_active), 30)::int
  from calcul c
  join salons s on s.id = c.salon_id and s.is_visible
  join profiles p on p.id = c.client_id and p.role = 'client' and p.suspended_at is null
  where c.derniere > now() - interval '180 days'
    and extract(epoch from (now() - c.derniere)) / 86400.0 >= 0.9 * c.rythme
    and not exists (select 1 from growth_optouts o where o.user_id = c.client_id)
    and not exists (
      select 1 from bookings u
      where (u.client_id = c.client_id or u.booked_by = c.client_id)
        and u.status in ('pending', 'confirmed') and u.starts_at > now())
    and not exists (select 1 from blocked_clients bc where bc.salon_id = c.salon_id and bc.client_id = c.client_id)
$$;

create or replace function public.growth_favorite_candidates()
returns table (
  user_id uuid, salon_id uuid, slug text, salon_name text, market text, locale text,
  rating_avg numeric, rating_count integer, favori_depuis timestamptz, min_duration integer, avg_price integer
)
language sql
stable
security definer
set search_path = public
as $$
  select f.user_id, f.salon_id, s.slug, s.name, coalesce(p.market, s.gender_target::text), coalesce(p.locale, 'fr'),
         s.rating_avg, s.rating_count, f.created_at,
         coalesce((select min(sv.duration_minutes) from services sv where sv.salon_id = s.id and sv.is_active), 30)::int,
         (select round(avg(sv.price_da))::int from services sv where sv.salon_id = s.id and sv.is_active)
  from favorites f
  join salons s on s.id = f.salon_id and s.is_visible
  join profiles p on p.id = f.user_id and p.role = 'client' and p.suspended_at is null
  where f.created_at < now() - interval '1 day'
    and not exists (select 1 from growth_optouts o where o.user_id = f.user_id)
    and not exists (
      select 1 from bookings b
      where (b.client_id = f.user_id or b.booked_by = f.user_id) and b.salon_id = f.salon_id
        and b.created_at > now() - interval '60 days')
    and not exists (
      select 1 from bookings u
      where (u.client_id = f.user_id or u.booked_by = f.user_id)
        and u.status in ('pending', 'confirmed') and u.starts_at > now())
    and not exists (select 1 from blocked_clients bc where bc.salon_id = f.salon_id and bc.client_id = f.user_id)
$$;

create or replace function public.growth_cart_candidates()
returns table (
  user_id uuid, salon_id uuid, slug text, salon_name text, market text, locale text,
  service_ids uuid[], starts_at timestamptz, intent_at timestamptz, min_duration integer, price_da integer
)
language sql
stable
security definer
set search_path = public
as $$
  select i.user_id, i.salon_id, s.slug, s.name, coalesce(p.market, s.gender_target::text), coalesce(p.locale, 'fr'),
         i.service_ids, i.starts_at, i.created_at,
         coalesce((select sum(sv.duration_minutes) from services sv where sv.id = any (i.service_ids)), 30)::int,
         (select sum(sv.price_da)::int from services sv where sv.id = any (i.service_ids))
  from growth_intents i
  join salons s on s.id = i.salon_id and s.is_visible
  join profiles p on p.id = i.user_id and p.role = 'client' and p.suspended_at is null
  where i.created_at < now() - interval '40 minutes'
    and i.created_at > now() - interval '24 hours'
    and (i.starts_at is null or i.starts_at > now() + interval '2 hours')
    and not exists (select 1 from growth_optouts o where o.user_id = i.user_id)
    and not exists (
      select 1 from bookings b
      where (b.client_id = i.user_id or b.booked_by = i.user_id) and b.salon_id = i.salon_id
        and b.created_at >= i.created_at)
    and not exists (select 1 from blocked_clients bc where bc.salon_id = i.salon_id and bc.client_id = i.user_id)
$$;

-- ------------------------------------------------------------------ candidats « alternative »
-- Demande EN LIGNE refusée par le salon ou expirée sans réponse dans les 6 dernières heures, sans autre
-- réservation depuis : jusqu'à 3 salons visibles de la même wilaya, du même côté (femmes / hommes), qui
-- proposent le métier de la prestation demandée, les plus proches d'abord. Le moteur garde le premier
-- qui a un créneau libre sous 48 h.
create or replace function public.growth_alternative_candidates()
returns table (
  user_id uuid, booking_id uuid, salon_origine text, locale text, market text,
  category_id text, price_da integer, alt_salon_id uuid, alt_slug text, alt_name text, alt_rang integer,
  alt_rating numeric, alt_rating_count integer, alt_service_id uuid
)
language sql
stable
security definer
set search_path = public
as $$
  with refusees as (
    select b.id, b.client_id, b.salon_id, b.price_da, b.cancelled_at, sv.category_id,
           s.name, s.wilaya_code, s.gender_target, s.lat, s.lng, coalesce(p.locale, 'fr') as locale,
           coalesce(p.market, s.gender_target::text) as market
    from bookings b
    join salons s on s.id = b.salon_id
    join profiles p on p.id = b.client_id and p.role = 'client' and p.suspended_at is null
    left join services sv on sv.id = b.service_id
    where b.source = 'online' and b.status = 'cancelled' and b.cancelled_by in ('salon', 'system')
      and b.cancelled_at > now() - interval '6 hours'
      and not exists (select 1 from growth_optouts o where o.user_id = b.client_id)
      and not exists (
        select 1 from bookings x
        where (x.client_id = b.client_id or x.booked_by = b.client_id) and x.created_at > b.cancelled_at)
  )
  select r.client_id, r.id, r.name, r.locale, r.market, r.category_id, r.price_da,
         a.id, a.slug, a.name, a.rang::int, a.rating_avg, a.rating_count, a.service_id
  from refusees r
  join lateral (
    select s2.id, s2.slug, s2.name, s2.rating_avg, s2.rating_count,
           (select sv2.id from services sv2 where sv2.salon_id = s2.id and sv2.is_active
              and (r.category_id is null or sv2.category_id = r.category_id) order by sv2.sort_order, sv2.created_at limit 1) as service_id,
           row_number() over (order by
             case when r.lat is not null and s2.lat is not null
                  then (s2.lat - r.lat) ^ 2 + ((s2.lng - r.lng) * cos(radians(r.lat))) ^ 2 end asc nulls last,
             s2.rating_avg desc nulls last) as rang
    from salons s2
    where s2.is_visible and s2.id <> r.salon_id
      and s2.wilaya_code = r.wilaya_code
      and (s2.gender_target = r.gender_target or s2.gender_target = 'unisex' or r.gender_target = 'unisex')
      and (r.category_id is null or exists (
        select 1 from salon_categories sc where sc.salon_id = s2.id and sc.category_id = r.category_id))
      and not exists (select 1 from blocked_clients bc where bc.salon_id = s2.id and bc.client_id = r.client_id)
      and exists (select 1 from services sv3 where sv3.salon_id = s2.id and sv3.is_active)
    order by rang
    limit 3
  ) a on true
$$;

-- ------------------------------------------------------------------ liquidité par zone
-- Par wilaya et côté (femmes / hommes) : offre (salons visibles réservables), métiers couverts, capacité
-- et remplissage sur 7 jours, demande (réservations en ligne 30 j, vues, favoris, intentions 7 j),
-- demandes perdues (refusées / expirées 30 j) et métiers absents. Score 0-100 :
--   profondeur 50 % (salons réservables / 10), couverture 30 % (métiers couverts / métiers du côté),
--   activité 20 % (réservations en ligne 30 j par salon / 4).
create or replace function public.growth_liquidity()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with offre as (
    select s.id, s.wilaya_code, m.cote,
      exists (select 1 from services sv where sv.salon_id = s.id and sv.is_active)
        and exists (select 1 from opening_hours oh where oh.salon_id = s.id and not oh.is_closed) as reservable
    from salons s
    cross join lateral (select unnest(case when s.gender_target = 'unisex' then array['women', 'men'] else array[s.gender_target::text] end) as cote) m
    where s.is_visible
  ),
  par_salon as (
    select o.*, coalesce(g.open_min_7d, 0) as open_min, coalesce(g.booked_min_7d, 0) as booked_min,
           coalesce(g.online_30d, 0) as online_30, coalesce(g.views_30d, 0) as views_30
    from offre o left join growth_salon_signals g on g.salon_id = o.id
  ),
  couverture as (
    select o.wilaya_code, o.cote, count(distinct sc.category_id) as metiers
    from offre o
    join salon_categories sc on sc.salon_id = o.id
    join categories c on c.id = sc.category_id and c.market::text = o.cote
    where o.reservable
    group by o.wilaya_code, o.cote
  ),
  zones as (
    select ps.wilaya_code, ps.cote,
      count(*) filter (where ps.reservable) as salons,
      coalesce(max(cv.metiers), 0) as metiers,
      (select count(*) from categories c2 where c2.market::text = ps.cote) as metiers_cote,
      coalesce(sum(ps.open_min) filter (where ps.reservable), 0) as ouvert,
      coalesce(sum(ps.booked_min) filter (where ps.reservable), 0) as reserve,
      coalesce(sum(ps.online_30), 0) as en_ligne_30,
      coalesce(sum(ps.views_30), 0) as vues_30,
      (select count(*) from favorites f join offre o2 on o2.id = f.salon_id where o2.wilaya_code = ps.wilaya_code and o2.cote = ps.cote) as favoris,
      (select count(*) from growth_intents i join offre o3 on o3.id = i.salon_id where o3.wilaya_code = ps.wilaya_code and o3.cote = ps.cote
         and i.created_at > now() - interval '7 days') as intentions,
      (select count(*) from bookings b join offre o4 on o4.id = b.salon_id where o4.wilaya_code = ps.wilaya_code and o4.cote = ps.cote
         and b.source = 'online' and b.status = 'cancelled' and b.cancelled_by in ('salon', 'system')
         and b.created_at > now() - interval '30 days') as perdues_30,
      (select coalesce(jsonb_agg(c3.id order by c3.sort_order), '[]'::jsonb) from categories c3
         where c3.market::text = ps.cote and not exists (
           select 1 from salon_categories sc3 join offre o5 on o5.id = sc3.salon_id
           where o5.wilaya_code = ps.wilaya_code and o5.cote = ps.cote and o5.reservable and sc3.category_id = c3.id)) as manques
    from par_salon ps
    left join couverture cv on cv.wilaya_code = ps.wilaya_code and cv.cote = ps.cote
    group by ps.wilaya_code, ps.cote
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'wilaya', z.wilaya_code, 'cote', z.cote, 'salons', z.salons, 'metiers', z.metiers, 'metiersCote', z.metiers_cote,
    'ouvertMin', z.ouvert, 'reserveMin', z.reserve, 'enLigne30', z.en_ligne_30, 'vues30', z.vues_30,
    'favoris', z.favoris, 'intentions', z.intentions, 'perdues30', z.perdues_30, 'manques', z.manques,
    'score', round(100 * (0.5 * least(1.0, z.salons / 10.0)
                        + 0.3 * (z.metiers::numeric / nullif(z.metiers_cote, 0))
                        + 0.2 * least(1.0, z.en_ligne_30::numeric / greatest(1, z.salons * 4))))
  ) order by z.salons desc, z.en_ligne_30 desc), '[]'::jsonb)
  from zones z
$$;

-- ------------------------------------------------------------------ suivi des pros
-- Chaque compte pro (hors comptes de test et administrateurs) : inscription → salon créé → horaires →
-- en ligne → première demande en ligne → première prestation réalisée, avec les dates.
create or replace function public.growth_pro_funnel()
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  with pros as (
    select p.id, p.full_name, p.created_at, u.email,
           coalesce(nullif(u.raw_user_meta_data -> 'acq' ->> 'src', ''), 'direct') as src
    from profiles p
    join auth.users u on u.id = p.id
    where p.role = 'pro' and u.email not like '%@salondz.test'
      and not exists (select 1 from platform_admins a where a.user_id = p.id)
  ),
  etapes as (
    select pr.id, pr.full_name, pr.created_at, pr.src, s.id as salon_id, s.name as salon, s.slug, s.created_at as salon_cree,
      s.auto_confirm,
      (select min(oh.id::text) is not null from opening_hours oh where oh.salon_id = s.id and not oh.is_closed) as horaires,
      (s.is_visible and exists (select 1 from services sv where sv.salon_id = s.id and sv.is_active)) as en_ligne,
      (select min(b.created_at) from bookings b where b.salon_id = s.id and b.source = 'online') as premiere_demande,
      (select min(b.starts_at) from bookings b where b.salon_id = s.id and b.status = 'completed') as premiere_prestation,
      (select count(*) from bookings b where b.salon_id = s.id and b.source = 'online' and b.created_at > now() - interval '30 days') as demandes_30
    from pros pr
    left join salons s on s.owner_id = pr.id
  )
  select jsonb_build_object(
    'total', (select count(*) from etapes),
    'salon', (select count(*) from etapes where salon_id is not null),
    'horaires', (select count(*) from etapes where horaires),
    'enLigne', (select count(*) from etapes where en_ligne),
    'demande', (select count(*) from etapes where premiere_demande is not null),
    'prestation', (select count(*) from etapes where premiere_prestation is not null),
    'joursVersEnLigne', (select round((percentile_cont(0.5) within group (order by extract(epoch from (salon_cree - created_at)) / 86400.0))::numeric, 1)
                         from etapes where en_ligne),
    'joursVersDemande', (select round((percentile_cont(0.5) within group (order by extract(epoch from (premiere_demande - created_at)) / 86400.0))::numeric, 1)
                         from etapes where premiere_demande is not null),
    'pros', (select coalesce(jsonb_agg(jsonb_build_object(
        'nom', coalesce(salon, full_name, '—'), 'slug', slug, 'src', src, 'inscrit', created_at,
        'etape', case when premiere_prestation is not null then 'prestation' when premiere_demande is not null then 'demande'
                      when en_ligne then 'en_ligne' when horaires then 'horaires' when salon_id is not null then 'salon' else 'inscrit' end,
        'demandes30', demandes_30, 'autoConfirm', auto_confirm
      ) order by created_at desc), '[]'::jsonb) from etapes)
  )
$$;

-- ------------------------------------------------------------------ demandes et réponses des pros
create or replace function public.growth_requests(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with d as (
    select b.* from bookings b join salons s on s.id = b.salon_id
    where s.is_visible and b.source = 'online' and b.created_at > now() - make_interval(days => p_days)
  ),
  manuelles as (
    -- Demandes qui ont attendu une réponse : confirmées après coup, refusées par le salon, ou expirées.
    select * from d where pro_responded_at is not null
      or (status = 'cancelled' and cancelled_by = 'system' and cancellation_reason = 'Demande non confirmée à temps')
  )
  select jsonb_build_object(
    'enLigne', (select count(*) from d),
    'aValider', (select count(*) from manuelles),
    'expirees', (select count(*) from d where status = 'cancelled' and cancelled_by = 'system' and cancellation_reason = 'Demande non confirmée à temps'),
    'refusees', (select count(*) from d where status = 'cancelled' and cancelled_by = 'salon' and pro_responded_at is not null),
    'derniereMinute', (select count(*) from d where starts_at - created_at < interval '3 hours'),
    'reponseMedianeMin', (select round((percentile_cont(0.5) within group (order by extract(epoch from (pro_responded_at - created_at)) / 60.0))::numeric)
                          from d where pro_responded_at is not null),
    'reponseP90Min', (select round((percentile_cont(0.9) within group (order by extract(epoch from (pro_responded_at - created_at)) / 60.0))::numeric)
                      from d where pro_responded_at is not null),
    'mesureDepuis', (select min(pro_responded_at) from bookings)
  )
$$;

-- ------------------------------------------------------------------ segments des clientes (score de comportement)
-- Chaque compte cliente : jamais réservé, demande sans visite, rendez-vous à venir, à jour, à revoir
-- bientôt (≥ 0,9 × son rythme), à risque (≥ 2 ×), perdue (≥ 4 × ou plus de 180 jours). Rythme = celui du
-- métier de sa dernière visite, rapproché du sien (comme `growth_rebook_candidates`). Plus les retours
-- attendus sur 7 et 30 jours (prédiction de la prochaine réservation).
create or replace function public.growth_client_segments(p_rythmes jsonb, p_defaut integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with comptes as (select id from profiles where role = 'client'),
  faits as (
    select b.client_id, b.starts_at, sv.category_id,
           row_number() over (partition by b.client_id order by b.starts_at desc) as rang,
           lag(b.starts_at) over (partition by b.client_id order by b.starts_at) as precedent
    from bookings b left join services sv on sv.id = b.service_id
    where b.status = 'completed' and b.client_id is not null
  ),
  par as (
    select f.client_id, count(*) as visites, max(f.starts_at) as derniere,
      percentile_cont(0.5) within group (order by extract(epoch from (f.starts_at - f.precedent)) / 86400.0) filter (where f.precedent is not null) as ecart,
      max(f.category_id) filter (where f.rang = 1) as cat
    from faits f group by f.client_id
  ),
  r as (
    select c.id,
      exists (select 1 from bookings u where (u.client_id = c.id or u.booked_by = c.id) and u.status in ('pending', 'confirmed') and u.starts_at > now()) as a_venir,
      exists (select 1 from bookings b where b.client_id = c.id) as a_reserve,
      p.derniere, p.visites,
      case when p.client_id is null then null
           else (case when p.ecart is null then coalesce((p_rythmes ->> p.cat)::numeric, p_defaut)
                 else least(1.0, (p.visites - 1) / 3.0) * greatest(7, least(120, p.ecart))
                    + (1 - least(1.0, (p.visites - 1) / 3.0)) * coalesce((p_rythmes ->> p.cat)::numeric, p_defaut) end) end as rythme
    from comptes c left join par p on p.client_id = c.id
  ),
  seg as (
    select r.*, extract(epoch from (now() - r.derniere)) / 86400.0 as jours,
      case
        when r.a_venir then 'a_venir'
        when not r.a_reserve then 'jamais'
        when r.derniere is null then 'sans_visite'
        when extract(epoch from (now() - r.derniere)) / 86400.0 > 180 or extract(epoch from (now() - r.derniere)) / 86400.0 >= 4 * r.rythme then 'perdue'
        when extract(epoch from (now() - r.derniere)) / 86400.0 >= 2 * r.rythme then 'a_risque'
        when extract(epoch from (now() - r.derniere)) / 86400.0 >= 0.9 * r.rythme then 'a_revoir'
        else 'a_jour'
      end as segment
    from r
  )
  select jsonb_build_object(
    'segments', (select coalesce(jsonb_object_agg(segment, n), '{}'::jsonb) from (select segment, count(*) as n from seg group by segment) t),
    'attendues7', (select count(*) from seg where segment = 'a_jour' and derniere + make_interval(days => ceil(rythme)::int) < now() + interval '7 days'),
    'attendues30', (select count(*) from seg where segment = 'a_jour' and derniere + make_interval(days => ceil(rythme)::int) < now() + interval '30 days'),
    'optouts', (select count(*) from growth_optouts)
  )
$$;

-- ------------------------------------------------------------------ trafic par canal (mesure anonyme)
-- Par provenance sur N jours : sessions, départ en moins de 2 s, plus d'une page, page d'un salon vue,
-- choix d'un créneau (« Quand ? »), réservation, inscription pro, pro en ligne. Sert à voir OÙ le
-- parcours casse pour chaque réseau.
create or replace function public.growth_traffic(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with ev as (select * from site_events where at > now() - make_interval(days => p_days)),
  s as (
    select sid, min(src) as src,
      count(*) filter (where kind = 'view') as vues,
      coalesce(sum(dur_ms) filter (where kind = 'leave'), 0) as duree,
      bool_or(kind = 'view' and page like '/s/%') as salon,
      bool_or(kind = 'view' and page like '%/reserver/quand%') as quand,
      bool_or(kind = 'step' and step = 'reserve') as reserve,
      bool_or(kind = 'step' and step = 'inscription') as inscription,
      bool_or(kind = 'step' and step = 'inscription_pro') as inscription_pro,
      bool_or(kind = 'step' and step = 'salon_en_ligne') as pro_en_ligne,
      (array_agg(page order by at, id) filter (where kind = 'view'))[1] as entree
    from ev group by sid
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'src', src, 'sessions', n, 'moins2s', moins2s, 'plusUnePage', plus1, 'salon', salon, 'quand', quand,
    'reserve', reserve, 'inscription', inscription, 'inscriptionPro', inscription_pro, 'proEnLigne', pro_en_ligne, 'entree', entree
  ) order by n desc), '[]'::jsonb)
  from (
    select coalesce(src, 'direct') as src, count(*) as n,
      count(*) filter (where duree < 2000) as moins2s,
      count(*) filter (where vues > 1) as plus1,
      count(*) filter (where salon) as salon,
      count(*) filter (where quand) as quand,
      count(*) filter (where reserve) as reserve,
      count(*) filter (where inscription) as inscription,
      count(*) filter (where inscription_pro) as inscription_pro,
      count(*) filter (where pro_en_ligne) as pro_en_ligne,
      mode() within group (order by entree) as entree
    from s group by 1
  ) t
$$;

-- ------------------------------------------------------------------ valeur par canal d'acquisition (clientes)
-- Provenance retenue à l'inscription (`user_metadata.acq.src`) : comptes, nouveaux sur N jours, premières
-- réservations en ligne sur N jours, clientes venues au moins une fois, chiffre réalisé chez les salons
-- (total et sur N jours), salons visibles seulement comme `growth_kpis`. Le coût (dépenses saisies en €)
-- est rapproché côté API.
create or replace function public.growth_channels(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  with clients as (
    select p.id, p.created_at, coalesce(nullif(u.raw_user_meta_data -> 'acq' ->> 'src', ''), 'direct') as src
    from profiles p join auth.users u on u.id = p.id
    where p.role = 'client' and u.email not like '%@salondz.test'
  ),
  premiere as (
    select b.client_id, min(b.created_at) as at from bookings b join salons s on s.id = b.salon_id and s.is_visible
    where b.client_id is not null and b.source = 'online' group by b.client_id
  ),
  realise as (
    select b.client_id, sum(b.price_da) as ca, sum(b.price_da) filter (where b.starts_at > now() - make_interval(days => p_days)) as ca_periode,
           count(*) as visites
    from bookings b join salons s on s.id = b.salon_id and s.is_visible
    where b.client_id is not null and b.status = 'completed' group by b.client_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'src', src, 'comptes', comptes, 'nouveaux', nouveaux, 'premieresResa', premieres, 'premieresResaTotal', premieres_total,
    'avecVisite', avec_visite, 'ca', ca, 'caPeriode', ca_periode
  ) order by comptes desc), '[]'::jsonb)
  from (
    select c.src, count(*) as comptes,
      count(*) filter (where c.created_at > now() - make_interval(days => p_days)) as nouveaux,
      count(pr.client_id) filter (where pr.at > now() - make_interval(days => p_days)) as premieres,
      count(pr.client_id) as premieres_total,
      count(r.client_id) as avec_visite,
      coalesce(sum(r.ca), 0) as ca,
      coalesce(sum(r.ca_periode), 0) as ca_periode
    from clients c
    left join premiere pr on pr.client_id = c.id
    left join realise r on r.client_id = c.id
    group by c.src
  ) t
$$;

revoke execute on function public.growth_alternative_candidates() from public, anon, authenticated;
revoke execute on function public.growth_liquidity() from public, anon, authenticated;
revoke execute on function public.growth_pro_funnel() from public, anon, authenticated;
revoke execute on function public.growth_requests(integer) from public, anon, authenticated;
revoke execute on function public.growth_client_segments(jsonb, integer) from public, anon, authenticated;
revoke execute on function public.growth_traffic(integer) from public, anon, authenticated;
revoke execute on function public.growth_channels(integer) from public, anon, authenticated;
revoke execute on function public.booking_pro_responded() from public, anon, authenticated;
grant execute on function public.growth_alternative_candidates() to service_role;
grant execute on function public.growth_liquidity() to service_role;
grant execute on function public.growth_pro_funnel() to service_role;
grant execute on function public.growth_requests(integer) to service_role;
grant execute on function public.growth_client_segments(jsonb, integer) to service_role;
grant execute on function public.growth_traffic(integer) to service_role;
grant execute on function public.growth_channels(integer) to service_role;
