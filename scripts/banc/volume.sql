-- Volume fictif du BANC LOCAL : 1 000 salons, 9 000 clientes, ~200 000 rendez-vous. Aucune donnée réelle.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('00000000-0000-4000-a000-' || lpad(i::text, 12, '0'))::uuid, 'pro' || i || '@banc.invalid', now(),
       jsonb_build_object('role', 'pro', 'full_name', 'Pro ' || i, 'phone', '+2135' || lpad(i::text, 8, '0'))
from generate_series(1, 1000) i;
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('00000000-0000-4000-b000-' || lpad(i::text, 12, '0'))::uuid, 'client' || i || '@banc.invalid', now(),
       jsonb_build_object('role', 'client', 'full_name', 'Cliente ' || i, 'phone', '+2136' || lpad(i::text, 8, '0'))
from generate_series(1, 9000) i; -- 5001 à 9000 : sans rendez-vous, pour les essais

insert into public.salons (id, owner_id, slug, name, phone, wilaya_code, city, gender_target, is_published)
select ('00000000-0000-4000-c000-' || lpad(i::text, 12, '0'))::uuid, ('00000000-0000-4000-a000-' || lpad(i::text, 12, '0'))::uuid,
       'banc-' || i, 'Salon banc ' || i, '+2135' || lpad(i::text, 8, '0'), 1 + i % 48, 'Ville ' || (i % 48),
       (array['women', 'men', 'unisex'])[1 + i % 3]::public.gender_target, true
from generate_series(1, 1000) i;
insert into public.salon_categories (salon_id, category_id)
select s.id, c.id from public.salons s
cross join lateral (select id from public.categories order by md5(id || s.id::text) limit 2) c on conflict do nothing;
insert into public.opening_hours (salon_id, day_of_week, opens_at, closes_at)
select s.id, d, '08:00', '20:00' from public.salons s, generate_series(0, 6) d on conflict do nothing;
insert into public.services (salon_id, name, duration_minutes, price_da, category_id, sort_order)
select s.id, 'Prestation ' || k, 15 * (1 + k % 4), 500 * k,
       (select category_id from public.salon_categories c where c.salon_id = s.id order by 1 limit 1), k
from public.salons s, generate_series(1, 8) k;

-- Rendez-vous sans chevauchement : 60 jours passés, 20 à venir ; déclencheurs coupés (pas de notification).
set session_replication_role = replica;
insert into public.bookings (salon_id, client_id, staff_id, service_id, service_name, duration_minutes, price_da,
                             starts_at, ends_at, status, source, client_name, client_phone)
select s.id, ('00000000-0000-4000-b000-' || lpad((1 + (n * 7 + (j + 60) * 13 + h) % 5000)::text, 12, '0'))::uuid, st.id, sv.id,
       sv.name, 30, sv.price_da, t.debut, t.debut + interval '30 minutes',
       (case when j < 0 then 'completed' else 'confirmed' end)::public.booking_status, 'online', 'Cliente', '+213600000000'
from (select id, row_number() over (order by id) n from public.salons) s
join lateral (select id from public.staff where salon_id = s.id order by id limit 1) st on true
join lateral (select id, name, price_da from public.services where salon_id = s.id order by sort_order limit 1) sv on true
cross join generate_series(-60, 20) j
cross join generate_series(0, 4) h
cross join lateral (select ((current_date + j)::timestamp + make_interval(hours => 9 + 2 * h)) at time zone 'Africa/Algiers' debut) t
where (n + j + h) % 2 = 0;
set session_replication_role = origin;
