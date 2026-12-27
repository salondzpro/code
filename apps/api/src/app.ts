import Fastify, { type FastifyInstance } from 'fastify';
import { gardeAntiRafale } from './lib/antiRafale';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import etag from '@fastify/etag';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import * as Sentry from '@sentry/node';
import { config } from './config';
import authPlugin from './plugins/auth';
import { idempotencyPlugin } from './plugins/idempotency';
import { AppError, fromPostgrest } from './lib/errors';
import { TRUSTED_PROXIES } from './lib/proxy';
import healthRoutes from './routes/health';
import shareRoutes from './routes/share';
import { flyerScanRoutes, terrainRoutes } from './routes/flyers';
import planRoutes from './routes/plan';
import authRoutes from './routes/auth';
import webhookRoutes from './routes/webhooks';
import publicRoutes from './routes/public';
import meRoutes from './routes/me';
import bookingRoutes from './routes/bookings';
import proSalonRoutes from './routes/pro/salon';
import proServiceRoutes from './routes/pro/services';
import proStaffRoutes from './routes/pro/staff';
import proBlockRoutes from './routes/pro/blocks';
import proBookingRoutes from './routes/pro/bookings';
import proClientRoutes from './routes/pro/clients';
import proReviewRoutes from './routes/pro/reviews';
import adminRoutes from './routes/admin';
import internalRoutes from './routes/internal';
import proMarketingRoutes from './routes/pro/marketing';
import walletRoutes from './routes/wallet';
import { mesurerLatence } from './lib/latence';
import { protegerContreIA } from './lib/robotsIA';
import { etatAppareil, gardeAppareil } from './lib/appareils';

/**
 * Phrase française pour le premier champ refusé (11 déc. 2026, demande du propriétaire : « signaler
 * directement la ligne concernée, partout »). Le champ est nommé dans le vocabulaire de l'écran ; dans
 * une LISTE (`/services/5/priceDa`), la phrase commence par « Ligne 6 : ». Un message déjà écrit en
 * français par le schéma est repris tel quel.
 */
const PAR_CHAMP: Record<string, string> = {
  email: 'Adresse e-mail invalide.',
  proofFor: 'Adresse e-mail invalide.',
  password: 'Mot de passe trop court : 8 caractères au minimum.',
  phone: 'Numéro algérien invalide : 9 chiffres après +213.',
  fullName: 'Indiquez votre prénom et votre nom.',
  name: 'Nom manquant ou trop long.',
  code: 'Code invalide.',
  challenge: 'Vérification de sécurité expirée. Réessayez.',
  nonce: 'Vérification de sécurité expirée. Réessayez.',
  priceDa: 'Prix invalide.',
  durationMinutes: 'Durée invalide : entre 5 minutes et 8 heures.',
  categoryId: 'Spécialité invalide.',
  categoryIds: 'Spécialités invalides.',
  description: 'Texte trop long.',
  wilayaCode: 'Choisissez la wilaya.',
  city: 'Indiquez la commune.',
  address: 'Adresse trop longue.',
  opensAt: 'Heure d’ouverture invalide.',
  closesAt: 'Heure de fermeture invalide.',
  date: 'Date invalide.',
  startsAt: 'Heure invalide.',
  serviceIds: 'Choisissez au moins une prestation.',
  options: 'Supplément invalide.',
  reason: 'Motif trop court.',
};

