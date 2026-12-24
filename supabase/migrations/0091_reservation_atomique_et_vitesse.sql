-- RÉSERVATION D'UN SEUL BLOC, RECHERCHE ET CRÉNEAUX PLUS RAPIDES (24 déc. 2026).
--
-- 1) `create_booking_full` : le rendez-vous, ses suppléments, qui l'a pris et sa provenance s'écrivent dans
--    UNE transaction. L'API les écrivait en quatre appels : arrêtée entre deux, elle laissait un
--    rendez-vous sans ses suppléments. La demande porte la clé d'idempotence du téléphone : rejouée
--    (réseau coupé, serveur redémarré), elle rend le rendez-vous DÉJÀ pris, jamais un second ni un refus.
-- 2) `search_salons_v2` : `enriched` MATÉRIALISÉ. Le planificateur recopiait l'appel des prochains
--    créneaux partout où il était lu : chaque salon était calculé 3 à 4 fois. Résultats identiques.
-- 3) `get_available_slots_for` : les rendez-vous se lisent sur 8 jours au lieu de tout l'historique du
--    salon (le plus long rendez-vous possible dure bien moins). Résultats identiques.
-- 4) `booking_risk_facts` : les sept comptages du bouclier de réservation en UN appel. Les seuils et le
--    score restent dans l'API (`lib/fraud.ts`).
-- Les fonctions remplacées gardent leurs droits (`create or replace`).

