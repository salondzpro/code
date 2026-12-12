/**
 * PASSAGE AU COMPTOIR (12 déc. 2026, demande du propriétaire : « scanner la carte fidélité de la cliente,
 * lui incrémenter le passage ou la promotion, selon le programme et les conditions du pro ; confirmer le
 * passage sur place même sans rendez-vous pris sur l'application »).
 *
 * Le pro scanne la carte Wallet (QR `salondz.com/carte/<numéro>`) : la carte PROUVE la présence de la
 * cliente. Ce module dit ce qu'il y a à faire et le fait :
 *   - `lireComptoir`   : la cliente, son programme chez CE salon, sa progression, le cadeau à déduire,
 *                        son rendez-vous du jour, et si un passage est déjà compté aujourd'hui ;
 *   - `validerPassage` : rendez-vous du jour → « Terminé » (il compte s'il a été pris en ligne) ; sans
 *                        rendez-vous, ou rendez-vous saisi par le pro → PASSAGE (`loyalty_stamps`, 0083).
 *                        Un passage compté par jour et par cliente. Les règles du pro s'appliquent telles
 *                        quelles (`loyaltyState`) : points = montant encaissé, cadeau consommé par une visite
 *                        d'au moins l'achat minimum, validité, activation. Notification à la cliente et
 *                        carte Wallet mise à jour ;
 *   - `appliquerCode`  : programme « code promo » — le code est utilisé sur place (une fois par cliente) ;
 *   - `annulerPassage` : erreur de comptoir, 15 minutes pour revenir en arrière.
 */
import type { FastifyBaseLogger } from 'fastify';
import {
  addDaysToKey,
  localDateTimeToISO,
  loyaltyCondition,
  loyaltyDiscount,
  loyaltyReward,
  loyaltyState,
  normalizeCode,
  pointsFor,
  promoValid,
  toLocalDateKey,
  type LoyaltyMode,
  type LoyaltyRewardKind,
} from '@salondz/constants';
import { db } from './supabase';
import { conflict, notFound } from './errors';
import { notifyStamp, readLoyalty, visitsOf } from './loyalty';
import { pushAfterBooking } from './push';
import { passBySerial, refreshPass, type PassRow } from './wallet';

export const ANNULATION_MINUTES = 15;

export interface ComptoirRdv {
  id: string;
  startsAt: string;
  status: string;
  source: string;
  service: string;
  priceDa: number;
  priceFrom: boolean;
}

export interface Comptoir {
  serial: string;
  clientKey: string;
  name: string;
  phone: string | null;
  program: {
    mode: LoyaltyMode;
    threshold: number;
    rewardKind: LoyaltyRewardKind;
    rewardValue: number;
    minSpend: number;
    giftMonths: number;
    code: string | null;
  } | null;
  progress: number;
  threshold: number;
  giftAvailable: boolean;
  giftExpiresAt: string | null;
  /** Programme « code promo » : utilisable par cette cliente maintenant ? */
  promo: { code: string; used: boolean; valid: boolean } | null;
  /** Rendez-vous du jour chez ce salon (le plus proche), s'il y en a un. */
  today: ComptoirRdv | null;
  /** Un passage est déjà compté aujourd'hui (rendez-vous en ligne terminé ou passage au comptoir). */
  alreadyToday: boolean;
  visits: number;
}

const jour = () => toLocalDateKey(new Date());

async function carteDuSalon(salonId: string, serial: string): Promise<PassRow> {
  const s = serial.replace(/[\s-]/g, '').toUpperCase();
  const pass = /^[2-9A-HJ-NP-Z]{12}$/.test(s) ? await passBySerial(s) : null;
  if (!pass || pass.salon_id !== salonId) throw notFound('Carte');
  return pass;
}

