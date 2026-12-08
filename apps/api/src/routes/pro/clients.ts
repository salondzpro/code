/** Espace pro — Clients : fiche agrégée (SQL) et blocage/déblocage propre au salon. */
import { requirePlan } from '../../lib/plans';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { blockClientSchema, clientHistoryQuerySchema, clientNotesSchema, matchContactSchema, proClientsQuerySchema } from '@salondz/validation';
import { callingCodeOf, phoneKey } from '@salondz/constants';
import type { ProClient, ProClientHistoryItem } from '@salondz/types';
import { db } from '../../lib/supabase';
import { badRequest, unwrap, notFound } from '../../lib/errors';
import { camelize } from '../../lib/mappers';
import { addCredit, readCredit, removeCreditEntry, salonCredits } from '../../lib/promos';

function mapProClient(r: Record<string, unknown>): ProClient {
  const { total_count: _t, blocked_count: _b, ...row } = r;
  const c = camelize<ProClient>(row);
  return { ...c, bookingsCount: Number(c.bookingsCount), completedCount: Number(c.completedCount), cancelledCount: Number(c.cancelledCount), noShowCount: Number(c.noShowCount), spentDa: Number(c.spentDa) };
}

/** La fiche telle que la voit le professionnel : elle fait foi pour le compte et le numéro. */
async function loadClient(salonId: string, key: string): Promise<ProClient> {
  const res = await db.rpc('salon_clients_page', { p_salon_id: salonId, p_q: null, p_key: key, p_limit: 1, p_offset: 0 });
  const rows = unwrap(res) as Record<string, unknown>[];
  if (!rows[0]) throw notFound('Client');
  return mapProClient(rows[0]);
}

/**
 * Retire tout blocage de cette personne : par identité, par compte et par numéro (un blocage posé
 * avant la fusion des fiches doit partir aussi). Trois filtres `.eq` plutôt qu'un `.or` : une
 * identité peut être un nom, avec virgules et parenthèses, que PostgREST découperait.
 */
async function clearBlocks(salonId: string, key: string, c: ProClient): Promise<void> {
  const targets: [string, string][] = [['client_key', key]];
  if (c.clientId) targets.push(['client_id', c.clientId]);
  if (c.phone) targets.push(['phone', c.phone]);
  for (const [col, value] of targets) {
    const del = await db.from('blocked_clients').delete().eq('salon_id', salonId).eq(col, value);
    if (del.error) throw del.error;
  }
}

const proClientRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', app.requireSalon);

  /** Liste paginée et filtrée côté serveur (30 par page, recherche nom / téléphone). */
  app.get('/clients', { schema: { querystring: proClientsQuerySchema } }, async (req, reply) => {
    const { q, cursor, limit } = req.query;
    const offset = Number(cursor ?? 0) || 0;
    const res = await db.rpc('salon_clients_page', { p_salon_id: req.salon!.id, p_q: q ?? null, p_key: null, p_limit: limit, p_offset: offset });
    const rows = unwrap(res) as Record<string, unknown>[];
    reply.header('Cache-Control', 'private, no-store');
    const items = rows.map(mapProClient);
    const total = rows.length ? Number(rows[0]!.total_count) : 0;
    const blockedCount = rows.length ? Number(rows[0]!.blocked_count) : 0;
    return { items, total, blockedCount, nextCursor: items.length === limit ? String(offset + limit) : null };
  });

  const keyParam = z.object({ key: z.string().min(1).max(200) });

  /** CRÉDIT CLIENT (18 nov. 2026) : dossier d'un client, ajout d'une somme due ou d'un encaissement. */
  app.get('/credits', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    return salonCredits(req.salon!.id);
  });
  app.get('/clients/:key/credit', { schema: { params: keyParam } }, async (req, reply) => {
    const c = await loadClient(req.salon!.id, req.params.key);
    reply.header('Cache-Control', 'private, no-store');
    return readCredit(req.salon!.id, { clientKey: req.params.key, clientId: c.clientId, name: c.name, phone: c.phone });
  });
  app.post(
    '/clients/:key/credit',
    { schema: { params: keyParam, body: z.object({ kind: z.enum(['debt', 'payment']), amount: z.number().int().min(1).max(10_000_000), note: z.string().trim().max(120).optional() }) } },
    async (req) => {
      await requirePlan(req.salon!.id, 'pro', 'Le crédit client');
      const c = await loadClient(req.salon!.id, req.params.key);
      return addCredit(req.log, { id: req.salon!.id, name: req.salon!.name }, { clientKey: req.params.key, clientId: c.clientId, name: c.name, phone: c.phone }, req.body);
    },
  );
  app.delete('/clients/:key/credit/:entryId', { schema: { params: keyParam.extend({ entryId: z.string().min(1).max(60) }) } }, async (req) => {
    const c = await loadClient(req.salon!.id, req.params.key);
    return removeCreditEntry(req.salon!.id, { clientKey: req.params.key, clientId: c.clientId, name: c.name, phone: c.phone }, req.params.entryId);
  });

  /**
   * RAPPROCHE un contact du carnet d'un client du salon (toucher un contact dans « Mes contacts »).
   * La comparaison se fait sur la CLÉ internationale du numéro (`phoneKey` : +33, +213, +1… respectés,
   * jamais +213 imposé), pas sur le texte : « 0661 23 45 67 » et « +213 661 23 45 67 » sont la même
   * personne, « +33 6 61 23 45 67 » non. Rend la clé de sa fiche (`/pro/clients/:key`) ou null.
   */
  app.post('/contacts/match', { schema: { body: matchContactSchema } }, async (req, reply) => {
    const prof = await db.from('profiles').select('phone').eq('id', req.user!.id).maybeSingle();
    const cc = callingCodeOf(prof.data?.phone as string | null | undefined) ?? '213';
    const wanted = new Set(req.body.phones.map((p) => phoneKey(p, cc)).filter((k): k is string => k !== null));
    reply.header('Cache-Control', 'private, no-store');
    for (const key of wanted) {
      // Pré-sélection par la fin du numéro (les 8 derniers chiffres), puis confirmation par la clé complète.
      const res = await db.rpc('salon_clients_page', { p_salon_id: req.salon!.id, p_q: key.slice(-8), p_key: null, p_limit: 20, p_offset: 0 });
      const hit = (unwrap(res) as Record<string, unknown>[]).map(mapProClient).find((c) => phoneKey(c.phone, cc) === key);
      if (hit) return { client: { clientKey: hit.clientKey, name: hit.name, phone: hit.phone } };
    }
    return { client: null };
  });

  /** Une seule fiche client (sans charger toute la liste). */
  app.get('/clients/:key', { schema: { params: keyParam } }, async (req, reply) => {
    const client = await loadClient(req.salon!.id, req.params.key);
    reply.header('Cache-Control', 'private, no-store');
    return client;
  });

  /** Historique du client chez ce salon (plus récent en premier), paginé par décalage, filtrable par statut. */
  app.get('/clients/:key/history', { schema: { params: keyParam, querystring: clientHistoryQuerySchema } }, async (req, reply) => {
    const { cursor, limit, status } = req.query;
    const offset = Number(cursor ?? 0) || 0;
    const res = await db.rpc('salon_client_history', { p_salon_id: req.salon!.id, p_client_key: req.params.key, p_limit: limit, p_offset: offset, p_status: status ?? null });
    const rows = unwrap(res) as (Record<string, unknown> & { total?: number | string })[];
    reply.header('Cache-Control', 'private, no-store');
    // `total` = nombre de lignes pour ce filtre (fenêtre SQL), porté par chaque ligne : on le
    // sort des items. Page vide (décalage au-delà) → 0, la fiche retombe sur la première page.
    const total = Number(rows[0]?.total ?? 0);
    const items = rows.map(({ total: _t, ...r }) => camelize<ProClientHistoryItem>(r));
    return { items, total, nextCursor: offset + items.length < total ? String(offset + limit) : null };
  });

  /** Notes privées du salon sur ce client. */
  app.put('/clients/:key/notes', { schema: { params: keyParam, body: clientNotesSchema } }, async (req, reply) => {
    const res = await db.from('client_notes').upsert({ salon_id: req.salon!.id, client_key: req.params.key, notes: req.body.notes, updated_at: new Date().toISOString() }, { onConflict: 'salon_id,client_key' });
    if (res.error) throw res.error;
    reply.status(204);
    return null;
  });

  /**
   * Bloque un client. L'identité bloquée est celle de la fiche ; le compte et le numéro connus sont
   * enregistrés avec elle, car c'est sur eux que `create_booking_multi` refuse la réservation en
   * ligne. Un client de passage sans compte ni numéro peut être bloqué : rien à empêcher en ligne
   * (il ne peut pas réserver), mais la clientèle du salon le signale.
   */
  app.post('/clients/block', { schema: { body: blockClientSchema } }, async (req, reply) => {
    const salonId = req.salon!.id;
    const { clientKey, reason } = req.body;
    const client = await loadClient(salonId, clientKey);
    if (client.clientId && client.clientId === req.user!.id) throw badRequest('SELF_BLOCK', 'Vous ne pouvez pas vous bloquer vous-même.');
    await clearBlocks(salonId, clientKey, client);
    const ins = await db.from('blocked_clients').insert({ salon_id: salonId, client_key: clientKey, client_id: client.clientId, phone: client.phone, reason: reason ?? null });
    if (ins.error) throw ins.error;
    reply.status(204);
    return null;
  });

  app.post('/clients/unblock', { schema: { body: blockClientSchema } }, async (req, reply) => {
    const salonId = req.salon!.id;
    const { clientKey } = req.body;
    await clearBlocks(salonId, clientKey, await loadClient(salonId, clientKey));
    reply.status(204);
    return null;
  });
};

export default proClientRoutes;
