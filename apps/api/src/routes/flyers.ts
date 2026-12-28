/**
 * FLYERS SUIVIS UN PAR UN (27 déc. 2026, migration 0093, `lib/flyers.ts`).
 *
 *   GET  /f/:code                         scan du QR imprimé (le site réécrit `salondz.com/f/*` ici) → store
 *   GET  /v1/terrain/:jeton               page du distributeur (sans compte, lien personnel du lot)
 *   GET  /v1/terrain/:jeton/flyer/:code   numéro d'un flyer scanné (premier ou dernier du paquet)
 *   POST /v1/terrain/:jeton/distribuer    « Donné » : premier flyer (code lu ou numéro tapé), nombre, boutique, position
 *   /v1/admin/flyers…                     tableau de bord, lots, flyers, fichier imprimeur, rattachement
 */
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { uuid } from '@salondz/validation';
import { config } from '../config';
import { AppError, badRequest } from '../lib/errors';

const introuvable = (msg: string) => new AppError(404, 'NOT_FOUND', msg);
import { trace } from '../lib/audit';
import {
  STORE_PRO,
  codeValide,
  codesPourImpression,
  creerLot,
  distribuer,
  codeTerrain,
  numeroDuCode,
  enregistrerScan,
  flyersDuLot,
  ipDe,
  lierFlyer,
  osDe,
  sansGooglePlay,
  tableauFlyers,
  terrain,
} from '../lib/flyers';

/** Le scan : une écriture, puis la redirection. Une panne de base ne bloque JAMAIS la personne qui scanne. */
export const flyerScanRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/f/:code', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } }, schema: { params: z.object({ code: z.string().max(20) }) } }, async (req, reply) => {
    const code = req.params.code.trim().toUpperCase();
    const ua = String(req.headers['user-agent'] ?? '').slice(0, 300);
    const os = osDe(ua);
    if (codeValide(code)) {
      try {
        await enregistrerScan(code, ua, ipDe(req.headers, req.ip));
      } catch (err) {
        req.log.warn({ err, code }, 'flyer : scan non enregistré');
      }
    }
    const c = encodeURIComponent(code);
    const cible =
      os === 'ios'
        ? STORE_PRO.ios
        : os === 'android'
          ? sansGooglePlay(ua)
            ? `${config.webUrl}/installer/?c=flyer-${c}`
            : STORE_PRO.android(code)
          : `${config.webUrl}/app?source=flyer&c=flyer-${c}`;
    reply.header('Cache-Control', 'no-store');
    reply.header('Referrer-Policy', 'no-referrer');
    return reply.redirect(cible, 302);
  });
};

/** Code du lien terrain : demandé une fois sur le téléphone du distributeur, puis retenu par l'appareil.
 *  Après 10 codes faux en 15 min, l'IP attend (un code à 4 chiffres ne doit pas se deviner en boucle). */
const ratesCode = new Map<string, { n: number; depuis: number }>();
async function verifierCode(pin: string | undefined, ip: string) {
  const r = ratesCode.get(ip);
  if (r && Date.now() - r.depuis > 15 * 60_000) ratesCode.delete(ip);
  if ((ratesCode.get(ip)?.n ?? 0) >= 10) throw new AppError(429, 'TERRAIN_CODE_BLOQUE', 'Trop d’essais. Réessayez dans 15 minutes.');
  if (pin && pin === (await codeTerrain())) return;
  if (pin) {
    const x = ratesCode.get(ip) ?? { n: 0, depuis: Date.now() };
    x.n++;
    ratesCode.set(ip, x);
  }
  throw new AppError(403, 'TERRAIN_CODE', pin ? 'Code incorrect.' : 'Code d’accès requis.');
}

