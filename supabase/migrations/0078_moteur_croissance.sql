-- MOTEUR DE CROISSANCE (10 déc. 2026) — fondations : journal des décisions, intentions de réservation,
-- signaux des salons, candidats calculés en base, attribution et indicateurs du pilotage.
--
-- Principe : chaque décision du moteur (contacter telle personne, pour tel salon, avec tel message)
-- est JOURNALISÉE avec sa propension, qu'elle soit envoyée (live), calculée sans envoi (shadow) ou
-- retenue pour le groupe témoin (holdout). L'attribution se fait ici, en SQL, sur le seul résultat
-- qui compte : un rendez-vous pris en ligne dans la fenêtre, puis RÉALISÉ. Les décisions et les
-- intentions disparaissent avec le compte (cascade). Aucune table n'est lisible avec une clé publique.
-- Toutes les fonctions sont réservées à l'API (clé secrète) : execute révoqué pour anon/authenticated.

-- ------------------------------------------------------------------ journal des décisions
create table if not exists public.growth_decisions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  policy text not null,
  arm text not null,
  mode text not null check (mode in ('shadow', 'live', 'holdout')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  salon_id uuid references public.salons(id) on delete cascade,
  -- Valeur attendue au moment du choix (probabilité × panier) et probabilité de choisir CE bras :
  -- la propension rend possible l'évaluation hors ligne d'une autre politique (pondération inverse).
  score numeric,
  propensity numeric,
  window_days smallint not null default 7,
  context jsonb not null default '{}'::jsonb,
  notification_id uuid,
  sent_at timestamptz,
  opened_at timestamptz,
  booking_id uuid references public.bookings(id) on delete set null,
  booked_at timestamptz,
  outcome text check (outcome in ('completed', 'cancelled', 'no_show')),
  revenue_da integer,
  closed_at timestamptz,
  -- Jour d'Alger de la décision : au plus UNE décision par personne, politique, salon et jour, même si
  -- deux passages du moteur se chevauchent (l'index unique tranche, le second passage n'envoie rien).
  day date not null default ((now() at time zone 'Africa/Algiers')::date)
);
create unique index if not exists growth_decisions_once_idx on public.growth_decisions (user_id, policy, salon_id, day);
create index if not exists growth_decisions_user_idx on public.growth_decisions (user_id, created_at desc);
create index if not exists growth_decisions_policy_idx on public.growth_decisions (policy, created_at desc);
create index if not exists growth_decisions_open_idx on public.growth_decisions (created_at) where closed_at is null;
alter table public.growth_decisions enable row level security;
revoke all on public.growth_decisions from anon, authenticated;

-- ------------------------------------------------------------------ intentions de réservation
-- Une cliente CONNECTÉE arrive sur « Confirmer » : le site le dit (POST /v1/me/intention). Une seule
-- ligne par personne et par salon, la plus récente. Purgée après 7 jours.
create table if not exists public.growth_intents (
  user_id uuid not null references public.profiles(id) on delete cascade,
  salon_id uuid not null references public.salons(id) on delete cascade,
  service_ids uuid[] not null default '{}',
  starts_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, salon_id)
);
create index if not exists growth_intents_created_idx on public.growth_intents (created_at);
alter table public.growth_intents enable row level security;
revoke all on public.growth_intents from anon, authenticated;

-- ------------------------------------------------------------------ signaux des salons (pré-calculés)
create table if not exists public.growth_salon_signals (
  salon_id uuid primary key references public.salons(id) on delete cascade,
  views_30d integer not null default 0,
  online_30d integer not null default 0,
  completed_30d integer not null default 0,
  online_90d integer not null default 0,
  refused_90d integer not null default 0,
  open_min_7d integer not null default 0,
  booked_min_7d integer not null default 0,
  avg_ticket_da integer,
  refreshed_at timestamptz not null default now()
);
alter table public.growth_salon_signals enable row level security;
revoke all on public.growth_salon_signals from anon, authenticated;

-- Index utile au cron (clôture des rendez-vous confirmés terminés) et aux indicateurs.
create index if not exists bookings_confirmed_end_idx on public.bookings (ends_at) where status = 'confirmed';
create index if not exists bookings_created_idx on public.bookings (created_at);

