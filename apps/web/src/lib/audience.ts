/**
 * MESURE D'AUDIENCE ANONYME (8 déc. 2026, demande du propriétaire) — lue dans l'administration
 * (`/admin/statistiques`). Serveur : `POST /v1/t`, `apps/api/src/lib/audience.ts`, migration 0072.
 *
 * Ce qui part : le CHEMIN NORMALISÉ de la page (`/s/:slug/reserver/quand`, jamais le nom du salon ni
 * un identifiant), le temps passé, les étapes franchies (`etape('reserve')`…), la provenance de la
 * session (réseau, moteur, lien direct), le type d'appareil, la langue et l'application. Deux
 * identifiants tirés AU HASARD : l'appareil (`vid`, gardé sur l'appareil) et la session (`sid`,
 * 30 min sans activité). Jamais de compte, de nom, de numéro ni d'adresse.
 *
 * Envoi par lots (toutes les 15 s, et quand la page passe en arrière-plan, `keepalive`) : rien ne
 * ralentit la navigation, une erreur réseau est ignorée. L'administration n'est jamais mesurée.
 */
import { env } from '@/lib/env';
import { getLocale } from '@/i18n';
import { APPLI, NATIF } from '@/lib/flavor';

type Ev = { k: 'view' | 'leave' | 'step'; p: string; s?: string; d?: number; t: number };

const SESSION_MS = 30 * 60_000;
const file: Ev[] = [];
let pageCourante: { p: string; t: number } | null = null;
let minuterie: number | undefined;

const hasard = () => {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (x) => x.toString(36).padStart(2, '0')).join('').slice(0, 20);
};

function lire(cle: string, stock: Storage): string | null {
  try {
    return stock.getItem(cle);
  } catch {
    return null;
  }
}
function ecrire(cle: string, v: string, stock: Storage) {
  try {
    stock.setItem(cle, v);
  } catch {
    /* navigation privée : identifiant en mémoire seulement */
  }
}

let vidMemoire: string | null = null;
function vid(): string {
  const v = lire('salondz:a:v', localStorage) ?? vidMemoire ?? hasard();
  vidMemoire = v;
  ecrire('salondz:a:v', v, localStorage);
  return v;
}

/** Identifiant de cet appareil, repris par le bouclier anti-fraude (`lib/appareil.ts`). */
export const identifiantVisiteur = (): string => vid();

/** Session : renouvelée après 30 min sans activité ; sa provenance est fixée à son ouverture. */
let sessionMemoire: { id: string; src: string; vu: number } | null = null;
function session(): { id: string; src: string } {
  let s = sessionMemoire;
  if (!s) {
    try {
      s = JSON.parse(lire('salondz:a:s', sessionStorage) ?? 'null');
    } catch {
      s = null;
    }
  }
  const now = Date.now();
  if (!s || now - s.vu > SESSION_MS) s = { id: hasard(), src: provenance(), vu: now };
  s.vu = now;
  sessionMemoire = s;
  ecrire('salondz:a:s', JSON.stringify(s), sessionStorage);
  return s;
}

