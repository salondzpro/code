-- MARKETING CIBLÉ (11 déc. 2026) : offres personnelles autorisées par le pro, remplissage des créneaux
-- libres, bon moment d'envoi par cliente.
--
-- Une OFFRE est une réduction personnelle (10 % au moins, au plus le maximum choisi par le pro, 20 % par
-- défaut) envoyée par le moteur à UNE cliente pour UN salon qui l'a autorisée. Elle s'applique à un
-- rendez-vous pris en ligne chez ce salon et qui commence avant `valid_until` ; le prix enregistré ne
-- change pas, le pro déduit à l'encaissement (comme les promotions et la fidélité). Une offre suit le
-- compte (cascade) et se libère si le rendez-vous est annulé avant la fin de sa validité.

create table if not exists public.growth_offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  salon_id uuid not null references public.salons(id) on delete cascade,
  decision_id uuid references public.growth_decisions(id) on delete set null,
  pct smallint not null check (pct between 5 and 90),
  valid_until timestamptz not null,
  created_at timestamptz not null default now(),
  used_booking_id uuid references public.bookings(id) on delete set null,
  used_at timestamptz
);
create index if not exists growth_offers_user_idx on public.growth_offers (user_id, salon_id, valid_until desc);
create index if not exists growth_offers_booking_idx on public.growth_offers (used_booking_id) where used_booking_id is not null;
alter table public.growth_offers enable row level security;
revoke all on public.growth_offers from anon, authenticated;
grant all on public.growth_offers to service_role;

-- ------------------------------------------------------------------ candidats « retour », seuil réglable
-- Même calcul qu'en 0079, avec un seuil de rythme en paramètre (0,9 par défaut = « retour ») : le
-- REMPLISSAGE des créneaux libres vise aussi les clientes qui approchent de leur moment (0,6 × rythme).
drop function if exists public.growth_rebook_candidates(jsonb, integer);
create or replace function public.growth_rebook_candidates(p_rythmes jsonb, p_defaut integer default 30, p_ratio_min numeric default 0.9)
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
           else least(1.0, (r.visites - 1) / 3.0) * greatest(5, least(120, r.ecart))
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
    and extract(epoch from (now() - c.derniere)) / 86400.0 >= p_ratio_min * c.rythme
    and not exists (select 1 from growth_optouts o where o.user_id = c.client_id)
    and not exists (
      select 1 from bookings u
      where (u.client_id = c.client_id or u.booked_by = c.client_id)
        and u.status in ('pending', 'confirmed') and u.starts_at > now())
    and not exists (select 1 from blocked_clients bc where bc.salon_id = c.salon_id and bc.client_id = c.client_id)
$$;

-- ------------------------------------------------------------------ bon moment, par cliente
-- Heure (Alger) à laquelle elle réserve d'habitude, jour de la semaine de ses rendez-vous, et le nombre
-- de cas sur lesquels chaque préférence repose (une préférence sur un seul cas ne vaut rien).
create or replace function public.growth_client_timing(p_users uuid[])
returns table (user_id uuid, heure smallint, n_heure integer, jour smallint, n_jour integer)
language sql
stable
security definer
set search_path = public
as $$
  with h as (
    select b.client_id, extract(hour from b.created_at at time zone 'Africa/Algiers')::smallint as heure, count(*) as n
    from bookings b where b.client_id = any (p_users) and b.source = 'online' group by 1, 2
  ),
  hm as (select distinct on (client_id) client_id, heure, n from h order by client_id, n desc, heure desc),
  hn as (select client_id, sum(n)::int as total from h group by 1),
  d as (
    select b.client_id, extract(dow from b.starts_at at time zone 'Africa/Algiers')::smallint as jour, count(*) as n
    from bookings b where b.client_id = any (p_users) and b.status in ('completed', 'confirmed') group by 1, 2
  ),
  dm as (select distinct on (client_id) client_id, jour, n from d order by client_id, n desc, jour)
  select u, hm.heure, coalesce(hm.n, 0)::int, dm.jour, coalesce(dm.n, 0)::int
  from unnest(p_users) as u
  left join hm on hm.client_id = u
  left join dm on dm.client_id = u
$$;

-- ------------------------------------------------------------------ offres : libération après annulation
create or replace function public.growth_offers_reconcile()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update growth_offers o set used_booking_id = null, used_at = null
  from bookings b
  where o.used_booking_id = b.id and b.status = 'cancelled' and o.valid_until > now();
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.growth_rebook_candidates(jsonb, integer, numeric) from public, anon, authenticated;
revoke execute on function public.growth_client_timing(uuid[]) from public, anon, authenticated;
revoke execute on function public.growth_offers_reconcile() from public, anon, authenticated;
grant execute on function public.growth_rebook_candidates(jsonb, integer, numeric) to service_role;
grant execute on function public.growth_client_timing(uuid[]) to service_role;
grant execute on function public.growth_offers_reconcile() to service_role;
