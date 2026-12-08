-- MESURE D'AUDIENCE (8 déc. 2026, demande du propriétaire) : visites du site et des applications,
-- pages consultées, temps passé, où les visiteurs abandonnent, ce qui favorise ou freine la
-- réservation. Affiché dans l'administration (`/admin/statistiques`).
--
-- ANONYME PAR CONSTRUCTION :
--   • aucun compte, aucun nom, aucune adresse IP, aucun numéro : seulement un identifiant d'APPAREIL
--     tiré au hasard dans le navigateur (`vid`) et un identifiant de SESSION (`sid`) ;
--   • le chemin est NORMALISÉ avant l'envoi (`/s/:slug/reserver/quand`, `/rendez-vous/:id`) : ni nom
--     de salon, ni identifiant de rendez-vous ne partent ;
--   • l'administration n'est jamais mesurée ;
--   • purge automatique à 180 jours (cron).
-- Table sans politique RLS et droits retirés : seule l'API (clé de service) écrit et lit.

create table public.site_events (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  vid       text not null check (char_length(vid) between 8 and 40),
  sid       text not null check (char_length(sid) between 8 and 40),
  -- 'view' : page affichée ; 'leave' : page quittée (durée) ; 'step' : étape franchie (réservation…).
  kind      text not null check (kind in ('view', 'leave', 'step')),
  page      text not null check (char_length(page) <= 120),
  step      text check (char_length(step) <= 40),
  dur_ms    integer check (dur_ms between 0 and 3600000),
  src       text not null default 'direct' check (char_length(src) <= 20),
  device    text not null default 'mobile' check (device in ('mobile', 'tablette', 'ordinateur')),
  app       text not null default 'site' check (app in ('site', 'client', 'pro')),
  lang      text not null default 'fr' check (lang in ('fr', 'ar', 'en'))
);

create index site_events_at_idx on public.site_events (at);
create index site_events_sid_idx on public.site_events (sid, at);

alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;

