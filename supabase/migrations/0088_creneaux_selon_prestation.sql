-- HEURES PROPOSÉES SELON LA PRESTATION (22 déc. 2026, demande des professionnels, validée par le propriétaire).
--
-- Au choix du salon : toutes les 15 min (défaut, rien ne change) ou au rythme de la durée réservée (2 h -> 9:00,
-- 11:00, 13:00...). Les heures repartent de la fin de chaque rendez-vous ou blocage, délai du salon compris, et le
-- dernier créneau avant la fermeture est toujours proposé. L'agenda du professionnel n'est pas concerné.
alter table public.salons
  add column if not exists slots_by_duration boolean not null default false;

-- create or replace (même signature) : les privilèges existants sont conservés.
create or replace function public.get_available_slots_for(
  p_salon_id uuid,
  p_duration_minutes int,
  p_date date,
  p_staff_id uuid default null,
  p_enforce_lead_time boolean default true,
  p_exclude_booking uuid default null,
  p_service_ids uuid[] default null
)
returns table (slot_start timestamptz, staff_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  v_salon public.salons%rowtype;
  v_dow int;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_min_start timestamptz;
  v_duration interval;
  v_step interval;
  v_buffer interval;
begin
  select * into v_salon from public.salons where id = p_salon_id;
  if not found then return; end if;
  -- Salon suspendu par la plateforme (gelé ou masqué) : aucun créneau, pour personne. La
  -- suspension arrête ce qui ENTRE ; elle n'empêche pas de clore ce qui est déjà pris.
  if v_salon.suspended_at is not null then return; end if;
  if p_duration_minutes is null or p_duration_minutes <= 0 then return; end if;

  v_dow := extract(dow from p_date)::int; -- 0 = dimanche
  v_day_start := (p_date::timestamp) at time zone 'Africa/Algiers';
  v_day_end := v_day_start + interval '1 day';
  v_duration := make_interval(mins => p_duration_minutes);
  v_step := make_interval(mins => v_salon.slot_interval_minutes);
  v_buffer := make_interval(mins => coalesce(v_salon.buffer_minutes, 0));
  v_min_start := case when p_enforce_lead_time
    then now() + make_interval(mins => v_salon.booking_lead_time_minutes)
    else now() - interval '1 day' end;

  return query
  with staff_set as (
    select s.id
    from public.staff s
    where s.salon_id = p_salon_id and s.is_active
      and (p_staff_id is null or s.id = p_staff_id)
      and (p_service_ids is null or s.all_services or not exists (
        select 1 from unnest(p_service_ids) as req(service_id)
        where not exists (select 1 from public.staff_services ss where ss.staff_id = s.id and ss.service_id = req.service_id)
      ))
  ),
  windows as (
    -- Membre avec horaires personnalisés : ses plages du jour, bornées par l'ouverture du salon.
    select ss.id as sid,
           greatest(v_day_start + sh.starts_at::interval, v_day_start + oh.opens_at::interval) as win_start,
           least(v_day_start + sh.ends_at::interval, v_day_start + oh.closes_at::interval) as win_end
    from staff_set ss
    join public.staff_hours sh on sh.staff_id = ss.id and sh.day_of_week = v_dow
    join public.opening_hours oh on oh.salon_id = p_salon_id and oh.day_of_week = v_dow and not oh.is_closed
    where sh.starts_at < oh.closes_at and sh.ends_at > oh.opens_at
    union all
    -- Membre SANS aucun horaire personnalisé : horaires du salon.
    select ss.id,
           v_day_start + oh.opens_at::interval,
           v_day_start + oh.closes_at::interval
    from staff_set ss
    join public.opening_hours oh on oh.salon_id = p_salon_id and oh.day_of_week = v_dow and not oh.is_closed
    where not exists (select 1 from public.staff_hours sh where sh.staff_id = ss.id)
  ),
  busy as (
    select b.staff_id as sid, tstzrange(b.starts_at - v_buffer, b.ends_at + v_buffer, '[)') as r
    from public.bookings b
    where b.salon_id = p_salon_id and b.status in ('pending', 'confirmed')
      and b.starts_at < v_day_end and b.ends_at > v_day_start
      and b.id is distinct from p_exclude_booking
    union all
    select tb.staff_id, tstzrange(tb.starts_at, tb.ends_at, '[)')
    from public.time_blocks tb
    where tb.salon_id = p_salon_id and tb.starts_at < v_day_end and tb.ends_at > v_day_start
  ),
  -- SELON LA PRESTATION (0088) : les plages réellement libres de chaque membre (délai déjà retiré autour des rendez-vous).
  libres as (
    select w.sid, w.win_end, f as r
    from windows w
    cross join lateral unnest(
      tstzmultirange(tstzrange(w.win_start, w.win_end, '[)'))
      - coalesce((select range_agg(b.r) from busy b where b.sid is null or b.sid = w.sid), '{}'::tstzmultirange)
    ) as f
    where v_salon.slots_by_duration and w.win_start < w.win_end
  ),
  candidates as (
    -- Au rythme de la prestation, depuis le début de chaque plage libre.
    select l.sid, gs as s_start
    from libres l
    cross join lateral generate_series(lower(l.r), upper(l.r) - v_duration, v_duration + v_buffer) as gs
    union
    -- Le dernier créneau possible avant la fermeture est toujours proposé.
    select l.sid, upper(l.r) - v_duration
    from libres l
    where upper(l.r) = l.win_end and upper(l.r) - v_duration >= lower(l.r)
    union
    select w.sid, gs as s_start
    from windows w
    cross join lateral generate_series(w.win_start, w.win_end - v_duration, v_step) as gs
    where not v_salon.slots_by_duration
    union
    -- ENCHAÎNER (0086) : juste après un rendez-vous, délai du salon compris, même hors de la grille.
    select w.sid, pb.ends_at + v_buffer
    from windows w
    join public.bookings pb on pb.staff_id = w.sid and pb.salon_id = p_salon_id
      and pb.status in ('pending', 'confirmed')
      and pb.starts_at < v_day_end and pb.ends_at > v_day_start
      and pb.id is distinct from p_exclude_booking
    where not v_salon.slots_by_duration
      and pb.ends_at + v_buffer >= w.win_start
      and pb.ends_at + v_buffer <= w.win_end - v_duration
  )
  select distinct c.s_start, c.sid
  from candidates c
  where c.s_start >= v_min_start
    and not exists (
      select 1 from busy b
      where (b.sid is null or b.sid = c.sid)
        and b.r && tstzrange(c.s_start, c.s_start + v_duration, '[)')
    )
  order by c.s_start, c.sid;
end $$;
