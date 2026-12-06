/**
 * ACCÈS AU RÉPERTOIRE DU TÉLÉPHONE pour le carnet « Mes contacts ».
 *
 * On passe par l'API navigateur « Contact Picker » (`navigator.contacts.select`), disponible dans la
 * WebView Android de l'application (Chrome, origine sécurisée `https://localhost`) et dans Chrome
 * Android sur le site. Elle ouvre la FEUILLE SYSTÈME où la personne choisit elle-même ses contacts
 * (elle peut tout sélectionner) : c'est le seul accès qui ne demande ni greffon natif ni nouvelle
 * compilation, et il reste respectueux (rien n'est lu sans que la personne ait coché).
 *
 * Non disponible sur iPhone (WKWebView) ni sur ordinateur : `canPickContacts()` répond alors faux et
 * l'écran bascule sur la saisie manuelle. Le jour où le propriétaire validera une compilation, on
 * pourra ajouter le greffon natif `@capacitor-community/contacts` pour importer tout le répertoire
 * d'un geste — l'écran et l'API serveur sont déjà prêts à le recevoir.
 */

/** Forme (partielle) de l'API Contact Picker — absente des types du DOM. */
interface ContactInfo {
  name?: string[];
  tel?: string[];
  email?: string[];
}
interface ContactsManagerLike {
  select(props: string[], opts?: { multiple?: boolean }): Promise<ContactInfo[]>;
  getProperties?(): Promise<string[]>;
}

function manager(): ContactsManagerLike | null {
  const nav = navigator as Navigator & { contacts?: ContactsManagerLike };
  if (typeof window === 'undefined') return null;
  if (!('contacts' in nav) || !('ContactsManager' in window)) return null;
  return nav.contacts ?? null;
}

/** Le téléphone sait-il ouvrir le sélecteur de contacts ? */
export function canPickContacts(): boolean {
  return manager() !== null;
}

/** Une ligne de carnet prête pour l'API (`importContactsSchema`). */
export interface PickedContact {
  name: string;
  phones: string[];
  emails: string[];
  source: 'device';
}

/**
 * Ouvre la feuille système et rend les contacts choisis, nettoyés. Doit être appelée depuis un geste
 * de l'utilisateur (toucher), sinon le navigateur refuse. Un refus ou une fermeture rend un tableau
 * vide. Les doublons exacts (même nom + mêmes numéros) sont retirés.
 */
export async function pickDeviceContacts(): Promise<PickedContact[]> {
  const m = manager();
  if (!m) return [];
  let props = ['name', 'tel', 'email'];
  // Certains téléphones n'exposent pas « email » : on ne demande que ce qui est supporté.
  if (m.getProperties) {
    try {
      const dispo = await m.getProperties();
      props = props.filter((p) => dispo.includes(p));
      if (!props.includes('name')) props.unshift('name');
    } catch {
      /* on garde la liste par défaut */
    }
  }
  let bruts: ContactInfo[] = [];
  try {
    bruts = await m.select(props, { multiple: true });
  } catch {
    // Refus, feuille fermée, ou appel hors geste : rien à importer.
    return [];
  }
  const nettoyer = (xs: (string | undefined)[]): string[] =>
    [...new Set(xs.map((x) => (x ?? '').trim()).filter(Boolean))].slice(0, 20);

  const vus = new Set<string>();
  const out: PickedContact[] = [];
  for (const c of bruts) {
    const name = (c.name?.find((n) => n && n.trim()) ?? '').trim().slice(0, 120);
    const phones = nettoyer(c.tel ?? []).map((t) => t.slice(0, 120));
    const emails = nettoyer(c.email ?? []).map((e) => e.slice(0, 160));
    // Un contact sans nom NI numéro n'a aucune valeur dans le carnet.
    if (!name && phones.length === 0) continue;
    const cle = `${name}|${phones.join(',')}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    out.push({ name: name || phones[0]!, phones, emails, source: 'device' });
  }
  return out;
}