-- ------------------------------------------------------------------ rafraîchissement des signaux
create or replace function public.growth_refresh_signals()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
  jour0 date := (now() at time zone 'Africa/Algiers')::date;
begin
  delete from growth_salon_signals g where not exists (select 1 from salons s where s.id = g.salon_id and s.is_visible);
  insert into growth_salon_signals as g (salon_id, views_30d, online_30d, completed_30d, online_90d, refused_90d, open_min_7d, booked_min_7d, avg_ticket_da, refreshed_at)
  select s.id,
    coalesce((select sum(v.views) from salon_page_views v where v.salon_id = s.id and v.day > jour0 - 30), 0)::int,
    (select count(*) from bookings b where b.salon_id = s.id and b.source = 'online' and b.created_at > now() - interval '30 days')::int,
    (select count(*) from bookings b where b.salon_id = s.id and b.status = 'completed' and b.starts_at > now() - interval '30 days')::int,
    (select count(*) from bookings b where b.salon_id = s.id and b.source = 'online' and b.created_at > now() - interval '90 days')::int,
    (select count(*) from bookings b where b.salon_id = s.id and b.source = 'online' and b.status = 'cancelled'
       and b.cancelled_by in ('salon', 'system') and b.created_at > now() - interval '90 days')::int,
    (coalesce((select sum(extract(epoch from (oh.closes_at - oh.opens_at)) / 60)
               from generate_series(jour0, jour0 + 6, interval '1 day') d
               join opening_hours oh on oh.salon_id = s.id and not oh.is_closed
                 and oh.day_of_week = extract(dow from d)::int and oh.closes_at > oh.opens_at), 0)
      * greatest(1, (select count(*) from staff st where st.salon_id = s.id and st.is_active and st.deleted_at is null)))::int,
    coalesce((select sum(b.duration_minutes) from bookings b where b.salon_id = s.id and b.status in ('pending', 'confirmed')
               and b.starts_at >= now() and b.starts_at < now() + interval '7 days'), 0)::int,
    (select round(avg(b.price_da))::int from bookings b where b.salon_id = s.id and b.status = 'completed'
       and b.starts_at > now() - interval '180 days'),
    now()
  from salons s
  where s.is_visible
  on conflict (salon_id) do update set
    views_30d = excluded.views_30d, online_30d = excluded.online_30d, completed_30d = excluded.completed_30d,
    online_90d = excluded.online_90d, refused_90d = excluded.refused_90d, open_min_7d = excluded.open_min_7d,
    booked_min_7d = excluded.booked_min_7d, avg_ticket_da = excluded.avg_ticket_da, refreshed_at = excluded.refreshed_at;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ------------------------------------------------------------------ candidats « retour »
-- Clientes (comptes) ayant au moins une visite RÉALISÉE dans un salon visible, arrivées au moment
-- habituel de leur prochaine visite. Rythme : celui du métier (`p_rythmes`, constantes TS), rapproché
-- de leur propre rythme dès la 2e visite (poids (visites − 1) / 3, plafonné à 1 ; écart borné 7-120 j).
-- Écartées : rendez-vous à venir n'importe où, compte suspendu, cliente bloquée par le salon, métier
-- sans retour attendu (`null`), dernière visite de plus de 180 jours.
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
    and not exists (
      select 1 from bookings u
      where (u.client_id = c.client_id or u.booked_by = c.client_id)
        and u.status in ('pending', 'confirmed') and u.starts_at > now())
    and not exists (select 1 from blocked_clients bc where bc.salon_id = c.salon_id and bc.client_id = c.client_id)
$$;

-- ------------------------------------------------------------------ candidats « favori »
-- Un salon gardé en favori depuis au moins un jour, sans réservation chez lui depuis 60 jours, et
-- aucune réservation à venir nulle part.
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

