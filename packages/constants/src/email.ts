/**
 * ADRESSE E-MAIL TAPÉE SUR UN TÉLÉPHONE (11 déc. 2026, incident : une pro inscrite depuis un iPhone
 * a reçu « Données invalides » sur une adresse qui paraissait parfaite).
 *
 * Les claviers et les suggestions glissent des caractères INVISIBLES (espace de largeur nulle,
 * espace insécable, trait d'union conditionnel, marque de direction), une espace au milieu, un point
 * final, une virgule à la place d'un point ou un accent. L'écran les laissait passer, le serveur les
 * refusait. UNE fonction, appliquée par l'écran AVANT la preuve anti-robots et par le serveur avant le
 * contrôle : les deux voient la même adresse.
 */
/** Plages de caractères invisibles (codes Unicode) : espace insécable, largeur nulle, directions… */
const plage = (de: number, a = de) => `${String.fromCharCode(de)}-${String.fromCharCode(a)}`;
const INVISIBLES = new RegExp(`[${plage(0x09, 0x0d)} ${[plage(0xad), plage(0x180e), plage(0x200b, 0x200f), plage(0x2028, 0x202f), plage(0x205f, 0x206f), plage(0x3000), plage(0xfeff)].join('')}]`, 'g');
const ACCENTS = new RegExp(`[${plage(0x300, 0x36f)}]`, 'g');

export function nettoyerEmail(saisie: string): string {
  return (saisie ?? '')
    .normalize('NFKC') // ＠ pleine chasse, ligatures → caractères simples
    .normalize('NFD')
    .replace(ACCENTS, '') // accent posé par la correction automatique (« é » → « e »)
    .replace(INVISIBLES, '')
    .replace(/,/g, '.')
    .replace(/^mailto:/i, '')
    .replace(/\.{2,}/g, '.')
    .replace(/\.+$/, '')
    .replace(/\.@|@\./g, '@')
    .toLowerCase();
}

/** Même contrôle que le serveur (format de zod 3) : ce qui passe ici passe là-bas. */
const FORMAT = /^(?!\.)(?!.*\.\.)([a-z0-9_'+\-.]*)[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i;

export function emailValide(adresse: string): boolean {
  return FORMAT.test(adresse);
}
