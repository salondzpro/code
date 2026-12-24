/**
 * MODE DÉGRADÉ (24 déc. 2026) — réseau algérien : lent, coupé, revenu.
 *
 * 1) COPIE SUR L'APPAREIL des rendez-vous déjà vus (agenda, demandes, « Mes rendez-vous »), du salon et du
 *    profil : l'écran s'ouvre tout de suite, même sans réseau, puis se met à jour. Jamais les
 *    disponibilités ni les prix : on ne réserve pas sur une information périmée.
 *    Propre au compte (`uid` dans la clé), effacée à la déconnexion, jamais écrite quand un
 *    administrateur pilote un salon ni en démonstration.
 * 2) RÉSEAU PERDU PENDANT UNE LECTURE : ce qu'on avait reste affiché, avec un message, au lieu d'une page
 *    d'erreur. Relu dès le retour du réseau.
 * 3) FILE D'ATTENTE des gestes du professionnel (confirmer, terminer, absent, annuler, vu). Chaque geste
 *    garde sa clé d'idempotence : rejoué dix fois, le serveur l'exécute une fois. Une RÉSERVATION n'y
 *    entre jamais : on n'annonce pas un créneau que personne n'a tenu.
 */
import type { QueryClient, QueryFunctionContext, Query } from '@tanstack/react-query';
import { ApiError, type ActionEnAttente } from '@salondz/api-client';
import { isDemo } from '@/demo/session';
import { actingAsToken } from './actingAs';

const COPIE = 'salondz:copie:';
const FILE = 'salondz:file:';
const VERSION = 1;
const AGE_MAX = 7 * 86_400_000;
const TAILLE_MAX = 1_500_000;

type Avis = 'copie' | 'garde' | 'envoye' | { refus: string };
const ecouteurs = new Set<(a: Avis) => void>();
export const surAvis = (f: (a: Avis) => void) => {
  ecouteurs.add(f);
  return () => void ecouteurs.delete(f);
};
const dire = (a: Avis) => ecouteurs.forEach((f) => f(a));

/** Ce qui se garde : rendez-vous, blocages, salon du pro, profil. Rien d'autre. */
function gardable(cle: readonly unknown[]): boolean {
  const [a, b] = cle;
  if (a === 'booking') return cle.length === 2;
  if (a === 'me') return cle.length === 1 || b === 'bookings';
  return a === 'pro' && (b === 'bookings' || b === 'booking' || b === 'blocks' || (b === 'salon' && cle.length === 2));
}

let compte: string | null = null;
const permis = () => !!compte && !isDemo() && !actingAsToken();

const effacer = (prefixe: string, sauf?: string) => {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(prefixe) && k !== sauf) localStorage.removeItem(k);
  } catch {
    /* stockage interdit */
  }
};

interface Copie {
  v: number;
  q: { k: readonly unknown[]; d: unknown; t: number }[];
}

/** Session connue : on remet à l'écran ce que CE compte avait vu, puis on suit ses lectures. */
export function ouvrirCopie(qc: QueryClient, uid: string): void {
  if (compte === uid) return;
  // Autre compte sans déconnexion (retour Google / Apple) : rien de l'ancien ne passe au nouveau.
  if (compte) qc.clear();
  compte = uid;
  effacer(COPIE, COPIE + uid);
  effacer(FILE, FILE + uid);
  if (!permis()) return;
  try {
    const c = JSON.parse(localStorage.getItem(COPIE + uid) ?? 'null') as Copie | null;
    if (c?.v === VERSION)
      for (const { k, d, t } of c.q)
        if (Date.now() - t < AGE_MAX && !qc.getQueryState(k)?.data) {
          qc.setQueryData(k, d, { updatedAt: t });
          // TOUJOURS relue, même vieille de dix secondes : prise pour fraîche, une application rouverte
          // dans la minute n'affichait pas le rendez-vous arrivé pendant qu'elle était fermée.
          qc.getQueryCache().find({ queryKey: k, exact: true })?.invalidate();
        }
  } catch {
    effacer(COPIE);
  }
  void envoyerFile(qc);
}

/** Déconnexion : rien ne reste sur l'appareil. */
export function fermerCopie(): void {
  compte = null;
  effacer(COPIE);
  effacer(FILE);
}

function ecrire(qc: QueryClient): void {
  if (!permis()) return;
  const q: Copie['q'] = [];
  let taille = 0;
  const vues = qc
    .getQueryCache()
    .getAll()
    .filter((x) => x.state.data !== undefined && gardable(x.queryKey) && Date.now() - x.state.dataUpdatedAt < AGE_MAX)
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  for (const x of vues) {
    const e = { k: x.queryKey, d: x.state.data, t: x.state.dataUpdatedAt };
    taille += JSON.stringify(e).length;
    if (taille > TAILLE_MAX) break;
    q.push(e);
  }
  if (!q.length) return;
  try {
    localStorage.setItem(COPIE + compte, JSON.stringify({ v: VERSION, q } satisfies Copie));
  } catch {
    effacer(COPIE); // stockage plein : mieux vaut aucune copie qu'une copie figée
  }
}

/** Lectures servies par la copie pendant une coupure : à relire dès que le réseau répond. */
const aRelire = new Set<string>();

/** Fiche jamais ouverte, réseau coupé : le rendez-vous est déjà dans une liste vue (même forme). */
function dansUneListe(ctx: QueryFunctionContext): unknown {
  const [a, b, c] = ctx.queryKey;
  const [liste, id] = a === 'pro' && b === 'booking' ? [['pro', 'bookings'], c] : a === 'booking' ? [['me', 'bookings'], b] : [null, null];
  if (!liste || typeof id !== 'string') return undefined;
  type Page = { items?: { id?: string }[] };
  for (const [, d] of ctx.client.getQueriesData<Page & { pages?: Page[] }>({ queryKey: liste }))
    for (const p of d?.pages ?? [d]) {
      const vu = Array.isArray(p?.items) && p.items.find((x) => x?.id === id);
      if (vu) return vu;
    }
  return undefined;
}

