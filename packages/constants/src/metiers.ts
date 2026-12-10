/**
 * MÉTIERS DE L'INSCRIPTION PRO (9 déc. 2026, planche « Votre métier » validée par le propriétaire).
 *
 * Le métier choisi à l'étape 3 décide des PRESTATIONS proposées et des SPÉCIALITÉS du salon (celles des
 * prestations cochées, écrites à la mise en ligne). Trois prestations de départ au plus, prises dans le
 * référentiel `SERVICE_TEMPLATES` (nom, prix, durée) — jamais inventées : `prestationsDuMetier` lève une
 * erreur si un nom n'y figure pas, et le test de `packages/constants` le vérifie pour chaque métier.
 * « Autres métiers de beauté » : rien de proposé ni coché d'office, la pro écrit sa première prestation.
 * Les identifiants sont ceux des campagnes (`METIERS_CAMPAGNE`) : l'abandon se lit par métier.
 */
import { SERVICE_TEMPLATES, type ServiceTemplate } from './serviceTemplates';
import type { CategoryId, Market } from './categories';
import type { MetierCampagne } from './acquisition';

export interface MetierPro {
  id: MetierCampagne;
  /** Libellé français (traduit à l'affichage). */
  nom: string;
  /** Icône du vocabulaire des spécialités (`SpecialtiesGrid`). */
  icon: 'hand' | 'scissors' | 'eye' | 'flower' | 'brush' | 'palette' | 'sparkles' | 'gem';
  /** Spécialités dont les prestations sont proposées. Vide pour « Autres ». */
  categories: CategoryId[];
  /** Prestations de départ, cochées d'office (noms exacts du référentiel). */
  depart: string[];
}

const AUTRES = (): MetierPro => ({ id: 'autres', nom: 'Autres métiers de beauté', icon: 'sparkles', categories: [], depart: [] });

export const METIERS_PRO: Record<Market, MetierPro[]> = {
  women: [
    { id: 'onglerie', nom: 'Onglerie', icon: 'hand', categories: ['ongles', 'manucure'] as CategoryId[], depart: ['Pose gel', 'Remplissage gel', 'Vernis semi-permanent'] },
    { id: 'coiffure', nom: 'Coiffure', icon: 'scissors', categories: ['coiffure-lissage'] as CategoryId[], depart: ['Coupe femme', 'Brushing', 'Coloration femme'] },
    { id: 'cils', nom: 'Cils et sourcils', icon: 'eye', categories: ['cils', 'sourcils'] as CategoryId[], depart: ['Extensions de cils cil à cil', 'Remplissage cils', 'Restructuration des sourcils'] },
    { id: 'esthetique', nom: 'Esthétique', icon: 'flower', categories: ['soins', 'epilation', 'laser'] as CategoryId[], depart: ['Soin du visage', 'Nettoyage de peau', 'Épilation visage'] },
    { id: 'maquillage', nom: 'Maquillage', icon: 'palette', categories: ['maquillage'] as CategoryId[], depart: ['Maquillage soirée', 'Maquillage mariée'] },
    { id: 'perceuse', nom: 'Perceuse', icon: 'gem', categories: ['piercing'] as CategoryId[], depart: ['Piercing oreille', 'Piercing nez', 'Piercing nombril'] },
    AUTRES(),
  ],
  men: [
    { id: 'barbier', nom: 'Barbier', icon: 'brush', categories: ['coiffure', 'barbe'] as CategoryId[], depart: ['Coupe homme', 'Coupe + barbe', 'Taille de barbe'] },
    { id: 'coiffure', nom: 'Coiffure', icon: 'scissors', categories: ['coiffure', 'lissage', 'coloration-meches', 'tresses'] as CategoryId[], depart: ['Coupe homme', 'Dégradé', 'Coupe enfant'] },
    { id: 'esthetique', nom: 'Esthétique', icon: 'flower', categories: ['soins-peau'] as CategoryId[], depart: ['Nettoyage de peau', 'Masque visage', 'Gommage + masque'] },
    AUTRES(),
  ],
};

export const metiersPour = (market: Market): MetierPro[] => METIERS_PRO[market] ?? METIERS_PRO.women;
export const metierPro = (market: Market, id: string | null | undefined): MetierPro | null => metiersPour(market).find((m) => m.id === id) ?? null;

export interface PrestationType extends ServiceTemplate {
  categoryId: CategoryId;
}

/** Prestations d'un métier : celles de départ (cochées d'office) puis les autres, toutes du référentiel. */
export function prestationsDuMetier(m: MetierPro): { depart: PrestationType[]; autres: PrestationType[] } {
  const toutes: PrestationType[] = [];
  const vus = new Set<string>();
  for (const c of m.categories)
    for (const tpl of SERVICE_TEMPLATES[c] ?? []) {
      if (vus.has(tpl.name)) continue;
      vus.add(tpl.name);
      toutes.push({ ...tpl, categoryId: c });
    }
  const depart = m.depart.map((n) => {
    const p = toutes.find((x) => x.name === n);
    if (!p) throw new Error(`Prestation de départ absente du référentiel : ${m.id} / ${n}`);
    return p;
  });
  return { depart, autres: toutes.filter((x) => !m.depart.includes(x.name)) };
}
