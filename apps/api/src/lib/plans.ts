/**
 * Abonnement d'un salon (20 nov. 2026) — sans migration : `app_settings` `plan:<salon>` =
 * `{ plan, until, note, updatedAt }`. Sans ligne, le salon est en Découverte (`free`).
 * Seul le super admin l'écrit (`PUT /v1/admin/salons/:id/plan`) ; le pro le lit (`GET /v1/pro/plan`).
 */
import { PLANS, PLAN_FEATURE_MARKETING_IA, PLAN_PROMO_END, PLAN_PROMO_UNLIMITED, PLAN_TEAM_MAX, PLAN_TRIAL_MONTHS, type PlanDef, type PlanId } from '@salondz/constants';
import { db } from './supabase';
import { AppError } from './errors';

export interface SalonPlan {
  plan: PlanId;
  /** Fin de l'abonnement payé (AAAA-MM-JJ), ou null = sans échéance. */
  until: string | null;
  note: string | null;
  updatedAt: string | null;
  /** Essai offert en cours (3 mois, `PLAN_TRIAL_MONTHS`) : rien n'a été payé. */
  trial?: boolean;
  /** Le salon peut encore ouvrir son essai (jamais eu d'essai, offre Gratuite). Rendu par `GET /pro/plan`. */
  trialAvailable?: boolean;
}

const FREE: SalonPlan = { plan: 'free', until: null, note: null, updatedAt: null };
const key = (salonId: string) => `plan:${salonId}`;

function parse(v: unknown): SalonPlan {
  try {
    const o = JSON.parse(String(v)) as Partial<SalonPlan>;
    const plan = o.plan === 'pro' || o.plan === 'salon' ? o.plan : 'free';
    const until = typeof o.until === 'string' ? o.until : null;
    // Échu : retour en Découverte (le super admin renouvelle).
    if (plan !== 'free' && until && until < new Date().toISOString().slice(0, 10)) return { ...FREE, note: o.note ?? null, updatedAt: o.updatedAt ?? null };
    return { plan, until, note: o.note ?? null, updatedAt: o.updatedAt ?? null, ...(plan !== 'free' && o.trial === true ? { trial: true } : {}) };
  } catch {
    return FREE;
  }
}

export async function readPlan(salonId: string): Promise<SalonPlan> {
  const r = await db.from('app_settings').select('value').eq('key', key(salonId)).maybeSingle();
  if (r.error || !r.data) return FREE;
  return parse(r.data.value);
}

/** Tous les abonnements posés, par salon. */
export async function readAllPlans(): Promise<Map<string, SalonPlan>> {
  const out = new Map<string, SalonPlan>();
  const r = await db.from('app_settings').select('key, value').like('key', 'plan:%');
  if (r.error) throw r.error;
  for (const row of r.data ?? []) out.set(String(row.key).slice(5), parse(row.value));
  return out;
}

export async function writePlan(salonId: string, input: { plan: PlanId; until: string | null; note: string | null; trial?: boolean }): Promise<SalonPlan> {
  const v: SalonPlan = {
    plan: input.plan,
    until: input.plan === 'free' ? null : input.until,
    note: input.note,
    updatedAt: new Date().toISOString(),
    ...(input.plan !== 'free' && input.trial ? { trial: true } : {}),
  };
  const r = await db.from('app_settings').upsert({ key: key(salonId), value: JSON.stringify(v), updated_at: v.updatedAt }, { onConflict: 'key' });
  if (r.error) throw r.error;
  return v;
}

// ------------------------------------------------------------------------------------------------
// CE QUE LES OFFRES PROMETTENT, APPLIQUÉ PAR LE SERVEUR (20 nov. 2026, demande du propriétaire :
// « que ce que les offres promettent soit bien réel dans les algorithmes, les API et la plateforme »).
//   Gratuit : tout l'essentiel, réservations ILLIMITÉES, une personne.
//   Pro     : + versement à la réservation, fidélité, promotions, crédit client ; mis en avant dans la ville.
//   Max     : + équipe (jusqu'à `PLAN_TEAM_MAX` personnes actives) ; en tête de la ville.
// ------------------------------------------------------------------------------------------------

const RANG: Record<PlanId, number> = { free: 0, pro: 1, salon: 2 };

