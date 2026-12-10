/**
 * MOTEUR DE CROISSANCE (10 déc. 2026) — étape du cron, une fois par heure au plus, JAMAIS sur le
 * chemin d'une réservation. Voir `docs/MOTEUR_CROISSANCE.md` et la migration 0078.
 *
 *   1. Attribution : décisions passées → vu / réservé / réalisé (SQL `growth_reconcile`).
 *   2. Signaux des salons pré-calculés (SQL `growth_refresh_signals`).
 *   3. Candidats par politique (SQL) : `retour` (moment habituel de la prochaine visite), `favori`
 *      (salon gardé jamais réservé), `panier` (« Confirmer » atteint, jamais terminé).
 *   4. Garde-fous, IDENTIQUES pour le groupe témoin et les autres (sinon la comparaison ment) :
 *      heures d'envoi, recharge par politique et salon, plafond hebdomadaire, écart minimal entre deux
 *      messages, pause après 3 messages sans réservation, rendez-vous à venir (exclu en SQL).
 *   5. Choix : pour chaque personne, l'action de plus grande valeur attendue (probabilité tirée par
 *      Thompson × panier), un bras de message par action. Propension journalisée.
 *   6. Mode : `off` rien ; `shadow` journalisé sans envoi ; `live` envoyé, sauf le groupe témoin
 *      (`temoinPct` % des comptes, seau stable) journalisé `holdout` sans envoi → effet réel mesurable.
 *
 * Succès = rendez-vous RÉALISÉ dans la fenêtre. Un clic, une lecture ou une réservation annulée
 * n'en sont pas.
 */
import type { FastifyBaseLogger } from 'fastify';
import {
  MOTEUR_BRAS,
  MOTEUR_FENETRE_JOURS,
  MOTEUR_POLITIQUES,
  MOTEUR_PORTES,
  MOTEUR_RECHARGE_JOURS,
  MOTEUR_REGLAGES_DEFAUT,
  MOTEUR_RYTHME_DEFAUT,
  MOTEUR_RYTHME_JOURS,
  type MoteurMode,
  type MoteurPolitique,
  type MoteurReglages,
} from '@salondz/constants';
import { db } from '../supabase';
import { dispatchPendingPush } from '../push';
import { langueDe, type Langue } from '../notifI18n';
import { seau, thompson, uplift, type Bras } from './hasard';
import { texteMoteur } from './messages';

const CLE_REGLAGES = 'moteur_reglages';
const CLE_PASSAGE = 'moteur:dernier_passage';
const CLE_RESULTAT = 'moteur:dernier_resultat';
/** Un passage par heure suffit : les candidats bougent au rythme des rendez-vous, pas des minutes. */
const PERIODE_MIN = 55;
/** Au plus N décisions par passage : un défaut ne peut pas inonder la base ni les téléphones. */
const MAX_DECISIONS = 200;
/** Au plus N messages « créneau précis » par salon et par passage : un créneau ne se réserve qu'une fois. */
const MAX_CRENEAU_PAR_SALON = 3;
/** Pause d'une personne après N décisions sans réservation sur 30 jours (fatigue). */
const FATIGUE_N = 3;
/** A priori Bêta(1, 9) : ≈ 10 % de conversion, assez faible pour être vite corrigé par les faits. */
const A_PRIORI = { a: 1, b: 9 };
const PRIORITE: Record<MoteurPolitique, number> = { panier: 3, retour: 2, favori: 1 };
const J = 86_400_000;

/* ------------------------------------------------------------------------------- réglages */

async function lireTexte(key: string): Promise<string | null> {
  const r = await db.from('app_settings').select('value').eq('key', key).maybeSingle();
  if (r.error) throw r.error;
  return r.data?.value == null ? null : String(r.data.value);
}

