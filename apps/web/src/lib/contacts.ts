/**
 * ACCÈS AU RÉPERTOIRE DU TÉLÉPHONE pour le carnet « Mes contacts ».
 *
 * DANS L'APPLICATION (Android / iPhone) — « comme Yassir » : un greffon NATIF maison `ContactsReader`
 * (comme `ReglagesNotifications`, aucun paquet npm à installer) demande l'autorisation système puis
 * reprend TOUT le répertoire d'un coup. Le code natif vit dans les projets Android / iOS ; il n'est
 * présent qu'à partir d'une application COMPILÉE après le 6 déc. 2026. Tant qu'il n'y est pas, l'appel
 * répond « non implémenté » et l'on retombe sur le sélecteur ci-dessous.
 *
 * SUR LE SITE (et en repli) : l'API navigateur « Contact Picker » (`navigator.contacts.select`),
 * disponible dans Chrome Android et la WebView Android — la personne choisit dans la feuille système
 * (elle peut tout sélectionner). Indisponible sur iPhone (WKWebView) et sur ordinateur : on ajoute
 * alors les contacts à la main.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

const isNative = (): boolean => Capacitor.isNativePlatform();

/** Une ligne de carnet prête pour l'API (`importContactsSchema`). */
export interface PickedContact {
  name: string;
  phones: string[];
  emails: string[];
  source: 'device';
}

// ---------------------------------------------------------------------------------------------
// Greffon natif (plein répertoire après autorisation système)
// ---------------------------------------------------------------------------------------------
interface ContactNatif {
  name?: string | null;
  phones?: string[] | null;
  emails?: string[] | null;
}
interface ContactsReaderPlugin {
  /** Demande l'autorisation puis rend TOUT le répertoire. Rejette « REFUSE » si l'utilisateur refuse. */
  lire(): Promise<{ contacts: ContactNatif[] }>;
}
const Natif = isNative() ? registerPlugin<ContactsReaderPlugin>('ContactsReader') : null;

const nettoyer = (xs: (string | null | undefined)[], max: number): string[] =>
  [...new Set(xs.map((x) => (x ?? '').trim()).filter(Boolean))].slice(0, 20).map((x) => x.slice(0, max));

function normaliser(bruts: ContactNatif[]): PickedContact[] {
  const vus = new Set<string>();
  const out: PickedContact[] = [];
  for (const c of bruts) {
    const name = (c.name ?? '').trim().slice(0, 120);
    const phones = nettoyer(c.phones ?? [], 120);
    const emails = nettoyer(c.emails ?? [], 160);
    if (!name && phones.length === 0) continue;
    const cle = `${name}|${phones.join(',')}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    out.push({ name: name || phones[0], phones, emails, source: 'device' });
  }
  return out;
}

/**
 * Lecture native. Rend `null` quand le greffon n'est pas (encore) dans l'application compilée — on
 * retombe alors sur le sélecteur web. Un refus de l'utilisateur rend un tableau vide (rien importé).
 */
async function lireNatif(): Promise<PickedContact[] | null> {
  if (!Natif) return null;
  try {
    const r = await Natif.lire();
    return normaliser(r.contacts ?? []);
  } catch (e) {
    const msg = String((e as { message?: string })?.message ?? e ?? '');
    if (/not implemented|unimplemented|not available/i.test(msg)) return null; // greffon absent → repli
    if (/REFUSE|denied|refus/i.test(msg)) return []; // autorisation refusée : rien, sans erreur
    throw e;
  }
}

// ---------------------------------------------------------------------------------------------
// Sélecteur web (Contact Picker)
// ---------------------------------------------------------------------------------------------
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

/** Le navigateur sait-il ouvrir le sélecteur de contacts ? */
export function canPickContacts(): boolean {
  return manager() !== null;
}

async function pickDeviceContacts(): Promise<PickedContact[]> {
  const m = manager();
  if (!m) return [];
  let props = ['name', 'tel', 'email'];
  if (m.getProperties) {
    try {
      const dispo = await m.getProperties();
      props = props.filter((p) => dispo.includes(p));
      if (!props.includes('name')) props.unshift('name');
    } catch {
      /* liste par défaut */
    }
  }
  let bruts: ContactInfo[] = [];
  try {
    bruts = await m.select(props, { multiple: true });
  } catch {
    return [];
  }
  return normaliser(
    bruts.map((c) => ({ name: c.name?.find((n) => n && n.trim()) ?? '', phones: c.tel ?? [], emails: c.email ?? [] })),
  );
}

// ---------------------------------------------------------------------------------------------
// Entrées utilisées par l'écran « Mes contacts »
// ---------------------------------------------------------------------------------------------
/** Peut-on proposer l'import depuis le téléphone ? (natif, ou sélecteur du navigateur) */
export function canImportContacts(): boolean {
  return isNative() || canPickContacts();
}

/**
 * Importe les contacts du téléphone : plein répertoire via le greffon natif quand il est présent,
 * sinon sélecteur du navigateur. Doit être appelée depuis un geste de l'utilisateur.
 */
export async function importContacts(): Promise<PickedContact[]> {
  const natif = await lireNatif();
  if (natif !== null) return natif;
  return pickDeviceContacts();
}
