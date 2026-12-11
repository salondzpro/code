/**
 * RÉSEAUX SOCIAUX DU PRO (11 déc. 2026, demande du propriétaire).
 *
 * Les comptes sont ceux de l'atelier des étiquettes (`label_socials:<salon>`, un seul endroit) ;
 * s'y ajoute le réglage de la PAGE publique (`reseaux_page:<salon>`) : afficher ou non (affiché par
 * défaut) et QUEL réseau, un seul. `demande` = la fenêtre de fin d'inscription a déjà été montrée.
 */
export const RESEAUX_PAGE = ['instagram', 'snapchat'] as const;
export type ReseauPage = (typeof RESEAUX_PAGE)[number];

/** Réglage complet, côté pro (`GET/PUT /v1/pro/reseaux`). */
export interface ReseauxPro {
  instagram: string;
  snapchat: string;
  /** Bouton affiché sur la page du salon (vrai par défaut). */
  visible: boolean;
  /** Réseau mis en avant sur la page (un seul). */
  reseau: ReseauPage;
  /** La fenêtre de fin d'inscription a déjà été proposée. */
  demande: boolean;
}

/** Ce que voit la cliente (`GET /v1/salons/:id/reseau`), ou `null`. */
export interface ReseauPublic {
  reseau: ReseauPage;
  compte: string;
  url: string;
}

export const RESEAU_COMPTE_MAX = 30;

/**
 * Nom d'utilisateur nettoyé : on accepte « @nom », un lien collé (instagram.com/nom, snapchat.com/add/nom)
 * ou le nom seul. Lettres, chiffres, point, tiret bas et tiret seulement.
 */
export function nettoyerCompte(brut: string): string {
  let s = (brut ?? '').trim();
  const lien = s.match(/(?:instagram\.com|snapchat\.com\/add|snapchat\.com)\/+([^/?#\s]+)/i);
  if (lien?.[1]) s = lien[1];
  return s
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, RESEAU_COMPTE_MAX);
}

export function lienReseau(reseau: ReseauPage, compte: string): string {
  const c = encodeURIComponent(nettoyerCompte(compte));
  return reseau === 'instagram' ? `https://www.instagram.com/${c}/` : `https://www.snapchat.com/add/${c}`;
}

/** Le réseau montré sur la page : celui choisi s'il est rempli, sinon l'autre ; rien si masqué ou vide. */
export function reseauAffiche(r: Pick<ReseauxPro, 'instagram' | 'snapchat' | 'visible' | 'reseau'>): ReseauPublic | null {
  if (!r.visible) return null;
  const ordre: ReseauPage[] = r.reseau === 'snapchat' ? ['snapchat', 'instagram'] : ['instagram', 'snapchat'];
  for (const reseau of ordre) {
    const compte = nettoyerCompte(r[reseau]);
    if (compte) return { reseau, compte, url: lienReseau(reseau, compte) };
  }
  return null;
}