-- ----------------------------------------------------------------------------------------------
-- Tableau de bord : TOUT est calculé ici, en une requête, sur la période demandée.
-- Une session = un `sid`. Rebond = une seule page vue et aucune étape franchie.
-- Conversion = session qui a franchi l'étape 'reserve' (rendez-vous créé).
-- ----------------------------------------------------------------------------------------------
create or replace function public.site_stats(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with ev as (
  select * from site_events where at >= p_from and at < p_to
),
v as (
  select ev.*, row_number() over (partition by sid order by at, id) as rn,
         row_number() over (partition by sid order by at desc, id desc) as rn_desc
  from ev where kind = 'view'
),
sess as (
  select e.sid,
         min(e.vid) as vid,
         min(e.at) as debut,
         max(e.at) as fin,
         count(*) filter (where e.kind = 'view') as vues,
         bool_or(e.kind = 'step' and e.step = 'reserve') as reserve,
         bool_or(e.kind = 'step') as etape,
         min(e.src) as src, min(e.device) as device, min(e.app) as app, min(e.lang) as lang,
         coalesce(sum(e.dur_ms) filter (where e.kind = 'leave'), 0) as duree
  from ev e group by e.sid
),
sess2 as (
  select s.*, en.page as entree, so.page as sortie
  from sess s
  left join v en on en.sid = s.sid and en.rn = 1
  left join v so on so.sid = s.sid and so.rn_desc = 1
),
tot as (
  select count(*) as sessions,
         count(distinct vid) as visiteurs,
         coalesce(sum(vues), 0) as vues,
         count(*) filter (where vues <= 1 and not etape) as rebonds,
         count(*) filter (where reserve) as reservations,
         coalesce(avg(duree) filter (where duree > 0), 0) as duree_moy
  from sess2
),
seg as (
  select 'src' as dim, src as val, count(*) n, count(*) filter (where reserve) r, count(*) filter (where vues <= 1 and not etape) b from sess2 group by src
  union all select 'device', device, count(*), count(*) filter (where reserve), count(*) filter (where vues <= 1 and not etape) from sess2 group by device
  union all select 'app', app, count(*), count(*) filter (where reserve), count(*) filter (where vues <= 1 and not etape) from sess2 group by app
  union all select 'lang', lang, count(*), count(*) filter (where reserve), count(*) filter (where vues <= 1 and not etape) from sess2 group by lang
  union all select 'entree', coalesce(entree, '?'), count(*), count(*) filter (where reserve), count(*) filter (where vues <= 1 and not etape) from sess2 group by entree
),
pages as (
  select p.page,
         count(*) filter (where p.kind = 'view') as vues,
         count(distinct p.sid) filter (where p.kind = 'view') as sessions,
         coalesce(avg(p.dur_ms) filter (where p.kind = 'leave'), 0) as duree_moy
  from ev p where p.kind in ('view', 'leave') group by p.page
),
sorties as (select sortie as page, count(*) as n from sess2 where sortie is not null group by sortie),
entrees as (select entree as page, count(*) as n from sess2 where entree is not null group by entree),
jours as (
  select to_char(date_trunc('day', debut at time zone 'Africa/Algiers'), 'YYYY-MM-DD') as jour,
         count(*) as sessions, count(distinct vid) as visiteurs, count(*) filter (where reserve) as reservations
  from sess2 group by 1
),
-- Entonnoirs : une session compte à une étape si elle a vu la page (ou franchi l'étape).
etapes as (
  select e.sid,
    bool_or(e.kind = 'view' and (e.page like '/s/:slug%' or e.page = '/:lien')) as salon,
    bool_or(e.kind = 'view' and e.page in ('/s/:slug/reserver', '/s/:slug/prestations')) as prestation,
    bool_or(e.kind = 'view' and e.page = '/s/:slug/reserver/quand') as quand,
    bool_or(e.kind = 'view' and e.page = '/s/:slug/reserver/recap') as confirmer,
    bool_or(e.kind = 'step' and e.step = 'reserve') as reserve,
    bool_or(e.kind = 'view' and e.page = '/professionnels') as pro_site,
    bool_or(e.kind = 'view' and e.page like '/pro/acces%') as pro_acces,
    bool_or(e.kind = 'view' and e.page = '/pro/acces/creer') as pro_creer,
    bool_or(e.kind = 'step' and e.step = 'inscription_pro') as pro_inscrit,
    bool_or(e.kind = 'step' and e.step = 'salon_cree') as pro_salon
  from ev e group by e.sid
)
select jsonb_build_object(
  'total', (select to_jsonb(tot) from tot),
  'jours', coalesce((select jsonb_agg(to_jsonb(jours) order by jour) from jours), '[]'::jsonb),
  'segments', coalesce((select jsonb_agg(jsonb_build_object('dim', dim, 'val', val, 'sessions', n, 'reservations', r, 'rebonds', b)) from seg), '[]'::jsonb),
  'pages', coalesce((
    select jsonb_agg(jsonb_build_object(
      'page', p.page, 'vues', p.vues, 'sessions', p.sessions, 'dureeMoy', round(p.duree_moy),
      'entrees', coalesce(e.n, 0), 'sorties', coalesce(s.n, 0)
    ) order by p.vues desc)
    from pages p left join sorties s on s.page = p.page left join entrees e on e.page = p.page
    where p.vues > 0
  ), '[]'::jsonb),
  'tunnelClient', (select jsonb_build_object(
      'visite', count(*), 'salon', count(*) filter (where salon), 'prestation', count(*) filter (where prestation),
      'quand', count(*) filter (where quand), 'confirmer', count(*) filter (where confirmer), 'reserve', count(*) filter (where reserve))
    from etapes),
  'tunnelPro', (select jsonb_build_object(
      'site', count(*) filter (where pro_site), 'acces', count(*) filter (where pro_acces), 'creer', count(*) filter (where pro_creer),
      'inscrit', count(*) filter (where pro_inscrit), 'salon', count(*) filter (where pro_salon))
    from etapes)
);
$$;

revoke execute on function public.site_stats(timestamptz, timestamptz) from public, anon, authenticated;
