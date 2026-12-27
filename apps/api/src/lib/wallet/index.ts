/**
 * CARTES WALLET (11 déc. 2026, demande du propriétaire) — la carte de fidélité d'une cliente chez un
 * salon, dans Apple Wallet (et Google Wallet quand le compte émetteur sera ouvert, voir `google.ts`).
 *
 * Ce que porte la carte, TOUJOURS recalculé (rien n'est copié) :
 *   - le programme du salon (`lib/loyalty.ts`) : tampons ou points dans le bandeau, cadeau ;
 *   - le prochain rendez-vous chez ce salon (la carte remonte sur l'écran verrouillé à son heure) ;
 *   - le dernier message du salon (« Message du salon », notification sur l'écran verrouillé) ;
 *   - le salon lui-même (la carte remonte quand on passe devant) ;
 *   - un QR code : `salondz.com/carte/<numéro>` — scanné par le pro, il ouvre la fiche de la cliente.
 *
 * MISE À JOUR : après tout changement qui peut toucher la carte (`walletAfterBooking`, programme du
 * salon, message), on recalcule son contenu ; si son EMPREINTE a changé, `updated_at` avance et les
 * appareils inscrits reçoivent une notification APNs vide (certificat du type de carte) ; Wallet
 * redemande alors la carte à `routes/wallet.ts`. Une carte inchangée ne réveille personne.
 * Tout est best-effort : une erreur ici ne bloque jamais un rendez-vous.
 */
import http2 from 'node:http2';
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import {
  loyaltyCondition,
  loyaltyHeadline,
  loyaltyReward,
  loyaltyState,
  promoExpiresAt,
  promoValid,
  shortSalonPath,
  type LoyaltyProgram,
} from '@salondz/constants';
import { config } from '../../config';
import { db } from '../supabase';
import { parLots } from '../parLots';
import { readLoyalty } from '../loyalty';
import { themeCourant } from '../theme';
import { buildPkpass, type PassSigner } from './pkpass';
import { ecrivable, strip, type StripInput } from './strip';
import { chargerLogo } from './logo';
import { WALLET_IMAGES } from './images';
import { APPLE_WWDR_G4 } from './wwdr';

export const PASS_TYPE_ID = process.env.WALLET_PASS_TYPE_ID ?? 'pass.dz.salondz.fidelite';
const TEAM_ID = process.env.WALLET_TEAM_ID ?? process.env.APNS_TEAM_ID ?? '';

/** PEM tel quel ou en base64 (à préférer sur Render), comme `APNS_KEY`. */
function pem(raw: string | undefined): string | null {
  if (!raw) return null;
  const v = raw.includes('-----BEGIN') ? raw.replace(/\\n/g, '\n') : Buffer.from(raw, 'base64').toString('utf8');
  return v.includes('-----BEGIN') ? v : null;
}
const CERT = pem(process.env.WALLET_PASS_CERT);
const KEY = pem(process.env.WALLET_PASS_KEY);
const signer: PassSigner | null = CERT && KEY && TEAM_ID ? { cert: CERT, key: KEY, wwdr: APPLE_WWDR_G4 } : null;
export const appleWalletEnabled = signer !== null;