/** Option `persister` de TanStack Query : entoure CHAQUE lecture, sans toucher aux écrans. */
export async function lireOuGarder(
  lire: (ctx: QueryFunctionContext) => unknown,
  ctx: QueryFunctionContext,
  query: Query,
): Promise<unknown> {
  try {
    const d = await lire(ctx);
    aRelire.delete(query.queryHash);
    return d;
  } catch (err) {
    const coupe = err instanceof ApiError && err.status === 0;
    if (!coupe || !gardable(query.queryKey)) throw err;
    const connu = query.state.data ?? dansUneListe(ctx);
    if (connu === undefined) throw err;
    aRelire.add(query.queryHash);
    dire('copie');
    return connu;
  }
}

// ------------------------------------------------------------------ File d'attente
/** Au-delà, le serveur a oublié la clé (24 h) : l'action ne se rejoue plus. */
const DUREE_FILE = 20 * 3_600_000;
const DIFFERABLE = /^\/(pro\/bookings\/(seen|[0-9a-f-]{36}\/(status|cancel|seen))|me\/notifications\/read)$/;
const DISCRET = /seen$|\/read$/;

type Gardee = ActionEnAttente & { le: number };
const lireFile = (): Gardee[] => {
  try {
    return (JSON.parse(localStorage.getItem(FILE + compte) ?? '[]') as Gardee[]).filter((a) => Date.now() - a.le < DUREE_FILE);
  } catch {
    return [];
  }
};
const poserFile = (f: Gardee[]): boolean => {
  try {
    if (f.length) localStorage.setItem(FILE + compte, JSON.stringify(f));
    else localStorage.removeItem(FILE + compte);
    return true;
  } catch {
    return false;
  }
};

export function garderAction(a: ActionEnAttente): boolean {
  if (!permis() || a.method !== 'POST' || !DIFFERABLE.test(a.path)) return false;
  const file = lireFile();
  const corps = JSON.stringify(a.body);
  // Second appui sur le même geste : déjà gardé, avec sa première clé.
  if (!file.some((x) => x.path === a.path && JSON.stringify(x.body) === corps) && !poserFile([...file, { ...a, le: Date.now() }])) return false;
  if (!DISCRET.test(a.path)) dire('garde');
  plusTard();
  return true;
}

/** Réseau qui clignote sans que le système l'annonce : essais de plus en plus espacés, seulement tant que la file n'est pas vide. */
const ESPACES = [3_000, 8_000, 20_000, 60_000];
let rang = 0;
let prochain: ReturnType<typeof setTimeout> | null = null;
let relancer: () => void = () => {};
function plusTard(): void {
  if (prochain) return;
  prochain = setTimeout(() => {
    prochain = null;
    if (document.visibilityState === 'visible') relancer();
  }, ESPACES[Math.min(rang++, ESPACES.length - 1)]);
}

let envoi = false;
let rejouer: ((a: ActionEnAttente) => Promise<unknown>) | null = null;

/** Dans l'ordre des gestes. Coupé de nouveau : le reste attend. Refusé par le serveur : on le dit. */
async function envoyerFile(qc: QueryClient): Promise<void> {
  if (envoi || !rejouer || !permis()) return;
  envoi = true;
  const pour = compte;
  let partis = 0;
  try {
    for (let a = lireFile()[0]; a && compte === pour && permis(); a = lireFile()[0]) {
      const cle = a.cle;
      try {
        await rejouer(a);
        if (!DISCRET.test(a.path)) partis++;
      } catch (err) {
        const s = err instanceof ApiError ? err.status : 0;
        if (s === 0 || s === 401 || s === 429 || s >= 500 || (err as ApiError).code === 'IDEMPOTENCY_IN_PROGRESS') break;
        if (!DISCRET.test(a.path)) dire({ refus: (err as ApiError).message });
      }
      if (compte !== pour) return;
      poserFile(lireFile().filter((x) => x.cle !== cle));
    }
  } finally {
    envoi = false;
    if (compte !== pour || !lireFile().length) rang = 0;
    else plusTard();
  }
  if (partis) {
    dire('envoye');
    void qc.invalidateQueries({ queryKey: ['pro'] });
  }
}

/** Au démarrage : suit le cache et le réseau. Aucune minuterie périodique : on écoute. */
export function demarrerHorsLigne(qc: QueryClient, envoyer: (a: ActionEnAttente) => Promise<unknown>): void {
  rejouer = envoyer;
  relancer = () => void envoyerFile(qc);
  let attente: ReturnType<typeof setTimeout> | null = null;
  qc.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.action.type !== 'success' || !gardable(e.query.queryKey)) return;
    // Une lecture vient d'aboutir : le réseau est revenu, même si le système ne l'a pas annoncé.
    if (!e.action.manual && !aRelire.has(e.query.queryHash) && (aRelire.size || lireFile().length)) retour();
    attente ??= setTimeout(() => {
      attente = null;
      ecrire(qc);
    }, 2_000);
  });
  const retour = () => {
    void envoyerFile(qc);
    const hashes = new Set(aRelire);
    aRelire.clear();
    if (hashes.size) void qc.invalidateQueries({ predicate: (q) => hashes.has(q.queryHash) });
  };
  window.addEventListener('online', retour);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') retour();
    else if (attente) {
      clearTimeout(attente);
      attente = null;
      ecrire(qc);
    }
  });
}
