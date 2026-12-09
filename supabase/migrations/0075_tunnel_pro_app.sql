-- Adresse officielle unique salondz.com/app (9 déc. 2026) : l'entonnoir des professionnels commence
-- désormais à la page des campagnes et va jusqu'au salon EN LIGNE, l'indicateur qui compte.
--   landing_page_view            = vue de /app (ou de l'ancienne /telecharger)
--   professional_cta_click       = « Rejoindre Salon DZ gratuitement » (ancien tl_site_pro)
--   app_store_redirect           = vers le store (ancien tl_store_pro) — jamais compté comme un pro acquis
--   signup_started               = pro_creer (formulaire, WhatsApp, Google/Apple)
--   signup_completed             = inscription_pro
--   professional_profile_completed = salon_cree
--   professional_activated       = salon_en_ligne (prestations créées, page publiée)
-- Comptage PAR VISITEUR (vid) et non plus par session, une fois par étape ; tunnel par source
-- (`tunnelProSrc`). Fonction en lecture seule : `create or replace`, privilèges conservés et re-révoqués.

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
    bool_or(e.kind = 'step' and e.step = 'reserve') as reserve
  from ev e group by e.sid
),
-- Tunnel des PROFESSIONNELS par VISITEUR (même appareil, `vid`), pas par session : un pro qui revient
-- plus de 30 min après la pub (inscription finie le soir) cassait le tunnel en deux. Chaque étape est
-- comptée UNE fois par visiteur ; la provenance est celle de sa PREMIÈRE visite de la période.
pro_vis as (
  select e.vid,
    (array_agg(e.src order by e.at))[1] as src,
    bool_or(e.kind = 'view' and e.page in ('/app', '/telecharger')) as landing,
    bool_or(e.kind = 'step' and e.step in ('professional_cta_click', 'tl_site_pro')) as cta,
    bool_or(e.kind = 'step' and e.step in ('app_store_redirect', 'tl_store_pro')) as store,
    bool_or(e.kind = 'view' and e.page = '/professionnels') as site,
    bool_or(e.kind = 'view' and e.page like '/pro/acces%') as acces,
    bool_or((e.kind = 'view' and e.page in ('/pro/acces/creer', '/pro/acces/whatsapp'))
            or (e.kind = 'step' and e.step like 'oauth\_%\_pro')) as creer,
    bool_or(e.kind = 'step' and e.step = 'connexion_pro') as connexion,
    bool_or(e.kind = 'step' and e.step = 'inscription_pro') as inscrit,
    bool_or(e.kind = 'step' and e.step = 'salon_cree') as salon,
    bool_or(e.kind = 'step' and e.step = 'salon_en_ligne') as actif,
    bool_or(e.kind = 'step' and e.step in ('enligne_appli', 'app_store_redirect_apres')) as appli
  from ev e group by e.vid
),
pro_nouveaux as (
  -- Un pro DÉJÀ inscrit qui se connecte sort du tunnel (compté à part).
  select * from pro_vis where not (connexion and not inscrit)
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
      'landing', count(*) filter (where landing),
      'cta', count(*) filter (where cta),
      'store', count(*) filter (where store),
      'site', count(*) filter (where site),
      'acces', count(*) filter (where acces),
      'creer', count(*) filter (where creer),
      'inscrit', count(*) filter (where inscrit),
      'salon', count(*) filter (where salon),
      'actif', count(*) filter (where actif),
      'appli', count(*) filter (where appli),
      'connexions', (select count(*) from pro_vis where connexion and not inscrit))
    from pro_nouveaux),
  -- Le même tunnel PAR SOURCE (filtre de l'administration) : les 10 sources qui amènent le plus.
  'tunnelProSrc', coalesce((
    select jsonb_agg(x order by (x->>'landing')::int + (x->>'creer')::int desc) from (
      select jsonb_build_object('src', src,
        'landing', count(*) filter (where landing), 'cta', count(*) filter (where cta),
        'store', count(*) filter (where store), 'site', count(*) filter (where site),
        'acces', count(*) filter (where acces), 'creer', count(*) filter (where creer),
        'inscrit', count(*) filter (where inscrit), 'salon', count(*) filter (where salon),
        'actif', count(*) filter (where actif), 'appli', count(*) filter (where appli), 'connexions', 0) as x
      from pro_nouveaux
      where landing or site or acces or creer
      group by src
      order by count(*) desc
      limit 10
    ) t
  ), '[]'::jsonb)
);
$$;

revoke execute on function public.site_stats(timestamptz, timestamptz) from public, anon, authenticated;
