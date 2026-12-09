/**
 * MESURE D'AUDIENCE (8 déc. 2026, demande du propriétaire) — migration 0072.
 *
 * Le site et les applications envoient par lots des événements ANONYMES (`POST /v1/t`) : page vue,
 * page quittée (temps passé), étape franchie (réservation, inscription…). Aucun compte, aucune
 * adresse IP stockée, chemins normalisés côté navigateur (`lib/audience.ts` du web).
 *
 * L'administration lit `GET /v1/admin/audience?days=` : le calcul brut vient de la fonction SQL
 * `site_stats`, puis on en tire ici ce qui AIDE À DÉCIDER : les pages où l'on part, la plus grosse
 * perte du parcours de réservation, et les segments (provenance, appareil, langue, page d'entrée)
 * qui font mieux ou moins bien que la moyenne.
 */
import { z } from 'zod';
import { db } from './supabase';

const PAGE = /^\/[\w\-/:.]*$/;

export const audienceBody = z.object({
  vid: z.string().min(8).max(40),
  sid: z.string().min(8).max(40),
  app: z.enum(['site', 'client', 'pro']),
  lang: z.enum(['fr', 'ar', 'en']),
  device: z.enum(['mobile', 'tablette', 'ordinateur']),
  src: z.string().max(20).regex(/^[a-z0-9_-]*$/),
  events: z
    .array(
      z.object({
        k: z.enum(['view', 'leave', 'step']),
        p: z.string().max(120).regex(PAGE),
        s: z.string().max(40).regex(/^[a-z0-9_]*$/).optional(),
        d: z.number().int().min(0).max(3_600_000).optional(),
        /** Il y a combien de millisecondes (lot envoyé en différé). */
        a: z.number().int().min(0).max(3_600_000).optional(),
      }),
    )
    .min(1)
    .max(50),
});
export type AudienceBody = z.infer<typeof audienceBody>;

/** Enregistre un lot. L'administration n'est jamais mesurée. Jamais bloquant pour l'appelant. */
export async function recordAudience(b: AudienceBody): Promise<void> {
  const now = Date.now();
  const rows = b.events
    .filter((e) => !e.p.startsWith('/admin'))
    .map((e) => ({
      at: new Date(now - (e.a ?? 0)).toISOString(),
      vid: b.vid,
      sid: b.sid,
      kind: e.k,
      page: e.p,
      step: e.k === 'step' ? (e.s ?? null) : null,
      dur_ms: e.k === 'leave' ? (e.d ?? null) : null,
      src: b.src || 'direct',
      device: b.device,
      app: b.app,
      lang: b.lang,
    }));
  if (!rows.length) return;
  const res = await db.from('site_events').insert(rows);
  if (res.error) throw res.error;
}

/** Purge à 180 jours (cron). */
export async function purgeAudience(): Promise<number> {
  const res = await db.from('site_events').delete({ count: 'exact' }).lt('at', new Date(Date.now() - 180 * 86_400_000).toISOString());
  if (res.error) throw res.error;
  return res.count ?? 0;
}

interface Segment {
  dim: string;
  val: string;
  sessions: number;
  reservations: number;
  rebonds: number;
}
interface PageStat {
  page: string;
  vues: number;
  sessions: number;
  dureeMoy: number;
  entrees: number;
  sorties: number;
}
/** Tunnel des professionnels, par VISITEUR (migration 0075) : de la page /app au salon en ligne. */
export type TunnelPro = Record<'site' | 'acces' | 'creer' | 'inscrit' | 'salon', number> & {
  connexions?: number;
  landing?: number;
  cta?: number;
  store?: number;
  actif?: number;
  appli?: number;
};

interface Raw {
  total: { sessions: number; visiteurs: number; vues: number; rebonds: number; reservations: number; duree_moy: number };
  jours: { jour: string; sessions: number; visiteurs: number; reservations: number }[];
  segments: Segment[];
  pages: PageStat[];
  tunnelClient: Record<'visite' | 'salon' | 'prestation' | 'quand' | 'confirmer' | 'reserve', number>;
  tunnelPro: TunnelPro;
  /** Le même tunnel par source (migration 0075), absent avant elle. */
  tunnelProSrc?: (TunnelPro & { src: string })[];
}