/** Origine publique de l'API (adresse du service web dans la carte). */
const apiOrigin = () => (config.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 8090}`).replace(/\/$/, '');
const webOrigin = () => config.webUrl.replace(/\/$/, '');
/** Adresse affichée sans protocole : `salondz.com/<lien>`. */
const sansProtocole = (u: string) => u.replace(/^https?:\/\//, '');

// --------------------------------------------------------------------------------- la carte en base
export interface PassRow {
  id: string;
  serial: string;
  auth_token: string;
  salon_id: string;
  user_id: string;
  content_hash: string | null;
  updated_at: string;
}
const COLS = 'id, serial, auth_token, salon_id, user_id, content_hash, updated_at';

/** Numéro de carte : 12 caractères sans ambiguïté (ni 0/O ni 1/I), lisibles au comptoir. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function newSerial(): string {
  return [...randomBytes(12)].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}
export const formatSerial = (s: string) => s.match(/.{1,4}/g)!.join(' ');

/** La carte d'une cliente chez un salon, créée au besoin. */
export async function ensurePass(salonId: string, userId: string): Promise<PassRow> {
  const found = await db.from('wallet_passes').select(COLS).eq('salon_id', salonId).eq('user_id', userId).maybeSingle();
  if (found.error) throw found.error;
  if (found.data) return found.data as PassRow;
  const ins = await db
    .from('wallet_passes')
    .insert({ serial: newSerial(), auth_token: randomBytes(24).toString('base64url'), salon_id: salonId, user_id: userId })
    .select(COLS)
    .single();
  if (ins.error) {
    // Deux appels simultanés : l'autre a gagné, on relit sa carte.
    const again = await db.from('wallet_passes').select(COLS).eq('salon_id', salonId).eq('user_id', userId).maybeSingle();
    if (again.data) return again.data as PassRow;
    throw ins.error;
  }
  return ins.data as PassRow;
}

/** Les numéros de carte d'une cliente chez plusieurs salons, créés au besoin (« Mes cartes fidélité »). */
export async function ensureSerials(userId: string, salonIds: string[]): Promise<Map<string, string>> {
  const lire = async () => {
    const r = await db.from('wallet_passes').select('salon_id, serial').eq('user_id', userId);
    if (r.error) throw r.error;
    return new Map((r.data ?? []).map((x) => [x.salon_id as string, x.serial as string]));
  };
  const connus = await lire();
  const neufs = salonIds.filter((id) => !connus.has(id));
  if (neufs.length === 0) return connus;
  const ins = await db.from('wallet_passes').upsert(
    neufs.map((salon_id) => ({ serial: newSerial(), auth_token: randomBytes(24).toString('base64url'), salon_id, user_id: userId })),
    { onConflict: 'salon_id,user_id', ignoreDuplicates: true },
  );
  if (ins.error) throw ins.error;
  return lire();
}

export async function passBySerial(serial: string): Promise<PassRow | null> {
  const r = await db.from('wallet_passes').select(COLS).eq('serial', serial).maybeSingle();
  if (r.error) throw r.error;
  return (r.data as PassRow) ?? null;
}

// --------------------------------------------------------------------------------- le contenu
interface SalonInfo {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  logoUrl: string | null;
}

export interface PassContent {
  salon: SalonInfo;
  holder: string;
  serial: string;
  program: LoyaltyProgram | null;
  /** Passages / points (programme à tampons ou à points). */
  progress: number;
  threshold: number;
  gift: boolean;
  giftExpiresAt: string | null;
  /** Code promo encore valable (programme « code promo »). */
  code: string | null;
  codeUntil: string | null;
  next: { startsAt: string; label: string } | null;
  message: { text: string; at: string } | null;
  /** Décor saisonnier du bandeau. */
  saison: 'fetes' | null;
}

const MESSAGE_KEY = (salonId: string) => `wallet_message:${salonId}`;
/** Un message du salon reste sur la carte 30 jours. */
const MESSAGE_DAYS = 30;

export async function readSalonMessage(salonId: string): Promise<{ text: string; at: string } | null> {
  const r = await db.from('app_settings').select('value').eq('key', MESSAGE_KEY(salonId)).maybeSingle();
  if (r.error || !r.data?.value) return null;
  try {
    const m = JSON.parse(r.data.value as string) as { text?: string; at?: string };
    if (!m.text || !m.at) return null;
    if (Date.now() - new Date(m.at).getTime() > MESSAGE_DAYS * 86_400_000) return null;
    return { text: m.text, at: m.at };
  } catch {
    return null;
  }
}

/** « sam. 13 déc. · 10:30 », heure d'Alger. */
export function rdvLabel(iso: string): string {
  const d = new Date(iso);
  const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Algiers' }).format(d);
  const heure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' }).format(d);
  return `${jour} · ${heure}`;
}
const dateCourte = (iso: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Africa/Algiers' }).format(new Date(iso));

export async function passContent(pass: PassRow): Promise<PassContent> {
  const [salonR, profR, program, visitsR, nextR, message] = await Promise.all([
    db.from('salons').select('id, name, slug, address, city, lat, lng, logo_url').eq('id', pass.salon_id).single(),
    db.from('profiles').select('full_name').eq('id', pass.user_id).maybeSingle(),
    readLoyalty(pass.salon_id),
    db
      .from('bookings')
      .select('starts_at, price_da')
      .eq('salon_id', pass.salon_id)
      .eq('client_id', pass.user_id)
      .eq('status', 'completed')
      .eq('source', 'online')
      .order('starts_at', { ascending: true })
      .limit(500),
    db
      .from('bookings')
      .select('starts_at')
      .eq('salon_id', pass.salon_id)
      .eq('client_id', pass.user_id)
      .in('status', ['pending', 'confirmed'])
      .gt('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: true })
      .limit(1),
    readSalonMessage(pass.salon_id),
  ]);
  if (salonR.error) throw salonR.error;
  const s = salonR.data;
  const salon: SalonInfo = {
    id: s.id as string,
    name: s.name as string,
    slug: s.slug as string,
    address: (s.address as string) ?? null,
    city: (s.city as string) ?? null,
    lat: (s.lat as number) ?? null,
    lng: (s.lng as number) ?? null,
    logoUrl: (s.logo_url as string) ?? null,
  };
  const actif = program.enabled ? program : null;
  let progress = 0;
  let gift = false;
  let giftExpiresAt: string | null = null;
  if (actif && actif.mode !== 'promo') {
    const st = loyaltyState(
      actif,
      (visitsR.data ?? []).map((r) => ({ at: r.starts_at as string, amount: Number(r.price_da) || 0 })),
    );
    progress = st.progress;
    gift = st.giftAvailable;
    giftExpiresAt = st.giftExpiresAt;
  }
  let code: string | null = null;
  let codeUntil: string | null = null;
  if (actif?.mode === 'promo' && promoValid(actif) && actif.code) {
    const used = await db.from('app_settings').select('key').eq('key', `promo_use:${pass.salon_id}:${actif.code}:${pass.user_id}`).maybeSingle();
    if (!used.data) {
      code = actif.code;
      codeUntil = promoExpiresAt(actif);
    }
  }
  const nextAt = (nextR.data?.[0]?.starts_at as string) ?? null;
  return {
    salon,
    holder: ((profR.data?.full_name as string) ?? '').trim(),
    serial: pass.serial,
    program: actif,
    progress,
    threshold: actif?.threshold ?? 0,
    gift,
    giftExpiresAt,
    code,
    codeUntil,
    next: nextAt ? { startsAt: nextAt, label: rdvLabel(nextAt) } : null,
    message,
    saison: await saisonWallet(),
  };
}

/** Ce qui se voit : son empreinte décide s'il faut réveiller les appareils. */
export function contentHash(c: PassContent): string {
  const visible = {
    n: c.salon.name,
    a: c.salon.address,
    h: c.holder,
    p: c.program ? loyaltyHeadline(c.program) + (loyaltyCondition(c.program) ?? '') + c.program.giftMonths : null,
    g: [c.progress, c.threshold, c.gift, c.giftExpiresAt],
    c: [c.code, c.codeUntil],
    r: c.next?.startsAt ?? null,
    m: c.message?.at ?? null,
    v: PASS_DESIGN,
    s: c.saison,
    // Absent sans logo : l'empreinte de ces cartes, inchangées, ne bouge pas.
    ...(c.salon.logoUrl ? { l: c.salon.logoUrl } : {}),
  };
  return createHash('sha256').update(JSON.stringify(visible)).digest('hex').slice(0, 32);
}
/** À augmenter quand l'apparence de la carte change : toutes les cartes se redemandent. */
const PASS_DESIGN = 4;
/** À augmenter pour que le cron relise UNE fois toutes les cartes (seules celles qui changent sont poussées). */
const PASS_TOURNEE = 2;

/**
 * DÉCOR DES FÊTES (11 déc. 2026, demande du propriétaire : « un peu de Noël ») : flocons, éclats dorés
 * et « Bonnes fêtes » sur le bandeau. Il suit le THÈME DE SAISON choisi par le super admin (/admin/theme,
 * `lib/theme.ts`) : automatique (1er déc. → 7 janv.), original ou Noël. Le cron, et l'enregistrement du
 * réglage, redessinent toutes les cartes quand le thème actif change (`walletSaison`).
 */
export async function saisonWallet(): Promise<'fetes' | null> {
  return (await themeCourant()) === 'noel' ? 'fetes' : null;
}

/** Le thème actif a changé depuis le dernier passage → toutes les cartes se redessinent. */
export async function walletSaison(log: FastifyBaseLogger): Promise<number> {
  const now = `${(await saisonWallet()) ?? 'aucune'}:${PASS_TOURNEE}`;
  const k = 'wallet_saison';
  const r = await db.from('app_settings').select('value').eq('key', k).maybeSingle();
  if (r.data?.value === now) return 0;
  // Posé AVANT le travail : deux passages rapprochés (cron + réglage) ne redessinent pas deux fois.
  await db.from('app_settings').upsert({ key: k, value: now, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  const salons = await db.from('wallet_passes').select('salon_id').limit(10000);
  if (salons.error) throw salons.error;
  let n = 0;
  for (const s of new Set((salons.data ?? []).map((x) => x.salon_id as string))) n += await refreshSalonPasses(log, s);
  return n;
}

// --------------------------------------------------------------------------------- Apple : pass.json
// Couleurs de la VITRINE (11 déc. 2026, demande du propriétaire) : fond gris très clair raccordé au
// bandeau, encre pour les valeurs, gris de la vitrine pour les libellés.
const ENCRE = 'rgb(29, 29, 32)'; // --color-ink
const GRIS = 'rgb(110, 110, 118)'; // --vitrine-texte
const FOND = 'rgb(246, 246, 248)'; // = fond du bandeau (strip.ts)
const dateMois = (iso: string) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Algiers' }).format(new Date(iso));

/** Ce que dit le bandeau : le salon à l'encre, le cadeau en gris. */
function bandeau(c: PassContent): StripInput {
  const p = c.program;
  // La phrase grise dit ce qu'il RESTE à faire (« Plus que 2 visites pour −20 % ») : c'est elle qui
  // fait revenir. Programme pas encore commencé : la règle du salon. Cadeau gagné : ce qu'il donne et
  // la condition du salon ; sa date limite est un champ de la carte.
  let subtitle = 'Carte de fidélité';
  const reste = c.threshold - c.progress;
  const cond = p ? loyaltyCondition(p) : null;
  if (p && c.gift) subtitle = cond ? `${loyaltyReward(p)} sur votre visite ${cond}` : `${loyaltyReward(p)} sur votre prochaine visite`;
  else if (p && p.mode === 'visits') subtitle = c.progress === 0 ? loyaltyHeadline(p) : reste === 1 ? `Plus qu’une visite pour ${loyaltyReward(p)}` : `Plus que ${reste} visites pour ${loyaltyReward(p)}`;
  else if (p && p.mode === 'points') subtitle = c.progress === 0 ? loyaltyHeadline(p) : `Plus que ${reste} points pour ${loyaltyReward(p)}`;
  else if (p && c.code) subtitle = `${loyaltyReward(p)} avec votre code${cond ? ` ${cond}` : ''}`;
  return {
    title: ecrivable(c.salon.name) ? c.salon.name : 'Carte de fidélité',
    // `formatDA` sépare les milliers par une espace insécable, absente de l'atlas (« −1?000?DA »).
    subtitle: subtitle.replace(/[\u00a0\u202f]/g, ' '),
    mode: p && p.mode !== 'promo' ? p.mode : null,
    threshold: c.threshold,
    progress: c.progress,
    gift: c.gift,
    saison: c.saison,
  };
}

export function applePassJson(c: PassContent, pass: PassRow) {
  const lien = `${webOrigin()}${shortSalonPath(c.salon.slug)}`;
  const p = c.program;
  // En-tête : la progression ; sa notification seulement tant que le cadeau n'est pas gagné
  // (le cadeau a la sienne, champ `reward`). Wallet lit le `changeMessage` de la NOUVELLE carte.
  const header =
    p && p.mode !== 'promo'
      ? {
          key: 'progress',
          label: c.gift ? 'CADEAU' : p.mode === 'points' ? 'POINTS' : 'VISITES',
          value: c.gift ? 'Gagné' : `${c.progress}/${c.threshold}`,
          ...(c.gift ? {} : { changeMessage: p.mode === 'points' ? 'Vos points : %@' : 'Visite enregistrée : %@' }),
          textAlignment: 'PKTextAlignmentRight',
        }
      : c.code
        ? { key: 'progress', label: 'CODE', value: c.code, textAlignment: 'PKTextAlignmentRight' }
        : null;
  // DEUX champs sous le bandeau : Wallet les écrit plus grand quand ils ne se partagent pas la ligne.
  const secondary: object[] = [{ key: 'next', label: 'PROCHAIN RENDEZ-VOUS', value: c.next?.label ?? 'À réserver' }];
  // Un cadeau ou un code en cours : sa date limite prend la place du titulaire, qui passe au dos.
  const limite = c.gift ? c.giftExpiresAt : c.code ? c.codeUntil : null;
  if (limite) secondary.push({ key: 'until', label: 'VALABLE JUSQU’AU', value: dateMois(limite), textAlignment: 'PKTextAlignmentRight' });
  else if (c.holder) secondary.push({ key: 'holder', label: 'TITULAIRE', value: c.holder, textAlignment: 'PKTextAlignmentRight' });
  const back: object[] = [
    // Le message du salon : son changement s'affiche sur l'écran verrouillé.
    { key: 'news', label: 'Message du salon', value: c.message?.text ?? '—', changeMessage: '%@' },
  ];
  if (p) {
    const cond = loyaltyCondition(p);
    back.push({
      key: 'reward',
      label: c.gift ? 'Cadeau gagné' : 'Votre cadeau',
      value: c.gift ? `${loyaltyReward(p)}${cond ? ` ${cond}` : ''}${c.giftExpiresAt ? `, jusqu’au ${dateCourte(c.giftExpiresAt)}` : ''}` : c.code ? `${loyaltyReward(p)} avec le code ${c.code}${c.codeUntil ? `, jusqu’au ${dateCourte(c.codeUntil)}` : ''}` : loyaltyHeadline(p),
      ...(c.gift ? { changeMessage: 'Cadeau débloqué : %@' } : {}),
    });
    back.push({
      key: 'rules',
      label: 'Programme fidélité',
      value: p.mode === 'promo' ? `${loyaltyHeadline(p)}${cond ? `, ${cond}` : ''}. Une fois par cliente.` : `${loyaltyHeadline(p)}${cond ? `, ${cond}` : ''}. Seuls les rendez-vous réservés sur Salon DZ et terminés comptent. Cadeau valable ${p.giftMonths} mois.`,
    });
  }
  back.push({ key: 'book', label: 'Réserver', value: sansProtocole(lien), attributedValue: `<a href="${lien}">${sansProtocole(lien)}</a>` });
  if (c.salon.address || c.salon.city) back.push({ key: 'address', label: 'Adresse', value: [c.salon.address, c.salon.city].filter(Boolean).join(', ') });
  if (limite && c.holder) back.push({ key: 'holder', label: 'Titulaire', value: c.holder });
  back.push({ key: 'number', label: 'N° de carte', value: formatSerial(c.serial) });
  back.push({ key: 'cards', label: 'Mes cartes', value: 'salondz.com/fidelite', attributedValue: `<a href="${webOrigin()}/fidelite">salondz.com/fidelite</a>` });

  const json: Record<string, unknown> = {
    formatVersion: 1,
    passTypeIdentifier: PASS_TYPE_ID,
    teamIdentifier: TEAM_ID,
    serialNumber: pass.serial,
    authenticationToken: pass.auth_token,
    webServiceURL: `${apiOrigin()}/v1/wallet/apple`,
    organizationName: c.salon.name,
    description: `Carte de fidélité ${c.salon.name}`,
    foregroundColor: ENCRE,
    labelColor: GRIS,
    backgroundColor: FOND,
    sharingProhibited: true,
    barcodes: [{ format: 'PKBarcodeFormatQR', message: `${webOrigin()}/carte/${pass.serial}`, messageEncoding: 'iso-8859-1', altText: formatSerial(pass.serial) }],
    storeCard: {
      headerFields: header ? [header] : [],
      primaryFields: [],
      secondaryFields: secondary,
      auxiliaryFields: [],
      backFields: back,
    },
  };
  // Le logo dit « SALON DZ » ; le nom du salon est dans le bandeau. Un nom que la police de la
  // vitrine ne sait pas écrire (arabe) reste à côté du logo, dans la police du téléphone.
  if (!ecrivable(c.salon.name)) json.logoText = c.salon.name;
  if (c.salon.lat != null && c.salon.lng != null) {
    json.locations = [{ latitude: c.salon.lat, longitude: c.salon.lng, relevantText: c.gift ? `Votre cadeau vous attend chez ${c.salon.name}` : `Votre carte ${c.salon.name}` }];
    json.maxDistance = 300;
  }
  if (c.next) json.relevantDate = c.next.startsAt;
  return json;
}

async function images(c: PassContent): Promise<Record<string, Buffer>> {
  const out: Record<string, Buffer> = {};
  for (const [n, b64] of Object.entries(WALLET_IMAGES)) out[n] = Buffer.from(b64, 'base64');
  const s: StripInput = { ...bandeau(c), logo: await chargerLogo(c.salon.logoUrl) };
  out['strip.png'] = strip(s, 1);
  out['strip@2x.png'] = strip(s, 2);
  out['strip@3x.png'] = strip(s, 3);
  return out;
}
/** Le fichier .pkpass d'une carte (contenu recalculé à l'instant). */
export async function applePkpass(pass: PassRow): Promise<{ file: Buffer; content: PassContent }> {
  if (!signer) throw new Error('Apple Wallet non configuré');
  const content = await passContent(pass);
  return { file: buildPkpass(applePassJson(content, pass), await images(content), signer), content };
}

// --------------------------------------------------------------------------------- notifications APNs
let apns: http2.ClientHttp2Session | null = null;
function apnsSession(): http2.ClientHttp2Session {
  if (apns && !apns.closed && !apns.destroyed) return apns;
  // Les mises à jour de cartes s'authentifient par le CERTIFICAT du type de carte (TLS mutuel).
  const s = http2.connect('https://api.push.apple.com', { cert: CERT!, key: KEY! });
  s.on('error', () => {
    apns = null;
  });
  s.on('close', () => {
    apns = null;
  });
  s.setTimeout(60_000, () => s.close());
  apns = s;
  return s;
}

function pushOne(token: string): Promise<{ status: number; reason?: string }> {
  return new Promise((resolve, reject) => {
    const body = Buffer.from('{}');
    const req = apnsSession().request({
      ':method': 'POST',
      ':path': `/3/device/${token}`,
      'apns-topic': PASS_TYPE_ID,
      'content-type': 'application/json',
      'content-length': body.length,
    });
    let status = 0;
    let raw = '';
    req.setTimeout(10_000, () => req.close(http2.constants.NGHTTP2_CANCEL));
    req.on('response', (h) => {
      status = Number(h[':status'] ?? 0);
    });
    req.on('data', (d: Buffer) => {
      raw += d.toString();
    });
    req.on('error', reject);
    req.on('end', () => {
      let reason: string | undefined;
      try {
        reason = raw ? (JSON.parse(raw) as { reason?: string }).reason : undefined;
      } catch {
        reason = raw || undefined;
      }
      resolve({ status, reason });
    });
    req.end(body);
  });
}

/** Réveille les appareils inscrits d'une carte ; un appareil qu'Apple ne connaît plus est retiré. */
async function pushPass(log: FastifyBaseLogger, passId: string): Promise<number> {
  if (!signer) return 0;
  const regs = await db.from('wallet_registrations').select('device_id, push_token').eq('pass_id', passId);
  if (regs.error) throw regs.error;
  let sent = 0;
  for (const tok of [...new Set((regs.data ?? []).map((r) => r.push_token as string))]) {
    try {
      const r = await pushOne(tok);
      if (r.status === 200) sent += 1;
      else if (r.status === 410 || r.reason === 'BadDeviceToken' || r.reason === 'Unregistered') {
        await db.from('wallet_registrations').delete().eq('pass_id', passId).eq('push_token', tok);
      } else log.warn({ status: r.status, reason: r.reason }, 'wallet push refusé');
    } catch (err) {
      log.warn({ err }, 'wallet push');
    }
  }
  return sent;
}

/**
 * Recalcule une carte ; si ce qu'elle affiche a changé, la marque modifiée et réveille ses appareils
 * (Apple) puis met à jour l'objet Google. `force` : réveiller même sans changement (message du salon).
 */
export async function refreshPass(log: FastifyBaseLogger, pass: PassRow, force = false): Promise<boolean> {
  const content = await passContent(pass);
  const hash = contentHash(content);
  if (!force && hash === pass.content_hash) return false;
  const upd = await db.from('wallet_passes').update({ content_hash: hash, updated_at: new Date().toISOString() }).eq('id', pass.id);
  if (upd.error) throw upd.error;
  // La toute première empreinte (carte jamais téléchargée) ne réveille rien.
  if (pass.content_hash || force) {
    await pushPass(log, pass.id);
    const { googleUpdate } = await import('./google');
    await googleUpdate(log, pass, content).catch((err) => log.warn({ err }, 'google wallet update'));
  }
  return true;
}

/** Après tout changement d'un rendez-vous : la carte de la cliente chez ce salon, s'il y en a une. */
export async function walletAfterBooking(log: FastifyBaseLogger, bookingId: string): Promise<void> {
  try {
    const b = await db.from('bookings').select('salon_id, client_id').eq('id', bookingId).maybeSingle();
    if (!b.data?.client_id) return;
    const p = await db.from('wallet_passes').select(COLS).eq('salon_id', b.data.salon_id).eq('user_id', b.data.client_id).maybeSingle();
    if (p.data) await refreshPass(log, p.data as PassRow);
  } catch (err) {
    log.warn({ err, bookingId }, 'wallet après rendez-vous');
  }
}

/** Toutes les cartes d'un salon (programme modifié, message envoyé). Rend le nombre d'appareils réveillés. */
export async function refreshSalonPasses(log: FastifyBaseLogger, salonId: string, force = false): Promise<number> {
  const r = await db.from('wallet_passes').select(COLS).eq('salon_id', salonId).limit(5000);
  if (r.error) throw r.error;
  let n = 0;
  for (const p of (r.data ?? []) as PassRow[]) {
    try {
      if (await refreshPass(log, p, force)) n += 1;
    } catch (err) {
      log.warn({ err }, 'wallet carte du salon');
    }
  }
  return n;
}

/** Nombre de cartes d'un salon et d'appareils où elles sont posées (côté pro). */
export async function salonPassStats(salonId: string): Promise<{ cards: number; devices: number }> {
  const cards = await db.from('wallet_passes').select('id', { count: 'exact', head: true }).eq('salon_id', salonId);
  const ids = await db.from('wallet_passes').select('id').eq('salon_id', salonId).limit(5000);
  const list = (ids.data ?? []).map((r) => r.id as string);
  let devices = 0;
  if (list.length) {
    const regs = await parLots(list, (lot) => db.from('wallet_registrations').select('pass_id').in('pass_id', lot));
    devices = regs.data.length;
  }
  return { cards: cards.count ?? 0, devices };
}

/** Le message du salon : enregistré puis poussé à toutes ses cartes. */
export const WALLET_MESSAGE_EVERY_DAYS = 7;
export async function writeSalonMessage(log: FastifyBaseLogger, salonId: string, text: string): Promise<{ sentTo: number; at: string }> {
  const at = new Date().toISOString();
  const ins = await db.from('app_settings').upsert({ key: MESSAGE_KEY(salonId), value: JSON.stringify({ text, at }), updated_at: at }, { onConflict: 'key' });
  if (ins.error) throw ins.error;
  const sentTo = await refreshSalonPasses(log, salonId, true);
  return { sentTo, at };
}