export async function lireComptoir(salonId: string, serial: string): Promise<Comptoir> {
  const pass = await carteDuSalon(salonId, serial);
  const d = jour();
  const [prof, program, visits, rdv, stamp] = await Promise.all([
    db.from('profiles').select('full_name, phone').eq('id', pass.user_id).maybeSingle(),
    readLoyalty(salonId),
    visitsOf(salonId, pass.user_id),
    db
      .from('bookings')
      .select('id, starts_at, status, source, service_name, price_da, price_from')
      .eq('salon_id', salonId)
      .eq('client_id', pass.user_id)
      .in('status', ['pending', 'confirmed', 'completed'])
      .gte('starts_at', localDateTimeToISO(d, '00:00'))
      .lt('starts_at', localDateTimeToISO(addDaysToKey(d, 1), '00:00'))
      .order('starts_at', { ascending: true })
      .limit(5),
    db.from('loyalty_stamps').select('id').eq('salon_id', salonId).eq('user_id', pass.user_id).eq('day', d).maybeSingle(),
  ]);
  const p = program.enabled ? program : null;
  const st = p && p.mode !== 'promo' ? loyaltyState(p, visits) : null;
  const rows = rdv.data ?? [];
  // Le rendez-vous à valider : le premier pas encore terminé, sinon le dernier terminé.
  const r = rows.find((x) => x.status !== 'completed') ?? rows[rows.length - 1] ?? null;
  const enLigneTermine = rows.some((x) => x.status === 'completed' && x.source === 'online');
  let promo: Comptoir['promo'] = null;
  if (p?.mode === 'promo' && p.code) {
    const used = await db.from('app_settings').select('key').eq('key', `promo_use:${salonId}:${p.code}:${pass.user_id}`).maybeSingle();
    promo = { code: p.code, used: !!used.data, valid: promoValid(p) };
  }
  const phone = ((prof.data?.phone as string) ?? '').trim() || null;
  return {
    serial: pass.serial,
    clientKey: phone ?? pass.user_id,
    name: ((prof.data?.full_name as string) ?? '').trim(),
    phone,
    program: p
      ? { mode: p.mode, threshold: p.threshold, rewardKind: p.rewardKind, rewardValue: p.rewardValue, minSpend: p.minSpend, giftMonths: p.giftMonths, code: p.mode === 'promo' ? p.code : null }
      : null,
    progress: st?.progress ?? 0,
    threshold: st?.threshold ?? p?.threshold ?? 0,
    giftAvailable: !!st?.giftAvailable,
    giftExpiresAt: st?.giftExpiresAt ?? null,
    promo,
    today: r
      ? {
          id: r.id as string,
          startsAt: r.starts_at as string,
          status: r.status as string,
          source: r.source as string,
          service: (r.service_name as string) ?? '',
          priceDa: Number(r.price_da) || 0,
          priceFrom: !!r.price_from,
        }
      : null,
    alreadyToday: !!stamp.data || enLigneTermine,
    visits: visits.length,
  };
}

export interface PassageResultat {
  carte: Comptoir;
  /** Cadeau utilisé sur ce passage (à déduire de l'encaissement). */
  giftUsed: { reward: string; discount: number } | null;
  /** Cadeau qui vient d'être gagné. */
  unlocked: boolean;
  /** Ce que la visite a rapporté : « +1 visite », « +12 points ». */
  gain: string | null;
  /** Passage annulable (id) pendant `ANNULATION_MINUTES`. */
  stampId: string | null;
}

