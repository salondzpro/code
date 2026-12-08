/**
 * Numéros algériens : mobiles 05/06/07 + 8 chiffres (Mobilis/Djezzy/Ooredoo),
 * fixes 0[2-4] + 7/8 chiffres. Format E.164 : +213XXXXXXXXX.
 */
export const DZ_COUNTRY_CODE = '+213';
/**
 * Numéro algérien, AVEC ou SANS le 0 du début (17 nov. 2026, demande du propriétaire) : « 0661 23 45 67 »,
 * « 661 23 45 67 », « +213 661 23 45 67 » et « 00213… » sont tous acceptés, puis ramenés à +213….
 */
export const DZ_PHONE_REGEX = /^(?:\+213|00213|0)?([5-7]\d{8}|[2-4]\d{7,8})$/;

/** Normalise vers E.164 (+213…). Retourne null si invalide. */
export function normalizeDZPhone(input: string): string | null {
  const cleaned = input.replace(/[\s.\-()]/g, '');
  const m = cleaned.match(DZ_PHONE_REGEX);
  if (!m) return null;
  return `${DZ_COUNTRY_CODE}${m[1]}`;
}

// ---------------------------------------------------------------------------------------------
// COMPARAISON DE NUMÉROS DE TOUS PAYS (carnet « Mes contacts », client ET pro)
//
// `phoneKey` ne sert QU'À COMPARER : elle ne modifie jamais ce qui est stocké ou affiché. Un numéro
// du répertoire reste tel que le téléphone l'a donné ; seule sa CLÉ de comparaison est normalisée.
// Elle ne force jamais +213 : un numéro qui porte son indicateur (+33, 0033, +1…) le garde.
// ---------------------------------------------------------------------------------------------

/** Indicatifs pays courants (sans le +), pour reconnaître l'indicatif d'un numéro international. */
const CALLING_CODES = [
  '1', '7', '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44', '45', '46', '47', '48',
  '49', '52', '55', '60', '61', '62', '90', '212', '213', '216', '218', '220', '221', '222', '223', '224', '225',
  '226', '227', '228', '229', '230', '234', '249', '351', '352', '353', '358', '961', '962', '963', '964', '965',
  '966', '968', '971', '972', '973', '974',
].sort((a, b) => b.length - a.length);

/** Pays où l'on écrit « +CC (0) N… » : le 0 national tombe quand on met l'indicatif. */
const TRUNK_ZERO_CODES = new Set(['31', '32', '33', '41', '43', '44', '49', '90', '212', '213', '216', '961', '962', '971']);

/** Indicatif (sans +) d'un numéro E.164 ou international (« +33612345678 » → « 33 »), sinon null. */
export function callingCodeOf(e164: string | null | undefined): string | null {
  const d = (e164 ?? '').replace(/\D/g, '');
  if (!d || !(e164 ?? '').trim().startsWith('+')) return null;
  return CALLING_CODES.find((c) => d.startsWith(c)) ?? null;
}

/**
 * Clé de comparaison internationale `+<chiffres>` d'un numéro, ou null s'il n'en est pas un.
 *  - « +33 6 12 34 56 78 », « 0033 6 12… » → `+33612345678` (l'indicatif est respecté, jamais remplacé) ;
 *  - « +213 (0) 661 23 45 67 » → `+213661234567` ;
 *  - sans indicatif (« 0661 23 45 67 », « 661234567 ») → celui de `defaultCc` (pays de la personne
 *    qui tient le carnet, 213 si inconnu) : c'est une HYPOTHÈSE de comparaison, la valeur n'est pas touchée ;
 *  - déjà international mais sans « + » (« 213661234567 », « 33612345678 ») → reconnu, 11 chiffres et plus.
 */
export function phoneKey(input: string | null | undefined, defaultCc = '213'): string | null {
  const raw = (input ?? '').split(/[;,#]|\b(?:ext|poste)\b/i)[0] ?? '';
  const s = raw.replace(/[^\d+]/g, '');
  if (!s) return null;
  let d: string;
  if (s.startsWith('+')) d = s.replace(/\+/g, '');
  else if (s.startsWith('00')) d = s.slice(2);
  else if (s.startsWith('0')) d = defaultCc + s.slice(1);
  else if (s.length >= 11) d = s; // déjà « indicatif + numéro » sans le plus
  else d = defaultCc + s;
  d = d.replace(/\+/g, '');
  // « +213 (0) 6… » / « +33 06… » : le 0 national qui suit l'indicatif est retiré.
  const cc = CALLING_CODES.find((c) => d.startsWith(c));
  if (cc && TRUNK_ZERO_CODES.has(cc) && d[cc.length] === '0') d = cc + d.slice(cc.length + 1);
  if (d.length < 7 || d.length > 15 || d.startsWith('0')) return null;
  return `+${d}`;
}

/** Même personne pour le téléphone ? Compare les clés, pas le texte. */
export function samePhone(a: string | null | undefined, b: string | null | undefined, defaultCc = '213'): boolean {
  const ka = phoneKey(a, defaultCc);
  return ka !== null && ka === phoneKey(b, defaultCc);
}

/** Numéro pour un lien WhatsApp (`wa.me/<chiffres>`), indicatif respecté ; null si illisible. */
export function whatsappDigits(input: string | null | undefined, defaultCc = '213'): string | null {
  return phoneKey(input, defaultCc)?.slice(1) ?? null;
}

/** Affichage local : +213661234567 -> "06 61 23 45 67". */
export function formatDZPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = e164.match(/^\+213(\d{8,9})$/);
  if (!m) return e164;
  const local = `0${m[1]}`;
  return local.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}

/**
 * Anciens numéros de démonstration (application mobile, scripts `check:*`) : ils ouvrent les comptes
 * de `DEMO_ACCOUNTS` (`demo.ts`) avec le code fixe. Les nouveaux accès se font par adresse e-mail.
 */
import { DEMO_LOGIN_CODE, DEMO_PHONE_ALIASES } from './demo';
export const TEST_LOGIN_CODE = DEMO_LOGIN_CODE;

/** Le numéro (E.164) est-il un ancien numéro de démonstration ? */
export function isTestPhone(e164: string | null | undefined): boolean {
  return !!e164 && Object.prototype.hasOwnProperty.call(DEMO_PHONE_ALIASES, e164);
}