export function messageValidation(chemin: string, brut: string | undefined): string {
  const parts = chemin.replace(/^\//, '').split('/').filter(Boolean);
  const index = parts.findIndex((x) => /^\d+$/.test(x));
  // Dernier nom de champ du chemin (`/services/5/priceDa` → priceDa ; `/categoryIds/7` → categoryIds).
  const champ = [...parts].reverse().find((x) => !/^\d+$/.test(x)) ?? '';
  const anglais = !brut || /^(Invalid|Required|Expected|String |Number |Array |Too |Unrecognized|Custom)/.test(brut);
  const phrase = !anglais ? brut! : (PAR_CHAMP[champ] ?? 'Certaines informations sont invalides. Vérifiez puis réessayez.');
  // Une liste de VALEURS simples (`/categoryIds/7`) n'est pas une ligne d'écran : pas de numéro.
  const ligne = index >= 0 && index < parts.length - 1 ? Number(parts[index]) + 1 : null;
  return ligne ? `Ligne ${ligne} : ${phrase.charAt(0).toLowerCase()}${phrase.slice(1)}` : phrase;
}

export type App = FastifyInstance;

export async function buildApp(): Promise<App> {
  if (config.SENTRY_DSN) {
    Sentry.init({ dsn: config.SENTRY_DSN, environment: config.NODE_ENV, tracesSampleRate: 0.05 });
  }

  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      ...(config.isProd ? {} : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } }),
      // Jamais de jeton ni de donnée personnelle dans les journaux : l'autorisation est masquée et
      // l'URL est journalisée SANS sa chaîne de requête (jetons de /auth/go, numéros de clients…).
      redact: { paths: ['req.headers.authorization', 'req.headers.cookie'], censor: '[masqué]' },
      serializers: {
        req: (req: { method: string; url: string; id: string; ip: string }) => ({ method: req.method, url: String(req.url).split('?')[0], id: req.id, ip: req.ip }),
      },
    },
    // Qui est le visiteur derrière les mandataires : voir `lib/proxy.ts`.
    trustProxy: TRUSTED_PROXIES,
    bodyLimit: 512 * 1024,
    ajv: undefined,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // API JSON : aucune ressource à charger, la CSP la plus stricte possible.
  await app.register(helmet, { global: true, contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
  await app.register(cors, {
    origin: config.corsOrigins.length ? config.corsOrigins : !config.isProd,
    // Authentification par jeton Bearer : aucun cookie, donc pas de credentials.
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    // Lisible par le site : ses reprises attendent le temps demandé au lieu d'insister.
    exposedHeaders: ['Retry-After'],
    // Chaque requête porte des en-têtes propres (`X-Salondz-Device`…) : la vérification préalable
    // du navigateur est gardée 2 h au lieu d'être refaite toutes les 5 s sur un réseau 4G.
    maxAge: 7200,
  });
  // Avant tout le reste : un assistant d'IA déclaré est refusé avec l'avis de propriété (lib/robotsIA.ts).
  protegerContreIA(app);
  // Bouclier anti-rafale (13 déc. 2026, `lib/antiRafale.ts`) : AVANT l'authentification, le moins cher
  // possible — une rafale de requêtes est coupée net (429) sans rien exécuter, l'appareil fautif est
  // interdit 24 h et les propriétaires reçoivent une alerte urgente.
  app.addHook('onRequest', gardeAntiRafale);
  await app.register(etag);
  await app.register(authPlugin);
  // Bouclier anti-fraude des appareils (11 déc. 2026, `lib/appareils.ts`) : après l'authentification
  // (le compte compte parmi les identités), avant tout le reste.
  app.addHook('onRequest', gardeAppareil);
  app.get('/v1/device/status', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return etatAppareil(req);
  });
  // Après l'authentification : une clé d'idempotence appartient à la personne qui l'a posée, et il
  // faut donc savoir qui elle est. Avant les routes : le garde doit pouvoir rejouer une réponse
  // sans que la route ne s'exécute une seconde fois.
  await app.register(idempotencyPlugin);
  // Après l'authentification et au stade preHandler : la clé est le compte quand il est connu, le
  // corps de la requête est lisible (limites par adresse e-mail sur les routes d'envoi).
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
    hook: 'preHandler',
    keyGenerator: (req) => req.user?.id ?? req.ip,
  });
  // Latence réelle par route (p50 / p95 / p99), lue par /admin/moteur — en mémoire, sans service tiers.
  mesurerLatence(app);

  app.setErrorHandler((err, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      // Un message qui dit QUOI corriger (11 déc. 2026 : « Données invalides » seul a bloqué une
      // inscription pro sans que la personne sache quel champ reprendre). Chemins seulement au journal.
      const champs = err.validation.map((v) => v.instancePath);
      req.log.warn({ route: req.routeOptions?.url, champs, messages: err.validation.map((v) => v.message) }, 'validation refusée');
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: messageValidation(err.validation[0]?.instancePath ?? '', err.validation[0]?.message),
          details: err.validation.map((v) => ({ path: v.instancePath, message: v.message })),
        },
      });
    }
    if (isResponseSerializationError(err)) {
      req.log.error({ err }, 'response serialization error');
      return reply.status(500).send({ error: { code: 'SERIALIZATION_ERROR', message: 'Erreur interne' } });
    }
    if (err instanceof AppError) {
      // Les détails d'une erreur serveur (message SQL, noms de tables) restent dans les logs.
      if (err.statusCode >= 500) {
        req.log.error({ err, details: err.details }, 'app error');
        if (config.SENTRY_DSN) Sentry.captureException(err);
        return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message } });
      }
      return reply.status(err.statusCode).send({
        error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
      });
    }
    // Erreur PostgREST non interceptée (shape { code, message, details, hint })
    const maybePg = err as unknown as { code?: string; message?: string; details?: string; hint?: string };
    if (maybePg && typeof maybePg.code === 'string' && typeof maybePg.message === 'string' && 'hint' in maybePg) {
      const mapped = fromPostgrest({
        code: maybePg.code,
        message: maybePg.message,
        details: maybePg.details ?? '',
        hint: maybePg.hint ?? '',
      });
      if (mapped.statusCode >= 500) {
        req.log.error({ err }, 'db error');
        if (config.SENTRY_DSN) Sentry.captureException(err);
        return reply.status(mapped.statusCode).send({ error: { code: mapped.code, message: mapped.message } });
      }
      return reply.status(mapped.statusCode).send({
        error: { code: mapped.code, message: mapped.message, ...(mapped.details ? { details: mapped.details } : {}) },
      });
    }
    const e = err as { statusCode?: number; message?: string };
    const status = e.statusCode ?? 500;
    if (status >= 500) {
      req.log.error({ err }, 'unhandled error');
      if (config.SENTRY_DSN) Sentry.captureException(err);
    }
    return reply.status(status).send({
      error: {
        code: status === 429 ? 'RATE_LIMITED' : status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
        message: status >= 500 ? 'Erreur interne' : (e.message ?? 'Erreur'),
      },
    });
  });

  app.setNotFoundHandler((_req, reply) => {
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Route introuvable' } });
  });

  await app.register(healthRoutes);
  await app.register(shareRoutes);
  await app.register(flyerScanRoutes);
  await app.register(terrainRoutes, { prefix: '/v1' });
  await app.register(planRoutes);
  await app.register(authRoutes, { prefix: '/v1' });
  await app.register(webhookRoutes, { prefix: '/v1' });
  await app.register(publicRoutes, { prefix: '/v1' });
  await app.register(meRoutes, { prefix: '/v1' });
  await app.register(bookingRoutes, { prefix: '/v1' });
  await app.register(proSalonRoutes, { prefix: '/v1/pro' });
  await app.register(proServiceRoutes, { prefix: '/v1/pro' });
  await app.register(proStaffRoutes, { prefix: '/v1/pro' });
  await app.register(proClientRoutes, { prefix: '/v1/pro' });
  await app.register(proReviewRoutes, { prefix: '/v1/pro' });
  await app.register(proBlockRoutes, { prefix: '/v1/pro' });
  await app.register(proBookingRoutes, { prefix: '/v1/pro' });
  await app.register(proMarketingRoutes, { prefix: '/v1/pro' });
  await app.register(walletRoutes, { prefix: '/v1' });
  await app.register(adminRoutes, { prefix: '/v1/admin' });
  await app.register(internalRoutes, { prefix: '/internal' });

  return app;
}
