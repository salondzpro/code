/**
 * MOTEUR DE CROISSANCE (10-11 déc. 2026) — étape du cron, une fois par heure au plus, JAMAIS sur le
 * chemin d'une réservation. Voir `docs/MOTEUR_CROISSANCE.md` et les migrations 0078-0079.
 *
 *   1. Attribution : décisions passées → vu / réservé / réalisé (SQL `growth_reconcile`).
 *   2. Signaux des salons pré-calculés (SQL `growth_refresh_signals`).
 *   3. Apprentissage : posterior par bras (et par segment), modèle prédictif entraîné une fois par jour
 *      au-delà de ses seuils, promu seulement s'il bat la référence (`modele.ts`).
 *   4. Candidats par politique (SQL) : `retour`, `favori`, `panier`, `alternative`. Opposition
 *      (« Suggestions personnalisées » coupées) exclue en SQL.
 *   5. Garde-fous, IDENTIQUES pour le groupe témoin et les autres (sinon la comparaison ment) :
 *      heures d'envoi, recharge par politique et salon, plafond hebdomadaire, écart minimal entre deux
 *      messages, pause après 3 messages sans réservation, rendez-vous à venir (exclu en SQL).
 *   6. Choix : pour chaque personne, l'action de plus grande valeur attendue (probabilité tirée × panier).
 *      La probabilité vient de l'étage actif : règles (Thompson par bras), contextuel (Thompson par
 *      segment étape × marché) ou prédictif (modèle). Étage, version et propension journalisés.
 *   7. Mode : `off` rien ; `shadow` journalisé sans envoi ; `live` envoyé, sauf le groupe témoin
 *      (`temoinPct` % des comptes, seau stable) journalisé `holdout` sans envoi → effet réel mesurable.
 *
 * Succès = rendez-vous RÉALISÉ dans la fenêtre. Un clic, une lecture ou une réservation annulée
 * n'en sont pas. Aucune remise n'est inventée : seule une promotion DÉCIDÉE par le pro peut être citée.
 */
import type { FastifyBaseLogger } from 'fastify';
import {
  MARKETING_NIVEAUX,
  MARKETING_OFFRE_JOURS,
  MARKETING_OFFRE_RECHARGE_JOURS,
  MARKETING_REMISE_MIN,
  MOTEUR_BRAS,
  MOTEUR_HEURES_PIC,
  pctRemise,
  MOTEUR_ETAGES,
  MOTEUR_FENETRE_JOURS,
  MOTEUR_POLITIQUES,
  MOTEUR_PORTES,
  MOTEUR_RECHARGE_JOURS,
  MOTEUR_REGLAGES_DEFAUT,
  MOTEUR_RYTHME_DEFAUT,
  MOTEUR_RYTHME_JOURS,
  MOTEUR_VERSION,
  type MoteurEtage,
  type MoteurMode,
  type MoteurPolitique,
  type MoteurReglages,
} from '@salondz/constants';
import { db } from '../supabase';
import { parLots } from '../parLots';
import { dispatchPendingPush } from '../push';
import { langueDe, type Langue } from '../notifI18n';
import { activePromos } from '../promos';
import { planRank, readAllPlans } from '../plans';
import { seau, thompson, uplift, type Bras } from './hasard';
import { texteMoteur } from './messages';
import { entrainer, evaluationIPS, predire, variables, type Modele } from './modele';
import { lireMarketing } from './marketing';

const CLE_REGLAGES = 'moteur_reglages';
const CLE_PASSAGE = 'moteur:dernier_passage';
const CLE_RESULTAT = 'moteur:dernier_resultat';
const CLE_MODELES = 'moteur_modeles';
const CLE_MODELE_ACTIF = 'moteur_modele_actif';
const CLE_ENTRAINEMENT = 'moteur:dernier_entrainement';
const cleModele = (v: string) => `moteur_modele:${v}`;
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
/**
 * A priori d'une OFFRE : ≈ 18 % (une réduction fait revenir plus souvent une cliente hésitante). Le score
 * reste NET (× (1 − réduction)) : une offre n'est choisie que si elle rapporte plus au pro qu'un rappel.
 */