-- ------------------------------------------------------------------ candidats « panier »
-- « Confirmer » atteint il y a 40 min à 24 h, aucune réservation chez ce salon depuis, horaire visé
-- encore à plus de 2 h (ou inconnu).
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
    and not exists (
      select 1 from bookings b
      where (b.client_id = i.user_id or b.booked_by = i.user_id) and b.salon_id = i.salon_id
        and b.created_at >= i.created_at)
    and not exists (select 1 from blocked_clients bc where bc.salon_id = i.salon_id and bc.client_id = i.user_id)
$$;

-- ------------------------------------------------------------------ attribution
-- 1) vu : la notification a été lue ; 2) réservé : premier rendez-vous EN LIGNE de la personne (ou
-- pris par elle pour quelqu'un) dans la fenêtre, chez le salon visé ; 3) issue : réalisé / annulé /
-- absent, et le chiffre réalisé ; 4) fenêtre passée sans réservation : décision close sans succès.
create or replace function public.growth_reconcile()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  vus integer; reserves integer; issues integer; closes integer;
begin
  update growth_decisions g set opened_at = n.read_at
  from notifications n
  where g.notification_id = n.id and g.opened_at is null and n.read_at is not null;
  get diagnostics vus = row_count;

  with cible as (
    select g.id as gid, x.id as bid, x.created_at as bat
    from growth_decisions g
    join lateral (
      select b.id, b.created_at from bookings b
      where (b.client_id = g.user_id or b.booked_by = g.user_id)
        and (g.salon_id is null or b.salon_id = g.salon_id)
        and b.source = 'online'
        and b.created_at >= g.created_at
        and b.created_at < g.created_at + make_interval(days => g.window_days)
      order by b.created_at
      limit 1
    ) x on true
    where g.booking_id is null and g.booked_at is null and g.closed_at is null
  )
  update growth_decisions g set booking_id = c.bid, booked_at = c.bat
  from cible c where g.id = c.gid;
  get diagnostics reserves = row_count;

  update growth_decisions g
  set outcome = b.status::text,
      revenue_da = case when b.status = 'completed' then coalesce(b.price_da, 0) else 0 end,
      closed_at = now()
  from bookings b
  where g.booking_id = b.id and g.closed_at is null and b.status in ('completed', 'cancelled', 'no_show');
  get diagnostics issues = row_count;

  update growth_decisions g set closed_at = now()
  where g.closed_at is null
    and ((g.booked_at is null and g.created_at + make_interval(days => g.window_days) < now())
      -- Rendez-vous effacé (compte supprimé côté salon) : plus rien à attendre.
      or (g.booked_at is not null and g.booking_id is null));
  get diagnostics closes = row_count;

  delete from growth_intents where created_at < now() - interval '7 days';

  return jsonb_build_object('vus', vus, 'reserves', reserves, 'issues', issues, 'closes', closes);
end;
$$;

-- ------------------------------------------------------------------ performance du moteur
-- Agrégats par politique, bras et mode sur N jours (les fractions et l'incrémentalité sont faites
-- côté API, où vit l'échantillonnage bayésien).
create or replace function public.growth_engine_stats(p_days integer default 90)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'policy', policy, 'arm', arm, 'mode', mode,
    'decisions', decisions, 'sent', sent, 'opened', opened, 'booked', booked,
    'completed', completed, 'closed', closed, 'revenue', revenue)), '[]'::jsonb)
  from (
    select policy, arm, mode,
      count(*) as decisions,
      count(*) filter (where sent_at is not null) as sent,
      count(*) filter (where opened_at is not null) as opened,
      count(*) filter (where booked_at is not null) as booked,
      count(*) filter (where outcome = 'completed') as completed,
      count(*) filter (where closed_at is not null) as closed,
      coalesce(sum(revenue_da), 0) as revenue
    from growth_decisions
    where created_at > now() - make_interval(days => p_days)
    group by policy, arm, mode
  ) t
$$;