/** Refuse un geste réservé à une offre payante (403 `PLAN_REQUIRED`, message pour l'écran). */
export async function requirePlan(salonId: string, min: 'pro' | 'salon', what: string): Promise<void> {
  const p = await readPlan(salonId);
  if (RANG[p.plan] >= RANG[min]) return;
  throw new AppError(403, 'PLAN_REQUIRED', `${what} : disponible avec l'offre ${min === 'pro' ? 'Pro' : 'Max'}.`, { plan: p.plan, required: min });
}

/** Rang d'un salon dans la place de marché : Max, puis Pro, puis Gratuit. */
export function planRank(plans: Map<string, SalonPlan>, salonId: string): number {
  return RANG[plans.get(salonId)?.plan ?? 'free'];
}

/** Nombre maximal de personnes ACTIVES dans l'équipe selon l'offre (valeur par défaut ; le super
 *  admin peut la changer, voir `PlanSettings.teamMax` et `readPlanSettings`). */
export function teamMax(plan: PlanId): number {
  return plan === 'salon' ? PLAN_TEAM_MAX : 1;
}

// ------------------------------------------------------------------------------------------------
// PRIX ET CONDITIONS DES ABONNEMENTS, PILOTÉS PAR LE SUPER ADMIN (6 déc. 2026, demande du propriétaire).
//   Sans migration : `app_settings` `plan_settings`. En l'absence de réglage, tout vient des
//   constantes (`packages/constants/src/plans.ts`). Le super admin (owner) modifie les prix (affiché,
//   barré, annuel), le mode de promo, les conditions (sous-titre, avantages), l'essai offert et la
//   taille d'équipe Max, dans `/admin/abonnements`. Le serveur fait foi : prix facturés et affichés.
// ------------------------------------------------------------------------------------------------
export type PlanPromoMode = 'unlimited' | 'until' | 'off';
export interface PlanOverride {
  price: number;
  promo: number;
  yearly: number;
  tagline: string;
  features: string[];
}
export interface PlanSettings {
  promoMode: PlanPromoMode;
  /** Utilisé seulement si `promoMode === 'until'` (AAAA-MM-JJ, heure d'Alger). */
  promoEnd: string;
  trialMonths: number;
  teamMax: number;
  plans: { pro: PlanOverride; salon: PlanOverride };
}

const PLAN_SETTINGS_KEY = 'plan_settings';

function overrideFrom(id: 'pro' | 'salon'): PlanOverride {
  const d = PLANS.find((p) => p.id === id)!;
  return { price: d.price, promo: d.promo, yearly: d.yearly, tagline: d.tagline, features: [...d.features] };
}

export function defaultPlanSettings(): PlanSettings {
  return {
    promoMode: PLAN_PROMO_UNLIMITED ? 'unlimited' : 'until',
    promoEnd: PLAN_PROMO_END,
    trialMonths: PLAN_TRIAL_MONTHS,
    teamMax: PLAN_TEAM_MAX,
    plans: { pro: overrideFrom('pro'), salon: overrideFrom('salon') },
  };
}

const clampInt = (v: unknown, min: number, max: number, def: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

function cleanOverride(v: unknown, base: PlanOverride): PlanOverride {
  const o = (v ?? {}) as Partial<PlanOverride>;
  const tagline = typeof o.tagline === 'string' && o.tagline.trim() ? o.tagline.trim().slice(0, 120) : base.tagline;
  const features = Array.isArray(o.features)
    ? o.features.map((f) => String(f).trim()).filter(Boolean).slice(0, 12)
    : base.features;
  return {
    price: clampInt(o.price, 0, 1_000_000, base.price),
    promo: clampInt(o.promo, 0, 1_000_000, base.promo),
    yearly: clampInt(o.yearly, 0, 10_000_000, base.yearly),
    tagline,
    features: features.length ? features : base.features,
  };
}

function cleanSettings(input: Partial<PlanSettings> | null | undefined): PlanSettings {
  const def = defaultPlanSettings();
  const o = input ?? {};
  const mode: PlanPromoMode = o.promoMode === 'unlimited' || o.promoMode === 'until' || o.promoMode === 'off' ? o.promoMode : def.promoMode;
  return {
    promoMode: mode,
    promoEnd: typeof o.promoEnd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.promoEnd) ? o.promoEnd : def.promoEnd,
    trialMonths: clampInt(o.trialMonths, 0, 24, def.trialMonths),
    teamMax: clampInt(o.teamMax, 1, 50, def.teamMax),
    plans: { pro: cleanOverride(o.plans?.pro, def.plans.pro), salon: avecMarketingIA(cleanOverride(o.plans?.salon, def.plans.salon)) },
  };
}