/** Valide le passage d'une cliente dont la carte vient d'être scannée. */
export async function validerPassage(
  log: FastifyBaseLogger,
  salon: { id: string; name: string; slug: string },
  input: { serial: string; amount: number; bookingId?: string | null },
  by: string,
): Promise<PassageResultat> {
  const avant = await lireComptoir(salon.id, input.serial);
  if (avant.alreadyToday) throw conflict('ALREADY_STAMPED_TODAY', 'Passage déjà enregistré aujourd’hui pour cette cliente.');
  const pass = await carteDuSalon(salon.id, input.serial);
  const amount = Math.max(0, Math.round(input.amount || 0));
  const p = avant.program;
  if (p && p.mode === 'points' && amount <= 0) throw conflict('AMOUNT_REQUIRED', 'Indiquez le montant encaissé : il donne les points.');

  // 1) Le rendez-vous du jour, s'il est désigné : « Terminé » (comme depuis l'agenda).
  let bookingCompte = false;
  let bookingId: string | null = null;
  if (input.bookingId) {
    const r = avant.today;
    if (!r || r.id !== input.bookingId || r.status === 'completed') throw conflict('INVALID_TRANSITION', 'Ce rendez-vous ne peut plus être validé.');
    const patch: Record<string, unknown> = { status: 'completed' };
    if (r.priceFrom && amount > 0) Object.assign(patch, { price_da: amount, price_from: false });
    const up = await db.from('bookings').update(patch).eq('id', r.id).in('status', ['pending', 'confirmed']).select('id').maybeSingle();
    if (up.error) throw up.error;
    if (!up.data) throw conflict('INVALID_TRANSITION', 'La réservation a changé entre-temps.');
    pushAfterBooking(log, r.id);
    bookingId = r.id;
    // Un rendez-vous pris EN LIGNE compte déjà comme visite une fois terminé : pas de passage en plus.
    bookingCompte = r.source === 'online';
  }

  // 2) Le passage au comptoir (sans rendez-vous, ou rendez-vous saisi par le pro).
  let stampId: string | null = null;
  if (!bookingCompte) {
    const ins = await db
      .from('loyalty_stamps')
      .insert({ salon_id: salon.id, user_id: pass.user_id, amount, booking_id: bookingId, created_by: by, day: jour() })
      .select('id')
      .single();
    if (ins.error) {
      if (ins.error.code === '23505') throw conflict('ALREADY_STAMPED_TODAY', 'Passage déjà enregistré aujourd’hui pour cette cliente.');
      throw ins.error;
    }
    stampId = ins.data.id as string;
  }

  // 3) Ce que cela change pour la cliente — calculé par les mêmes règles que partout ailleurs.
  const apres = await lireComptoir(salon.id, input.serial);
  let giftUsed: PassageResultat['giftUsed'] = null;
  let gain: string | null = null;
  if (p && p.mode !== 'promo') {
    if (avant.giftAvailable && !apres.giftAvailable && amount >= p.minSpend) giftUsed = { reward: loyaltyReward(p), discount: loyaltyDiscount(p, amount) };
    gain = p.mode === 'points' ? `+${pointsFor(amount)} points` : '+1 visite';
    // Notification à la cliente (« +1 visite », « Cadeau débloqué ») — mêmes textes que l'agenda.
    await notifyStamp(log, { salonId: salon.id, clientId: pass.user_id, source: 'online', priceDa: amount }, salon);
  }
  const unlocked = !!p && p.mode !== 'promo' && apres.giftAvailable && !avant.giftAvailable;
  // Carte Wallet : tampons et prochain rendez-vous à jour sur le téléphone de la cliente.
  await refreshPass(log, pass).catch((err) => log.warn({ err }, 'wallet passage'));
  return { carte: { ...apres, alreadyToday: true }, giftUsed, unlocked, gain, stampId };
}

/** Programme « code promo » : le code est utilisé sur place par cette cliente (une seule fois). */
export async function appliquerCode(salonId: string, serial: string, amount: number) {
  const c = await lireComptoir(salonId, serial);
  const p = c.program;
  if (!p || p.mode !== 'promo' || !c.promo?.code) throw conflict('NO_PROMO', 'Pas de code promo en cours dans votre salon.');
  if (!c.promo.valid) throw conflict('PROMO_EXPIRED', 'Le code promo n’est plus valable.');
  if (c.promo.used) throw conflict('PROMO_USED', 'Cette cliente a déjà utilisé le code.');
  if (amount < p.minSpend) throw conflict('PROMO_MIN_SPEND', `Le code vaut ${loyaltyCondition(p) ?? ''}.`.replace(' .', '.'));
  const pass = await carteDuSalon(salonId, serial);
  const k = `promo_use:${salonId}:${normalizeCode(p.code)}:${pass.user_id}`;
  const ins = await db.from('app_settings').insert({ key: k, value: JSON.stringify({ at: new Date().toISOString(), comptoir: true, amount }), updated_at: new Date().toISOString() });
  if (ins.error) {
    if (ins.error.code === '23505') throw conflict('PROMO_USED', 'Cette cliente a déjà utilisé le code.');
    throw ins.error;
  }
  return { reward: loyaltyReward(p), discount: loyaltyDiscount(p, amount), carte: await lireComptoir(salonId, serial) };
}

/** Erreur de comptoir : le passage disparaît (15 minutes au plus, salon qui l'a fait). */
export async function annulerPassage(log: FastifyBaseLogger, salonId: string, stampId: string): Promise<void> {
  const r = await db.from('loyalty_stamps').select('id, user_id, created_at').eq('id', stampId).eq('salon_id', salonId).maybeSingle();
  if (!r.data) throw notFound('Passage');
  if (Date.now() - Date.parse(r.data.created_at as string) > ANNULATION_MINUTES * 60_000) {
    throw conflict('TOO_LATE', `Un passage s’annule dans les ${ANNULATION_MINUTES} minutes.`);
  }
  const del = await db.from('loyalty_stamps').delete().eq('id', stampId);
  if (del.error) throw del.error;
  const p = await db.from('wallet_passes').select('id, serial, auth_token, salon_id, user_id, content_hash, updated_at').eq('salon_id', salonId).eq('user_id', r.data.user_id).maybeSingle();
  if (p.data) await refreshPass(log, p.data as PassRow).catch(() => undefined);
}