const taux = (a: number, b: number) => (b > 0 ? a / b : 0);

/** Un constat lisible : ce qui favorise (`plus`) ou freine (`moins`), et pourquoi. */
export interface Constat {
  sens: 'plus' | 'moins';
  dim: string;
  val: string;
  sessions: number;
  mesure: 'reservation' | 'rebond' | 'sortie';
  valeur: number;
  moyenne: number;
}

export async function audienceStats(days: number) {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const res = await db.rpc('site_stats', { p_from: from.toISOString(), p_to: to.toISOString() });
  if (res.error) throw res.error;
  const raw = res.data as Raw;
  const t = raw.total;
  const convMoy = taux(t.reservations, t.sessions);
  const rebondMoy = taux(t.rebonds, t.sessions);

  // Un segment ne parle que s'il pèse : au moins 15 sessions et 5 % du trafic.
  const seuil = Math.max(15, Math.round(t.sessions * 0.05));
  const constats: Constat[] = [];
  for (const s of raw.segments) {
    if (s.sessions < seuil || (s.dim === 'app' && raw.segments.filter((x) => x.dim === 'app').length < 2)) continue;
    const conv = taux(s.reservations, s.sessions);
    const reb = taux(s.rebonds, s.sessions);
    if (t.reservations >= 3) {
      if (conv >= convMoy * 1.3 && s.reservations >= 2) constats.push({ sens: 'plus', dim: s.dim, val: s.val, sessions: s.sessions, mesure: 'reservation', valeur: conv, moyenne: convMoy });
      else if (conv <= convMoy * 0.6) constats.push({ sens: 'moins', dim: s.dim, val: s.val, sessions: s.sessions, mesure: 'reservation', valeur: conv, moyenne: convMoy });
    }
    if (reb >= rebondMoy * 1.3 && reb >= 0.4) constats.push({ sens: 'moins', dim: s.dim, val: s.val, sessions: s.sessions, mesure: 'rebond', valeur: reb, moyenne: rebondMoy });
    else if (reb <= rebondMoy * 0.7) constats.push({ sens: 'plus', dim: s.dim, val: s.val, sessions: s.sessions, mesure: 'rebond', valeur: reb, moyenne: rebondMoy });
  }

  // Pages où l'on PART : part des sessions passées par la page qui s'y arrêtent.
  const sortieMoy = taux(
    raw.pages.reduce((n, p) => n + p.sorties, 0),
    raw.pages.reduce((n, p) => n + p.sessions, 0),
  );
  const pages = raw.pages.map((p) => ({ ...p, tauxSortie: taux(p.sorties, p.sessions) }));
  for (const p of pages) {
    if (p.sessions >= seuil && p.tauxSortie >= Math.max(0.5, sortieMoy * 1.3) && p.page !== '/s/:slug/reserver/recap') {
      constats.push({ sens: 'moins', dim: 'page', val: p.page, sessions: p.sessions, mesure: 'sortie', valeur: p.tauxSortie, moyenne: sortieMoy });
    }
  }
  constats.sort((a, b) => b.sessions - a.sessions);

  return {
    days,
    total: {
      sessions: t.sessions,
      visiteurs: t.visiteurs,
      vues: t.vues,
      pagesParSession: taux(t.vues, t.sessions),
      tauxRebond: rebondMoy,
      reservations: t.reservations,
      tauxReservation: convMoy,
      dureeMoyMs: Math.round(t.duree_moy),
    },
    jours: raw.jours,
    segments: raw.segments,
    pages,
    tunnelClient: raw.tunnelClient,
    tunnelPro: raw.tunnelPro,
    tunnelProSrc: raw.tunnelProSrc ?? [],
    constats,
  };
}
export type AudienceStats = Awaited<ReturnType<typeof audienceStats>>;
