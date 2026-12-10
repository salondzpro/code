/**
 * PROVENANCE DES INSCRIPTIONS (23 nov. 2026, lancement marketing) : un lien de campagne
 * (`salondz.com/salons?src=tiktok&c=bf-pros`) est retenu sur l'appareil, puis compté quand la
 * personne s'INSCRIT — on sait quel réseau et quelle campagne amènent des comptes, sans rien
 * savoir de la personne. Compteurs dans `app_settings` (`acq_stats`), lus dans `/admin/marketing`.
 */
export const ACQ_SOURCES = ['instagram', 'tiktok', 'snapchat', 'facebook', 'whatsapp', 'youtube', 'qr', 'flyer', 'autre'] as const;
export type AcqSource = (typeof ACQ_SOURCES)[number];

/** Normalise une valeur de `?src=` / `utm_source=` ; `null` si vide. */
export function normaliserSource(v: string | null | undefined): AcqSource | null {
  const s = (v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'ig' || s.includes('instagram')) return 'instagram';
  if (s === 'tt' || s.includes('tiktok')) return 'tiktok';
  if (s === 'snap' || s.includes('snapchat')) return 'snapchat';
  if (s === 'fb' || s.includes('facebook') || s === 'meta') return 'facebook';
  if (s === 'wa' || s.includes('whatsapp')) return 'whatsapp';
  if (s === 'yt' || s.includes('youtube')) return 'youtube';
  if (s === 'qr') return 'qr';
  if (s.includes('flyer') || s.includes('affiche')) return 'flyer';
  return 'autre';
}

/**
 * CAMPAGNES PROFESSIONNELLES (9 déc. 2026, demande du propriétaire) — UNE convention pour toutes les pubs :
 *   https://salondz.com/?source=<réseau>&c=<métier>[-<variante>]   (salondz.com direct depuis le 10 déc. 2026 ;
 *   les anciens liens /app?source= y renvoient toujours)
 * réseau ∈ RESEAUX_PRO, métier ∈ METIERS_CAMPAGNE (ex. `?source=tiktok&c=onglerie-v2`). La page /app retient
 * la provenance (premier contact, 30 jours), l'inscription la garde sur le COMPTE (`user_metadata.acq`), d'où
 * coût par inscription / salon créé / salon publié et délai clic → publication, par réseau et par métier.
 * PANGLE EXCLU (9 déc. 2026) : 33 % de clics accidentels, 0 action sur 6 438 sessions — toute campagne TikTok
 * pro se crée avec l'emplacement « TikTok » SEUL.
 */
export const RESEAUX_PRO = ['tiktok', 'instagram', 'facebook', 'snapchat'] as const;
export const METIERS_CAMPAGNE = ['onglerie', 'coiffure', 'cils', 'esthetique', 'barbier', 'maquillage', 'perceuse', 'autres'] as const;
export type MetierCampagne = (typeof METIERS_CAMPAGNE)[number];
export const METIER_CAMPAGNE_NOM: Record<MetierCampagne, string> = {
  onglerie: 'Onglerie',
  coiffure: 'Coiffure',
  cils: 'Cils et sourcils',
  esthetique: 'Esthétique',
  barbier: 'Barbier',
  maquillage: 'Maquillage',
  perceuse: 'Perceuse',
  autres: 'Autres métiers',
};

/** Le métier visé par une campagne (`onglerie-v2`, `pros-barbier`…), sinon `null`. */
export function metierDeCampagne(c: string | null | undefined): MetierCampagne | null {
  const mots = (c ?? '').toLowerCase().split(/[^a-z]+/);
  return METIERS_CAMPAGNE.find((m) => mots.includes(m)) ?? (mots.includes('barbiers') ? 'barbier' : null);
}

/** Lien officiel d'une campagne pro. */
export const lienCampagnePro = (reseau: string, metier: string, variante = '') =>
  `https://salondz.com/?source=${encodeURIComponent(reseau)}&c=${encodeURIComponent(metier + (variante ? `-${variante}` : ''))}`;

/** Campagne nettoyée telle qu'elle est enregistrée (minuscules, chiffres, tirets ; 40 caractères). */
export const campagnePropre = (c: string | null | undefined) => (c ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
