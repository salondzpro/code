-- SUIVI DE CROISSANCE PAR JOUR ET PAR PROVENANCE (21 déc. 2026, plan growth étape 1).
--
-- `growth_evenements(depuis)` : les quatre faits qui comptent, un par ligne, avec la provenance du compte
--   (`auth.users.raw_user_meta_data->'acq'`, posée à l'inscription ; « inconnue » sinon) :
--   inscription_pro, inscription_client, salon_publie (premier salon visible du pro, à sa création),
--   premier_rdv (première réservation EN LIGNE d'une vraie cliente — pas le pro lui-même —
--   non refusée par le salon ni annulée par la plateforme).
-- `growth_daily` : la même chose comptée par jour (heure d'Alger) et provenance, plus les visiteurs du site.
--   Les installs ne sont pas en base (Play Console / App Store Connect) : colonne laissée à null.
-- Comptes de test (@salondz.test) exclus. Lecture seule ; aucun droit pour anon / authenticated.

create or replace function public.growth_evenements(p_depuis timestamptz default now() - interval '90 days')
returns table (kind text, user_id uuid, salon_id uuid, at timestamptz, src text, campagne text)
language sql
stable
security definer
set search_path = public, auth
as $$
  with comptes as (
    select p.id, p.role::text as role, p.created_at,
           coalesce(nullif(u.raw_user_meta_data->'acq'->>'src', ''), 'inconnue') as src,
           coalesce(u.raw_user_meta_data->'acq'->>'c', '') as campagne
    from profiles p
    join auth.users u on u.id = p.id
    where coalesce(u.email, '') not like '%@salondz.test'
  ),
  premiers_salons as (
    select distinct on (s.owner_id) s.owner_id, s.id, s.created_at
    from salons s
    where s.is_published and s.is_visible
    order by s.owner_id, s.created_at
  ),
  premiers_rdv as (
    select distinct on (b.salon_id) b.salon_id, b.created_at
    from bookings b
    join salons s on s.id = b.salon_id
    where b.source = 'online'
      and b.client_id is not null
      and b.client_id <> s.owner_id
      and coalesce(b.cancelled_by::text, '') not in ('salon', 'platform')
    order by b.salon_id, b.created_at
  )
  select 'inscription_' || c.role, c.id, null::uuid, c.created_at, c.src, c.campagne
    from comptes c where c.created_at >= p_depuis
  union all
  select 'salon_publie', c.id, ps.id, ps.created_at, c.src, c.campagne
    from premiers_salons ps join comptes c on c.id = ps.owner_id where ps.created_at >= p_depuis
  union all
  select 'premier_rdv', c.id, ps.id, pr.created_at, c.src, c.campagne
    from premiers_rdv pr
    join premiers_salons ps on ps.id = pr.salon_id
    join comptes c on c.id = ps.owner_id
    where pr.created_at >= p_depuis;
$$;

revoke all on function public.growth_evenements(timestamptz) from public, anon, authenticated;
grant execute on function public.growth_evenements(timestamptz) to service_role;

create or replace view public.growth_daily as
with ev as (
  select (at at time zone 'Africa/Algiers')::date as jour, src, kind from public.growth_evenements(now() - interval '180 days')
),
visites as (
  select (min_at at time zone 'Africa/Algiers')::date as jour, src, count(*) as visiteurs
  from (select vid, min(at) as min_at, coalesce(nullif((array_agg(src order by at))[1], ''), 'direct') as src
        from public.site_events where at >= now() - interval '180 days' group by vid) v
  group by 1, 2
),
cles as (select jour, src from ev union select jour, src from visites)
select k.jour as date,
       k.src as source,
       null::integer as installs,
       coalesce(v.visiteurs, 0)::integer as visiteurs,
       count(*) filter (where e.kind = 'inscription_pro')::integer as inscrits_pro,
       count(*) filter (where e.kind = 'inscription_client')::integer as inscrits_client,
       count(*) filter (where e.kind = 'salon_publie')::integer as salons_publies,
       count(*) filter (where e.kind = 'premier_rdv')::integer as pros_actifs
from cles k
left join ev e on e.jour = k.jour and e.src = k.src
left join visites v on v.jour = k.jour and v.src = k.src
group by k.jour, k.src, v.visiteurs;

revoke all on public.growth_daily from public, anon, authenticated;
grant select on public.growth_daily to service_role;