const A_PRIORI_REMISE = { a: 2, b: 9 };
const aPriori = (bras: string) => (pctRemise(bras) ? A_PRIORI_REMISE : A_PRIORI);
/** Remplissage : seulement si l'agenda des 7 prochains jours est rempli à moins de 60 %. */
const REMPLISSAGE_MAX = 0.6;
/** Une cliente « absente depuis longtemps » au-delà de 1,3 × son rythme : une offre peut alors aider. */
const RATIO_OFFRE = 1.3;
/** Poids de l'a priori d'un segment (étage contextuel) et d'une prédiction (étage prédictif). */
const PSEUDO_SEGMENT = 10;
const PSEUDO_MODELE = 30;
const PRIORITE: Record<MoteurPolitique, number> = { panier: 5, alternative: 4, retour: 3, remplissage: 2, favori: 1 };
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
    etageMax: brut?.etageMax && MOTEUR_ETAGES.includes(brut.etageMax) ? brut.etageMax : d.etageMax,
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

/* ------------------------------------------------------------------------------- intentions et opposition */

/** « Confirmer » atteint par une cliente connectée (POST /v1/me/intention). Jamais bloquant. */
export async function enregistrerIntention(userId: string, salonId: string, serviceIds: string[], startsAt: string | null): Promise<void> {
  const r = await db
    .from('growth_intents')
    .upsert({ user_id: userId, salon_id: salonId, service_ids: serviceIds.slice(0, 5), starts_at: startsAt, created_at: new Date().toISOString() }, { onConflict: 'user_id,salon_id' });
  if (r.error) throw r.error;
}

/** « Suggestions personnalisées » (Réglages de la cliente) : vrai = elle accepte les messages du moteur. */
export async function lireSuggestions(userId: string): Promise<boolean> {
  const r = await db.from('growth_optouts').select('user_id').eq('user_id', userId).maybeSingle();
  if (r.error) throw r.error;
  return !r.data;
}

export async function ecrireSuggestions(userId: string, accepte: boolean): Promise<boolean> {
  const r = accepte
    ? await db.from('growth_optouts').delete().eq('user_id', userId)
    : await db.from('growth_optouts').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (r.error) throw r.error;
  return accepte;
}

/* ------------------------------------------------------------------------------- apprentissage */

interface Journal {
  id: string;
  policy: string;
  arm: string;
  outcome: string | null;
  propensity: number | null;
  context: Record<string, unknown>;
}

/** Décisions RÉELLES closes des 180 derniers jours : la matière de tout apprentissage. */
async function journal(): Promise<Journal[]> {
  const r = await db
    .from('growth_decisions')
    .select('id, policy, arm, outcome, propensity, context')
    .eq('mode', 'live')
    .not('closed_at', 'is', null)
    .gte('created_at', new Date(Date.now() - 180 * J).toISOString())
    .limit(20000);
  if (r.error) throw r.error;
  return (r.data ?? []) as Journal[];
}

const segmentDe = (c: { etape?: unknown; marche?: unknown }) => `${String(c.etape ?? '')}|${String(c.marche ?? '')}`;

function posteriors(j: Journal[]) {
  const bras = new Map<string, { a: number; b: number }>();
  const segments = new Map<string, { s: number; n: number }>();
  for (const d of j) {
    const succes = d.outcome === 'completed';
    const k = `${d.policy}:${d.arm}`;
    const x = bras.get(k) ?? { ...aPriori(d.arm) };
    if (succes) x.a += 1;
    else x.b += 1;
    bras.set(k, x);
    const ks = `${k}:${segmentDe(d.context)}`;
    const y = segments.get(ks) ?? { s: 0, n: 0 };
    y.n += 1;
    if (succes) y.s += 1;
    segments.set(ks, y);
  }
  return { bras, segments };
}

function seuilsAtteints(j: Journal[]) {
  const reelles = j.length;
  const conversions = j.filter((d) => d.outcome === 'completed').length;
  const atteint = (e: keyof typeof MOTEUR_PORTES) => reelles >= MOTEUR_PORTES[e].decisionsReelles && conversions >= MOTEUR_PORTES[e].conversions;
  return { reelles, conversions, atteint };
}

async function modeleActif(): Promise<Modele | null> {
  const v = lireJson<string>(await lireTexte(CLE_MODELE_ACTIF));
  if (!v) return null;
  return lireJson<Modele>(await lireTexte(cleModele(v)));
}

