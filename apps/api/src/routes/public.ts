import { planRank, readAllPlans, readPlanSettings, effectivePlans, promoActiveNow } from '../lib/plans';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { REVIEW_PROBLEM_MAX_RATING, WILAYAS } from '@salondz/constants';
import {
  availabilityQuerySchema,
  citiesQuerySchema,
  searchSalonsQuerySchema,
  suggestQuerySchema,
  uuid,
} from '@salondz/validation';
import type {
  AvailabilityResponse,
  Category,
  CityCount,
  SalonSummary,
  SearchSuggestions,
} from '@salondz/types';
import { db } from '../lib/supabase';
import { partager } from '../lib/partage';
import { camelize } from '../lib/mappers';
import { badRequest, notFound, unwrap } from '../lib/errors';
import { readBookingGuard } from '../lib/fraud';
import { reseauPublic } from '../lib/reseaux';
import { readShowPhone } from '../lib/salonContact';
import { loadPublicBySlug } from '../lib/queries';
import { lienActuel } from '../lib/liensSalon';
import { getReviewSummary } from '../lib/reviewSummary';
import {
  availabilityResponse,
  categoriesResponse,
  citiesResponse,
  reviewsResponse,
  salonTrustResponse,
  reviewSummaryResponse,
  salonPublicResponse,
  searchSalonsResponse,
  suggestResponse,
  wilayasResponse,
} from '../schemas/public';
import { attachNextSlots } from '../lib/availability';
import { optionsMinutes } from '../lib/priceOptions';
import { activePrograms } from '../lib/loyalty';
import { readThemeMode } from '../lib/theme';
import { themeActif } from '@salondz/constants';
import { activePromos } from '../lib/promos';
import { audienceBody, recordAudience } from '../lib/audience';

const CACHE_PUBLIC_LONG = 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400';
const CACHE_PUBLIC_SHORT = 'public, max-age=60, s-maxage=120, stale-while-revalidate=600';
// Disponibilités : jamais servies depuis le cache sans revalidation (ETag → 304 si inchangé) :
// un créneau qui vient d'être pris ne doit plus apparaître, même 5 s plus tard.
const CACHE_AVAILABILITY = 'public, no-cache';
// Avis : toujours revalidé (ETag → 304 si inchangé) pour qu'un avis tout juste publié
// apparaisse immédiatement. Pas de stale-while-revalidate : Chrome resservirait la copie
// périmée et ne revaliderait qu'en arrière-plan.
const CACHE_PUBLIC_REVALIDATE = 'public, no-cache';

/** Recherche de la place de marché : 10 s de réponse partagée, puis servie encore jusqu’à 60 s pendant qu’elle se recalcule (le téléphone la garde déjà 60 s). */
const recherchePartagee = partager<{ items: SalonSummary[]; total: number; nextCursor: string | null }>(10_000, 60_000);

