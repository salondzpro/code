/**
 * CARTES WALLET — les routes (11 déc. 2026). Le moteur est dans `lib/wallet/`.
 *
 * 1. SERVICE WEB D'APPLE (`/v1/wallet/apple/v1/…`, contrat imposé par Apple, « PassKit Web Service ») :
 *    l'iPhone y inscrit la carte (jeton de notification), demande quelles cartes ont changé, puis les
 *    télécharge. Authentification par l'en-tête `ApplePass <jeton de la carte>`, jamais par compte.
 * 2. CLIENTE : `POST /v1/me/wallet/:salonId` rend les liens « Ajouter à Apple Wallet » / « Google Wallet »
 *    de SA carte chez ce salon (créée au besoin) ; le téléchargement `GET /v1/wallet/pass/:serial?t=`
 *    porte le jeton de la carte dans l'adresse (Safari ouvre un lien, il n'envoie pas d'en-tête).
 * 3. PRO : nombre de cartes, message aux cartes (notification sur l'écran verrouillé, une fois par
 *    semaine), et lecture du QR code d'une carte (`/carte/<numéro>` → fiche de la cliente).
 */
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { timingSafeEqual } from 'node:crypto';
import { db } from '../lib/supabase';
import { badRequest, conflict, notFound } from '../lib/errors';
import { requirePlan } from '../lib/plans';
import {
  PASS_TYPE_ID,
  WALLET_MESSAGE_EVERY_DAYS,
  appleWalletEnabled,
  applePkpass,
  contentHash,
  ensurePass,
  passBySerial,
  passContent,
  readSalonMessage,
  salonPassStats,
  writeSalonMessage,
  type PassRow,
} from '../lib/wallet';
import { googleSaveUrl, googleWalletEnabled } from '../lib/wallet/google';
import { annulerPassage, appliquerCode, lireComptoir, validerPassage } from '../lib/comptoir';
import { config } from '../config';

const uuid = z.string().uuid();
const SERIAL = /^[2-9A-HJ-NP-Z]{12}$/;

/** Comparaison en temps constant du jeton de la carte. */
function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const appleToken = (h: string | undefined) => (h?.startsWith('ApplePass ') ? h.slice(10).trim() : '');