/** Étage réellement utilisé : le plus avancé dont les seuils sont atteints, sans dépasser `etageMax`. */
function etageEffectif(max: MoteurEtage, atteint: (e: 'contextuel' | 'predictif') => boolean, modele: Modele | null): MoteurEtage {
  const rang = MOTEUR_ETAGES.indexOf(max);
  if (rang >= 2 && atteint('predictif') && modele?.valide) return 'predictif';
  if (rang >= 1 && atteint('contextuel')) return 'contextuel';
  return 'regles';
}

/** Une fois par jour au plus, au-delà des seuils : entraîne, versionne, promeut seulement si validé. */
async function entrainerSiPossible(log: FastifyBaseLogger, j: Journal[], atteint: boolean, actif: Modele | null): Promise<Modele | null> {
  if (!atteint) return null;
  const dernier = lireJson<string>(await lireTexte(CLE_ENTRAINEMENT));
  if (dernier && Date.now() - new Date(dernier).getTime() < J) return null;
  await ecrire(CLE_ENTRAINEMENT, new Date().toISOString());
  const m = entrainer(j.map((d) => ({ id: d.id, policy: d.policy, arm: d.arm, context: d.context ?? {}, y: d.outcome === 'completed' ? 1 : 0 })));
  await ecrire(cleModele(m.version), m);
  const index = lireJson<{ version: string; creeLe: string; valide: boolean; mesures: Modele['mesures'] }[]>(await lireTexte(CLE_MODELES)) ?? [];
  index.unshift({ version: m.version, creeLe: m.creeLe, valide: m.valide, mesures: m.mesures });
  await ecrire(CLE_MODELES, index.slice(0, 12));
  // Promu seulement s'il est validé ET meilleur que le modèle en service (AUC sur ses propres données de test).
  if (m.valide && (!actif || m.mesures.aucTest > actif.mesures.aucTest)) {
    await ecrire(CLE_MODELE_ACTIF, m.version);
    log.info({ version: m.version, mesures: m.mesures }, 'moteur : modèle promu');
  }
  return m;
}

/** Retour arrière : activer une version précise, ou aucune (`null`). */
export async function activerModele(version: string | null): Promise<void> {
  if (version && !(await lireTexte(cleModele(version)))) throw new Error('Modèle introuvable');
  await ecrire(CLE_MODELE_ACTIF, version);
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
  visites?: number;
  ratio?: number;
  origine?: string | null;
  /** Alternative : demande d'origine et rang de proximité. */
  cleAlt?: string;
  rangAlt?: number;
  promo?: string | null;
  /** Réduction maximale autorisée par le salon (null = pas d'offre possible pour cette candidate). */
  remiseMax?: number | null;
}

interface Creneaux {
  day: string;
  slots: string[];
}

