/**
 * IDENTITÉ DE L'APPAREIL pour le bouclier anti-fraude (11 déc. 2026, serveur `lib/appareils.ts`,
 * migration 0082). Chaque requête à l'API porte `X-Salondz-Device` :
 *   n=  identifiant natif du module de mise à jour (`CapacitorUpdater.getDeviceId`) — trousseau
 *       iPhone / stockage Android : il SURVIT à la désinstallation de l'application ;
 *   v=  identifiant du navigateur (le même que la mesure d'audience, `salondz:a:v`) ;
 *   f=  empreinte matérielle : écran, densité, processeurs, mémoire, fuseau, langue, carte graphique,
 *       système. Identique dans Safari, Chrome, Salon DZ et Salon DZ Pro d'un même téléphone (rien
 *       du navigateur n'y entre) — le serveur ne s'en sert qu'avec une adresse IP déjà vue.
 *
 * Calculé une fois, en arrière-plan : la première requête part sans attendre ce qui manque encore.
 */
import { identifiantVisiteur } from './audience';

let natif: string | null = null;
let empreinte: string | null = null;
let pret: Promise<void> | null = null;

const propre = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

async function sha(s: string): Promise<string> {
  try {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(h).slice(0, 12), (x) => x.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return `x${(h >>> 0).toString(16)}${s.length.toString(16)}`;
  }
}

function carteGraphique(): string {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl') ?? c.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return `${String(r)}|${gl.getParameter(gl.MAX_TEXTURE_SIZE)}`;
  } catch {
    return '';
  }
}

/** Système seulement (« iPhone OS 18_7 », « Android 14; SM-A546B »), jamais le navigateur. */
function systeme(): string {
  const ua = navigator.userAgent;
  const ios = ua.match(/(iPhone|iPad)[^;]*;[^)]*OS ([\d_]+)/);
  if (ios) return `${ios[1]} ${ios[2]}`;
  const and = ua.match(/Android [^;)]+(;[^;)]*)?/);
  if (and) return and[0].replace(/; wv$/, '').trim();
  return (navigator as { platform?: string }).platform ?? '';
}

async function calculer() {
  try {
    const s = window.screen;
    const n = navigator as Navigator & { deviceMemory?: number };
    const parts = [
      `${Math.min(s.width, s.height)}x${Math.max(s.width, s.height)}`,
      window.devicePixelRatio,
      s.colorDepth,
      n.hardwareConcurrency ?? '',
      n.deviceMemory ?? '',
      n.maxTouchPoints ?? '',
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      systeme(),
      carteGraphique(),
    ];
    empreinte = await sha(parts.join('~'));
  } catch {
    /* sans empreinte */
  }
  try {
    const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) {
      const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
      const r = await Promise.race([
        CapacitorUpdater.getDeviceId(),
        new Promise<null>((ok) => setTimeout(() => ok(null), 3000)),
      ]);
      if (r?.deviceId) natif = propre(r.deviceId);
    }
  } catch {
    /* application sans le module : identifiant du navigateur seul */
  }
}

/** Démarre le calcul (au chargement) ; les requêtes suivantes portent tout. */
export function preparerAppareil(): Promise<void> {
  pret ??= calculer();
  return pret;
}

/** Valeur de `X-Salondz-Device`. Attend au plus 1,5 s le premier calcul. */
export async function enteteAppareil(): Promise<string> {
  await Promise.race([preparerAppareil(), new Promise((ok) => setTimeout(ok, 1500))]);
  const parts: string[] = [];
  if (natif) parts.push(`n=${natif}`);
  try {
    const v = propre(identifiantVisiteur());
    if (v) parts.push(`v=${v}`);
  } catch {
    /* stockage fermé */
  }
  if (empreinte) parts.push(`f=${empreinte}`);
  return parts.join(';');
}

// ─── Appareil bloqué ──────────────────────────────────────────────────────────────────────────────

const CLE = 'salondz:appareil:bloque';
export const EVT_BLOQUE = 'salondz:appareil-bloque';

export function appareilBloque(): boolean {
  try {
    return localStorage.getItem(CLE) === '1';
  } catch {
    return false;
  }
}

export function marquerBloque(oui: boolean) {
  try {
    if (oui) localStorage.setItem(CLE, '1');
    else localStorage.removeItem(CLE);
  } catch {
    /* rien */
  }
  window.dispatchEvent(new CustomEvent(EVT_BLOQUE, { detail: oui }));
}