create table if not exists public.booking_requests (
  request_key text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists booking_requests_booking_idx on public.booking_requests (booking_id);
create index if not exists booking_requests_user_idx on public.booking_requests (user_id);
create index if not exists booking_requests_created_idx on public.booking_requests (created_at);
alter table public.booking_requests enable row level security;
revoke all on public.booking_requests from public, anon, authenticated;
grant select, insert, delete on public.booking_requests to service_role;

create or replace function public.create_booking_full(
  p_salon_id uuid,
  p_service_ids uuid[],
  p_staff_id uuid,
  p_starts_at timestamptz,
  p_client_id uuid,
  p_client_name text,
  p_client_phone text default null,
  p_notes text default null,
  p_source public.booking_source default 'online',
  p_enforce_rules boolean default true,
  p_request_key text default null,
  p_request_user uuid default null,
  p_booked_by uuid default null,
  p_booked_by_name text default null,
  p_origin text default null,
  p_price_from boolean default false,
  p_options jsonb default null
)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare
  v_b public.bookings%rowtype;
  v_extra int := 0;
  v_minutes int := 0;
  v_noms text;
  v_price int;
  v_deposit int;
  v_mode text;
  v_value int;
begin
  if p_request_key is not null then
    select b.* into v_b from public.booking_requests r join public.bookings b on b.id = r.booking_id
      where r.request_key = p_request_key and r.user_id = p_request_user;
    if found then return v_b; end if;
  end if;

  begin
    v_b := public.create_booking_multi(p_salon_id, p_service_ids, p_staff_id, p_starts_at, p_client_id,
      p_client_name, p_client_phone, p_notes, p_source, p_enforce_rules);

    if p_options is not null and jsonb_typeof(p_options) = 'array' and jsonb_array_length(p_options) > 0 then
      select coalesce(sum((o.v ->> 'priceDa')::int), 0), coalesce(sum(coalesce((o.v ->> 'minutes')::int, 0)), 0),
             string_agg(o.v ->> 'name', ' + ' order by o.i)
        into v_extra, v_minutes, v_noms
        from jsonb_array_elements(p_options) with ordinality as o(v, i);
    end if;
    v_price := v_b.price_da + v_extra;
    v_deposit := v_b.deposit_amount;
    -- Même règle que `create_booking_multi` et que `depositFor`, sur le nouveau total.
    if v_deposit is not null and v_extra <> 0 then
      select deposit_mode, deposit_value into v_mode, v_value from public.salons where id = p_salon_id;
      v_deposit := least(v_price, case when v_mode = 'fixed' then v_value
        else (ceil(v_price * v_value / 1000.0) * 10)::int end);
    end if;

    if p_price_from or v_noms is not null or p_booked_by is not null or p_origin is not null then
      update public.bookings b set
        price_from = p_price_from,
        price_da = v_price,
        service_name = case when v_noms is null then b.service_name else left(b.service_name || ' + ' || v_noms, 200) end,
        options = case when v_noms is null then b.options else p_options end,
        duration_minutes = b.duration_minutes + v_minutes,
        ends_at = b.ends_at + make_interval(mins => v_minutes),
        deposit_amount = v_deposit,
        booked_by = coalesce(p_booked_by, b.booked_by),
        booked_by_name = case when p_booked_by is null then b.booked_by_name else p_booked_by_name end,
        origin = coalesce(p_origin, b.origin)
      where b.id = v_b.id
      returning * into v_b;
    end if;

    if p_request_key is not null and p_request_user is not null then
      insert into public.booking_requests (request_key, user_id, booking_id) values (p_request_key, p_request_user, v_b.id);
    end if;
    return v_b;
  exception when others then
    -- La MÊME demande a pu aboutir pendant ce temps (reprise en parallèle) : son rendez-vous est la réponse.
    if p_request_key is not null then
      select b.* into v_b from public.booking_requests r join public.bookings b on b.id = r.booking_id
        where r.request_key = p_request_key and r.user_id = p_request_user;
      if found then return v_b; end if;
    end if;
    -- Le temps en plus des suppléments chevauche un autre rendez-vous.
    if sqlstate = '23P01' then
      raise exception 'SLOT_TAKEN' using errcode = 'P0001';
    end if;
    raise;
  end;
end $$;
revoke execute on function public.create_booking_full(uuid, uuid[], uuid, timestamptz, uuid, text, text, text, public.booking_source, boolean, text, uuid, uuid, text, text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.create_booking_full(uuid, uuid[], uuid, timestamptz, uuid, text, text, text, public.booking_source, boolean, text, uuid, uuid, text, text, boolean, jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.search_salons_v2(p_q text DEFAULT NULL::text, p_wilaya smallint DEFAULT NULL::smallint, p_city text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_gender gender_target DEFAULT NULL::gender_target, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_radius_km double precision DEFAULT NULL::double precision, p_sort text DEFAULT 'relevance'::text, p_available_today boolean DEFAULT false, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_rating_min numeric DEFAULT NULL::numeric)
 RETURNS TABLE(id uuid, slug text, name text, city text, zone text, wilaya_code smallint, cover_url text, logo_url text, gender_target gender_target, rating_avg numeric, rating_count integer, category_ids text[], min_price_da integer, distance_km double precision, lat double precision, lng double precision, top_services jsonb, next_slots jsonb, next_available jsonb, is_open_now boolean, total_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  with reperes as (
    select (p_lat is not null and p_lng is not null and p_radius_km is not null) as p_situe,
           (coalesce(public.search_flat(p_q), '') <> '') as p_texte
  ),
  zone as (
    select s.*,
      case when p_lat is not null and p_lng is not null and s.lat is not null and s.lng is not null then
        6371 * acos(least(1.0, cos(radians(p_lat)) * cos(radians(s.lat)) * cos(radians(s.lng) - radians(p_lng))
                  + sin(radians(p_lat)) * sin(radians(s.lat))))
      end as dist,
      coalesce((select array_agg(sc.category_id order by sc.category_id)
                from public.salon_categories sc where sc.salon_id = s.id), '{}'::text[]) as cat_ids0
    from public.salons s, reperes
    where s.is_visible
      and (p_lat is null or p_lng is null or p_radius_km is null or (
        s.lat between p_lat - p_radius_km / 111.0 and p_lat + p_radius_km / 111.0
        and s.lng between p_lng - p_radius_km / (111.0 * greatest(0.2, cos(radians(p_lat))))
                      and p_lng + p_radius_km / (111.0 * greatest(0.2, cos(radians(p_lat))))))
      and (p_situe or p_wilaya is null or s.wilaya_code = p_wilaya)
      and (p_situe or p_city is null or public.f_unaccent(s.city) ilike public.f_unaccent(p_city)
           or public.f_unaccent(coalesce(s.zone, '')) ilike public.f_unaccent(p_city))
      and (p_gender is null or s.gender_target = p_gender or s.gender_target = 'unisex')
      and (p_category is null or exists (
        select 1 from public.salon_categories sc where sc.salon_id = s.id and sc.category_id = p_category))
      and (p_rating_min is null or (s.rating_count > 0 and s.rating_avg >= p_rating_min))
  ),
  base as (
    select z.*,
      (select min(sv.price_da) from public.services sv where sv.salon_id = z.id and sv.is_active) as min_price,
      (select min(sv.duration_minutes) from public.services sv where sv.salon_id = z.id and sv.is_active) as min_duration,
      case when r.p_texte then public.search_text_score(
        z.name,
        concat_ws(' ', z.city, z.zone,
          (select string_agg(sv.name, ' ') from public.services sv where sv.salon_id = z.id and sv.is_active
             and public.search_service_side(sv.name, sv.category_id, p_gender)),
          (select string_agg(c.label_fr || ' ' || coalesce(c.label_ar, ''), ' ')
             from public.categories c where c.id = any (z.cat_ids0) and (p_gender is null or c.market::text = p_gender::text))),
        (select coalesce(array_agg(c.id), '{}'::text[]) from public.categories c
          where c.id = any (z.cat_ids0) and (p_gender is null or c.market::text = p_gender::text)), p_q) else 1 end as txt
    from zone z, reperes r
  ),
  -- Candidats : les plus pertinents puis les plus proches, avant le calcul (coûteux) des créneaux.
  candidates as (
    select * from base b
    where b.txt > 0
      and (p_radius_km is null or b.dist is null or b.dist <= p_radius_km)
    order by b.txt desc,
             (case when p_lat is not null and p_lng is not null and b.lat is not null then 0 else 1 end),
             b.dist asc nulls last, b.rating_avg desc, b.rating_count desc, b.created_at desc
    limit 200
  ),
  enriched as materialized (
    select b.*,
      coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'priceDa', t.price_da) order by t.sort_order)
                from (select sv.name, sv.price_da, sv.sort_order from public.services sv
                      where sv.salon_id = b.id and sv.is_active and public.search_service_side(sv.name, sv.category_id, p_gender)
                      order by sv.sort_order, sv.created_at limit 3) t),
               '[]'::jsonb) as top_svc,
      public.next_availability(b.id, b.min_duration, 3, 7) as next_avail,
      exists (
        select 1 from public.opening_hours oh
        where oh.salon_id = b.id and not oh.is_closed
          and oh.day_of_week = extract(dow from (now() at time zone 'Africa/Algiers'))::int
          and (now() at time zone 'Africa/Algiers')::time between oh.opens_at and oh.closes_at
      ) as open_now
    from candidates b
  ),
  with_today as (
    select e.*,
      case when e.next_avail is not null and (e.next_avail->>'date') = to_char((now() at time zone 'Africa/Algiers')::date, 'YYYY-MM-DD')
           then e.next_avail->'slots' else '[]'::jsonb end as slots_today
    from enriched e
  ),
  scored as (
    select w.*,
      -- Pertinence façon place de marché mûre : chaque signal entre 0 et 1, pondéré.
      (case when r.p_texte then 0.45 * least(w.txt, 1.3) / 1.3 else 0 end)
      -- Proximité : décroissance exponentielle (moitié du poids à ~0,7 × l'échelle).
      + (case when r.p_texte then 0.20 else 0.30 end)
        * (case when w.dist is null then 0.4
                else exp(-w.dist / greatest(coalesce(p_radius_km, 10) / 2.0, 1.5)) end)
      -- Qualité : note bayésienne (a priori 4,0 pour 3 avis), ramenée sur 1.
      + (case when r.p_texte then 0.15 else 0.25 end)
        * ((coalesce(w.rating_avg, 0) * coalesce(w.rating_count, 0) + 4.0 * 3) / (coalesce(w.rating_count, 0) + 3) / 5.0)
      -- Disponibilité : aujourd'hui, sinon dans la semaine.
      + (case when r.p_texte then 0.15 else 0.35 end)
        * (case when jsonb_array_length(w.slots_today) > 0 then 1 when w.next_avail is not null then 0.5 else 0 end)
      + 0.05 * (case when w.open_now then 1 else 0 end)
      as score
    from with_today w, reperes r
    where (not p_available_today or jsonb_array_length(w.slots_today) > 0)
  )
  select f.id, f.slug, f.name, f.city, f.zone, f.wilaya_code, f.cover_url, f.logo_url, f.gender_target,
         f.rating_avg, f.rating_count, f.cat_ids0, f.min_price, f.dist, f.lat, f.lng, f.top_svc, f.slots_today, f.next_avail, f.open_now,
         count(*) over () as total_count
  from scored f
  order by
    case when p_sort = 'rating' then -coalesce(f.rating_avg, 0) end asc nulls last,
    case when p_sort = 'price_asc' then f.min_price end asc nulls last,
    case when p_sort = 'price_desc' then -f.min_price end asc nulls last,
    case when p_sort = 'distance' then f.dist end asc nulls last,
    case when p_sort = 'relevance' or p_sort is null then -f.score end asc,
    f.dist asc nulls last,
    f.rating_avg desc, f.rating_count desc, f.created_at desc
  limit greatest(1, least(p_limit, 50)) offset greatest(0, p_offset)
$function$

;

CREATE OR REPLACE FUNCTION public.get_available_slots_for(p_salon_id uuid, p_duration_minutes integer, p_date date, p_staff_id uuid DEFAULT NULL::uuid, p_enforce_lead_time boolean DEFAULT true, p_exclude_booking uuid DEFAULT NULL::uuid, p_service_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(slot_start timestamp with time zone, staff_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      and b.starts_at < v_day_end and b.starts_at > v_day_start - interval '8 days' and b.ends_at > v_day_start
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
      and pb.starts_at < v_day_end and pb.starts_at > v_day_start - interval '8 days' and pb.ends_at > v_day_start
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
end $function$

;

create or replace function public.booking_risk_facts(p_user_id uuid, p_ip text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  with tentatives as (
    select outcome, score, created_at from public.booking_attempts
    where user_id = p_user_id and created_at >= now() - interval '1 day'
  ),
  siennes as (
    select status, cancelled_by, starts_at, created_at, cancelled_at from public.bookings
    where (client_id = p_user_id or booked_by = p_user_id) and source = 'online'
      and ((status = 'pending' and starts_at >= now())
        or (status = 'cancelled' and cancelled_by = 'client' and created_at >= now() - interval '1 day'))
  )
  select jsonb_build_object(
    'n10', (select count(*) from tentatives where outcome = 'ok' and created_at >= now() - interval '10 minutes'),
    'n60', (select count(*) from tentatives where outcome = 'ok' and created_at >= now() - interval '1 hour'),
    'nDay', (select count(*) from tentatives where outcome = 'ok'),
    'refusedDay', (select count(*) from tentatives where outcome <> 'ok' and score > 0),
    'ipAccounts', (select count(distinct a.user_id) from public.booking_attempts a
      where p_ip is not null and a.ip = p_ip and a.user_id <> p_user_id and a.created_at >= now() - interval '1 hour'),
    'pending', (select count(*) from siennes where status = 'pending'),
    'churn', (select count(*) from siennes where status = 'cancelled' and cancelled_at - created_at < interval '1 hour')
  )
$$;
revoke execute on function public.booking_risk_facts(uuid, text) from public, anon, authenticated;
grant execute on function public.booking_risk_facts(uuid, text) to service_role;