/** Max promet TOUJOURS le marketing ciblé IA (11 déc. 2026), même avec des avantages réécrits par le super admin. */
function avecMarketingIA(o: PlanOverride): PlanOverride {
  // L'ancien sous-titre « Salon avec une équipe » éloignait les indépendants de Max : remplacé partout.
  if (o.tagline === 'Salon avec une équipe') o = { ...o, tagline: overrideFrom('salon').tagline };
  if (o.features.includes(PLAN_FEATURE_MARKETING_IA)) return o;
  const f = [...o.features];
  f.splice(f[0]?.startsWith('Tout ') ? 1 : 0, 0, PLAN_FEATURE_MARKETING_IA);
  return { ...o, features: f.slice(0, 12) };
}

/** Salons, parmi ceux demandés, qui ont l'offre Max (essai compris). */
export async function salonsMax(salonIds: string[]): Promise<Set<string>> {
  if (!salonIds.length) return new Set();
  const plans = await readAllPlans();
  return new Set(salonIds.filter((id) => plans.get(id)?.plan === 'salon'));
}

export async function readPlanSettings(): Promise<PlanSettings> {
  const r = await db.from('app_settings').select('value').eq('key', PLAN_SETTINGS_KEY).maybeSingle();
  if (r.error || !r.data?.value) return defaultPlanSettings();
  try {
    return cleanSettings(JSON.parse(String(r.data.value)) as Partial<PlanSettings>);
  } catch {
    return defaultPlanSettings();
  }
}