/** D'où vient la visite : paramètre de campagne, réseau, moteur de recherche, sinon direct. */
function provenance(): string {
  if (NATIF) return 'appli';
  try {
    const q = new URLSearchParams(location.search);
    const src = (q.get('source') ?? q.get('src') ?? q.get('utm_source') ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
    if (src) return src === 'ig' ? 'instagram' : src;
    const ua = navigator.userAgent;
    const ref = document.referrer;
    const host = ref ? new URL(ref).hostname : '';
    if (/instagram/i.test(ua) || /instagram\./.test(host)) return 'instagram';
    if (/FBAN|FBAV/i.test(ua) || /facebook\.|fb\.com/.test(host)) return 'facebook';
    if (/tiktok/i.test(ua) || /tiktok\./.test(host)) return 'tiktok';
    if (/snapchat/i.test(ua) || /snapchat\./.test(host)) return 'snapchat';
    if (/whatsapp/.test(host) || /WhatsApp/i.test(ua)) return 'whatsapp';
    if (/google\./.test(host)) return 'google';
    if (/bing\.|yahoo\.|duckduckgo\./.test(host)) return 'moteur';
    if (/youtube\./.test(host)) return 'youtube';
    if (host && !/salondz\.com$/.test(host)) return 'site';
  } catch {
    /* lecture impossible */
  }
  return 'direct';
}

function appareil(): 'mobile' | 'tablette' | 'ordinateur' {
  const w = Math.min(window.screen?.width ?? innerWidth, innerWidth);
  if (/iPad|Tablet/i.test(navigator.userAgent) || (w >= 700 && 'ontouchstart' in window && w < 1100)) return 'tablette';
  return w < 700 ? 'mobile' : 'ordinateur';
}

function envoyer() {
  window.clearTimeout(minuterie);
  minuterie = undefined;
  if (!file.length) return;
  const lot = file.splice(0, 50);
  const now = Date.now();
  const s = session();
  const corps = JSON.stringify({
    vid: vid(),
    sid: s.id,
    app: NATIF ? (APPLI === 'pro' ? 'pro' : 'client') : 'site',
    lang: getLocale(),
    device: appareil(),
    src: s.src,
    events: lot.map((e) => ({ k: e.k, p: e.p, s: e.s, d: e.d, a: Math.min(3_600_000, Math.max(0, now - e.t)) })),
  });
  try {
    void fetch(`${env.apiUrl}/v1/t`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps, keepalive: true, credentials: 'omit' }).catch(() => {});
  } catch {
    /* jamais bloquant */
  }
  if (file.length) planifier();
}

function planifier() {
  if (minuterie === undefined) minuterie = window.setTimeout(envoyer, 15_000);
}

function pousser(e: Ev) {
  if (e.p.startsWith('/admin')) return;
  file.push(e);
  if (file.length >= 40) envoyer();
  else planifier();
}

/** Page quittée : le temps passé dessus (au plus une heure). */
function quitter() {
  if (!pageCourante) return;
  const d = Math.min(3_600_000, Date.now() - pageCourante.t);
  if (d >= 500) pousser({ k: 'leave', p: pageCourante.p, d, t: Date.now() });
  pageCourante = null;
}

let ecoute = false;
function ecouter() {
  if (ecoute) return;
  ecoute = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      const p = pageCourante?.p;
      quitter();
      envoyer();
      // Au retour, la même page recommence à compter.
      if (p) pageCourante = { p, t: Number.POSITIVE_INFINITY };
    } else if (pageCourante && pageCourante.t === Number.POSITIVE_INFINITY) {
      pageCourante.t = Date.now();
    }
  });
}

/** Page affichée. `page` = chemin NORMALISÉ (voir `cheminNormalise`). */
export function vuePage(page: string) {
  if (page.startsWith('/admin')) return;
  if (pageCourante?.p === page) return;
  ecouter();
  quitter();
  session();
  pageCourante = { p: page, t: Date.now() };
  pousser({ k: 'view', p: page, t: Date.now() });
}

/** Étape franchie : `reserve`, `recherche`, `inscription`, `inscription_pro`, `salon_cree`. */
export function etape(nom: string) {
  pousser({ k: 'step', p: pageCourante?.p ?? location.pathname, s: nom, t: Date.now() });
  envoyer();
}

/**
 * Chemin normalisé : chaque paramètre de la route remplacé par son nom (`/s/:slug`, `/:lien`),
 * pour ne jamais envoyer un nom de salon ni un identifiant.
 */
export function cheminNormalise(pathname: string, params: Record<string, string | undefined>): string {
  let p = pathname;
  for (const [k, v] of Object.entries(params)) {
    if (!v || k === '*') continue;
    p = p.split('/').map((seg) => (seg === v || decodeURIComponent(seg) === v ? `:${k}` : seg)).join('/');
  }
  // Ce qui reste d'identifiant (route attrapée par « * ») est masqué aussi.
  p = p.replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/:id');
  // Lien court d'un salon (`salondz.com/<lien>`, route `/:slug`).
  if (p === '/:slug') p = '/:lien';
  return p.slice(0, 120) || '/';
}
