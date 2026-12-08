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
  /** État de l'autorisation : `granted` | `denied` | `prompt`. */
  etat(): Promise<{ state: string }>;
  /** Ouvre les réglages de l'application (pour autoriser les contacts à la main). */
  ouvrirReglages(): Promise<{ ouvert: boolean }>;
}
const Natif = isNative() ? registerPlugin<ContactsReaderPlugin>('ContactsReader') : null;

const nettoyer = (xs: (string | null | undefined)[], max: number): string[] =>
  [...new Set(xs.map((x) => (x ?? '').trim()).filter(Boolean))].slice(0, 20).map((x) => x.slice(0, max));

/** Nom et numéros GARDÉS TELS QUE LE RÉPERTOIRE LES DONNE (blancs de bord retirés, rien d'autre). */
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
    out.push({ name: name || (phones[0] ?? ''), phones, emails, source: 'device' });
  }
  return out;
}

/** `absent` = greffon pas (encore) dans l'app compilée ; `refuse` = autorisation refusée. */
type NatifResultat = { contacts: PickedContact[] } | 'absent' | 'refuse';

async function lireNatif(): Promise<NatifResultat> {
  if (!Natif) return 'absent';
  try {
    const r = await Natif.lire();
    return { contacts: normaliser(r.contacts ?? []) };
  } catch (e) {
    const msg = String((e as { message?: string })?.message ?? e ?? '');
    if (/not implemented|unimplemented|not available/i.test(msg)) return 'absent'; // greffon absent → repli web
    if (/REFUSE|REGLAGES|denied|refus/i.test(msg)) return 'refuse'; // autorisation refusée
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
 * `refuse` = autorisation refusée (proposer d'ouvrir les réglages) ;
 * `majApp` = on est dans l'application mais le greffon natif n'y est pas encore (ancienne version
 * installée) → inviter à mettre l'application à jour.
 */
export interface ImportResult {
  contacts: PickedContact[];
  /** Vrai = TOUT le répertoire a été lu (greffon natif) : le carnet peut s'y aligner. Faux = sélection partielle. */
  complet: boolean;
  refuse: boolean;
  majApp: boolean;
}

/**
 * Importe les contacts du téléphone : plein répertoire via le greffon natif quand il est présent,
 * sinon sélecteur du navigateur. Doit être appelée depuis un geste de l'utilisateur. Chaque appel
 * REDEMANDE l'autorisation tant que le téléphone l'accepte ; une fois refusée pour de bon, `refuse`
 * passe à vrai et l'écran propose d'ouvrir les réglages.
 */
export async function importContacts(): Promise<ImportResult> {
  const natif = await lireNatif();
  if (natif === 'refuse') return { contacts: [], complet: false, refuse: true, majApp: false };
  if (natif !== 'absent') return { contacts: natif.contacts, complet: true, refuse: false, majApp: false };
  // Greffon absent : dans l'application = ancienne version (mise à jour nécessaire) ; sur le web = sélecteur.
  if (isNative()) return { contacts: [], complet: false, refuse: false, majApp: true };
  return { contacts: await pickDeviceContacts(), complet: false, refuse: false, majApp: false };
}

/** Ouvre les réglages du téléphone pour autoriser les contacts à la main. Faux si impossible (web). */
export async function ouvrirReglagesContacts(): Promise<boolean> {
  if (!Natif) return false;
  try {
    const r = await Natif.ouvrirReglages();
    return !!r?.ouvert;
  } catch {
    return false;
  }
}

/**
 * État de l'autorisation « contacts » de l'appareil, SANS rien demander.
 * `absent` = pas dans l'application, ou application installée sans le greffon (ancienne version) :
 * rien à proposer. Sinon `granted` | `denied` | `prompt`.
 */
export async function etatContacts(): Promise<'absent' | 'granted' | 'denied' | 'prompt'> {
  if (!Natif) return 'absent';
  try {
    const r = await Natif.etat();
    return r.state === 'granted' ? 'granted' : r.state === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'absent';
  }
}