const apiOrigin = () => (config.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 8090}`).replace(/\/$/, '');

const walletRoutes: FastifyPluginAsyncZod = async (app) => {
  // ------------------------------------------------------------------------- service web d'Apple
  const base = '/wallet/apple/v1';

  /** Carte + contrôle du jeton : null si le type, le numéro ou le jeton ne vont pas. */
  async function authorized(passTypeId: string, serial: string, header: string | undefined): Promise<PassRow | null> {
    if (passTypeId !== PASS_TYPE_ID || !SERIAL.test(serial)) return null;
    const pass = await passBySerial(serial);
    if (!pass || !sameToken(appleToken(header), pass.auth_token)) return null;
    return pass;
  }

  app.post(
    `${base}/devices/:deviceId/registrations/:passTypeId/:serial`,
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: { params: z.object({ deviceId: z.string().min(1).max(128), passTypeId: z.string().max(128), serial: z.string().max(32) }), body: z.object({ pushToken: z.string().min(8).max(200) }) },
    },
    async (req, reply) => {
      const pass = await authorized(req.params.passTypeId, req.params.serial, req.headers.authorization);
      if (!pass) return reply.status(401).send();
      const existing = await db.from('wallet_registrations').select('pass_id').eq('device_id', req.params.deviceId).eq('pass_id', pass.id).maybeSingle();
      const up = await db.from('wallet_registrations').upsert({ device_id: req.params.deviceId, pass_id: pass.id, push_token: req.body.pushToken }, { onConflict: 'device_id,pass_id' });
      if (up.error) throw up.error;
      return reply.status(existing.data ? 200 : 201).send();
    },
  );

  app.delete(
    `${base}/devices/:deviceId/registrations/:passTypeId/:serial`,
    { schema: { params: z.object({ deviceId: z.string().min(1).max(128), passTypeId: z.string().max(128), serial: z.string().max(32) }) } },
    async (req, reply) => {
      const pass = await authorized(req.params.passTypeId, req.params.serial, req.headers.authorization);
      if (!pass) return reply.status(401).send();
      await db.from('wallet_registrations').delete().eq('device_id', req.params.deviceId).eq('pass_id', pass.id);
      return reply.status(200).send();
    },
  );

  /** Les cartes de cet appareil modifiées depuis `passesUpdatedSince` (l'étiquette rendue la fois d'avant). */
  app.get(
    `${base}/devices/:deviceId/registrations/:passTypeId`,
    { schema: { params: z.object({ deviceId: z.string().min(1).max(128), passTypeId: z.string().max(128) }), querystring: z.object({ passesUpdatedSince: z.string().max(40).optional() }) } },
    async (req, reply) => {
      if (req.params.passTypeId !== PASS_TYPE_ID) return reply.status(404).send();
      const regs = await db.from('wallet_registrations').select('pass_id').eq('device_id', req.params.deviceId);
      if (regs.error) throw regs.error;
      const ids = (regs.data ?? []).map((r) => r.pass_id as string);
      if (ids.length === 0) return reply.status(404).send();
      let q = db.from('wallet_passes').select('serial, updated_at').in('id', ids);
      const since = req.query.passesUpdatedSince;
      if (since && !Number.isNaN(Date.parse(since))) q = q.gt('updated_at', since);
      const r = await q;
      if (r.error) throw r.error;
      const rows = r.data ?? [];
      if (rows.length === 0) return reply.status(204).send();
      const last = rows.map((x) => x.updated_at as string).sort().at(-1)!;
      return { serialNumbers: rows.map((x) => x.serial as string), lastUpdated: last };
    },
  );

  /** La carte à jour (Wallet la redemande après une notification). */
  app.get(`${base}/passes/:passTypeId/:serial`, { schema: { params: z.object({ passTypeId: z.string().max(128), serial: z.string().max(32) }) } }, async (req, reply) => {
    const pass = await authorized(req.params.passTypeId, req.params.serial, req.headers.authorization);
    if (!pass) return reply.status(401).send();
    const since = req.headers['if-modified-since'];
    if (since && !Number.isNaN(Date.parse(since)) && Math.floor(Date.parse(pass.updated_at) / 1000) <= Math.floor(Date.parse(since) / 1000)) {
      return reply.status(304).send();
    }
    return sendPkpass(reply, pass);
  });

  app.post(`${base}/log`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const logs = (req.body as { logs?: unknown })?.logs;
    if (Array.isArray(logs)) req.log.warn({ logs: logs.slice(0, 10).map((l) => String(l).slice(0, 300)) }, 'apple wallet log');
    return reply.status(200).send();
  });

  async function sendPkpass(reply: import('fastify').FastifyReply, pass: PassRow) {
    if (!appleWalletEnabled) throw conflict('WALLET_DISABLED', 'Apple Wallet n’est pas encore disponible.');
    const { file, content } = await applePkpass(pass);
    // L'empreinte de ce qui vient d'être servi : les changements suivants réveilleront l'appareil.
    const hash = contentHash(content);
    if (hash !== pass.content_hash) await db.from('wallet_passes').update({ content_hash: hash }).eq('id', pass.id);
    return reply
      .header('Content-Type', 'application/vnd.apple.pkpass')
      .header('Content-Disposition', `attachment; filename="salondz-${pass.serial}.pkpass"`)
      .header('Last-Modified', new Date(pass.updated_at).toUTCString())
      .header('Cache-Control', 'no-store')
      .send(file);
  }

  // ------------------------------------------------------------------------- téléchargement (lien)
  app.get(
    '/wallet/pass/:serial',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: { params: z.object({ serial: z.string().max(40) }), querystring: z.object({ t: z.string().max(64) }) } },
    async (req, reply) => {
      const serial = req.params.serial.replace(/\.pkpass$/, '');
      if (!SERIAL.test(serial)) throw notFound('Carte');
      const pass = await passBySerial(serial);
      if (!pass || !sameToken(req.query.t, pass.auth_token)) throw notFound('Carte');
      return sendPkpass(reply, pass);
    },
  );

  // ------------------------------------------------------------------------- cliente
  /** Ma carte chez un salon : liens d'ajout. Il faut un rendez-vous chez ce salon (n'importe lequel). */
  app.post(
    '/me/wallet/:salonId',
    { preHandler: [app.requireProfile, app.requireClientRole], config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { params: z.object({ salonId: uuid }) } },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const userId = req.user!.id;
      const b = await db.from('bookings').select('id').eq('salon_id', req.params.salonId).or(`client_id.eq.${userId},booked_by.eq.${userId}`).limit(1);
      if (b.error) throw b.error;
      if (!b.data?.length) throw notFound('Carte');
      const pass = await ensurePass(req.params.salonId, userId);
      const apple = appleWalletEnabled ? `${apiOrigin()}/v1/wallet/pass/${pass.serial}.pkpass?t=${encodeURIComponent(pass.auth_token)}` : null;
      const google = googleWalletEnabled ? googleSaveUrl(await passContent(pass), pass) : null;
      return { serial: pass.serial, apple, google };
    },
  );

  /** Ce que le site peut proposer (pour n'afficher que les boutons qui marchent). */
  app.get('/wallet/available', async (_req, reply) => {
    reply.header('Cache-Control', 'public, max-age=300');
    return { apple: appleWalletEnabled, google: googleWalletEnabled };
  });

  // ------------------------------------------------------------------------- pro
  app.get('/pro/wallet', { preHandler: app.requireSalon }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-cache');
    const [stats, message] = await Promise.all([salonPassStats(req.salon!.id), readSalonMessage(req.salon!.id)]);
    const nextAt = message ? new Date(Date.parse(message.at) + WALLET_MESSAGE_EVERY_DAYS * 86_400_000).toISOString() : null;
    return { ...stats, message, nextMessageAt: nextAt && Date.parse(nextAt) > Date.now() ? nextAt : null };
  });

  app.post(
    '/pro/wallet/message',
    { preHandler: app.requireSalon, config: { rateLimit: { max: 5, timeWindow: '10 minutes' } }, schema: { body: z.object({ text: z.string().trim().min(3, 'Message trop court.').max(120, 'Message trop long : 120 caractères au plus.') }) } },
    async (req) => {
      await requirePlan(req.salon!.id, 'pro', 'Le message aux cartes de fidélité');
      const last = await readSalonMessage(req.salon!.id);
      if (last && Date.now() - Date.parse(last.at) < WALLET_MESSAGE_EVERY_DAYS * 86_400_000) {
        throw conflict('WALLET_MESSAGE_TOO_SOON', `Un message par semaine : le prochain pourra partir le ${new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Africa/Algiers' }).format(new Date(Date.parse(last.at) + WALLET_MESSAGE_EVERY_DAYS * 86_400_000))}.`);
      }
      if (/https?:\/\//i.test(req.body.text)) throw badRequest('WALLET_MESSAGE_LINK', 'Pas de lien dans le message.');
      const r = await writeSalonMessage(req.log, req.salon!.id, req.body.text);
      return { ...r, ...(await salonPassStats(req.salon!.id)) };
    },
  );

  /**
   * PASSAGE AU COMPTOIR (12 déc. 2026, `lib/comptoir.ts`) — QR code d'une carte scanné par le pro : la
   * cliente, son programme chez CE salon, sa progression, son rendez-vous du jour. Une carte d'un autre
   * salon ne lui apprend rien (404). `clientKey` / `name` restent pour `/carte/<numéro>` (fiche client).
   */
  app.get('/pro/wallet/scan/:serial', { preHandler: app.requireSalon, schema: { params: z.object({ serial: z.string().max(40) }) } }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return lireComptoir(req.salon!.id, req.params.serial);
  });

  /** Valider le passage : rendez-vous du jour terminé, ou passage sur place compté (un par jour). */
  app.post(
    '/pro/wallet/checkin',
    {
      preHandler: app.requireSalon,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { body: z.object({ serial: z.string().max(40), amount: z.number().int().min(0).max(10_000_000).default(0), bookingId: uuid.nullish() }) },
    },
    async (req) => validerPassage(req.log, { id: req.salon!.id, name: req.salon!.name, slug: req.salon!.slug }, req.body, req.user!.id),
  );

  /** Programme « code promo » : code utilisé sur place par cette cliente. */
  app.post(
    '/pro/wallet/promo',
    { preHandler: app.requireSalon, schema: { body: z.object({ serial: z.string().max(40), amount: z.number().int().min(0).max(10_000_000).default(0) }) } },
    async (req) => appliquerCode(req.salon!.id, req.body.serial, req.body.amount),
  );

  /** Erreur de comptoir : annuler le passage (15 minutes). */
  app.delete('/pro/wallet/checkin/:id', { preHandler: app.requireSalon, schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    await annulerPassage(req.log, req.salon!.id, req.params.id);
    return reply.status(204).send();
  });};

export default walletRoutes;