export const terrainRoutes: FastifyPluginAsyncZod = async (app) => {
  const jeton = z.object({ jeton: z.string().min(20).max(40) });
  const pinQ = z.object({ pin: z.string().trim().max(12).optional() });
  app.get('/terrain/:jeton', { schema: { params: jeton, querystring: pinQ } }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    await verifierCode(req.query.pin, req.ip);
    const t = await terrain(req.params.jeton);
    if (!t) throw introuvable('Lien de distribution inconnu.');
    return t;
  });
  app.get(
    '/terrain/:jeton/flyer/:code',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: { params: z.object({ jeton: z.string().min(20).max(40), code: z.string().trim().toUpperCase().max(20) }), querystring: pinQ },
    },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      await verifierCode(req.query.pin, req.ip);
      if (!codeValide(req.params.code)) throw badRequest('FLYER', 'Ce QR n’est pas un flyer Salon DZ.');
      const r = await numeroDuCode(req.params.jeton, req.params.code);
      if (r === 'lot') throw introuvable('Lien de distribution inconnu.');
      if (r === 'flyer') throw introuvable('Ce flyer n’appartient pas à votre lot.');
      return r;
    },
  );
  app.post(
    '/terrain/:jeton/distribuer',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: {
        params: jeton,
        body: z.object({
          code: z.string().trim().toUpperCase().max(20).optional(),
          numero: z.number().int().min(1).max(20000).optional(),
          quantite: z.number().int().min(1).max(1000).optional(),
          jusqua: z.number().int().min(1).max(20000).optional(),
          pin: z.string().trim().max(12).optional(),
          salon: z.string().trim().max(80).optional().nullable(),
          lat: z.number().min(-90).max(90).optional().nullable(),
          lng: z.number().min(-180).max(180).optional().nullable(),
        }),
      },
    },
    async (req) => {
      const b = req.body;
      await verifierCode(b.pin, req.ip);
      if (!b.code && !b.numero) throw badRequest('FLYER', 'Scannez le flyer ou tapez son numéro.');
      if (b.code && !codeValide(b.code)) throw badRequest('FLYER', 'Ce QR n’est pas un flyer Salon DZ.');
      const r = await distribuer(req.params.jeton, b);
      if (r === 'lot') throw introuvable('Lien de distribution inconnu.');
      if (r === 'flyer') throw introuvable('Ce flyer n’appartient pas à votre lot.');
      return r;
    },
  );
};

/** Enregistré DANS `routes/admin.ts` : hérite de sa garde, de ses limites et de `no-store`. */
export const adminFlyerRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/flyers', async () => ({ ...(await tableauFlyers()), codeTerrain: await codeTerrain() }));
  app.post(
    '/flyers/lots',
    {
      preHandler: app.requireOwner,
      schema: {
        body: z.object({
          modele: z.enum(['hommes', 'femmes']),
          quantite: z.number().int().min(1).max(20000),
          wilayaCode: z.number().int().min(1).max(69).nullable().optional(),
          commune: z.string().trim().max(80).nullable().optional(),
          zone: z.string().trim().max(80).nullable().optional(),
          distributeurNom: z.string().trim().max(80).nullable().optional(),
          distributeurTel: z.string().trim().max(30).nullable().optional(),
          note: z.string().trim().max(200).nullable().optional(),
        }),
      },
    },
    async (req) => {
      const b = req.body;
      const lot = await creerLot(
        {
          modele: b.modele,
          quantite: b.quantite,
          wilayaCode: b.wilayaCode ?? null,
          commune: b.commune || null,
          zone: b.zone || null,
          distributeurNom: b.distributeurNom || null,
          distributeurTel: b.distributeurTel || null,
          note: b.note || null,
        },
        req.user!.id,
      );
      await trace(req, 'flyer_lot_create', 'platform', null, `Lot ${lot.numero} · ${b.quantite} flyers ${b.modele}`);
      return lot;
    },
  );
  app.get('/flyers/lots/:id', { schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const r = await flyersDuLot(req.params.id);
    if (!r) throw introuvable('Lot introuvable.');
    return r;
  });
  app.get('/flyers/lots/:id/impression', { preHandler: app.requireOwner, schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const r = await codesPourImpression(req.params.id);
    if (!r) throw introuvable('Lot introuvable.');
    await trace(req, 'flyer_lot_print', 'platform', null, `Lot ${r.numero}`);
    return r;
  });
  app.put(
    '/flyers/:code/pro',
    { preHandler: app.requireOwner, schema: { params: z.object({ code: z.string().max(20) }), body: z.object({ cible: z.string().trim().max(120).nullable() }) } },
    async (req) => {
      const code = req.params.code.toUpperCase();
      if (!codeValide(code)) throw badRequest('FLYER', 'Code de flyer invalide.');
      const r = await lierFlyer(code, req.body.cible || null);
      if (r === 'introuvable') throw introuvable('Aucun compte pro pour cette adresse ou ce nom de salon.');
      if (r === 'deja') throw badRequest('FLYER', 'Ce compte pro est déjà rattaché à un autre flyer.');
      await trace(req, 'flyer_link', 'platform', null, `${code} → ${req.body.cible ?? 'détaché'}`);
      return { ok: true };
    },
  );
};