export async function writePlanSettings(input: Partial<PlanSettings>): Promise<PlanSettings> {
  const clean = cleanSettings(input);
  const w = await db
    .from('app_settings')
    .upsert({ key: PLAN_SETTINGS_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (w.error) throw w.error;
  return clean;
}

const todayAlger = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date());

/** La promo de lancement est-elle active, d'après les réglages du super admin ? */
export function promoActiveNow(s: PlanSettings): boolean {
  return s.promoMode === 'unlimited' ? true : s.promoMode === 'off' ? false : todayAlger() <= s.promoEnd;
}

/** Les trois offres avec prix et conditions effectifs (constantes + réglages du super admin). */
export function effectivePlans(s: PlanSettings): PlanDef[] {
  return PLANS.map((p) => (p.id === 'pro' || p.id === 'salon' ? { ...p, ...s.plans[p.id] } : p));
}

/** Une offre payante avec ses valeurs effectives. */
export function effectivePlan(s: PlanSettings, id: Exclude<PlanId, 'free'>): PlanDef {
  return { ...PLANS.find((p) => p.id === id)!, ...s.plans[id] };
}

/** Taille d'équipe Max effective (réglage du super admin). */
export async function teamMaxFor(plan: PlanId): Promise<number> {
  if (plan !== 'salon') return 1;
  return (await readPlanSettings()).teamMax;
}

/**
 * Retour à Gratuit : on COUPE ce que Gratuit ne comprend pas (versement, fidélité, promotions).
 * L'équipe n'est pas touchée (des rendez-vous à venir y sont rattachés) : on ne peut simplement
 * plus ajouter ni réactiver de personne. Les crédits déjà notés restent lisibles.
 */
export async function enforceFreeLimits(salonId: string): Promise<void> {
  const s = await db.from('salons').update({ deposit_mode: 'off', deposit_value: 0 }).eq('id', salonId);
  if (s.error) throw s.error;
  const l = await db.from('app_settings').select('value').eq('key', `loyalty:${salonId}`).maybeSingle();
  if (!l.error && l.data?.value) {
    try {
      const v = JSON.parse(String(l.data.value)) as Record<string, unknown>;
      if (v.enabled) {
        const w = await db.from('app_settings').update({ value: JSON.stringify({ ...v, enabled: false }), updated_at: new Date().toISOString() }).eq('key', `loyalty:${salonId}`);
        if (w.error) throw w.error;
      }
    } catch {
      /* réglage illisible : laissé tel quel, il n'est de toute façon pas servi (filtre public) */
    }
  }
  const p = await db.from('app_settings').update({ value: '[]', updated_at: new Date().toISOString() }).eq('key', `service_promos:${salonId}`);
  if (p.error) throw p.error;
}

/** Cron : les abonnements échus repassent en Gratuit, et Gratuit est appliqué. Rend le nombre traité. */
export async function expirePlans(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const r = await db.from('app_settings').select('key, value').like('key', 'plan:%');
  if (r.error) throw r.error;
  let n = 0;
  for (const row of r.data ?? []) {
    try {
      const o = JSON.parse(String(row.value)) as Partial<SalonPlan>;
      if ((o.plan === 'pro' || o.plan === 'salon') && typeof o.until === 'string' && o.until < today) {
        const salonId = String(row.key).slice(5);
        await writePlan(salonId, { plan: 'free', until: null, note: o.trial ? `Essai offert terminé le ${o.until}` : `Échu le ${o.until}` });
        await enforceFreeLimits(salonId);
        n++;
      }
    } catch {
      /* ligne illisible : ignorée */
    }
  }
  return n;
}

// ------------------------------------------------------------------------------------------------
// ESSAI OFFERT : 3 MOIS DE MAX (6 déc. 2026, demande du propriétaire, « comme Claude »).
//   - Ouvert d'office à la création du salon, ou par le pro (« Activer mes 3 mois offerts ») s'il
//     est en Gratuit et n'en a jamais eu. UN essai par salon, pour toujours (`plan_trial:<salon>`).
//   - Pendant l'essai, le pro passe librement de Max à Pro (même échéance) ou revient au Gratuit.
//   - Payer pendant l'essai ne fait pas perdre les mois offerts : le payé commence À LA FIN de l'essai.
//   - À l'échéance, retour automatique au Gratuit (`expirePlans`) sauf paiement : rien n'est débité
//     sans geste du pro. Rappels 7 jours et 1 jour avant la fin (`remindTrials`).
// ------------------------------------------------------------------------------------------------

const trialKey = (salonId: string) => `plan_trial:${salonId}`;

function addMonthsIso(day: string, months: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  const jour = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(jour, fin));
  return d.toISOString().slice(0, 10);
}

/** Le salon a-t-il déjà eu son essai ? */
export async function trialUsed(salonId: string): Promise<boolean> {
  const r = await db.from('app_settings').select('key').eq('key', trialKey(salonId)).maybeSingle();
  if (r.error) throw r.error;
  return !!r.data;
}

/** Offre lue par le pro : + `trialAvailable`. */
export async function readPlanForPro(salonId: string): Promise<SalonPlan> {
  const p = await readPlan(salonId);
  const available = p.plan === 'free' && !(await trialUsed(salonId));
  return { ...p, trialAvailable: available };
}

/**
 * Ouvre l'essai de 3 mois en Max. Refusé si le salon a déjà eu son essai ou a une offre payée en
 * cours (`TRIAL_USED`, `PLAN_ACTIVE`). La marque est posée AVANT l'offre : deux appels simultanés
 * n'ouvrent qu'un essai (clé unique de `app_settings`).
 */
export async function startTrial(salonId: string): Promise<SalonPlan> {
  const cur = await readPlan(salonId);
  if (cur.plan !== 'free') throw new AppError(409, 'PLAN_ACTIVE', 'Votre salon a déjà une offre en cours.');
  const today = new Date().toISOString().slice(0, 10);
  const mark = await db.from('app_settings').insert({ key: trialKey(salonId), value: today, updated_at: new Date().toISOString() });
  if (mark.error) {
    if (mark.error.code === '23505') throw new AppError(409, 'TRIAL_USED', 'Votre essai offert a déjà été utilisé.');
    throw mark.error;
  }
  const months = (await readPlanSettings()).trialMonths;
  return writePlan(salonId, { plan: 'salon', until: addMonthsIso(today, months), note: `Essai offert ${months} mois`, trial: true });
}

