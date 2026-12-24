/**
 * MARKETING CIBLÉ DES SALONS (11 déc. 2026, demande du propriétaire). Voir `MARKETING_*` dans
 * `packages/constants/src/moteur.ts` et la migration 0080.
 *
 *  - Réglage par salon (`app_settings` `marketing:<salon>`) : relances Salon DZ (oui par défaut), offres
 *    ciblées avec réduction (NON par défaut : il faut l'accord du pro), réduction maximale (20 % par défaut,
 *    10 % au moins, 50 % au plus).
 *  - Une offre envoyée par le moteur (`growth_offers`) se RATTACHE au premier rendez-vous en ligne pris chez
 *    ce salon avant sa date limite ; le pro la voit sur le rendez-vous (« Offre Salon DZ −15 % ») et la
 *    déduit à l'encaissement. Le prix enregistré ne change jamais.
 *  - Bilan du dimanche au pro : ce que les relances lui ont ramené, ou l'invitation à autoriser des offres
 *    quand son agenda reste vide.
 */
import type { FastifyBaseLogger } from 'fastify';
import { MARKETING_DEFAUT, MARKETING_REMISE_MIN, MARKETING_REMISE_PLAFOND, type MarketingSalon } from '@salondz/constants';
import { db } from '../supabase';
import { parLots } from '../parLots';
import { dispatchPendingPush } from '../push';
import { langueDe, type Langue } from '../notifI18n';
import { salonsMax } from '../plans';

const cle = (salonId: string) => `marketing:${salonId}`;

export function normaliserMarketing(brut: Partial<MarketingSalon> | null | undefined): MarketingSalon {
  const max = typeof brut?.remiseMax === 'number' && Number.isFinite(brut.remiseMax) ? Math.round(brut.remiseMax) : MARKETING_DEFAUT.remiseMax;
  return {
    programme: typeof brut?.programme === 'boolean' ? brut.programme : MARKETING_DEFAUT.programme,
    remises: typeof brut?.remises === 'boolean' ? brut.remises : MARKETING_DEFAUT.remises,
    remiseMax: Math.min(MARKETING_REMISE_PLAFOND, Math.max(MARKETING_REMISE_MIN, max)),
  };
}

const lire = (v: unknown) => {
  try {
    return JSON.parse(String(v)) as Partial<MarketingSalon>;
  } catch {
    return null;
  }
};

/** Réglage ENREGISTRÉ du salon (ce que l'écran montre), sans tenir compte de l'offre. */
export async function lireMarketingSalon(salonId: string): Promise<MarketingSalon> {
  const r = await db.from('app_settings').select('value').eq('key', cle(salonId)).maybeSingle();
  if (r.error) throw r.error;
  return normaliserMarketing(r.data ? lire(r.data.value) : null);
}

/** Hors offre Max, le moteur ne fait rien au nom du salon (le réglage reste gardé pour un retour à Max). */
const COUPE: MarketingSalon = { ...MARKETING_DEFAUT, programme: false, remises: false };

/** Réglages EFFECTIFS des salons demandés, pour le moteur : un salon Max sans réglage = valeurs par défaut
 *  (inscrit, sans remise) ; un salon hors Max = coupé (MARKETING CIBLÉ IA = offre Max, 11 déc. 2026). */
export async function lireMarketing(salonIds: string[]): Promise<Map<string, MarketingSalon>> {
  const out = new Map<string, MarketingSalon>(salonIds.map((id) => [id, normaliserMarketing(null)]));
  if (!salonIds.length) return out;
  const r = await parLots(salonIds, (lot) => db.from('app_settings').select('key, value').in('key', lot.map(cle)));
  if (r.error) throw r.error;
  for (const row of r.data ?? []) out.set(String(row.key).slice('marketing:'.length), normaliserMarketing(lire(row.value)));
  const max = await salonsMax(salonIds);
  for (const id of salonIds) if (!max.has(id)) out.set(id, { ...COUPE, remiseMax: out.get(id)!.remiseMax });
  return out;
}

