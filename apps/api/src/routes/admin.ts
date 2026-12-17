/**
 * Espace d'administration de la place de marché — VOIR (lot 1) et AGIR (lot 2).
 *
 * Conception dans `docs/ADMIN.md`. L'essentiel du travail d'un opérateur tient en une phrase :
 * « retrouve-moi ce salon et montre-moi ce qu'il voit ». Le reste — suspendre, masquer, annuler au
 * nom de la plateforme — sert les jours où il faut arrêter quelque chose.
 *
 * Trois règles tenues ici :
 *   • le garde est SERVEUR (`requireAdmin`) : les écrans ne protègent rien ;
 *   • la consultation d'une fiche nominative laisse une trace, et TOUTE action aussi, avec son
 *     motif. Un opérateur agit sur les données d'autrui ; il doit pouvoir s'en expliquer ;
 *   • rien ne se supprime : on suspend, on masque, on rétablit. La seule exception est la
 *     suppression d'un compte à la demande de son titulaire, réservée au niveau `owner`.
 */
import { bloquerFraudeur, rafraichirInterdits } from '../lib/appareils';
import { rechercheSupprimes } from '../lib/comptesSupprimes';
import { acquisitionPro, ecrireDepense } from '../lib/acquisitionPro';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ADMIN_CAN_VIEW_CONTACTS_TEST, BOOKING_STATUSES, LABEL_TEMPLATE_IDS, themeActif } from '@salondz/constants';
import { phoneDZ, uuid } from '@salondz/validation';
import { db } from '../lib/supabase';
import { badRequest, notFound, unwrap } from '../lib/errors';
import { camelize, snakeize } from '../lib/mappers';
import { loadOwnerView } from '../lib/queries';
import { trace } from '../lib/audit';
import { readThemeMode, writeThemeMode } from '../lib/theme';
import { readLabelSettings, readLabelSocials, readLabelStyle, writeLabelSettings } from '../lib/labelSettings';
import { addProNews, notifyProsOfNews, readProNews, removeProNews } from '../lib/proNews';
import { etatAppli, etatsAppli } from '../lib/appliPro';
import { cancelCampaign, createCampaign, notifyPerson, previewAudience, readCampaigns, runCampaign, testCampaign } from '../lib/campaigns';
import { enforceFreeLimits, readAllPlans, writePlan, readPlanSettings, writePlanSettings } from '../lib/plans';
import { listRushes, readAcqStats, rushReadUrl, rushUploadUrl } from '../lib/marketing';
import { cancelAsPlatform, eraseClientAccount } from '../lib/moderation';
import { sendProMessage } from '../lib/proMessage';
import { audienceStats } from '../lib/audience';
import { activerModele, dernieresDecisions, ecrireReglagesMoteur, runMoteur, statsMoteur } from '../lib/moteur';
import { recommander, type EntreeRecommandations } from '../lib/moteur/recommandations';
import { lireDepenses } from '../lib/acquisitionPro';
import { MOTEUR_RYTHME_DEFAUT, MOTEUR_RYTHME_JOURS, WILAYAS } from '@salondz/constants';
import { statsLatence } from '../lib/latence';
import { lirePubs } from '../lib/pubs';
import { financesAdmin, tableauAdmin } from '../lib/tableauAdmin';
import { PRO_MESSAGES } from '@salondz/constants';
import { issueControlToken } from '../lib/control';
import { config } from '../config';
import { forbidden } from '../lib/errors';

/**
 * Compteurs du carnet « Mes contacts » par compte (migration 0073) : nombre importé depuis le
 * téléphone et nombre saisi à la main. La fonction ne renvoie QUE des nombres, jamais un nom ni un
 * numéro — c'est la règle posée par le propriétaire pour le super administrateur.
 */
async function contactCounts(ids: string[]): Promise<Map<string, { device: number; manual: number }>> {
  if (ids.length === 0) return new Map();
  const rows = unwrap(await db.rpc('admin_contact_counts', { p_ids: ids })) as {
    user_id: string;
    device_count: number | string;
    manual_count: number | string;
  }[];
  return new Map(rows.map((r) => [r.user_id, { device: Number(r.device_count), manual: Number(r.manual_count) }]));
}