export interface ResultatMoteur {
  at: string;
  ms: number;
  saute?: string;
  etage?: MoteurEtage;
  version?: string;
  modele?: string | null;
  entraine?: string | null;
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

const libellePromo = (p: { kind: string; value: number }) => (p.kind === 'percent' ? `−${p.value} %` : `−${p.value} DA`);

export async function runMoteur(log: FastifyBaseLogger, opts: { force?: boolean } = {}): Promise<ResultatMoteur> {
  const t0 = Date.now();
  const res: ResultatMoteur = {
    at: new Date().toISOString(),
    ms: 0,
    version: MOTEUR_VERSION,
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
  const lib = await db.rpc('growth_offers_reconcile');
  if (lib.error) log.warn({ err: lib.error }, 'moteur : offres libérées');

  /* -------- apprentissage (même hors heures d'envoi) */
  const hist = await journal();
  const seuils = seuilsAtteints(hist);
  let modele = await modeleActif();
  const nouveau = await entrainerSiPossible(log, hist, seuils.atteint('predictif'), modele).catch((err) => {
    log.error({ err }, 'moteur : entraînement');
    return null;
  });
  if (nouveau) {
    res.entraine = nouveau.version;
    modele = await modeleActif();
  }
  const etage = etageEffectif(reglages.etageMax, seuils.atteint, modele);
  res.etage = etage;
  res.modele = etage === 'predictif' ? (modele?.version ?? null) : null;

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
        visites: Number(x.visits) || 1,
        ratio,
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
  if (actives.includes('remplissage')) {
    // Clientes qui APPROCHENT de leur moment (0,6 à 0,9 × leur rythme) : au-delà, c'est « retour ».
    const r = await db.rpc('growth_rebook_candidates', { p_rythmes: MOTEUR_RYTHME_JOURS, p_defaut: MOTEUR_RYTHME_DEFAUT, p_ratio_min: 0.6 });
    if (r.error) throw r.error;
    for (const x of (r.data ?? []) as Record<string, unknown>[]) {
      const ratio = Number(x.ratio);
      if (ratio >= 0.9) continue;
      candidats.push({
        politique: 'remplissage',
        userId: String(x.user_id),
        salonId: String(x.salon_id),
        slug: String(x.slug),
        salon: String(x.salon_name),
        langue: langueDe(x.locale),
        marche: String(x.market ?? ''),
        serviceId: (x.service_id as string | null) ?? null,
        prestation: (x.service_name as string | null) ?? null,
        jours: Math.round((Date.now() - new Date(String(x.last_visit)).getTime()) / J),
        etape: 'approche',
        valeur: Number(x.price_da) || 0,
        visites: Number(x.visits) || 1,
        ratio,
      });
    }
  }
  if (actives.includes('alternative')) {
    const r = await db.rpc('growth_alternative_candidates');
    if (r.error) throw r.error;
    for (const x of (r.data ?? []) as Record<string, unknown>[]) {
      candidats.push({
        politique: 'alternative',
        userId: String(x.user_id),
        salonId: String(x.alt_salon_id),
        slug: String(x.alt_slug),
        salon: String(x.alt_name),
        langue: langueDe(x.locale),
        marche: String(x.market ?? ''),
        serviceId: (x.alt_service_id as string | null) ?? null,
        prestation: null,
        etape: 'alternative',
        valeur: Number(x.price_da) || 0,
        note: x.alt_rating == null ? null : Number(x.alt_rating),
        notes: Number(x.alt_rating_count) || 0,
        origine: String(x.salon_origine ?? ''),
        cleAlt: `${String(x.user_id)}:${String(x.booking_id)}`,
        rangAlt: Number(x.alt_rang) || 1,
      });
    }
  }
  for (const c of candidats) res.candidats[c.politique] = (res.candidats[c.politique] ?? 0) + 1;
  if (!candidats.length) return fin();

  /* -------- historique des personnes concernées (garde-fous identiques pour tous les groupes) */
  const users = [...new Set(candidats.map((c) => c.userId))];
  const histUsers = await parLots(users, (lot) =>
    db
      .from('growth_decisions')
      .select('user_id, policy, salon_id, created_at, booked_at')
      .in('user_id', lot)
      .gte('created_at', new Date(Date.now() - 30 * J).toISOString())
      .limit(10000),
  );
  if (histUsers.error) throw histUsers.error;
  const parUser = new Map<string, { policy: string; salon_id: string | null; created_at: string; booked_at: string | null }[]>();
  for (const row of (histUsers.data ?? []) as { user_id: string; policy: string; salon_id: string | null; created_at: string; booked_at: string | null }[]) {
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
    // Une alternative répond à un refus qui vient d'arriver : l'écart minimal ne s'y applique pas, le plafond si.
    if (c.politique !== 'alternative' && l.some((x) => age(x) < reglages.ecartJours * J)) return ecarter('ecart'), false;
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

  /* -------- programme des salons, agendas, bon moment, offres possibles */
  const [marketing, signauxRes, timingRes, offresRes] = await Promise.all([
    lireMarketing(salonIds),
    parLots(salonIds, (lot) => db.from('growth_salon_signals').select('salon_id, open_min_7d, booked_min_7d').in('salon_id', lot)),
    db.rpc('growth_client_timing', { p_users: users }),
    parLots(users, (lot) =>
      db
        .from('growth_offers')
        .select('user_id, salon_id, valid_until, used_booking_id, created_at')
        .in('user_id', lot)
        .gte('created_at', new Date(Date.now() - MARKETING_OFFRE_RECHARGE_JOURS * J).toISOString()),
    ),
  ]);
  if (signauxRes.error) throw signauxRes.error;
  if (timingRes.error) log.warn({ err: timingRes.error }, 'moteur : bon moment');
  if (offresRes.error) throw offresRes.error;
  const remplissage = new Map(((signauxRes.data ?? []) as { salon_id: string; open_min_7d: number; booked_min_7d: number }[]).map((x) => [x.salon_id, x.open_min_7d ? x.booked_min_7d / x.open_min_7d : 0]));
  const timing = new Map(((timingRes.data ?? []) as { user_id: string; heure: number | null; n_heure: number; jour: number | null; n_jour: number }[]).map((x) => [x.user_id, x]));
  const offresRecentes = new Set(((offresRes.data ?? []) as { user_id: string; salon_id: string }[]).map((x) => `${x.user_id}:${x.salon_id}`));
  const offreActive = new Set(
    ((offresRes.data ?? []) as { user_id: string; valid_until: string; used_booking_id: string | null }[])
      .filter((x) => !x.used_booking_id && new Date(x.valid_until).getTime() > Date.now())
      .map((x) => x.user_id),
  );
  const jourAlger = new Date(Date.now() + 3_600_000).getUTCDay();
  const borneHeure = (x: number) => Math.min(reglages.heureFin - 1, Math.max(reglages.heureDebut, x));
  const auBonMoment = (c: Candidat) => {
    if (c.politique === 'panier' || c.politique === 'alternative') return true;
    const tm = timing.get(c.userId);
    const heures = tm && tm.heure != null && tm.n_heure >= 2 ? [borneHeure(tm.heure)] : MOTEUR_HEURES_PIC.map(borneHeure);
    if (!heures.some((x) => Math.abs(h - x) <= 1)) return ecarter('heure'), false;
    // Jour régulier (au moins 2 rendez-vous ce jour-là) : la veille ou le matin même, tant qu'elle n'a pas trop tardé.
    if ((c.politique === 'retour' || c.politique === 'remplissage') && tm && tm.jour != null && tm.n_jour >= 2 && (c.ratio ?? 0) < RATIO_OFFRE) {
      if (jourAlger !== tm.jour && jourAlger !== (tm.jour + 6) % 7) return ecarter('jour'), false;
    }
    return true;
  };
  const programmes = admissibles.filter((c) => {
    const m = marketing.get(c.salonId);
    if (m && !m.programme) return ecarter('salon_hors_programme'), false;
    if (c.politique === 'remplissage') {
      if (!creneaux.has(c.salonId)) return ecarter('sans_creneau'), false;
      if ((remplissage.get(c.salonId) ?? 0) >= REMPLISSAGE_MAX) return ecarter('agenda_rempli'), false;
    }
    if (!auBonMoment(c)) return false;
    // Offre possible : salon qui l'autorise, cliente hésitante ou absente depuis longtemps, pas d'offre
    // chez ce salon depuis 30 jours ni d'offre encore valable ailleurs.
    const hesitante = c.politique === 'panier' || c.politique === 'favori' || c.politique === 'remplissage' || (c.politique === 'retour' && (c.ratio ?? 0) >= RATIO_OFFRE);
    c.remiseMax = m?.remises && hesitante && !offresRecentes.has(`${c.userId}:${c.salonId}`) && !offreActive.has(c.userId) ? m.remiseMax : null;
    return true;
  });

  // Alternative : le salon le plus proche QUI A DE LA PLACE, un seul par demande refusée.
  const altRetenue = new Map<string, Candidat>();
  for (const c of programmes.filter((x) => x.politique === 'alternative')) {
    if (!creneaux.has(c.salonId)) continue;
    const deja = altRetenue.get(c.cleAlt!);
    if (!deja || (c.rangAlt ?? 9) < (deja.rangAlt ?? 9)) altRetenue.set(c.cleAlt!, c);
  }
  const retenus = programmes.filter((c) => c.politique !== 'alternative' || altRetenue.get(c.cleAlt!) === c);
  if (programmes.some((c) => c.politique === 'alternative') && !altRetenue.size) ecarter('sans_creneau');

  // Promotions EN COURS décidées par les pros (offre payante, comme la place de marché).
  const promosParSalon = new Map<string, { serviceIds: string[]; kind: string; value: number }[]>();
  if (retenus.some((c) => c.politique === 'retour' || c.politique === 'favori')) {
    const [promos, plans] = await Promise.all([activePromos().catch(() => []), readAllPlans().catch(() => new Map())]);
    for (const x of promos) if (planRank(plans, x.salonId) >= 1) promosParSalon.set(x.salonId, x.promos);
  }
  for (const c of retenus) {
    const ps = promosParSalon.get(c.salonId);
    if (!ps?.length) continue;
    const p = c.serviceId ? ps.find((x) => x.serviceIds.includes(c.serviceId!)) : ps[0];
    if (p) c.promo = libellePromo(p);
  }

  /* -------- choix par personne */
  const { bras: post, segments } = posteriors(hist);
  const heure = h;
  const contexteDe = (c: Candidat) => ({
    etape: c.etape,
    marche: c.marche,
    langue: c.langue,
    valeur: c.valeur,
    jours: c.jours ?? null,
    visites: c.visites ?? null,
    ratio: c.ratio ?? null,
    heure,
    creneau: creneaux.has(c.salonId) ? 1 : 0,
  });
  const brasDe = (c: Candidat, noms: readonly string[]): Bras[] =>
    noms.map((n) => {
      const base = post.get(`${c.politique}:${n}`) ?? { ...aPriori(n) };
      if (etage === 'predictif' && modele) {
        const p = predire(modele, variables(c.politique, n, contexteDe(c)));
        return { bras: n, a: 1 + p * PSEUDO_MODELE, b: 1 + (1 - p) * PSEUDO_MODELE };
      }
      if (etage === 'contextuel') {
        const moy = base.a / (base.a + base.b);
        const s = segments.get(`${c.politique}:${n}:${segmentDe(c)}`) ?? { s: 0, n: 0 };
        return { bras: n, a: moy * PSEUDO_SEGMENT + s.s, b: (1 - moy) * PSEUDO_SEGMENT + (s.n - s.s) };
      }
      return { bras: n, ...base };
    });
  const parPersonne = new Map<string, { c: Candidat; bras: string; tirage: number; moyenne: number; propension: number; score: number; noms: string[] }>();
  for (const c of retenus) {
    const slot = creneaux.get(c.salonId);
    let noms: string[];
    if (c.politique === 'retour') {
      noms = ['simple'];
      if (slot) noms.push('creneau');
      if (c.promo) noms.push('promo');
    } else if (c.politique === 'favori') {
      if (!slot) {
        ecarter('sans_creneau');
        continue;
      }
      noms = ['creneau'];
      if (c.notes && c.notes >= 3) noms.push('avis');
      if (c.promo) noms.push('promo');
    } else if (c.politique === 'alternative') {
      noms = c.notes && c.notes >= 3 ? [...MOTEUR_BRAS.alternative] : ['creneau'];
    } else if (c.politique === 'remplissage') {
      noms = ['creneau'];
    } else noms = slot && c.jourVise === slot.day && slot.slots.length <= 3 ? [...MOTEUR_BRAS.panier] : ['rappel'];
    // Jamais d'offre en plus d'une promotion du salon sur la même prestation : pas de remises empilées.
    if (c.remiseMax && !c.promo) for (const n of MARKETING_NIVEAUX) if (n >= MARKETING_REMISE_MIN && n <= c.remiseMax) noms.push(`remise${n}`);
    const choix = thompson(brasDe(c, noms));
    const panier = c.valeur > 0 ? c.valeur : 1500;
    // Chiffre NET attendu pour le pro : une réduction se paie, elle doit rapporter plus qu'un rappel.
    const score = choix.tirage * panier * (1 - (pctRemise(choix.bras) ?? 0) / 100);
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
    if (bras === 'creneau' && (c.politique === 'retour' || c.politique === 'remplissage')) {
      const n = parSalonCreneau.get(c.salonId) ?? 0;
      if (n >= MAX_CRENEAU_PAR_SALON) bras = 'simple';
      else parSalonCreneau.set(c.salonId, n + 1);
    }
    const politiqueMode = reglages.politiques[c.politique];
    const temoin = seau(c.userId) < reglages.temoinPct;
    const mode: 'live' | 'shadow' | 'holdout' = politiqueMode === 'live' ? (temoin ? 'holdout' : 'live') : 'shadow';
    const heureSlot = slot?.slots[0] ?? null;
    const remise = pctRemise(bras);
    const finOffre = remise ? new Date(Date.now() + 3_600_000 + MARKETING_OFFRE_JOURS * J).toISOString().slice(0, 10) : null;
    const texte = texteMoteur(c.politique, bras, c.langue, {
      finOffre,
      salon: c.salon,
      prestation: c.prestation,
      jours: c.jours,
      jour: slot?.day ?? null,
      heure: heureSlot,
      libres: slot?.slots.length,
      note: c.note ?? null,
      promo: c.promo ?? null,
      origine: c.origine ?? null,
    });
    const q = new URLSearchParams();
    if (c.serviceId) q.set('service', c.serviceId);
    if (slot) q.set('date', slot.day);
    if (slot && heureSlot && (bras === 'creneau' || bras === 'avis' || bras === 'rarete' || (remise && c.politique !== 'retour'))) q.set('time', heureSlot);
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
        ...contexteDe(c),
        version: MOTEUR_VERSION,
        etage,
        modele: etage === 'predictif' ? (modele?.version ?? null) : null,
        temoin,
        bras: d.noms,
        moyenne: Number(d.moyenne.toFixed(4)),
        creneau: slot ? `${slot.day} ${heureSlot}` : null,
        promo: c.promo ?? null,
        origine: c.origine ?? null,
        remise,
        finOffre,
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
  // Offres ciblées : créées AVANT la notification qui les annonce (seulement pour les envois réels).
  const offres = aEnvoyer
    .filter((d) => typeof d.context.remise === 'number' && d.context.finOffre)
    .map((d) => ({ user_id: d.user_id, salon_id: d.salon_id, decision_id: d.id, pct: d.context.remise as number, valid_until: `${String(d.context.finOffre)}T23:59:59+01:00` }));
  if (offres.length) {
    const o = await db.from('growth_offers').insert(offres);
    if (o.error) throw o.error;
  }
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
  const [statsRes, reglages, dernier, hist, index, actif] = await Promise.all([
    db.rpc('growth_engine_stats', { p_days: days }),
    lireReglagesMoteur(),
    lireTexte(CLE_RESULTAT),
    journal(),
    lireTexte(CLE_MODELES),
    lireTexte(CLE_MODELE_ACTIF),
  ]);
  if (statsRes.error) throw statsRes.error;
  const lignes = (statsRes.data ?? []) as LigneStats[];
  const { bras: post } = posteriors(hist);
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
      const ap = aPriori(nom);
      return { bras: nom, decisions: x.reduce((s, y) => s + Number(y.decisions), 0), closes, realisees: succes, moyenne: (ap.a + succes) / (ap.a + ap.b + closes) };
    });
    // Évaluation hors ligne : que vaudrait « toujours le meilleur bras connu » sur les décisions passées ?
    const logs = hist
      .filter((d) => d.policy === p && d.propensity)
      .map((d) => {
        const dispo = Array.isArray(d.context?.bras) ? (d.context.bras as string[]) : [d.arm];
        const cible = dispo.reduce((best, n) => {
          const m = post.get(`${p}:${n}`) ?? A_PRIORI;
          const mb = post.get(`${p}:${best}`) ?? A_PRIORI;
          return m.a / (m.a + m.b) > mb.a / (mb.a + mb.b) ? n : best;
        }, dispo[0] ?? d.arm);
        return { bras: d.arm, propension: Number(d.propensity), succes: (d.outcome === 'completed' ? 1 : 0) as 0 | 1, choixCible: cible };
      });
    return { politique: p, mode: reglages.politiques[p as MoteurPolitique], live, temoin, ombre, effet, bras, horsLigne: evaluationIPS(logs) };
  });
  const seuils = seuilsAtteints(hist);
  const portes = (Object.keys(MOTEUR_PORTES) as (keyof typeof MOTEUR_PORTES)[]).map((etage) => ({
    etage,
    ...MOTEUR_PORTES[etage],
    atteint: seuils.atteint(etage),
  }));
  const actifV = lireJson<string>(actif);
  const modele = actifV ? lireJson<Modele>(await lireTexte(cleModele(actifV))) : null;
  return {
    reglages,
    politiques,
    portes,
    decisionsReelles: seuils.reelles,
    conversions: seuils.conversions,
    version: MOTEUR_VERSION,
    etage: etageEffectif(reglages.etageMax, seuils.atteint, modele),
    modeleActif: actifV,
    modeles: lireJson<{ version: string; creeLe: string; valide: boolean; mesures: Modele['mesures'] }[]>(index) ?? [],
    dernier: lireJson<ResultatMoteur>(dernier),
  };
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
      etage: x.context.etage ?? null,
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