const publicRoutes: FastifyPluginAsyncZod = async (app) => {
  /** Fidélité : programmes actifs (l'icône sur les cartes de la place de marché). */
  /** Promotions en cours sur les prestations (tags de la place de marché et des prestations). */
  app.get('/promos', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
    const plans = await readAllPlans();
    return (await activePromos()).filter((x) => planRank(plans, x.salonId) >= 1);
  });
  /** Thème de saison (11 déc. 2026) : `noel` ou `original`, d'après le réglage du super admin et la date. */
  app.get('/theme', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=300');
    const mode = await readThemeMode();
    return { theme: themeActif(mode), mode };
  });
  app.get('/loyalty/programs', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
    const plans = await readAllPlans();
    return (await activePrograms()).filter((x) => planRank(plans, x.salonId) >= 1);
  });
  /**
   * Offres (prix et conditions) telles que le super admin les a réglées (`/admin/abonnements`) :
   * les cartes du site pro et de l'espace pro les lisent ici, pour ne pas dépendre des constantes.
   */
  app.get('/plans', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
    const s = await readPlanSettings();
    return {
      plans: effectivePlans(s),
      promoActive: promoActiveNow(s),
      promoMode: s.promoMode,
      promoEnd: s.promoEnd,
      trialMonths: s.trialMonths,
      teamMax: s.teamMax,
    };
  });
  app.get(
    '/categories',
    { schema: { response: { 200: categoriesResponse } } },
    async (_req, reply) => {
      const rows = unwrap(
        await db
          .from('categories')
          .select('id, label_fr, label_ar, icon, sort_order, market')
          .order('sort_order'),
      );
      reply.header('Cache-Control', CACHE_PUBLIC_LONG);
      return camelize<Category[]>(rows);
    },
  );

  app.get('/wilayas', { schema: { response: { 200: wilayasResponse } } }, async (_req, reply) => {
    reply.header('Cache-Control', CACHE_PUBLIC_LONG);
    // Copie : la liste du code est figée (readonly), la réponse ne l'est pas.
    return [...WILAYAS];
  });

  /** Quartiers / villes avec nombre de professionnels (design « Localisation »). */
  app.get(
    '/salons/cities',
    { schema: { querystring: citiesQuerySchema, response: { 200: citiesResponse } } },
    async (req, reply) => {
      const q = req.query;
      const res = await db.rpc('salon_cities', {
        p_wilaya: q.wilaya ?? null,
        p_gender: q.gender ?? null,
        p_lat: q.lat ?? null,
        p_lng: q.lng ?? null,
        p_q: q.q ?? null,
      });
      const rows = unwrap(res) as Record<string, unknown>[];
      reply.header('Cache-Control', CACHE_PUBLIC_SHORT);
      return { items: rows.map((r) => camelize<CityCount>(r)) };
    },
  );

  /** Suggestions de recherche (design C-H 07) : salons, prestations et lieux, en une requête. */
  app.get(
    '/salons/suggest',
    { schema: { querystring: suggestQuerySchema, response: { 200: suggestResponse } } },
    async (req, reply) => {
      const q = req.query;
      const res = await db.rpc('search_suggest', {
        p_q: q.q,
        p_gender: q.gender ?? null,
        p_wilaya: q.wilaya ?? null,
        // Même périmètre que GET /salons : sans cela, « Barbe · 3 » menait à « Aucun professionnel ».
        p_city: q.city ?? null,
        p_lat: q.lat ?? null,
        p_lng: q.lng ?? null,
        p_radius_km: q.radiusKm ?? null,
        p_category: q.category ?? null,
        p_rating_min: q.ratingMin ?? null,
        p_available_today: q.availableToday ?? false,
      });
      const data = unwrap(res) as SearchSuggestions | null;
      reply.header('Cache-Control', CACHE_PUBLIC_SHORT);
      return { categories: [], salons: [], services: [], places: [], ...(data ?? {}) };
    },
  );

  /** Marketplace (design C-H 01 / C-F 01) : rayon, tri, dispo du jour, prestations phares, prochains créneaux. */
  app.get(
    '/salons',
    { schema: { querystring: searchSalonsQuerySchema, response: { 200: searchSalonsResponse } } },
    async (req, reply) => {
      const q = req.query;
      const page = await recherchePartagee(JSON.stringify(q), async () => {
      const res = await db.rpc('search_salons_v2', {
        p_q: q.q ?? null,
        p_wilaya: q.wilaya ?? null,
        p_city: q.city ?? null,
        p_category: q.category ?? null,
        p_gender: q.gender ?? null,
        p_lat: q.lat ?? null,
        p_lng: q.lng ?? null,
        p_radius_km: q.radiusKm ?? null,
        p_sort: q.sort ?? 'relevance',
        p_available_today: q.availableToday ?? false,
        p_limit: q.limit,
        p_offset: q.offset,
        p_rating_min: q.ratingMin ?? null,
      });
      const rows = unwrap(res) as Record<string, unknown>[];
      let total = 0;
      const items: SalonSummary[] = rows.map((r) => {
        const { top_services, next_slots, next_available, is_open_now, total_count, ...rest } =
          r as Record<string, unknown> & {
            top_services: { name: string; priceDa: number }[] | null;
            next_slots: string[] | null;
            next_available: { date: string; slots: string[] } | null;
            is_open_now: boolean;
            total_count: number | string;
          };
        total = Number(total_count);
        const s =
          camelize<Omit<SalonSummary, 'topServices' | 'nextSlots' | 'nextAvailable' | 'isOpenNow'>>(
            rest,
          );
        return {
          ...s,
          ratingAvg: Number(s.ratingAvg),
          topServices: top_services ?? [],
          nextSlots: next_slots ?? [],
          nextAvailable: next_available ?? null,
          photoUrls: [],
          isOpenNow: !!is_open_now,
        };
      });
      // MISE EN AVANT DES OFFRES (20 nov. 2026) : en tri « pertinence », Max d'abord, puis Pro, puis
      // Gratuit — l'ordre de la recherche est gardé à l'intérieur de chaque offre (tri stable).
      // Offres et créneaux lus EN MÊME TEMPS (10 déc. 2026) : indépendants, ils s'attendaient l'un l'autre.
      // Les créneaux remplacent les 3 « un par heure » de search_salons_v2 par les premiers créneaux libres.
      const [plans] = await Promise.all([
        (q.sort ?? 'relevance') === 'relevance' && items.length > 1 ? readAllPlans() : Promise.resolve(null),
        attachNextSlots(items, req.log),
      ]);
      if (plans) items.sort((a, b) => planRank(plans, b.id) - planRank(plans, a.id));
      return {
        items,
        total,
        nextCursor: items.length === q.limit ? String(q.offset + q.limit) : null,
      };
      });
      reply.header('Cache-Control', CACHE_PUBLIC_SHORT);
      return page;
    },
  );

  /**
   * Visite de la page publique d'un salon (1er nov. 2026, carte « Votre page » de l'accueil pro).
   * Un simple compteur par salon, jour et provenance (migration 0053) : AUCUNE donnée personnelle.
   * Le site ne l'envoie qu'une fois par session et par salon ; l'API borne le débit par adresse.
   * Jamais bloquant : une erreur est journalisée et la réponse reste 204.
   */
  app.post(
    '/salons/:id/view',
    {
      config: { rateLimit: { max: 30, timeWindow: '10 minutes' } },
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ source: z.enum(['link', 'instagram', 'snapchat', 'qr', 'marketplace', 'other']) }),
      },
    },
    async (req, reply) => {
      const res = await db.rpc('record_page_view', { p_salon_id: req.params.id, p_source: req.body.source });
      if (res.error) req.log.warn({ err: res.error.message }, 'visite de page non comptée');
      reply.header('Cache-Control', 'no-store');
      return reply.code(204).send();
    },
  );

  /**
   * MESURE D'AUDIENCE (8 déc. 2026, migration 0072) : lots d'événements ANONYMES du site et des
   * applications (`lib/audience.ts`). Aucune adresse IP ni aucun compte n'est enregistré ; le débit
   * est borné par adresse. Toujours 204 : la mesure ne gêne jamais la navigation.
   */
  app.post(
    '/t',
    { config: { rateLimit: { max: 120, timeWindow: '10 minutes' } }, schema: { body: audienceBody } },
    async (req, reply) => {
      try {
        await recordAudience(req.body);
      } catch (err) {
        req.log.warn({ err }, 'mesure d’audience non enregistrée');
      }
      reply.header('Cache-Control', 'no-store');
      return reply.code(204).send();
    },
  );

  app.get(
    '/salons/:slug',
    {
      schema: {
        params: z.object({ slug: z.string().min(1).max(80) }),
        response: { 200: salonPublicResponse },
      },
    },
    async (req, reply) => {
      // Un ANCIEN lien du salon (changé par le pro, migration 0084) ouvre toujours sa page.
      const salon =
        (await loadPublicBySlug(req.params.slug)) ??
        (await lienActuel(req.params.slug).then((actuel) => (actuel ? loadPublicBySlug(actuel) : null)));
      if (!salon) throw notFound('Salon');
      const { ownerId, isVisible, ...pub } = salon;
      const isOwner = req.user?.id === ownerId;
      // `isVisible` croise la publication (décidée par le pro) et la suspension (décidée par la
      // plateforme, migration 0045) : un salon masqué n'a plus de page, même par son lien direct.
      // Son propriétaire, lui, continue de voir la sienne — sinon il ne saurait pas ce qui se passe.
      if (!isVisible && !isOwner) throw notFound('Salon');
      reply.header('Cache-Control', isOwner ? 'private, no-cache' : CACHE_PUBLIC_SHORT);
      // L'identifiant du propriétaire (compte auth) ne fait pas partie de la fiche publique.
      // Le NUMÉRO du salon non plus tant que le drapeau le cache : l'écran ne l'affichait pas, mais
      // la réponse le servait à qui lisait l'API — le propriétaire, lui, voit le sien.
      // Numéro : le propriétaire voit le sien ; les clients seulement si le professionnel l'a choisi
      // (« Afficher mon numéro aux clients », 26 nov. 2026, `lib/salonContact.ts`).
      return isOwner || (await readShowPhone(pub.id)) ? pub : { ...pub, phone: null };
    },
  );

  app.get(
    '/salons/:id/availability',
    {
      schema: {
        params: z.object({ id: uuid }),
        querystring: availabilityQuerySchema,
        response: { 200: availabilityResponse },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      const { date, staffId } = req.query;
      const serviceIds = [
        ...(req.query.serviceIds ? req.query.serviceIds.split(',') : []),
        ...(req.query.serviceId ? [req.query.serviceId] : []),
      ].filter((v, i, a) => a.indexOf(v) === i);

      const [salonRes, totalRes] = await Promise.all([
        db
          .from('salons')
          .select('id, slot_interval_minutes, is_visible, owner_id, booking_horizon_days')
          .eq('id', id)
          .maybeSingle(),
        db.rpc('services_total', { p_salon_id: id, p_service_ids: serviceIds }).single(),
      ]);
      const salon = unwrap(salonRes, 'Salon');
      if (!salon.is_visible && req.user?.id !== salon.owner_id) throw notFound('Salon');
      const total = unwrap(totalRes) as {
        duration_minutes: number;
        price_da: number;
        label: string | null;
        n: number;
      };
      if (total.n !== serviceIds.length)
        throw badRequest('SERVICE_INACTIVE', "Ce service n'est plus proposé.");
      // Suppléments cochés (migration 0076) : leur temps en plus allonge le créneau cherché.
      if (req.query.optionIds) total.duration_minutes += await optionsMinutes(id, serviceIds, req.query.optionIds.split(','));
      // Durée totale des prestations enchaînées → une seule source de vérité (SQL)
      const slotsRes = await db.rpc('get_available_slots_for', {
        p_salon_id: id,
        p_duration_minutes: total.duration_minutes,
        p_date: date,
        p_staff_id: staffId ?? null,
        p_enforce_lead_time: true,
        p_exclude_booking: null,
        p_service_ids: serviceIds,
      });
      const rows = unwrap(slotsRes) as { slot_start: string; staff_id: string }[];
      // Journée complète → prochaine journée avec des créneaux libres (dans l'horizon), pour l'écran « Quand ? ».
      let nextAvailable: AvailabilityResponse['nextAvailable'] = null;
      if (rows.length === 0) {
        const n = await db.rpc('next_availability_after', {
          p_salon_id: id,
          p_duration_minutes: total.duration_minutes,
          p_after: date,
          p_days: Math.min(salon.booking_horizon_days ?? 30, 60),
          p_service_ids: serviceIds,
          p_staff_id: staffId ?? null,
          p_limit: 3,
        });
        if (n.error) req.log.warn({ err: n.error }, 'next_availability_after');
        else nextAvailable = (n.data as AvailabilityResponse['nextAvailable']) ?? null;
      }

      const grouped = new Map<string, string[]>();
      for (const r of rows) {
        const key = new Date(r.slot_start).toISOString();
        const list = grouped.get(key) ?? [];
        list.push(r.staff_id);
        grouped.set(key, list);
      }
      const body: AvailabilityResponse = {
        salonId: id,
        serviceId: serviceIds[0]!,
        serviceIds,
        date,
        slotIntervalMinutes: salon.slot_interval_minutes,
        durationMinutes: total.duration_minutes,
        slots: [...grouped.entries()].map(([startsAt, staffIds]) => ({ startsAt, staffIds })),
        nextAvailable,
      };
      reply.header('Cache-Control', CACHE_AVAILABILITY);
      return body;
    },
  );

  /** Limites du salon pour une réservation en ligne (bouclier, 26 nov. 2026) : l'écran n'offre pas ce que le serveur refuserait. */
  app.get('/salons/:id/booking-limits', { schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    reply.header('Cache-Control', 'public, no-cache');
    return readBookingGuard(req.params.id);
  });

  /** Réseau social du salon (11 déc. 2026) : un seul, choisi par le pro, ou `null` (masqué, vide). */
  app.get('/salons/:id/reseau', { schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    reply.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
    const { data } = await db.from('salons').select('is_visible').eq('id', req.params.id).maybeSingle();
    if (!data?.is_visible) return { reseau: null };
    return { reseau: await reseauPublic(req.params.id) };
  });

  app.get(
    '/salons/:id/reviews',
    {
      schema: {
        params: z.object({ id: uuid }),
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(50).default(20),
          offset: z.coerce.number().int().min(0).default(0),
          /** 'best' = mieux notés d'abord (puis plus récents) ; 'recent' = plus récents d'abord. */
          sort: z.enum(['best', 'recent']).default('best'),
        }),
        response: { 200: reviewsResponse },
      },
    },
    async (req, reply) => {
      const { limit, offset, sort } = req.query;
      let q = db
        .from('reviews')
        // `profiles!client_id` : `reviews` a deux liens vers `profiles` depuis la migration 0045
        // (auteur, et `hidden_by`) ; sans le nommer, PostgREST refuse et la page répondait 500.
        .select(
          'id, rating, comment, created_at, reply, replied_at, profiles!client_id(full_name), bookings(service_id, service_name)',
        )
        .eq('salon_id', req.params.id)
        // Un avis masqué par la plateforme quitte la page publique et le calcul de la note ; il
        // reste en base, parce qu'une décision doit pouvoir s'expliquer plus tard.
        .is('hidden_at', null);
      if (sort === 'best') q = q.order('rating', { ascending: false });
      const res = await q
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
      const rows = unwrap(res) as unknown as {
        id: string;
        rating: number;
        comment: string | null;
        created_at: string;
        reply: string | null;
        replied_at: string | null;
        profiles: { full_name: string | null } | null;
        bookings: { service_id: string | null; service_name: string | null } | null;
      }[];
      const items = rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.created_at,
        authorName: firstNameOnly(r.profiles?.full_name),
        // La réponse du salon est publique : elle se lit sous l'avis, par tout le monde.
        reply: r.reply,
        repliedAt: r.replied_at,
        // La prestation notée : le client voit sur QUOI porte l'avis, et peut la réserver d'un geste.
        serviceId: r.bookings?.service_id ?? null,
        serviceName: r.bookings?.service_name ?? null,
      }));
      reply.header('Cache-Control', CACHE_PUBLIC_REVALIDATE);
      return { items, nextCursor: items.length === limit ? String(offset + limit) : null };
    },
  );

  /**
   * Rendez-vous honorés et absence de problème (27 déc. 2026). Seuls les rendez-vous pris EN LIGNE
   * comptent : un salon ne gonfle pas son chiffre en saisissant des visites à la main.
   */
  app.get(
    '/salons/:id/trust',
    { schema: { params: z.object({ id: uuid }), response: { 200: salonTrustResponse } } },
    async (req, reply) => {
      const [done, low] = await Promise.all([
        db.from('bookings').select('id', { count: 'exact', head: true }).eq('salon_id', req.params.id).eq('status', 'completed').eq('source', 'online'),
        db.from('reviews').select('id', { count: 'exact', head: true }).eq('salon_id', req.params.id).lte('rating', REVIEW_PROBLEM_MAX_RATING).is('hidden_at', null),
      ]);
      if (done.error) throw done.error;
      if (low.error) throw low.error;
      const honored = done.count ?? 0;
      reply.header('Cache-Control', CACHE_PUBLIC_REVALIDATE);
      return { honored, noIssue: honored > 0 && (low.count ?? 0) === 0 };
    },
  );

  /**
   * Synthèse des avis par IA (`lib/reviewSummary.ts`) : `null` sous le seuil d'avis commentés, sans
   * clé configurée, ou tant que le premier calcul tourne en arrière-plan. Jamais d'attente côté page.
   */
  app.get(
    '/salons/:id/reviews/summary',
    {
      schema: {
        params: z.object({ id: uuid }),
        querystring: z.object({ locale: z.enum(['fr', 'ar', 'en']).default('fr') }),
        response: { 200: reviewSummaryResponse },
      },
    },
    async (req, reply) => {
      const summary = await getReviewSummary(req.params.id, req.query.locale, req.log);
      // Une synthèse change rarement ; « rien » peut changer dès le calcul terminé.
      reply.header(
        'Cache-Control',
        summary ? 'public, max-age=600, stale-while-revalidate=3600' : 'public, max-age=60',
      );
      return { summary };
    },
  );
};

function firstNameOnly(name: string | null | undefined): string {
  if (!name) return 'Client';
  const [first, ...rest] = name.trim().split(/\s+/);
  const initial = rest[0]?.[0];
  return initial ? `${first} ${initial}.` : (first ?? 'Client');
}

export default publicRoutes;