export async function ecrireMarketingSalon(salonId: string, m: Partial<MarketingSalon>): Promise<MarketingSalon> {
  const propre = normaliserMarketing(m);
  const r = await db.from('app_settings').upsert({ key: cle(salonId), value: JSON.stringify(propre), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) throw r.error;
  return propre;
}

/** Ce que les relances ont apporté au salon sur N jours (envois réels seulement). */
export async function statsMarketing(salonId: string, days = 30) {
  const depuis = new Date(Date.now() - days * 86_400_000).toISOString();
  const [dec, off] = await Promise.all([
    db.from('growth_decisions').select('booked_at, outcome, revenue_da').eq('salon_id', salonId).eq('mode', 'live').gte('created_at', depuis).limit(5000),
    db.from('growth_offers').select('pct, used_booking_id').eq('salon_id', salonId).gte('created_at', depuis).limit(5000),
  ]);
  if (dec.error) throw dec.error;
  if (off.error) throw off.error;
  const d = (dec.data ?? []) as { booked_at: string | null; outcome: string | null; revenue_da: number | null }[];
  const o = (off.data ?? []) as { pct: number; used_booking_id: string | null }[];
  return {
    jours: days,
    relancees: d.length,
    rendezVous: d.filter((x) => x.booked_at).length,
    realises: d.filter((x) => x.outcome === 'completed').length,
    chiffre: d.reduce((s, x) => s + (x.revenue_da ?? 0), 0),
    offresEnvoyees: o.length,
    offresUtilisees: o.filter((x) => x.used_booking_id).length,
  };
}

/* ------------------------------------------------------------------------------- offres */

/**
 * Rattache l'offre de la cliente à son rendez-vous (appelé après chaque réservation en ligne, jamais
 * bloquant) : offre non utilisée, chez CE salon, encore valable, rendez-vous avant sa date limite ; la plus
 * forte si plusieurs. Rattachement conditionnel (`used_booking_id is null`) : deux réservations simultanées
 * n'utilisent pas la même offre.
 */
export async function attacherOffre(b: { id: string; salonId: string; userId: string; startsAt: string }): Promise<number | null> {
  const r = await db
    .from('growth_offers')
    .select('id, pct')
    .eq('user_id', b.userId)
    .eq('salon_id', b.salonId)
    .is('used_booking_id', null)
    .gt('valid_until', new Date().toISOString())
    .gte('valid_until', b.startsAt)
    .order('pct', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (r.error) throw r.error;
  if (!r.data) return null;
  const u = await db
    .from('growth_offers')
    .update({ used_booking_id: b.id, used_at: new Date().toISOString() })
    .eq('id', r.data.id)
    .is('used_booking_id', null)
    .select('pct')
    .maybeSingle();
  if (u.error) throw u.error;
  return u.data ? Number(u.data.pct) : null;
}

/** L'offre rattachée à un rendez-vous (vue du pro : « à déduire »). */
export async function offreDuRendezVous(bookingId: string, priceDa: number): Promise<{ pct: number; discount: number } | null> {
  const r = await db.from('growth_offers').select('pct').eq('used_booking_id', bookingId).maybeSingle();
  if (r.error) throw r.error;
  if (!r.data) return null;
  const pct = Number(r.data.pct);
  return { pct, discount: Math.round((priceDa * pct) / 100 / 10) * 10 };
}

/** Offres encore valables d'une cliente (écran « Confirmer »). */
export async function offresActives(userId: string) {
  const r = await db
    .from('growth_offers')
    .select('salon_id, pct, valid_until')
    .eq('user_id', userId)
    .is('used_booking_id', null)
    .gt('valid_until', new Date().toISOString())
    .order('pct', { ascending: false })
    .limit(20);
  if (r.error) throw r.error;
  return (r.data ?? []).map((x) => ({ salonId: x.salon_id as string, pct: Number(x.pct), validUntil: x.valid_until as string }));
}

/* ------------------------------------------------------------------------------- bilan du dimanche */

function texteBilan(l: Langue, n: number, ca: number): { title: string; body: string } {
  const montant = `${ca.toLocaleString('fr-FR')} DA`;
  return {
    title: {
      fr: n > 1 ? `Salon DZ vous a ramené ${n} clientes cette semaine` : 'Salon DZ vous a ramené une cliente cette semaine',
      ar: n > 1 ? `أعاد لك Salon DZ ${n} زبونات هذا الأسبوع` : 'أعاد لك Salon DZ زبونة هذا الأسبوع',
      en: n > 1 ? `Salon DZ brought back ${n} clients this week` : 'Salon DZ brought back a client this week',
    }[l],
    body: {
      fr: ca > 0 ? `${montant} de rendez-vous. Vos relances continuent automatiquement.` : 'Vos relances continuent automatiquement.',
      ar: ca > 0 ? `${montant} من المواعيد. تستمر التذكيرات تلقائيًا.` : 'تستمر التذكيرات تلقائيًا.',
      en: ca > 0 ? `${montant} in appointments. Your reminders keep running automatically.` : 'Your reminders keep running automatically.',
    }[l],
  };
}

function texteInvitation(l: Langue): { title: string; body: string } {
  return {
    title: { fr: 'Remplissez vos créneaux libres', ar: 'املأ مواعيدك الفارغة', en: 'Fill your free slots' }[l],
    body: {
      fr: 'Autorisez des offres ciblées : Salon DZ les propose seulement aux clientes hésitantes, sur vos créneaux libres.',
      ar: 'فعّل العروض المستهدفة: يقترحها Salon DZ فقط على الزبونات المترددات وفي مواعيدك الفارغة.',
      en: 'Allow targeted offers: Salon DZ only offers them to hesitant clients, on your free slots.',
    }[l],
  };
}

/**
 * Le DIMANCHE (début de semaine en Algérie), à partir de 10 h : à chaque salon visible, ce que les
 * relances lui ont ramené sur 7 jours ; sinon, si son agenda des 7 prochains jours est rempli à moins de
 * 30 % et qu'il n'a pas autorisé d'offres, l'invitation à le faire. Une fois par salon et par semaine
 * (`marketing_bilan:<salon>:<jour>`).
 */
export async function bilanHebdoPros(log: FastifyBaseLogger): Promise<number> {
  const alger = new Date(Date.now() + 3_600_000);
  if (alger.getUTCDay() !== 0 || alger.getUTCHours() < 10 || alger.getUTCHours() >= 20) return 0;
  const jour = alger.toISOString().slice(0, 10);
  const salons = await db.from('salons').select('id, owner_id').eq('is_visible', true);
  if (salons.error) throw salons.error;
  const liste = (salons.data ?? []) as { id: string; owner_id: string | null }[];
  if (!liste.length) return 0;
  const ids = liste.map((s) => s.id);
  const [faites, dec, sig, reglages] = await Promise.all([
    parLots(ids, (lot) => db.from('app_settings').select('key').in('key', lot.map((id) => `marketing_bilan:${id}:${jour}`))),
    parLots(ids, (lot) => db.from('growth_decisions').select('salon_id, booking_id, bookings(status, price_da)').eq('mode', 'live').not('booking_id', 'is', null).gte('booked_at', new Date(Date.now() - 7 * 86_400_000).toISOString()).in('salon_id', lot)),
    parLots(ids, (lot) => db.from('growth_salon_signals').select('salon_id, open_min_7d, booked_min_7d').in('salon_id', lot)),
    lireMarketing(ids),
  ]);
  if (faites.error) throw faites.error;
  if (dec.error) throw dec.error;
  if (sig.error) throw sig.error;
  const deja = new Set((faites.data ?? []).map((x) => String(x.key).split(':')[1]));
  const ramenes = new Map<string, { n: number; ca: number }>();
  for (const d of (dec.data ?? []) as unknown as { salon_id: string; bookings: { status: string; price_da: number } | null }[]) {
    if (!d.bookings || d.bookings.status === 'cancelled') continue;
    const x = ramenes.get(d.salon_id) ?? { n: 0, ca: 0 };
    x.n += 1;
    x.ca += d.bookings.price_da ?? 0;
    ramenes.set(d.salon_id, x);
  }
  const remplissage = new Map(((sig.data ?? []) as { salon_id: string; open_min_7d: number; booked_min_7d: number }[]).map((s) => [s.salon_id, s.open_min_7d ? s.booked_min_7d / s.open_min_7d : 0]));
  let n = 0;
  for (const s of liste) {
    if (!s.owner_id || deja.has(s.id)) continue;
    const m = reglages.get(s.id)!;
    if (!m.programme) continue;
    const r = ramenes.get(s.id);
    const inviter = !r && !m.remises && (remplissage.get(s.id) ?? 0) < 0.3;
    if (!r && !inviter) continue;
    const pose = await db.from('app_settings').insert({ key: `marketing_bilan:${s.id}:${jour}`, value: JSON.stringify(new Date().toISOString()) });
    if (pose.error) {
      if (pose.error.code === '23505') continue;
      throw pose.error;
    }
    const prof = await db.from('profiles').select('locale').eq('id', s.owner_id).maybeSingle();
    const l = langueDe(prof.data?.locale);
    const ins = await db.from('notifications').insert({
      user_id: s.owner_id,
      type: 'booking_completed',
      ...(r ? texteBilan(l, r.n, r.ca) : texteInvitation(l)),
      data: { kind: 'marketing_pro', audience: 'pro', url: '/pro/marketing', salonId: s.id },
      booking_id: null,
    });
    if (ins.error) throw ins.error;
    n += 1;
  }
  if (n) await dispatchPendingPush(log).catch((err) => log.error({ err }, 'bilan marketing : envoi poussé'));
  return n;
}