/**
 * Changer d'offre (7 déc. 2026, demande du propriétaire : « qu'il puisse redescendre ») :
 *   - PENDANT l'essai : Max ⇄ Pro (même échéance), ou Gratuit tout de suite.
 *   - Offre PAYÉE : DESCENDRE seulement, tout de suite — Max → Pro garde l'échéance payée, Gratuit
 *     arrête l'offre (le temps restant n'est pas remboursé, l'écran le dit). MONTER se paie.
 * L'équipe déjà en place n'est jamais retirée ; le Gratuit coupe versement, fidélité et promotions.
 */
export async function changeTrialPlan(salonId: string, plan: PlanId): Promise<SalonPlan> {
  const cur = await readPlan(salonId);
  if (plan === cur.plan) return cur;
  if (!cur.trial && RANG[plan] > RANG[cur.plan]) throw new AppError(409, 'NOT_IN_TRIAL', 'Pour passer à une offre supérieure, payez-la depuis Mon abonnement.');
  if (plan === 'free') {
    const v = await writePlan(salonId, { plan: 'free', until: null, note: cur.trial ? 'Essai offert arrêté par le professionnel' : 'Retour au Gratuit demandé par le professionnel' });
    await enforceFreeLimits(salonId);
    return v;
  }
  return writePlan(salonId, { plan, until: cur.until, note: cur.trial ? cur.note : 'Passé à Pro par le professionnel', ...(cur.trial ? { trial: true } : {}) });
}

/**
 * Fin d'essai Max (11 déc. 2026, demande du propriétaire : pousser Max) : ce que l'IA lui a RAMENÉ,
 * puis ce qu'il perd. Import à la demande : `moteur/marketing` dépend déjà de ce fichier.
 */
async function corpsFinEssaiMax(salonId: string): Promise<string> {
  let n = 0;
  try {
    const { statsMarketing } = await import('./moteur/marketing');
    n = (await statsMarketing(salonId, 90)).rendezVous;
  } catch {
    /* sans chiffre, la phrase générale */
  }
  return n > 0
    ? `L’IA vous a ramené ${n} rendez-vous. Sans Max, elle arrête de relancer vos clientes.`
    : 'Sans Max, l’IA arrête de relancer vos clientes. Rien n’est débité sans votre accord.';
}

/** Cron : rappels « votre essai se termine » 7 jours puis 1 jour avant. Rend le nombre envoyé. */
export async function remindTrials(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const r = await db.from('app_settings').select('key, value').like('key', 'plan:%');
  if (r.error) throw r.error;
  let n = 0;
  for (const row of r.data ?? []) {
    try {
      const o = JSON.parse(String(row.value)) as Partial<SalonPlan>;
      if (!o.trial || (o.plan !== 'pro' && o.plan !== 'salon') || typeof o.until !== 'string') continue;
      const jours = Math.round((Date.parse(`${o.until}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
      const palier = jours <= 1 && jours >= 0 ? 1 : jours <= 7 && jours > 1 ? 7 : null;
      if (palier === null) continue;
      const salonId = String(row.key).slice(5);
      const markKey = `plan_trial_reminder:${salonId}:${palier}`;
      const mark = await db.from('app_settings').insert({ key: markKey, value: today, updated_at: new Date().toISOString() });
      if (mark.error) continue; // déjà prévenu pour ce palier
      const s = await db.from('salons').select('owner_id').eq('id', salonId).maybeSingle();
      if (s.error || !s.data?.owner_id) continue;
      const nom = o.plan === 'salon' ? 'Max' : 'Pro';
      const ins = await db.from('notifications').insert({
        user_id: s.data.owner_id,
        type: 'booking_completed',
        title: palier === 1 ? `Votre essai ${nom} se termine demain` : `Votre essai ${nom} se termine dans ${jours} jours`,
        body: o.plan === 'salon' ? await corpsFinEssaiMax(salonId) : `Gardez ${nom} en vous abonnant, ou revenez au Gratuit : rien n’est débité sans votre accord.`,
        data: { kind: 'plan_trial', audience: 'pro', url: '/pro/abonnement', until: o.until },
        booking_id: null,
      });
      if (!ins.error) n++;
    } catch {
      /* ligne illisible : ignorée */
    }
  }
  return n;
}