async function ecrire(key: string, value: unknown): Promise<void> {
  const r = await db.from('app_settings').upsert({ key, value: JSON.stringify(value), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) throw r.error;
}

function lireJson<T>(s: string | null): T | null {
  if (s == null) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

const MODES: MoteurMode[] = ['off', 'shadow', 'live'];
const borne = (n: unknown, min: number, max: number, def: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def);

/** Réglages lus et NETTOYÉS : une valeur hors bornes retombe sur le défaut, jamais sur l'envoi. */
export function normaliserReglages(brut: Partial<MoteurReglages> | null): MoteurReglages {
  const d = MOTEUR_REGLAGES_DEFAUT;
  const politiques = { ...d.politiques };
  for (const p of MOTEUR_POLITIQUES) {
    const m = brut?.politiques?.[p];
    if (m && MODES.includes(m)) politiques[p] = m;
  }
  const debut = borne(brut?.heureDebut, 7, 21, d.heureDebut);
  return {
    politiques,
    temoinPct: borne(brut?.temoinPct, 5, 50, d.temoinPct),
    plafondSemaine: borne(brut?.plafondSemaine, 1, 4, d.plafondSemaine),
    ecartJours: borne(brut?.ecartJours, 1, 14, d.ecartJours),
    heureDebut: debut,
    heureFin: Math.max(debut + 1, borne(brut?.heureFin, 8, 22, d.heureFin)),
  };
}

export async function lireReglagesMoteur(): Promise<MoteurReglages> {
  return normaliserReglages(lireJson<Partial<MoteurReglages>>(await lireTexte(CLE_REGLAGES)));
}

export async function ecrireReglagesMoteur(r: Partial<MoteurReglages>): Promise<MoteurReglages> {
  const propre = normaliserReglages(r);
  await ecrire(CLE_REGLAGES, propre);
  return propre;
}

/* ------------------------------------------------------------------------------- intentions */

/** « Confirmer » atteint par une cliente connectée (POST /v1/me/intention). Jamais bloquant. */
export async function enregistrerIntention(userId: string, salonId: string, serviceIds: string[], startsAt: string | null): Promise<void> {
  const r = await db
    .from('growth_intents')
    .upsert({ user_id: userId, salon_id: salonId, service_ids: serviceIds.slice(0, 5), starts_at: startsAt, created_at: new Date().toISOString() }, { onConflict: 'user_id,salon_id' });
  if (r.error) throw r.error;
}

/* ------------------------------------------------------------------------------- passage */

interface Candidat {
  politique: MoteurPolitique;
  userId: string;
  salonId: string;
  slug: string;
  salon: string;
  langue: Langue;
  marche: string;
  serviceId: string | null;
  prestation: string | null;
  jours?: number;
  etape: string;
  valeur: number;
  note?: number | null;
  notes?: number;
  jourVise?: string | null;
}

interface Creneaux {
  day: string;
  slots: string[];
}

export interface ResultatMoteur {
  at: string;
  ms: number;
  saute?: string;
  attribution?: Record<string, number>;
  signaux?: number;
  candidats: Record<string, number>;
  ecartes: Record<string, number>;
  decisions: Record<'live' | 'shadow' | 'holdout', number>;
  envoyes: number;
}

function heureAlger(t = Date.now()): number {
  return new Date(t + 3_600_000).getUTCHours();
}

/** Bras d'une politique avec leur posterior (décisions RÉELLES closes des 180 derniers jours). */
async function posteriors(): Promise<Map<string, { a: number; b: number }>> {
  const r = await db
    .from('growth_decisions')
    .select('policy, arm, outcome')
    .eq('mode', 'live')
    .not('closed_at', 'is', null)
    .gte('created_at', new Date(Date.now() - 180 * J).toISOString())
    .limit(20000);
  if (r.error) throw r.error;
  const m = new Map<string, { a: number; b: number }>();
  for (const row of (r.data ?? []) as { policy: string; arm: string; outcome: string | null }[]) {
    const k = `${row.policy}:${row.arm}`;
    const x = m.get(k) ?? { ...A_PRIORI };
    if (row.outcome === 'completed') x.a += 1;
    else x.b += 1;
    m.set(k, x);
  }
  return m;
}

export async function runMoteur(log: FastifyBaseLogger, opts: { force?: boolean } = {}): Promise<ResultatMoteur> {
  const t0 = Date.now();
  const res: ResultatMoteur = {
    at: new Date().toISOString(),
    ms: 0,
    candidats: {},
    ecartes: {},
    decisions: { live: 0, shadow: 0, holdout: 0 },
    envoyes: 0,
  };
  const fin = async () => {
    res.ms = Date.now() - t0;
    await ecrire(CLE_RESULTAT, res).catch((err) => log.warn({ err }, 'moteur : résultat non enregistré'));
    return res;
  };

  if (!opts.force) {
    const dernier = lireJson<string>(await lireTexte(CLE_PASSAGE));
    if (dernier && Date.now() - new Date(dernier).getTime() < PERIODE_MIN * 60_000) return { ...res, saute: 'recent' };
  }
  // Marqué AVANT le calcul : une erreur ne relance pas le moteur à chaque battement du cron.
  await ecrire(CLE_PASSAGE, new Date().toISOString());

  const reglages = await lireReglagesMoteur();

  const att = await db.rpc('growth_reconcile');
  if (att.error) throw att.error;
  res.attribution = att.data as Record<string, number>;
  const sig = await db.rpc('growth_refresh_signals');
  if (sig.error) throw sig.error;
  res.signaux = Number(sig.data) || 0;

  const actives = MOTEUR_POLITIQUES.filter((p) => reglages.politiques[p] !== 'off');
  if (!actives.length) {
    res.saute = 'tout_eteint';
    return fin();
  }
  const h = heureAlger();
  if (h < reglages.heureDebut || h >= reglages.heureFin) {
    res.saute = 'hors_heures';
    return fin();
  }

  /* -------- candidats */
  const candidats: Candidat[] = [];
  if (actives.includes('retour')) {
    const r = await db.rpc('growth_rebook_candidates', { p_rythmes: MOTEUR_RYTHME_JOURS, p_defaut: MOTEUR_RYTHME_DEFAUT });
    if (r.error) throw r.error;
    for (const x of (r.data ?? []) as Record<string, unknown>[]) {
      const ratio = Number(x.ratio);
      candidats.push({
        politique: 'retour',
        userId: String(x.user_id),
        salonId: String(x.salon_id),
        slug: String(x.slug),
        salon: String(x.salon_name),
        langue: langueDe(x.locale),
        marche: String(x.market ?? ''),
        serviceId: (x.service_id as string | null) ?? null,
        prestation: (x.service_name as string | null) ?? null,
        jours: Math.round((Date.now() - new Date(String(x.last_visit)).getTime()) / J),
        etape: ratio >= 2 ? 'relance' : 'du',
        valeur: Number(x.price_da) || 0,
      });
    }
  }
  if (actives.includes('favori')) {
    const r = await db.rpc('growth_favorite_candidates');
    if (r.error) throw r.error;
    for (const x of (r.data ?? []) as Record<string, unknown>[]) {
      candidats.push({
        politique: 'favori',
        userId: String(x.user_id),
        salonId: String(x.salon_id),
        slug: String(x.slug),
        salon: String(x.salon_name),
        langue: langueDe(x.locale),
        marche: String(x.market ?? ''),
        serviceId: null,
        prestation: null,
        etape: 'favori',
        valeur: Number(x.avg_price) || 0,
        note: x.rating_avg == null ? null : Number(x.rating_avg),
        notes: Number(x.rating_count) || 0,
      });
    }
  }
  if (actives.includes('panier')) {
    const r = await db.rpc('growth_cart_candidates');
    if (r.error) throw r.error;
    for (const x of (r.data ?? []) as Record<string, unknown>[]) {
      const ids = (x.service_ids as string[] | null) ?? [];
      const debut = x.starts_at ? String(x.starts_at) : null;
      candidats.push({
        politique: 'panier',
        userId: String(x.user_id),
        salonId: String(x.salon_id),
        slug: String(x.slug),
        salon: String(x.salon_name),
        langue: langueDe(x.locale),
        marche: String(x.market ?? ''),
        serviceId: ids[0] ?? null,
        prestation: null,
        etape: 'panier',
        valeur: Number(x.price_da) || 0,
        jourVise: debut ? new Date(new Date(debut).getTime() + 3_600_000).toISOString().slice(0, 10) : null,
      });
    }
  }
  for (const c of candidats) res.candidats[c.politique] = (res.candidats[c.politique] ?? 0) + 1;
  if (!candidats.length) return fin();

  /* -------- historique des personnes concernées (garde-fous identiques pour tous les groupes) */
  const users = [...new Set(candidats.map((c) => c.userId))];
  const hist = await db
    .from('growth_decisions')
    .select('user_id, policy, salon_id, created_at, booked_at')
    .in('user_id', users)
    .gte('created_at', new Date(Date.now() - 30 * J).toISOString())
    .limit(10000);
  if (hist.error) throw hist.error;
  const parUser = new Map<string, { policy: string; salon_id: string | null; created_at: string; booked_at: string | null }[]>();
  for (const row of (hist.data ?? []) as { user_id: string; policy: string; salon_id: string | null; created_at: string; booked_at: string | null }[]) {
    const l = parUser.get(row.user_id) ?? [];
    l.push(row);
    parUser.set(row.user_id, l);
  }
  const ecarter = (raison: string) => (res.ecartes[raison] = (res.ecartes[raison] ?? 0) + 1);
  const now = Date.now();
  const admissibles = candidats.filter((c) => {
    const l = parUser.get(c.userId) ?? [];
    const age = (x: { created_at: string }) => now - new Date(x.created_at).getTime();
    if (l.some((x) => x.policy === c.politique && x.salon_id === c.salonId && age(x) < MOTEUR_RECHARGE_JOURS[c.politique] * J)) return ecarter('recharge'), false;
    if (l.filter((x) => age(x) < 7 * J).length >= reglages.plafondSemaine) return ecarter('plafond_semaine'), false;
    if (l.some((x) => age(x) < reglages.ecartJours * J)) return ecarter('ecart'), false;
    if (l.length >= FATIGUE_N && !l.some((x) => x.booked_at)) return ecarter('fatigue'), false;
    return true;
  });
  if (!admissibles.length) return fin();

  /* -------- créneaux des salons visés (48 h ; le jour visé pour un panier) */
  const salonIds = [...new Set(admissibles.map((c) => c.salonId))];
  const cr = await db.rpc('next_slots_many', { p_salon_ids: salonIds, p_days: 2, p_limit: 6 });
  if (cr.error) log.warn({ err: cr.error }, 'moteur : créneaux');
  const creneaux = new Map<string, Creneaux>();
  for (const row of (cr.data ?? []) as { salon_id: string; day: string; slots: string[] }[]) {
    if (row.slots?.length) creneaux.set(row.salon_id, { day: row.day, slots: row.slots });
  }

  /* -------- choix par personne */
  const post = await posteriors();
  const brasDe = (p: MoteurPolitique, noms: readonly string[]): Bras[] =>
    noms.map((n) => ({ bras: n, ...(post.get(`${p}:${n}`) ?? A_PRIORI) }));
  const parPersonne = new Map<string, { c: Candidat; bras: string; tirage: number; moyenne: number; propension: number; score: number; noms: string[] }>();
  for (const c of admissibles) {
    const slot = creneaux.get(c.salonId);
    let noms: string[];
    if (c.politique === 'retour') noms = slot ? [...MOTEUR_BRAS.retour] : ['simple'];
    else if (c.politique === 'favori') {
      if (!slot) {
        ecarter('sans_creneau');
        continue;
      }
      noms = c.notes && c.notes >= 3 ? [...MOTEUR_BRAS.favori] : ['creneau'];
    } else noms = slot && c.jourVise === slot.day && slot.slots.length <= 3 ? [...MOTEUR_BRAS.panier] : ['rappel'];
    const choix = thompson(brasDe(c.politique, noms));
    const panier = c.valeur > 0 ? c.valeur : 1500;
    const score = choix.tirage * panier;
    const actuel = parPersonne.get(c.userId);
    if (!actuel || score > actuel.score || (score === actuel.score && PRIORITE[c.politique] > PRIORITE[actuel.c.politique]))
      parPersonne.set(c.userId, { c, bras: choix.bras, tirage: choix.tirage, moyenne: choix.moyenne, propension: choix.propension, score, noms });
  }

  /* -------- décisions */
  const parSalonCreneau = new Map<string, number>();
  const lignes: Record<string, unknown>[] = [];
  for (const d of [...parPersonne.values()].sort((x, y) => y.score - x.score).slice(0, MAX_DECISIONS)) {
    const { c } = d;
    let bras = d.bras;
    const slot = creneaux.get(c.salonId);
    if (bras === 'creneau' && c.politique === 'retour') {
      const n = parSalonCreneau.get(c.salonId) ?? 0;
      if (n >= MAX_CRENEAU_PAR_SALON) bras = 'simple';
      else parSalonCreneau.set(c.salonId, n + 1);
    }
    const politiqueMode = reglages.politiques[c.politique];
    const temoin = seau(c.userId) < reglages.temoinPct;
    const mode: 'live' | 'shadow' | 'holdout' = politiqueMode === 'live' ? (temoin ? 'holdout' : 'live') : 'shadow';
    const heure = slot?.slots[0] ?? null;
    const texte = texteMoteur(c.politique, bras, c.langue, {
      salon: c.salon,
      prestation: c.prestation,
      jours: c.jours,
      jour: slot?.day ?? null,
      heure,
      libres: slot?.slots.length,
      note: c.note ?? null,
    });
    const q = new URLSearchParams();
    if (c.serviceId) q.set('service', c.serviceId);
    if (slot) q.set('date', slot.day);
    if (slot && heure && bras !== 'simple' && bras !== 'rappel') q.set('time', heure);
    const url = q.toString() ? `/s/${c.slug}/prestations?${q}` : `/s/${c.slug}`;
    lignes.push({
      policy: c.politique,
      arm: bras,
      mode,
      user_id: c.userId,
      salon_id: c.salonId,
      score: Math.round(d.score),
      propensity: Number(d.propension.toFixed(4)),
      window_days: MOTEUR_FENETRE_JOURS[c.politique],
      context: {
        etape: c.etape,
        marche: c.marche,
        langue: c.langue,
        temoin,
        bras: d.noms,
        moyenne: Number(d.moyenne.toFixed(4)),
        valeur: c.valeur,
        jours: c.jours ?? null,
        creneau: slot ? `${slot.day} ${heure}` : null,
        url,
        title: texte.title,
        body: texte.body,
      },
    });
  }

  const ins = await db
    .from('growth_decisions')
    .upsert(lignes, { onConflict: 'user_id,policy,salon_id,day', ignoreDuplicates: true })
    .select('id, user_id, mode, policy, salon_id, context');
  if (ins.error) throw ins.error;
  const creees = (ins.data ?? []) as { id: string; user_id: string; mode: 'live' | 'shadow' | 'holdout'; policy: string; salon_id: string; context: Record<string, unknown> }[];
  for (const d of creees) res.decisions[d.mode] += 1;

  /* -------- envois réels */
  const aEnvoyer = creees.filter((d) => d.mode === 'live');
  if (aEnvoyer.length) {
    const notifs = await db
      .from('notifications')
      .insert(
        aEnvoyer.map((d) => ({
          user_id: d.user_id,
          type: 'booking_completed',
          title: String(d.context.title),
          body: String(d.context.body),
          data: { kind: 'moteur', decision: d.id, policy: d.policy, salonId: d.salon_id, url: d.context.url },
          booking_id: null,
        })),
      )
      .select('id, data');
    if (notifs.error) throw notifs.error;
    const parDecision = new Map(((notifs.data ?? []) as { id: string; data: { decision?: string } }[]).map((n) => [n.data.decision, n.id]));
    const envoi = new Date().toISOString();
    for (const d of aEnvoyer) {
      const nid = parDecision.get(d.id);
      if (!nid) continue;
      const u = await db.from('growth_decisions').update({ notification_id: nid, sent_at: envoi }).eq('id', d.id);
      if (u.error) log.warn({ err: u.error }, 'moteur : décision non marquée envoyée');
      else res.envoyes += 1;
    }
    await dispatchPendingPush(log).catch((err) => log.error({ err }, 'moteur : envoi poussé'));
  }
  return fin();
}

/* ------------------------------------------------------------------------------- pilotage */

interface LigneStats {
  policy: string;
  arm: string;
  mode: 'live' | 'shadow' | 'holdout';
  decisions: number;
  sent: number;
  opened: number;
  booked: number;
  completed: number;
  closed: number;
  revenue: number;
}

export async function statsMoteur(days: number) {
  const [statsRes, reglages, dernier, totalLive] = await Promise.all([
    db.rpc('growth_engine_stats', { p_days: days }),
    lireReglagesMoteur(),
    lireTexte(CLE_RESULTAT),
    db.from('growth_decisions').select('outcome', { count: 'exact' }).eq('mode', 'live').limit(1),
  ]);
  if (statsRes.error) throw statsRes.error;
  const lignes = (statsRes.data ?? []) as LigneStats[];
  const politiques = MOTEUR_POLITIQUES.map((p) => {
    const l = lignes.filter((x) => x.policy === p);
    const somme = (mode: string, k: keyof LigneStats) => l.filter((x) => x.mode === mode).reduce((s, x) => s + Number(x[k]), 0);
    const live = { decisions: somme('live', 'decisions'), closes: somme('live', 'closed'), realisees: somme('live', 'completed'), reservees: somme('live', 'booked'), vues: somme('live', 'opened'), ca: somme('live', 'revenue') };
    const temoin = { decisions: somme('holdout', 'decisions'), closes: somme('holdout', 'closed'), realisees: somme('holdout', 'completed'), reservees: somme('holdout', 'booked'), ca: somme('holdout', 'revenue') };
    const ombre = { decisions: somme('shadow', 'decisions'), closes: somme('shadow', 'closed'), realisees: somme('shadow', 'completed'), reservees: somme('shadow', 'booked') };
    const effet = uplift(live.realisees, live.closes, temoin.realisees, temoin.closes);
    const bras = MOTEUR_BRAS[p as MoteurPolitique].map((nom) => {
      const x = l.filter((y) => y.arm === nom && y.mode === 'live');
      const succes = x.reduce((s, y) => s + Number(y.completed), 0);
      const closes = x.reduce((s, y) => s + Number(y.closed), 0);
      return { bras: nom, decisions: x.reduce((s, y) => s + Number(y.decisions), 0), closes, realisees: succes, moyenne: (A_PRIORI.a + succes) / (A_PRIORI.a + A_PRIORI.b + closes) };
    });
    return { politique: p, mode: reglages.politiques[p as MoteurPolitique], live, temoin, ombre, effet, bras };
  });
  const decisionsReelles = totalLive.count ?? 0;
  const conversions = politiques.reduce((s, p) => s + p.live.realisees, 0);
  const portes = Object.entries(MOTEUR_PORTES).map(([etage, seuil]) => ({
    etage,
    ...seuil,
    atteint: decisionsReelles >= seuil.decisionsReelles && conversions >= seuil.conversions,
  }));
  return { reglages, politiques, portes, decisionsReelles, conversions, dernier: lireJson<ResultatMoteur>(dernier) };
}

/** Décisions récentes (ce que le moteur a fait ou aurait fait), pour relire avant de passer en réel. */
export async function dernieresDecisions(limit = 50) {
  const r = await db
    .from('growth_decisions')
    .select('id, created_at, policy, arm, mode, score, propensity, context, sent_at, opened_at, booked_at, outcome, revenue_da, salons(name)')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (r.error) throw r.error;
  return (r.data ?? []).map((d) => {
    const x = d as unknown as Record<string, unknown> & { context: Record<string, unknown>; salons: { name: string } | null };
    // Jamais l'identité de la personne : le pilotage lit des décisions, pas des clientes.
    return {
      id: x.id,
      at: x.created_at,
      politique: x.policy,
      bras: x.arm,
      mode: x.mode,
      score: x.score,
      propension: x.propensity,
      salon: x.salons?.name ?? null,
      etape: x.context.etape ?? null,
      titre: x.context.title ?? null,
      corps: x.context.body ?? null,
      creneau: x.context.creneau ?? null,
      envoye: x.sent_at,
      vu: x.opened_at,
      reserve: x.booked_at,
      issue: x.outcome,
      ca: x.revenue_da,
    };
  });
}