const page = z.object({
  q: z.string().trim().max(120).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/**
 * Le motif. Obligatoire sur toute action, et pas pour la forme : c'est ce qu'on relira dans six
 * mois, et ce qu'on devra pouvoir dire à la personne concernée. « ok » ou « test » ne sont pas des
 * motifs — d'où le minimum.
 */
const motif = z.string().trim().min(8).max(300);

const SUSPENSION_COLS = 'id, name, slug, is_published, suspended_at, suspension_level, suspended_reason';

const adminRoutes: FastifyPluginAsyncZod = async (app) => {
  // Limite propre à l'administration, plus serrée que la limite générale : trois personnes
  // travaillent ici, et un balayage de `/v1/admin/*` doit buter bien avant la limite d'un client.
  // Les ÉCRITURES ont leur propre plafond, bien plus bas (14 nov. 2026) : personne ne suspend,
  // n'annule ni ne nomme trente fois par minute — au-delà, c'est un script ou un compte volé.
  app.addHook('onRoute', (route) => {
    const lecture = [route.method].flat().every((m) => m === 'GET' || m === 'HEAD');
    route.config = { ...(route.config ?? {}), rateLimit: { max: lecture ? 120 : 30, timeWindow: '1 minute' } };
  });
  app.addHook('preHandler', app.requireAdmin);
  app.addHook('onSend', async (_req, reply) => {
    // Rien de ce qui sort d'ici ne se met en cache, nulle part.
    reply.header('Cache-Control', 'private, no-store');
  });

  /** Qui suis-je ? L'interface s'en sert pour afficher ou non les actions du niveau `owner`. */
  app.get('/me', async (req) => ({ id: req.admin!.id, level: req.admin!.level, mfa: req.admin!.mfa }));

  /** Mesure d'audience (8 déc. 2026) : visites, pages, sorties, parcours et constats sur N jours. */
  app.get('/audience', { schema: { querystring: z.object({ days: z.coerce.number().int().min(1).max(180).default(30) }) } }, async (req) =>
    audienceStats(req.query.days),
  );

  /**
   * MOTEUR DE CROISSANCE (10 déc. 2026, `lib/moteur`, migration 0078) : indicateurs (acquisition,
   * réservations, argent, rétention 7/30/90 j, remplissage, canaux, salons), performance de chaque
   * politique (réel / témoin / ombre, effet réel avec intervalle crédible), seuils d'apprentissage et
   * latence réelle de l'API. Aucune identité de cliente ne sort d'ici.
   */
  app.get('/moteur', { schema: { querystring: z.object({ days: z.coerce.number().int().min(7).max(365).default(30) }) } }, async (req) => {
    const days = req.query.days;
    const rpc = async <T,>(nom: string, args?: Record<string, unknown>) => unwrap(await db.rpc(nom, args)) as T;
    const [kpis, liquidite, pros, requetes, segments, trafic, canaux, moteur, decisions, depenses, comptes, joignables] = await Promise.all([
      rpc<Record<string, unknown>>('growth_kpis', { p_days: days }),
      rpc<EntreeRecommandations['liquidite']>('growth_liquidity'),
      rpc<{ pros: EntreeRecommandations['pros'] } & Record<string, unknown>>('growth_pro_funnel'),
      rpc<EntreeRecommandations['requetes'] & Record<string, unknown>>('growth_requests', { p_days: days }),
      rpc<{ segments: Record<string, number> } & Record<string, unknown>>('growth_client_segments', { p_rythmes: MOTEUR_RYTHME_JOURS, p_defaut: MOTEUR_RYTHME_DEFAUT }),
      rpc<EntreeRecommandations['trafic']>('growth_traffic', { p_days: days }),
      rpc<{ src: string; comptes: number; nouveaux: number; premieresResa: number; premieresResaTotal: number; avecVisite: number; ca: number; caPeriode: number }[]>('growth_channels', { p_days: days }),
      statsMoteur(Math.max(90, days)),
      dernieresDecisions(40),
      lireDepenses(),
      db.from('profiles').select('id', { count: 'exact', head: true }).then((r) => r.count ?? 0),
      db.from('push_tokens').select('user_id').limit(20000).then((r) => new Set((r.data ?? []).map((x) => x.user_id as string)).size),
    ]);
    // Dépenses saisies par campagne (`réseau|campagne`, en €) regroupées par réseau.
    const depenseSrc: Record<string, number> = {};
    for (const [k, v] of Object.entries(depenses)) {
      const src = k.split('|')[0] ?? k;
      depenseSrc[src] = (depenseSrc[src] ?? 0) + v;
    }
    const prosParSrc: Record<string, { inscrits: number; enLigne: number; demande: number }> = {};
    for (const p of (pros.pros ?? []) as { src?: string; etape: string }[]) {
      const x = (prosParSrc[p.src ?? 'direct'] ??= { inscrits: 0, enLigne: 0, demande: 0 });
      x.inscrits += 1;
      if (['en_ligne', 'demande', 'prestation'].includes(p.etape)) x.enLigne += 1;
      if (['demande', 'prestation'].includes(p.etape)) x.demande += 1;
    }
    const sources = [...new Set([...canaux.map((c) => c.src), ...Object.keys(depenseSrc), ...Object.keys(prosParSrc)])];
    const acquisition = sources
      .map((src) => {
        const c = canaux.find((x) => x.src === src);
        const d = depenseSrc[src] ?? null;
        const p = prosParSrc[src] ?? { inscrits: 0, enLigne: 0, demande: 0 };
        return {
          src,
          depenseEur: d,
          clientes: c?.comptes ?? 0,
          nouvellesClientes: c?.nouveaux ?? 0,
          premieresResa: c?.premieresResaTotal ?? 0,
          venues: c?.avecVisite ?? 0,
          caSalons: c?.ca ?? 0,
          pros: p.inscrits,
          prosEnLigne: p.enLigne,
          prosAvecDemande: p.demande,
          coutPremiereResaEur: d != null && c?.premieresResaTotal ? Math.round((d / c.premieresResaTotal) * 100) / 100 : null,
          coutProEnLigneEur: d != null && p.enLigne ? Math.round((d / p.enLigne) * 100) / 100 : null,
        };
      })
      .sort((x, y) => (y.depenseEur ?? 0) - (x.depenseEur ?? 0) || y.clientes + y.pros - (x.clientes + x.pros));
    const nomWilaya = (code: number) => WILAYAS.find((w) => w.code === code)?.name ?? `Wilaya ${code}`;
    const NOMS: Record<string, string> = { retour: 'Retour au bon moment', favori: 'Salon favori', panier: 'Réservation non terminée', alternative: 'Alternative après un refus', remplissage: 'Remplir les créneaux libres' };
    const recommandations = recommander({
      salons: ((kpis as { salons?: EntreeRecommandations['salons'] }).salons ?? []) as EntreeRecommandations['salons'],
      trafic,
      depenses,
      liquidite,
      pros: pros.pros ?? [],
      segments: segments.segments ?? {},
      requetes,
      politiques: moteur.politiques,
      notifications: { comptes, joignables },
      nomWilaya,
      nomPolitique: (x) => NOMS[x] ?? x,
    });
    return {
      kpis,
      liquidite: liquidite.map((z) => ({ ...z, nom: nomWilaya(z.wilaya) })),
      pros,
      requetes,
      segments,
      trafic,
      acquisition,
      notifications: { comptes, joignables },
      recommandations,
      moteur,
      decisions,
      latence: statsLatence(),
    };
  });

  /** Modes des politiques et garde-fous (owner). Passer une politique en `live` = envois réels. */
  app.put(
    '/moteur/reglages',
    {
      schema: {
        body: z.object({
          politiques: z.object({
            retour: z.enum(['off', 'shadow', 'live']),
            favori: z.enum(['off', 'shadow', 'live']),
            panier: z.enum(['off', 'shadow', 'live']),
            alternative: z.enum(['off', 'shadow', 'live']).default('shadow'),
            remplissage: z.enum(['off', 'shadow', 'live']).default('shadow'),
          }),
          temoinPct: z.number().int().min(5).max(50),
          plafondSemaine: z.number().int().min(1).max(4),
          ecartJours: z.number().int().min(1).max(14),
          heureDebut: z.number().int().min(7).max(21),
          heureFin: z.number().int().min(8).max(22),
          etageMax: z.enum(['regles', 'contextuel', 'predictif']).default('predictif'),
        }),
      },
    },
    async (req) => {
      if (req.admin?.level !== 'owner') throw forbidden('Cette action demande le niveau propriétaire.');
      const r = await ecrireReglagesMoteur(req.body);
      await trace(req, 'moteur_reglages', 'moteur', null, JSON.stringify(r.politiques));
      return r;
    },
  );

  /** Modèle prédictif en service (owner) : une version précise, ou aucune = retour arrière immédiat. */
  app.put('/moteur/modele', { schema: { body: z.object({ version: z.string().max(40).nullable() }) } }, async (req) => {
    if (req.admin?.level !== 'owner') throw forbidden('Cette action demande le niveau propriétaire.');
    await activerModele(req.body.version).catch(() => {
      throw notFound('Modèle');
    });
    await trace(req, 'moteur_modele', 'moteur', null, req.body.version ?? 'aucun');
    return { version: req.body.version };
  });

  /** Lancer un passage maintenant (owner) : mêmes règles que le cron, modes respectés. */
  app.post('/moteur/run', async (req) => {
    if (req.admin?.level !== 'owner') throw forbidden('Cette action demande le niveau propriétaire.');
    const r = await runMoteur(req.log, { force: true });
    await trace(req, 'moteur_run', 'moteur', null, `${r.decisions.live} réel · ${r.decisions.shadow} ombre · ${r.decisions.holdout} témoin`);
    return r;
  });

  /** Tableau de bord : tout en une requête (voir `admin_overview`). */
  app.get('/overview', async () => {
    const res = await db.rpc('admin_overview');
    return unwrap(res) as Record<string, unknown>;
  });

  /** Accueil refondu (13 déc. 2026) : à traiter, chiffres, courbe 30 j, derniers rendez-vous et salons. */
  app.get('/tableau', async () => tableauAdmin());

  /** Finances (13 déc. 2026) : encaissé par la plateforme, paiements, échéances, montant des salons. */
  app.get('/finances', async () => financesAdmin());

  /** Campagnes pub (16 déc. 2026) : chiffres des réseaux (Zernio) + ce qu'elles ont amené chez nous. */
  app.get('/pubs', { preHandler: app.requireOwner, schema: { querystring: z.object({ frais: z.enum(['1']).optional() }) } }, async (req) =>
    lirePubs(req.query.frais === '1'),
  );

  // ------------------------------------------------------------------ professionnels
  app.get(
    '/salons',
    {
      schema: {
        querystring: page.extend({
          status: z.enum(['published', 'draft']).optional(),
          wilaya: z.coerce.number().int().min(1).max(58).optional(),
          // Vues de la refonte (13 déc. 2026) : salons actifs ou sans rendez-vous sur 30 jours.
          activite: z.enum(['actifs', 'sans']).optional(),
        }),
      },
    },
    async (req) => {
      const { q, limit, status, wilaya, activite } = req.query;
      const offset = Number(req.query.cursor ?? 0) || 0;
      const lire = (lim: number, off: number) =>
        db.rpc('admin_salons_page', { p_q: q ?? null, p_status: status ?? null, p_wilaya: wilaya ?? null, p_limit: lim, p_offset: off });
      let rows: Record<string, unknown>[];
      let total: number;
      if (activite) {
        // La fonction SQL ne filtre pas l'activité : on lit tout (quelques centaines de salons) et
        // l'on découpe ici. « Sans rendez-vous » = publiés et non suspendus, rien sur 30 jours.
        const tous = (unwrap(await lire(5000, 0)) as Record<string, unknown>[]).filter((r) =>
          activite === 'actifs' ? Number(r.bookings_30) > 0 : !!r.is_published && !r.suspended_at && !Number(r.bookings_30),
        );
        total = tous.length;
        rows = tous.slice(offset, offset + limit);
      } else {
        rows = unwrap(await lire(limit, offset)) as Record<string, unknown>[];
        total = rows.length ? Number(rows[0]!.total_count) : 0;
      }
      const items = rows.map(({ total_count: _t, ...r }) => camelize(r)) as Record<string, unknown>[];
      // Application du propriétaire (17 déc. 2026) : preuves seulement, voir lib/appliPro.ts.
      const appli = await etatsAppli(items.map((r) => String(r.ownerId))).catch(() => null);
      for (const r of items) r.appli = appli?.get(String(r.ownerId)) ?? null;
      return { items, total, nextCursor: items.length === limit ? String(offset + limit) : null };
    },
  );

  /**
   * Fiche d'un salon : la vue COMPLÈTE du propriétaire (catalogue, équipe, horaires, photos),
   * la même que le professionnel a sous les yeux — c'est tout l'intérêt quand il appelle — plus
   * ses derniers rendez-vous, ses avis, et le journal des actions le concernant.
   */
  app.get('/salons/:id', { schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const { id } = req.params;
    const exists = await db.from('salons').select('id, owner_id').eq('id', id).maybeSingle();
    if (exists.error) throw exists.error;
    if (!exists.data) throw notFound('Salon');
    await trace(req, 'view_salon', 'salon', id);

    const ownerId = (exists.data as { owner_id: string }).owner_id;
    const [salon, suspension, owner, bookings, reviews, audit] = await Promise.all([
      loadOwnerView(id),
      db.from('salons').select('suspended_at, suspension_level, suspended_reason').eq('id', id).maybeSingle(),
      db.from('profiles').select('id, full_name, phone, avatar_url, created_at').eq('id', ownerId).maybeSingle(),
      db
        .from('bookings')
        .select('id, starts_at, status, service_name, price_da, client_name, client_phone, source, created_at')
        .eq('salon_id', id)
        .order('starts_at', { ascending: false })
        .limit(20),
      db
        .from('reviews')
        .select('id, rating, comment, created_at, reply, replied_at, hidden_at, hidden_reason')
        .eq('salon_id', id)
        .order('created_at', { ascending: false })
        .limit(20),
      db
        .from('admin_audit')
        .select('id, action, reason, created_at, admin_id')
        .eq('target_type', 'salon')
        .eq('target_id', id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);
    // L'e-mail vit dans le schéma `auth`, hors de portée de PostgREST : on passe par
    // l'administration Supabase, que la clé secrète autorise.
    const compte = await db.auth.admin.getUserById(ownerId).catch(() => null);
    return {
      salon,
      // La suspension ne voyage pas dans l'objet `Salon` (qui sert aussi la fiche publique) : on la
      // rend à part, avec son motif — c'est ce qu'on relit avant de décider de lever ou non.
      suspension: camelize(suspension.data ?? { suspended_at: null, suspension_level: null, suspended_reason: null }),
      owner: owner.data ? camelize(owner.data) : null,
      ownerEmail: compte?.data.user?.email ?? null,
      bookings: camelize(bookings.data ?? []),
      reviews: camelize(reviews.data ?? []),
      audit: camelize(audit.data ?? []),
      appli: await etatAppli(ownerId, 'pro').catch(() => null),
    };
  });

  // ------------------------------------------------------------------ comptes
  app.get(
    '/profiles',
    { schema: { querystring: page.extend({ role: z.enum(['client', 'pro']).optional() }) } },
    async (req) => {
      const { q, limit, role } = req.query;
      const offset = Number(req.query.cursor ?? 0) || 0;
      const rows = unwrap(
        await db.rpc('admin_profiles_page', {
          p_q: q ?? null,
          p_role: role ?? null,
          p_limit: limit,
          p_offset: offset,
        }),
      ) as Record<string, unknown>[];
      const total = rows.length ? Number(rows[0]!.total_count) : 0;
      // Compteur du carnet « Mes contacts » : deux nombres par compte, jamais leur contenu.
      const compteurs = await contactCounts(rows.map((r) => r.id as string));
      const items = rows.map(({ total_count: _t, ...r }) => {
        const c = compteurs.get(r.id as string);
        return camelize({ ...r, contacts_device: c?.device ?? 0, contacts_manual: c?.manual ?? 0 });
      });
      return { items, total, nextCursor: items.length === limit ? String(offset + limit) : null };
    },
  );

  /** Fiche d'un compte : identité, rendez-vous, avis, salons qui l'ont bloqué. */
  app.get('/profiles/:id', { schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const { id } = req.params;
    const profil = await db
      .from('profiles')
      .select('id, role, full_name, phone, avatar_url, gender, locale, market, created_at, suspended_at, suspended_reason')
      .eq('id', id)
      .maybeSingle();
    if (profil.error) throw profil.error;
    if (!profil.data) throw notFound('Compte');
    await trace(req, 'view_profile', 'profile', id);

    const [bookings, reviews, blocked, salon] = await Promise.all([
      db
        .from('bookings')
        .select('id, starts_at, status, service_name, price_da, cancelled_by, cancellation_reason, salons(name, slug)')
        .eq('client_id', id)
        .order('starts_at', { ascending: false })
        .limit(30),
      db.from('reviews').select('id, rating, comment, created_at, hidden_at, hidden_reason, salons(name, slug)').eq('client_id', id).order('created_at', { ascending: false }).limit(20),
      db.from('blocked_clients').select('salon_id, reason, created_at, salons(name, slug)').eq('client_id', id),
      db.from('salons').select('id, slug, name, is_published').eq('owner_id', id).maybeSingle(),
    ]);
    const compte = await db.auth.admin.getUserById(id).catch(() => null);
    const compteurs = await contactCounts([id]);
    const role = profil.data.role === 'pro' ? 'pro' : 'client';
    const appli = await etatAppli(id, role).catch(() => null);
    const contacts = compteurs.get(id);
    return {
      profile: camelize(profil.data),
      email: compte?.data.user?.email ?? null,
      bookings: camelize(bookings.data ?? []),
      reviews: camelize(reviews.data ?? []),
      blockedBy: camelize(blocked.data ?? []),
      salon: salon.data ? camelize(salon.data) : null,
      contacts: { device: contacts?.device ?? 0, manual: contacts?.manual ?? 0, visible: ADMIN_CAN_VIEW_CONTACTS_TEST },
      appli,
    };
  });

  /**
   * Contenu du carnet d'un compte — MODE TEST TEMPORAIRE (`ADMIN_CAN_VIEW_CONTACTS_TEST`), niveau
   * `owner` seulement, chaque ouverture au journal. Drapeau à `false` : 404, comme si la route
   * n'existait pas.
   */
  app.get('/profiles/:id/contacts', { preHandler: app.requireOwner, schema: { params: z.object({ id: uuid }) } }, async (req) => {
    if (!ADMIN_CAN_VIEW_CONTACTS_TEST) throw notFound('Page');
    const { id } = req.params;
    await trace(req, 'view_contacts', 'profile', id);
    const res = await db
      .from('user_contacts')
      .select('id, display_name, custom_name, phones, emails, source, imported_at')
      .eq('user_id', id)
      .order('display_name', { ascending: true })
      .limit(2000);
    if (res.error) throw res.error;
    return { items: camelize(res.data ?? []) };
  });

  // ------------------------------------------------------------------ rendez-vous
  app.get(
    '/bookings',
    {
      schema: {
        querystring: page.extend({
          status: z.enum(BOOKING_STATUSES).optional(),
          from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        }),
      },
    },
    async (req) => {
      const { q, limit, status, from, to } = req.query;
      const offset = Number(req.query.cursor ?? 0) || 0;
      const rows = unwrap(
        await db.rpc('admin_bookings_page', {
          p_q: q ?? null,
          p_status: status ?? null,
          p_from: from ?? null,
          p_to: to ?? null,
          p_limit: limit,
          p_offset: offset,
        }),
      ) as Record<string, unknown>[];
      const total = rows.length ? Number(rows[0]!.total_count) : 0;
      // La provenance à part : la liste reste entière même si la colonne n'existe pas encore (0054).
      const origins = await db.from('bookings').select('id, origin').in('id', rows.map((r) => r.id as string));
      const originOf = new Map((origins.data ?? []).map((o) => [o.id as string, o.origin as string | null]));
      const items = rows.map(({ total_count: _t, ...r }) => camelize({ ...r, origin: originOf.get(r.id as string) ?? null }));
      return { items, total, nextCursor: items.length === limit ? String(offset + limit) : null };
    },
  );


  // ================================================================== LOT 2 : agir
  //
  // Toute action porte un MOTIF obligatoire et laisse une ligne au journal. Ce n'est pas une
  // formalité : une suspension se justifie devant la personne suspendue, et six mois plus tard
  // il ne reste que ce qu'on a écrit.
  //
  // Rien ne se supprime jamais : on suspend, on masque, on rétablit. Un avis masqué reste en base,
  // un salon suspendu garde ses rendez-vous, un compte suspendu garde son historique.

  /** Suspendre un salon. `frozen` gèle les réservations, `hidden` le retire de la place de marché. */
  app.post(
    '/salons/:id/suspend',
    {
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({ level: z.enum(['frozen', 'hidden']), reason: motif }),
      },
    },
    async (req) => {
      const { id } = req.params;
      const { level, reason } = req.body;
      const res = await db
        .from('salons')
        .update({
          suspended_at: new Date().toISOString(),
          suspension_level: level,
          suspended_reason: reason,
          suspended_by: req.admin!.id,
        })
        .eq('id', id)
        .select(SUSPENSION_COLS)
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Salon');
      await trace(req, level === 'hidden' ? 'salon_hidden' : 'salon_frozen', 'salon', id, reason);
      return camelize(res.data);
    },
  );

  /** Lever la suspension d'un salon. Le motif reste au journal, pas sur la fiche. */
  app.post(
    '/salons/:id/unsuspend',
    { schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif.optional() }) } },
    async (req) => {
      const { id } = req.params;
      const res = await db
        .from('salons')
        .update({ suspended_at: null, suspension_level: null, suspended_reason: null, suspended_by: null })
        .eq('id', id)
        .select(SUSPENSION_COLS)
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Salon');
      await trace(req, 'salon_unsuspended', 'salon', id, req.body.reason ?? null);
      return camelize(res.data);
    },
  );

  /**
   * ENTRER dans l'espace d'un professionnel : délivre le jeton de contrôle (`lib/control.ts`).
   *
   * Avec lui, l'administrateur fait tout ce que le professionnel ferait, depuis l'application
   * habituelle. L'entrée est tracée — elle expose sa clientèle, ses numéros, son agenda — et chaque
   * ÉCRITURE faite ensuite l'est aussi (`acted_as_salon`, voir `plugins/auth.ts`). Pas de motif
   * demandé à l'entrée : entrer ne prive personne de rien, et un dépannage au téléphone ne se
   * fait pas avec un formulaire. Le journal dit qui, quand, depuis quelle adresse.
   */
  app.post('/salons/:id/control', { schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const { id } = req.params;
    const res = await db.from('salons').select('id, name').eq('id', id).maybeSingle();
    if (res.error) throw res.error;
    if (!res.data) throw notFound('Salon');
    const { token, expiresAt } = await issueControlToken(req.admin!.id, id);
    await trace(req, 'salon_control_start', 'salon', id);
    return { token, expiresAt, salon: res.data as { id: string; name: string } };
  });

  /**
   * SORTIR de l'espace d'un professionnel. Le jeton meurt de toute façon à son échéance ; cette
   * route ne sert qu'à dater la sortie au journal, pour qu'on lise « entré à 14 h 02, sorti à
   * 14 h 20 » plutôt qu'une ouverture sans fin.
   */
  app.post('/salons/:id/control/end', { schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    await trace(req, 'salon_control_end', 'salon', req.params.id);
    reply.status(204);
    return null;
  });

  /**
   * BLOQUER UN FRAUDEUR ET SES APPAREILS (11 déc. 2026, `lib/appareils.ts`) : compte suspendu,
   * salon masqué, sessions fermées, et interdits sur son adresse, son numéro, ses appareils, ses
   * empreintes et ses adresses IP. Tout nouveau compte né de ces appareils se bloque en chaîne.
   */
  app.post(
    '/profiles/:id/ban',
    { preHandler: app.requireOwner, schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif }) } },
    async (req) => {
      const r = await bloquerFraudeur(req.params.id, req.body.reason, req.admin!.id);
      await trace(req, 'profile_banned', 'profile', req.params.id, req.body.reason);
      return r;
    },
  );

  /** Ce que le bouclier sait d'un compte : interdits actifs, appareils, adresses IP, comptes voisins. */
  app.get('/profiles/:id/fraud', { schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const id = req.params.id;
    const [interdits, appareils, sessions] = await Promise.all([
      db.from('fraud_bans').select('id, kind, value, created_at, expires_at, reason').eq('source_user_id', id).is('lifted_at', null).order('created_at'),
      db.from('device_sightings').select('device, fingerprint, ips, app, ua, first_seen, last_seen, hits').eq('user_key', id).order('last_seen', { ascending: false }),
      db.rpc('fraud_user_sessions', { p_user: id }),
    ]);
    const banni = await db.from('fraud_bans').select('id').eq('kind', 'user').eq('value', id).is('lifted_at', null).maybeSingle();
    // Autres comptes vus sur les mêmes appareils : le multi-compte se lit ici.
    const devices = ((appareils.data ?? []) as { device: string }[]).map((a) => a.device);
    const voisins = devices.length
      ? await db.from('device_sightings').select('user_key, device, last_seen').in('device', devices).neq('user_key', id).neq('user_key', '00000000-0000-0000-0000-000000000000')
      : { data: [] };
    return {
      banned: !!banni.data,
      interdits: camelize(interdits.data ?? []),
      appareils: camelize(appareils.data ?? []),
      sessions: camelize(sessions.data ?? []),
      voisins: camelize(voisins.data ?? []),
    };
  });

  /** Tableau du bouclier : interdits, appareils à plusieurs comptes, tentatives refusées. */
  app.get('/fraud', async () => {
    const [interdits, multi, tentatives] = await Promise.all([
      db.from('fraud_bans').select('id, kind, value, reason, source_user_id, created_at, expires_at, ips').is('lifted_at', null).order('created_at', { ascending: false }).limit(300),
      db.rpc('fraud_multi_accounts', { p_min: 2 }),
      db.from('fraud_events').select('id, at, user_id, devices, ip, path, ua').order('at', { ascending: false }).limit(100),
    ]);
    const sources = [...new Set(((interdits.data ?? []) as { source_user_id: string | null }[]).map((b) => b.source_user_id).filter(Boolean))] as string[];
    const noms = sources.length ? await db.from('profiles').select('id, full_name').in('id', sources) : { data: [] };
    return {
      interdits: camelize(interdits.data ?? []),
      multi: camelize(multi.data ?? []),
      tentatives: camelize(tentatives.data ?? []),
      noms: Object.fromEntries(((noms.data ?? []) as { id: string; full_name: string | null }[]).map((n) => [n.id, n.full_name])),
    };
  });

  /**
   * COMPTES SUPPRIMÉS (12 déc. 2026, migration 0083, `lib/comptesSupprimes.ts`) : fiches gardées 2 ans et
   * réinscriptions reconnues. `q` = adresse e-mail ou numéro EXACTS (comparés par empreinte).
   */
  app.get('/fraud/deleted', { schema: { querystring: z.object({ q: z.string().max(120).optional() }) } }, async (req) => {
    const champs = 'id, user_id, role, email_masque, phone_masque, nom_masque, salon_name, salon_slug, signup_at, deleted_at, deleted_via, suspended_reason, banned, devices, ips, ua';
    let liste = db.from('deleted_accounts').select(champs).order('deleted_at', { ascending: false }).limit(100);
    if (req.query.q?.trim()) {
      const r = rechercheSupprimes(req.query.q);
      if (!r?.val) throw badRequest('QUERY_INVALID', 'Saisissez une adresse e-mail ou un numéro complets.');
      liste = liste.eq(r.col, r.val);
    }
    const [supprimes, retours] = await Promise.all([
      liste,
      db.from('deleted_account_returns').select('id, at, deleted_id, new_user_id, matched_on').order('at', { ascending: false }).limit(100),
    ]);
    if (supprimes.error) throw supprimes.error;
    if (retours.error) throw retours.error;
    const nouveaux = [...new Set(((retours.data ?? []) as { new_user_id: string }[]).map((r) => r.new_user_id))];
    const noms = nouveaux.length ? await db.from('profiles').select('id, full_name').in('id', nouveaux) : { data: [] };
    return {
      supprimes: camelize(supprimes.data ?? []),
      retours: camelize(retours.data ?? []),
      noms: Object.fromEntries(((noms.data ?? []) as { id: string; full_name: string | null }[]).map((n) => [n.id, n.full_name])),
    };
  });

  /** Lever un interdit (erreur, appareil revendu…). Le compte se rétablit à part (suspension). */
  app.post(
    '/fraud/bans/:id/lift',
    { preHandler: app.requireOwner, schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif }) } },
    async (req) => {
      const res = await db
        .from('fraud_bans')
        .update({ lifted_at: new Date().toISOString(), lifted_by: req.admin!.id, lift_reason: req.body.reason })
        .eq('id', req.params.id)
        .is('lifted_at', null)
        .select('id')
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Interdit');
      rafraichirInterdits();
      await trace(req, 'fraud_ban_lifted', 'fraud_ban', req.params.id, req.body.reason);
      return { ok: true };
    },
  );

  /** Suspendre un client : plus de réservation EN LIGNE, sur toute la place de marché. */
  app.post(
    '/profiles/:id/suspend',
    { schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif }) } },
    async (req) => {
      const { id } = req.params;
      const { reason } = req.body;
      const res = await db
        .from('profiles')
        .update({ suspended_at: new Date().toISOString(), suspended_reason: reason, suspended_by: req.admin!.id })
        .eq('id', id)
        .select('id, suspended_at, suspended_reason')
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Compte');
      await trace(req, 'profile_suspended', 'profile', id, reason);
      return camelize(res.data);
    },
  );

  app.post(
    '/profiles/:id/unsuspend',
    { schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif.optional() }) } },
    async (req) => {
      const { id } = req.params;
      const res = await db
        .from('profiles')
        .update({ suspended_at: null, suspended_reason: null, suspended_by: null })
        .eq('id', id)
        .select('id, suspended_at, suspended_reason')
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Compte');
      await trace(req, 'profile_unsuspended', 'profile', id, req.body.reason ?? null);
      return camelize(res.data);
    },
  );

  /**
   * Corriger l'identité d'un compte. Le cas réel : un numéro mal saisi, et le client ne reçoit plus
   * ni rappel ni confirmation. `PATCH /me` le verrouille dès le premier rendez-vous et renvoie vers
   * le support — le support, c'est ici.
   */
  app.patch(
    '/profiles/:id',
    {
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({ fullName: z.string().trim().min(1).max(80).optional(), phone: phoneDZ.optional(), reason: motif }),
      },
    },
    async (req) => {
      const { id } = req.params;
      const { reason, ...champs } = req.body;
      if (Object.keys(champs).length === 0) throw badRequest('NOTHING_TO_UPDATE', 'Rien à modifier.');
      const res = await db
        .from('profiles')
        .update(snakeize(champs))
        .eq('id', id)
        .select('id, full_name, phone')
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Compte');
      await trace(req, 'profile_edited', 'profile', id, `${reason} · ${Object.keys(champs).join(', ')}`);
      return camelize(res.data);
    },
  );

  /** Masquer un avis : il quitte la page publique ET le calcul de la note, sans être supprimé. */
  app.post(
    '/reviews/:id/hide',
    { schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif }) } },
    async (req) => {
      const { id } = req.params;
      const { reason } = req.body;
      const res = await db
        .from('reviews')
        .update({ hidden_at: new Date().toISOString(), hidden_reason: reason, hidden_by: req.admin!.id })
        .eq('id', id)
        .select('id, salon_id, hidden_at, hidden_reason')
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Avis');
      await trace(req, 'review_hidden', 'review', id, reason);
      return camelize(res.data);
    },
  );

  app.post(
    '/reviews/:id/unhide',
    { schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif.optional() }) } },
    async (req) => {
      const { id } = req.params;
      const res = await db
        .from('reviews')
        .update({ hidden_at: null, hidden_reason: null, hidden_by: null })
        .eq('id', id)
        .select('id, salon_id, hidden_at, hidden_reason')
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Avis');
      await trace(req, 'review_unhidden', 'review', id, req.body.reason ?? null);
      return camelize(res.data);
    },
  );

  /**
   * Annuler un rendez-vous au nom de la plateforme. Les deux parties sont prévenues, et le créneau
   * repart en liste d'attente comme pour n'importe quelle annulation.
   */
  app.post(
    '/bookings/:id/cancel',
    { schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif }) } },
    async (req) => {
      const { id } = req.params;
      const { reason } = req.body;
      const annule = await cancelAsPlatform(req.log, id, reason);
      await trace(req, 'booking_cancelled', 'booking', id, reason);
      return annule;
    },
  );


  /**
   * Supprimer un compte client — niveau `owner` uniquement, et geste irréversible.
   *
   * C'est le même effacement que celui qu'une personne déclenche depuis l'application, mais demandé
   * par courrier ou par téléphone (loi 18-07). Les rendez-vous PASSÉS sont anonymisés et non
   * supprimés : ils appartiennent aussi à la comptabilité du salon.
   */
  app.delete(
    '/profiles/:id',
    {
      preHandler: app.requireOwner,
      schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif }) },
    },
    async (req, reply) => {
      const { id } = req.params;
      // La trace s'écrit AVANT : après, le compte n'existe plus et la ligne perdrait son sujet.
      await trace(req, 'profile_deleted', 'profile', id, req.body.reason);
      await eraseClientAccount(req.log, id, { via: 'admin', adminId: req.admin!.id });
      reply.status(204);
      return null;
    },
  );

  // ------------------------------------------------------------------ étiquettes à imprimer (29 oct. 2026)
  /**
   * Quels modèles d'étiquettes sont proposés aux professionnels, et lequel d'abord. Un réglage de
   * la PLATEFORME, pas d'un salon : niveau `owner`, et une ligne au journal comme toute écriture.
   */
  app.get('/label-settings', async () => readLabelSettings());
  // Réseaux saisis par le professionnel, pour lui imprimer la même étiquette « Vitrine noire ».
  app.get('/salons/:id/label-socials', { schema: { params: z.object({ id: uuid }) } }, async (req) => readLabelSocials(req.params.id));
  app.get('/salons/:id/label-style', { schema: { params: z.object({ id: uuid }) } }, async (req) => readLabelStyle(req.params.id));
  app.put(
    '/label-settings',
    {
      preHandler: app.requireOwner,
      schema: {
        body: z.object({
          enabled: z.array(z.enum(LABEL_TEMPLATE_IDS)).min(1).max(LABEL_TEMPLATE_IDS.length),
          defaultId: z.enum(LABEL_TEMPLATE_IDS),
        }),
      },
    },
    async (req) => {
      const enabled = [...new Set(req.body.enabled)];
      if (!enabled.includes(req.body.defaultId)) throw badRequest('DEFAULT_NOT_ENABLED', 'Le modèle par défaut doit faire partie des modèles proposés.');
      const next = { enabled, defaultId: req.body.defaultId };
      await writeLabelSettings(next);
      await trace(req, 'label_settings_update', 'platform', null, `${enabled.join(', ')} · défaut ${next.defaultId}`);
      return next;
    },
  );

  // ------------------------------------------------------------------ thème de saison (11 déc. 2026)
  // Automatique (Noël du 1er déc. au 7 janv.), original ou Noël : espace pro ET cartes Wallet.
  app.get('/theme', async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const mode = await readThemeMode();
    return { mode, theme: themeActif(mode) };
  });
  app.put('/theme', { preHandler: app.requireOwner, schema: { body: z.object({ mode: z.enum(['auto', 'original', 'noel']) }) } }, async (req) => {
    await writeThemeMode(req.body.mode);
    await trace(req, 'theme_update', 'platform', null, req.body.mode);
    // Les cartes Wallet suivent tout de suite (en arrière-plan : la réponse n'attend pas Apple).
    void import('../lib/wallet').then((m) => m.walletSaison(req.log)).catch((err) => req.log.warn({ err }, 'wallet thème'));
    return { mode: req.body.mode, theme: themeActif(req.body.mode) };
  });
  // ------------------------------------------------------------------ conseils & nouveautés pour les pros (20 nov. 2026)
  // Publiés en tête du rond « Conseil » de l'accueil pro ; `notify` prévient tous les professionnels (📣).
  app.get('/news', async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return { items: await readProNews() };
  });
  app.post(
    '/news',
    {
      preHandler: app.requireOwner,
      schema: {
        body: z.object({
          title: z.string().trim().min(3).max(80),
          body: z.string().trim().min(3).max(600),
          url: z.string().trim().max(300).regex(/^(\/pro(\/|\?|$)|https:\/\/)/, 'Lien : /pro/… ou https://…').optional().or(z.literal('')),
          action: z.string().trim().max(40).optional().or(z.literal('')),
          notify: z.boolean().default(true),
        }),
      },
    },
    async (req) => {
      const item = await addProNews(req.body);
      const notified = req.body.notify ? await notifyProsOfNews(req.log, item) : 0;
      await trace(req, 'pro_news_publish', 'platform', null, `${item.title}${notified ? ` · ${notified} pros prévenus` : ''}`);
      return { item, notified };
    },
  );
  app.delete('/news/:id', { preHandler: app.requireOwner, schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    if (!(await removeProNews(req.params.id))) throw notFound('Publication');
    await trace(req, 'pro_news_delete', 'platform', null, req.params.id);
    reply.status(204);
    return null;
  });

  // ------------------------------------------------------------------ campagnes de notifications (25 nov. 2026)
  // Public filtré, texte, destination du toucher, envoi tout de suite / programmé / répété. Niveau
  // owner pour envoyer ; chaque geste au journal (`campaign_send`, `campaign_cancel`, `campaign_test`).
  const chemin = (prefixe: RegExp) =>
    z.string().trim().max(200).regex(prefixe, 'Destination : un chemin de l’application').optional().or(z.literal('')).transform((v) => v || null);
  const audience = z.object({
    role: z.enum(['all', 'client', 'pro']).default('all'),
    device: z.enum(['any', 'app', 'no_app', 'push', 'no_push']).default('any'),
    plan: z.enum(['any', 'free', 'paid', 'pro', 'salon']).default('any'),
    market: z.enum(['any', 'women', 'men']).default('any'),
    newSinceDays: z.number().int().min(1).max(3650).nullable().default(null),
    olderThanDays: z.number().int().min(1).max(3650).nullable().default(null),
  });
  const contenu = {
    title: z.string().trim().min(2).max(65),
    body: z.string().trim().min(2).max(240),
    // Côté clientes : tout chemin hors de l'espace pro ; côté pro : l'espace pro seulement (règle n° 4).
    urlClient: chemin(/^\/(?!pro(\/|$|\?))[^\s]*$/),
    urlPro: chemin(/^\/pro(\/|\?|$)[^\s]*$/),
  };
  app.get('/campaigns', async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return { items: await readCampaigns() };
  });
  app.post('/campaigns/preview', { schema: { body: z.object({ audience }) } }, async (req) => previewAudience(req.body.audience));
  app.post(
    '/campaigns',
    {
      preHandler: app.requireOwner,
      schema: {
        body: z.object({
          ...contenu,
          audience,
          sendAt: z.string().datetime({ offset: true }).nullable().default(null),
          repeat: z.enum(['none', 'daily', 'weekly', 'monthly']).default('none'),
        }),
      },
    },
    async (req) => {
      const b = req.body;
      if (b.repeat !== 'none' && !b.sendAt) throw badRequest('REPEAT_NEEDS_DATE', 'Une campagne répétée a besoin d’une date de premier envoi.');
      const c = await createCampaign(req.log, { ...b, sendAt: b.sendAt ? new Date(b.sendAt).toISOString() : null, createdBy: req.user!.id });
      const dernier = c.runs[0];
      await trace(req, 'campaign_send', 'platform', null, `${c.title} · ${dernier ? `${dernier.created} notifications` : `programmée ${c.nextAt}`}${c.repeat !== 'none' ? ` · ${c.repeat}` : ''}`);
      return { campaign: c };
    },
  );
  app.post('/campaigns/test', { preHandler: app.requireOwner, schema: { body: z.object(contenu) } }, async (req) => {
    const run = await testCampaign(req.log, { id: req.user!.id, role: req.profile!.role === 'pro' ? 'pro' : 'client' }, req.body);
    await trace(req, 'campaign_test', 'platform', null, req.body.title);
    return run;
  });
  app.post('/campaigns/:id/run', { preHandler: app.requireOwner, schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const c = await runCampaign(req.log, req.params.id);
    if (!c) throw notFound('Campagne');
    await trace(req, 'campaign_send', 'platform', null, `${c.title} · envoi immédiat`);
    return { campaign: c };
  });
  app.post('/campaigns/:id/cancel', { preHandler: app.requireOwner, schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const c = await cancelCampaign(req.params.id);
    if (!c) throw notFound('Campagne');
    await trace(req, 'campaign_cancel', 'platform', null, c.title);
    return { campaign: c };
  });

  // ------------------------------------------------------------------ notification personnalisée (7 déc. 2026)
  // Depuis la fiche d'un compte : titre et message écrits par le super admin, à cette seule personne.
  app.post(
    '/profiles/:id/notify',
    {
      preHandler: app.requireOwner,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({
          title: contenu.title,
          body: contenu.body,
          url: z.string().trim().max(200).regex(/^\/[^\s]*$/, 'Destination : un chemin de l’application').optional().or(z.literal('')).transform((v) => v || null),
        }),
      },
    },
    async (req) => {
      const b = req.body;
      // Règle n° 4 : un pro n'est mené que dans l'espace pro, un client jamais.
      const r0 = await db.from('profiles').select('role').eq('id', req.params.id).maybeSingle();
      if (r0.error) throw r0.error;
      if (!r0.data) throw notFound('Compte');
      const versPro = !!b.url && /^\/pro(\/|\?|$)/.test(b.url);
      if (b.url && (r0.data.role === 'pro') !== versPro)
        throw badRequest(
          'BAD_DESTINATION',
          r0.data.role === 'pro' ? 'Pour un professionnel, la destination commence par /pro.' : 'Pour un client, la destination ne peut pas être dans l’espace pro.',
        );
      const r = await notifyPerson(req.log, req.params.id, req.user!.id, b);
      if (!r) throw notFound('Compte');
      await trace(req, 'profile_notify', 'profile', req.params.id, `${b.title} · ${r.devices} appareil(s)`);
      return { ...r, appli: await etatAppli(req.params.id, r.role).catch(() => null) };
    },
  );

  // ------------------------------------------------------------------ messages au professionnel (5 déc. 2026)
  // Depuis la fiche d'un salon : un message prédéfini (`PRO_MESSAGES`) par e-mail et/ou notification.
  app.post(
    '/salons/:id/message',
    {
      preHandler: app.requireOwner,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: {
        params: z.object({ id: uuid }),
        body: z
          .object({ message: z.enum(PRO_MESSAGES.map((m) => m.id) as [string, ...string[]]), email: z.boolean(), push: z.boolean() })
          .refine((b) => b.email || b.push, { message: 'Choisissez au moins un canal.' }),
      },
    },
    async (req) => {
      const r = await sendProMessage(req.log, { salonId: req.params.id, messageId: req.body.message, email: req.body.email, push: req.body.push });
      const canaux = [req.body.email ? `e-mail ${r.email}` : null, req.body.push ? `notification ${r.push}` : null].filter(Boolean).join(' · ');
      await trace(req, 'pro_message', 'salon', req.params.id, `${req.body.message} · ${canaux}`);
      const owner = await db.from('salons').select('owner_id').eq('id', req.params.id).maybeSingle();
      return { ...r, appli: owner.data ? await etatAppli(owner.data.owner_id as string, 'pro').catch(() => null) : null };
    },
  );

  // ------------------------------------------------------------------ abonnements des salons (20 nov. 2026)
  // Tous les salons avec leur offre (Découverte par défaut). Le super admin (owner) pose l'offre après
  // paiement, avec une échéance et un motif ; chaque changement est au journal.
  app.get('/plans', async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const r = await db.from('salons').select('id, name, slug, city, is_published, created_at').order('created_at', { ascending: false }).limit(2000);
    if (r.error) throw r.error;
    const plans = await readAllPlans();
    return {
      items: (r.data ?? []).map((x) => {
        const p = plans.get(x.id as string);
        return {
          salonId: x.id as string,
          name: x.name as string,
          slug: x.slug as string,
          city: (x.city as string | null) ?? null,
          isPublished: !!x.is_published,
          createdAt: x.created_at as string,
          plan: p?.plan ?? 'free',
          until: p?.until ?? null,
          note: p?.note ?? null,
          updatedAt: p?.updatedAt ?? null,
        };
      }),
    };
  });
  app.put(
    '/salons/:id/plan',
    {
      preHandler: app.requireOwner,
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({
          plan: z.enum(['free', 'pro', 'salon']),
          until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
          reason: z.string().trim().min(3).max(300),
        }),
      },
    },
    async (req) => {
      const s0 = await db.from('salons').select('id').eq('id', req.params.id).maybeSingle();
      if (s0.error) throw s0.error;
      if (!s0.data) throw notFound('Salon');
      const v = await writePlan(req.params.id, { plan: req.body.plan, until: req.body.until ?? null, note: req.body.reason });
      if (v.plan === 'free') await enforceFreeLimits(req.params.id);
      await trace(req, 'salon_plan_set', 'salon', req.params.id, `${v.plan}${v.until ? ` jusqu'au ${v.until}` : ''} · ${req.body.reason}`);
      return v;
    },
  );

  // ---- Prix et conditions des abonnements (6 déc. 2026, demande du propriétaire) ----
  // Le super admin (owner) règle les prix et les conditions de TOUTES les offres ; le serveur fait foi
  // (facturation et cartes). Sans réglage, tout vient des constantes. Journal `plan_settings_update`.
  app.get('/plan-settings', { preHandler: app.requireOwner }, async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return readPlanSettings();
  });
  const planOverrideSchema = z.object({
    price: z.number().int().min(0).max(1_000_000),
    promo: z.number().int().min(0).max(1_000_000),
    yearly: z.number().int().min(0).max(10_000_000),
    tagline: z.string().trim().min(1).max(120),
    features: z.array(z.string().trim().min(1).max(200)).min(1).max(12),
  });
  app.put(
    '/plan-settings',
    {
      preHandler: app.requireOwner,
      schema: {
        body: z.object({
          promoMode: z.enum(['unlimited', 'until', 'off']),
          promoEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          trialMonths: z.number().int().min(0).max(24),
          teamMax: z.number().int().min(1).max(50),
          plans: z.object({ pro: planOverrideSchema, salon: planOverrideSchema }),
          reason: z.string().trim().min(3).max(300),
        }),
      },
    },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const { reason, ...settings } = req.body;
      const v = await writePlanSettings(settings);
      await trace(req, 'plan_settings_update', 'platform', null, reason);
      return v;
    },
  );

  // ------------------------------------------------------------------ marketing (23 nov. 2026)
  // Inscriptions par provenance de campagne, et vidéos (rushes) du propriétaire pour le montage.
  app.get('/marketing/stats', async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return { stats: await readAcqStats() };
  });
  // Acquisition des PROS par réseau et par métier (9 déc. 2026) : coûts, délai clic → publication, abandons.
  app.get(
    '/marketing/acquisition',
    { schema: { querystring: z.object({ days: z.coerce.number().int().min(1).max(180).default(30) }) } },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      return acquisitionPro(req.query.days);
    },
  );
  app.put(
    '/marketing/spend',
    {
      preHandler: app.requireOwner,
      schema: { body: z.object({ cle: z.string().trim().min(2).max(80).regex(/^[a-z]+\|[a-z0-9-]*$/), eur: z.number().min(0).max(1_000_000).nullable() }) },
    },
    async (req) => {
      await ecrireDepense(req.body.cle, req.body.eur);
      await trace(req, 'ad_spend_set', 'platform', null, `${req.body.cle} = ${req.body.eur ?? 'retirée'}`);
      return { ok: true };
    },
  );
  app.get('/marketing/videos', { preHandler: app.requireOwner }, async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return { items: await listRushes() };
  });
  app.post(
    '/marketing/videos/upload-url',
    { preHandler: app.requireOwner, schema: { body: z.object({ name: z.string().trim().min(1).max(200) }) } },
    async (req) => {
      const r = await rushUploadUrl(req.body.name);
      await trace(req, 'marketing_video_upload', 'platform', null, r.path);
      return r;
    },
  );
  app.get(
    '/marketing/videos/:name/url',
    { preHandler: app.requireOwner, schema: { params: z.object({ name: z.string().min(1).max(200).regex(/^[a-zA-Z0-9._-]+$/) }) } },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      return rushReadUrl(req.params.name);
    },
  );

  // ------------------------------------------------------------------ signalements d'avis (migration 0047)
  /**
   * La file des signalements ouverts, du plus récent au plus ancien : ce que dit l'avis, chez quel salon,
   * qui le signale et pourquoi. Le geste (masquer) est celui de toujours, `/reviews/:id/hide`, avec son
   * motif ; ici on lit, puis on CLASSE le signalement.
   */
  app.get('/reports', async () => {
    const res = await db
      .from('review_reports')
      .select(
        'id, reason, message, created_at, review_id, reviews(id, rating, comment, hidden_at, salon_id, salons(id, name, slug)), reporter:profiles!review_reports_reporter_id_fkey(full_name)',
      )
      .eq('status', 'open')
      .order('created_at', { ascending: false })
      .limit(100);
    return { items: (unwrap(res) as Record<string, unknown>[]).map((r) => camelize(r)) };
  });

  /** Classer un signalement : `handled` (on a agi) ou `rejected` (sans suite). Rien d'autre n'est modifié. */
  app.post(
    '/reports/:id/close',
    { schema: { params: z.object({ id: uuid }), body: z.object({ outcome: z.enum(['handled', 'rejected']), note: motif.optional() }) } },
    async (req, reply) => {
      const { id } = req.params;
      const res = await db
        .from('review_reports')
        .update({ status: req.body.outcome, handled_by: req.admin!.id, handled_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', 'open')
        .select('id, review_id')
        .maybeSingle();
      if (res.error) throw res.error;
      if (!res.data) throw notFound('Signalement');
      await trace(req, req.body.outcome === 'handled' ? 'report_handled' : 'report_rejected', 'review', (res.data as { review_id: string }).review_id, req.body.note ?? null);
      reply.status(204);
      return null;
    },
  );

  // ------------------------------------------------------------------ santé de la plateforme
  /**
   * SANTÉ DE LA PLATEFORME (14 nov. 2026) : d'un coup d'œil, ce qui tourne et ce qui coince — base,
   * site, services branchés (e-mail, notifications Android / iPhone / navigateur, IA), livraison des
   * notifications sur 24 h, demandes qui attendent depuis plus d'un jour, activité du jour. Lecture
   * seule ; rien de nominatif, donc rien au journal.
   */
  app.get('/health', async () => {
    const depuis = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const t0 = Date.now();
    const ping = await db.from('app_settings').select('key').limit(1);
    const dbMs = Date.now() - t0;
    const site = await (async () => {
      const url = config.WEB_URL ?? 'https://salondz.com';
      const t = Date.now();
      try {
        const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) });
        return { ok: r.ok, status: r.status, ms: Date.now() - t, url };
      } catch {
        return { ok: false, status: 0, ms: Date.now() - t, url };
      }
    })();
    const compte = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
    const [notifs, pendingOld, pendingAll, bookings24, signups24, openReports] = await Promise.all([
      db.from('notifications').select('push_outcome, pushed_at').gte('created_at', depuis).limit(5000),
      compte(db.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'pending').lt('created_at', depuis)),
      compte(db.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'pending')),
      compte(db.from('bookings').select('id', { count: 'exact', head: true }).gte('created_at', depuis)),
      compte(db.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', depuis)),
      compte(db.from('review_reports').select('id', { count: 'exact', head: true }).eq('status', 'open')),
    ]);
    const push = { sent: 0, no_device: 0, opted_out: 0, failed: 0, waiting: 0 };
    for (const n of (notifs.data ?? []) as { push_outcome: keyof typeof push | null; pushed_at: string | null }[]) {
      if (n.push_outcome && n.push_outcome in push) push[n.push_outcome] += 1;
      else if (!n.pushed_at) push.waiting += 1;
    }
    return {
      checkedAt: new Date().toISOString(),
      uptimeS: Math.round(process.uptime()),
      services: [
        { key: 'db', ok: !ping.error, ms: dbMs },
        { key: 'site', ok: site.ok, ms: site.ms, status: site.status, url: site.url },
        { key: 'email', ok: !!config.RESEND_API_KEY },
        { key: 'fcm', ok: !!process.env.FCM_SERVICE_ACCOUNT },
        { key: 'apns', ok: !!process.env.APNS_KEY },
        { key: 'webpush', ok: !!(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY) },
        { key: 'ia', ok: !!config.ANTHROPIC_API_KEY },
      ],
      push,
      activity: { bookings24, signups24, pendingAll, pendingOld, openReports },
    };
  });

  // ------------------------------------------------------------------ administrateurs (owner)
  /**
   * L'ÉQUIPE DE LA PLATEFORME (14 nov. 2026) : qui a accès, à quel niveau, depuis quand. Nommer et
   * retirer se faisaient en ligne de commande (`scripts/admin.mjs`) ; c'est désormais un écran,
   * réservé au niveau `owner`, avec motif et journal. On RETIRE (`disabled_at`), on ne supprime
   * jamais : la ligne explique le journal laissé derrière. On ne peut pas se retirer soi-même —
   * la plateforme ne doit jamais se retrouver sans propriétaire par une fausse manœuvre.
   */
  const owner = (req: { admin: { level: string } | null }) => {
    if (req.admin?.level !== 'owner') throw forbidden('Cette action demande le niveau propriétaire.');
  };

  app.get('/admins', async (req) => {
    owner(req);
    const res = await db
      .from('platform_admins')
      .select('user_id, level, created_at, disabled_at, profiles!platform_admins_user_id_fkey(full_name)')
      .order('created_at');
    const rows = unwrap(res) as unknown as { user_id: string; level: string; created_at: string; disabled_at: string | null; profiles: { full_name: string | null } | { full_name: string | null }[] | null }[];
    const items = await Promise.all(
      rows.map(async (r) => {
        const u = await db.auth.admin.getUserById(r.user_id).catch(() => null);
        return {
          id: r.user_id,
          level: r.level,
          createdAt: r.created_at,
          disabledAt: r.disabled_at,
          fullName: (Array.isArray(r.profiles) ? r.profiles[0]?.full_name : r.profiles?.full_name) ?? null,
          email: u?.data.user?.email ?? null,
          lastSignInAt: u?.data.user?.last_sign_in_at ?? null,
          me: r.user_id === req.admin!.id,
        };
      }),
    );
    return { items };
  });

  app.post(
    '/admins',
    { schema: { body: z.object({ email: z.string().trim().toLowerCase().email().max(200), level: z.enum(['support', 'owner']), reason: motif }) } },
    async (req) => {
      owner(req);
      const { email, level, reason } = req.body;
      const found = await db.rpc('auth_user_by_email', { p_email: email });
      if (found.error) throw found.error;
      const data = found.data as { id: string }[] | { id: string } | null;
      const id = Array.isArray(data) ? data[0]?.id : data?.id;
      if (!id) throw notFound('Aucun compte avec cette adresse. La personne doit d’abord s’inscrire sur Salon DZ.');
      const up = await db.from('platform_admins').upsert({ user_id: id, level, disabled_at: null }, { onConflict: 'user_id' });
      if (up.error) throw up.error;
      await trace(req, 'admin_granted', 'profile', id, `${level} · ${reason}`);
      return { id, level };
    },
  );

  app.post(
    '/admins/:id/revoke',
    { schema: { params: z.object({ id: uuid }), body: z.object({ reason: motif }) } },
    async (req) => {
      owner(req);
      if (req.params.id === req.admin!.id) throw badRequest('SELF_REVOKE', 'Vous ne pouvez pas retirer votre propre accès.');
      const up = await db.from('platform_admins').update({ disabled_at: new Date().toISOString() }).eq('user_id', req.params.id);
      if (up.error) throw up.error;
      await trace(req, 'admin_revoked', 'profile', req.params.id, req.body.reason);
      return { id: req.params.id };
    },
  );

  // ------------------------------------------------------------------ journal
  app.get('/audit', { schema: { querystring: page } }, async (req) => {
    const { limit } = req.query;
    const offset = Number(req.query.cursor ?? 0) || 0;
    const res = await db
      .from('admin_audit')
      .select('id, admin_id, action, target_type, target_id, reason, ip, created_at, profiles!admin_audit_admin_id_fkey(full_name)')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    const rows = unwrap(res) as Record<string, unknown>[];
    const items = rows.map((r) => camelize(r));
    return { items, nextCursor: items.length === limit ? String(offset + limit) : null };
  });
};

export default adminRoutes;