-- ------------------------------------------------------------------ indicateurs du pilotage
-- Périmètre : salons VISIBLES (les salons de démonstration masqués et les comptes de test n'y sont pas).
create or replace function public.growth_kpis(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
as $$
  with debut as (select now() - make_interval(days => p_days) as d),
  sv as (select s.id, s.name, s.slug from salons s where s.is_visible),
  b as (select bk.* from bookings bk join sv on sv.id = bk.salon_id),
  clients as (
    select p.id, p.created_at, coalesce(nullif(u.raw_user_meta_data -> 'acq' ->> 'src', ''), 'direct') as src
    from profiles p left join auth.users u on u.id = p.id
    where p.role = 'client'
  ),
  premiere_resa as (
    select client_id, min(created_at) as premiere from b
    where client_id is not null and source = 'online' group by client_id
  ),
  premiere_visite as (
    select client_id, min(starts_at) as premiere from b
    where client_id is not null and status = 'completed' group by client_id
  ),
  retenue as (
    select pv.client_id, pv.premiere, n.jours,
      exists (
        select 1 from b b2
        where b2.client_id = pv.client_id and b2.starts_at > pv.premiere
          and b2.status in ('completed', 'confirmed', 'pending')
          and b2.created_at <= pv.premiere + make_interval(days => n.jours)) as revenu
    from premiere_visite pv cross join (values (7), (30), (90)) as n(jours)
    where pv.premiere <= now() - make_interval(days => n.jours)
  ),
  realises as (select b.* from b, debut where b.status = 'completed' and b.starts_at >= debut.d),
  issues as (
    select b.* from b, debut
    where b.starts_at >= debut.d and b.starts_at < now() and b.status in ('completed', 'cancelled', 'no_show')
  ),
  periode as (select b.* from b, debut where b.created_at >= debut.d),
  semaines as (
    select generate_series(
      date_trunc('week', (now() at time zone 'Africa/Algiers') + interval '1 day') - interval '1 day' - interval '11 weeks',
      date_trunc('week', (now() at time zone 'Africa/Algiers') + interval '1 day') - interval '1 day', interval '1 week') as s
  )
  select jsonb_build_object(
    'days', p_days,
    'clients', jsonb_build_object(
      'total', (select count(*) from clients),
      'nouveaux', (select count(*) from clients, debut where clients.created_at >= debut.d),
      'premieresResa', (select count(*) from premiere_resa, debut where premiere >= debut.d),
      'avecResa', (select count(*) from premiere_resa),
      'avecVisite', (select count(*) from premiere_visite),
      'delaiPremiereResaJours', (
        select round((percentile_cont(0.5) within group (order by extract(epoch from (pr.premiere - c.created_at)) / 86400.0))::numeric, 1)
        from premiere_resa pr join clients c on c.id = pr.client_id where pr.premiere >= c.created_at)
    ),
    'reservations', jsonb_build_object(
      'creees', (select count(*) from periode),
      'enLigne', (select count(*) from periode where source = 'online'),
      'parOrigine', (select coalesce(jsonb_object_agg(o, n), '{}'::jsonb) from (
          select coalesce(origin, 'inconnue') as o, count(*) as n from periode where source = 'online' group by 1) t),
      'realisees', (select count(*) from realises),
      'annuleesClient', (select count(*) from issues where status = 'cancelled' and cancelled_by = 'client'),
      'annuleesSalon', (select count(*) from issues where status = 'cancelled' and cancelled_by in ('salon', 'system', 'platform')),
      'absences', (select count(*) from issues where status = 'no_show'),
      'tauxRealisation', (select round(count(*) filter (where status = 'completed')::numeric / nullif(count(*), 0), 3) from issues)
    ),
    'argent', jsonb_build_object(
      'caRealise', (select coalesce(sum(price_da), 0) from realises),
      'panierMoyen', (select round(avg(price_da)) from realises),
      'frequence', (select round(count(*)::numeric / nullif(count(distinct client_id), 0), 2) from realises where client_id is not null),
      'valeurVieClient', (select round(avg(t.ca)) from (
          select client_id, sum(price_da) as ca from b where status = 'completed' and client_id is not null group by client_id) t),
      'revenuPlateforme', (select coalesce(sum(amount_da), 0) from plan_payments, debut where status = 'paid' and livemode and paid_at >= debut.d),
      'revenuPlateformeTotal', (select coalesce(sum(amount_da), 0) from plan_payments where status = 'paid' and livemode)
    ),
    'retention', (select coalesce(jsonb_object_agg(jours, jsonb_build_object('cohorte', cohorte, 'revenus', revenus)), '{}'::jsonb) from (
        select jours, count(*) as cohorte, count(*) filter (where revenu) as revenus from retenue group by jours) t),
    'remplissage', (select jsonb_build_object(
        'ouvertMin', coalesce(sum(open_min_7d), 0), 'reserveMin', coalesce(sum(booked_min_7d), 0),
        'taux', round(sum(booked_min_7d)::numeric / nullif(sum(open_min_7d), 0), 3))
      from growth_salon_signals),
    'canaux', (select coalesce(jsonb_agg(jsonb_build_object('src', src, 'nouveaux', nouveaux, 'avecResa', avec_resa, 'avecVisite', avec_visite) order by nouveaux desc), '[]'::jsonb) from (
        select c.src, count(*) filter (where c.created_at >= (select d from debut)) as nouveaux,
          count(pr.client_id) as avec_resa, count(pv.client_id) as avec_visite
        from clients c
        left join premiere_resa pr on pr.client_id = c.id
        left join premiere_visite pv on pv.client_id = c.id
        group by c.src) t),
    'salons', (select coalesce(jsonb_agg(x order by (x ->> 'enLigne')::int desc, (x ->> 'vues')::int desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'id', sv.id, 'nom', sv.name, 'slug', sv.slug,
          'enLigne', (select count(*) from periode p where p.salon_id = sv.id and p.source = 'online'),
          'realisees', (select count(*) from realises r where r.salon_id = sv.id),
          'ca', (select coalesce(sum(price_da), 0) from realises r where r.salon_id = sv.id),
          'vues', coalesce(g.views_30d, 0),
          'enLigne30', coalesce(g.online_30d, 0),
          'refus90', coalesce(g.refused_90d, 0), 'enLigne90', coalesce(g.online_90d, 0),
          'remplissage', round(g.booked_min_7d::numeric / nullif(g.open_min_7d, 0), 3)) as x
        from sv left join growth_salon_signals g on g.salon_id = sv.id) t),
    'semaines', (select coalesce(jsonb_agg(jsonb_build_object(
        'semaine', to_char(w.s, 'YYYY-MM-DD'),
        'enLigne', (select count(*) from b where b.source = 'online' and (b.created_at at time zone 'Africa/Algiers') >= w.s and (b.created_at at time zone 'Africa/Algiers') < w.s + interval '1 week'),
        'realisees', (select count(*) from b where b.status = 'completed' and (b.starts_at at time zone 'Africa/Algiers') >= w.s and (b.starts_at at time zone 'Africa/Algiers') < w.s + interval '1 week'),
        'nouveaux', (select count(*) from clients c where (c.created_at at time zone 'Africa/Algiers') >= w.s and (c.created_at at time zone 'Africa/Algiers') < w.s + interval '1 week')
      ) order by w.s), '[]'::jsonb) from semaines w)
  )
$$;

revoke execute on function public.growth_refresh_signals() from public, anon, authenticated;
revoke execute on function public.growth_rebook_candidates(jsonb, integer) from public, anon, authenticated;
revoke execute on function public.growth_favorite_candidates() from public, anon, authenticated;
revoke execute on function public.growth_cart_candidates() from public, anon, authenticated;
revoke execute on function public.growth_reconcile() from public, anon, authenticated;
revoke execute on function public.growth_engine_stats(integer) from public, anon, authenticated;
revoke execute on function public.growth_kpis(integer) from public, anon, authenticated;
grant execute on function public.growth_refresh_signals() to service_role;
grant execute on function public.growth_rebook_candidates(jsonb, integer) to service_role;
grant execute on function public.growth_favorite_candidates() to service_role;
grant execute on function public.growth_cart_candidates() to service_role;
grant execute on function public.growth_reconcile() to service_role;
grant execute on function public.growth_engine_stats(integer) to service_role;
grant execute on function public.growth_kpis(integer) to service_role;
grant all on public.growth_decisions, public.growth_intents, public.growth_salon_signals to service_role;
