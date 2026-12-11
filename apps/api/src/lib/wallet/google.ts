/**
 * GOOGLE WALLET (Android) — prêt, ÉTEINT tant que le compte émetteur n'existe pas.
 *
 * Pour l'allumer (propriétaire) : ouvrir un compte émetteur sur pay.google.com/business/console
 * (« Google Wallet API »), y ajouter l'adresse du compte de service Firebase (`FCM_SERVICE_ACCOUNT`,
 * champ `client_email`) comme utilisateur, activer « Google Wallet API » dans le projet Google Cloud,
 * puis poser `GOOGLE_WALLET_ISSUER_ID` sur Render. Rien d'autre à changer : le bouton « Ajouter à
 * Google Wallet » apparaît alors sur Android.
 *
 * ATTENTION MARCHÉ : Google Wallet n'est pas proposé en Algérie à ce jour (liste officielle des pays) —
 * c'est pourquoi la carte reste aussi dans Salon DZ (« Ma fidélité »), avec les notifications de
 * l'application, pour toutes les clientes Android.
 *
 * Mécanique : un lien « Enregistrer » = un JWT signé par le compte de service, qui porte la classe
 * (le salon) et l'objet (la carte de la cliente) ; les mises à jour passent par l'API REST
 * (`loyaltyObject` PATCH, `addMessage` pour une notification).
 */
import { createSign } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { loyaltyHeadline, loyaltyReward, shortSalonPath } from '@salondz/constants';
import { config } from '../../config';
import { formatSerial, type PassContent, type PassRow } from './index';

type ServiceAccount = { client_email: string; private_key: string };
function account(): ServiceAccount | null {
  const raw = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT ?? process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const a = JSON.parse(raw) as ServiceAccount;
    return a.client_email && a.private_key ? a : null;
  } catch {
    return null;
  }
}
const ISSUER = process.env.GOOGLE_WALLET_ISSUER_ID ?? '';
const sa = account();
export const googleWalletEnabled = ISSUER !== '' && sa !== null;

const web = () => config.webUrl.replace(/\/$/, '');
const classId = (salonId: string) => `${ISSUER}.salon_${salonId.replace(/-/g, '')}`;
const objectId = (serial: string) => `${ISSUER}.carte_${serial}`;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (unsigned: string) => createSign('RSA-SHA256').update(unsigned).sign(sa!.private_key, 'base64url');

function loyaltyClass(c: PassContent) {
  return {
    id: classId(c.salon.id),
    issuerName: 'Salon DZ',
    programName: c.salon.name,
    programLogo: { sourceUri: { uri: `${web()}/icon-512.png` }, contentDescription: { defaultValue: { language: 'fr', value: 'Salon DZ' } } },
    hexBackgroundColor: '#1d1d20',
    reviewStatus: 'UNDER_REVIEW',
    countryCode: 'DZ',
    multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
  };
}

function loyaltyObject(c: PassContent, pass: PassRow) {
  const p = c.program;
  const text: { header: string; body: string; id: string }[] = [];
  if (p) text.push({ id: 'reward', header: c.gift ? 'Cadeau gagné' : 'Cadeau', body: c.gift ? loyaltyReward(p) : loyaltyHeadline(p) });
  text.push({ id: 'next', header: 'Prochain rendez-vous', body: c.next?.label ?? 'Réserver sur Salon DZ' });
  if (c.message) text.push({ id: 'news', header: 'Message du salon', body: c.message.text });
  const o: Record<string, unknown> = {
    id: objectId(pass.serial),
    classId: classId(c.salon.id),
    state: 'ACTIVE',
    accountId: formatSerial(pass.serial),
    accountName: c.holder || c.salon.name,
    barcode: { type: 'QR_CODE', value: `${web()}/carte/${pass.serial}`, alternateText: formatSerial(pass.serial) },
    textModulesData: text,
    linksModuleData: { uris: [{ id: 'book', uri: `${web()}${shortSalonPath(c.salon.slug)}`, description: 'Réserver' }] },
  };
  if (p && p.mode !== 'promo') o.loyaltyPoints = { label: p.mode === 'points' ? 'Points' : 'Passages', balance: { string: c.gift ? 'Cadeau' : `${c.progress}/${c.threshold}` } };
  if (c.salon.lat != null && c.salon.lng != null) o.locations = [{ latitude: c.salon.lat, longitude: c.salon.lng }];
  return o;
}

/** Lien « Ajouter à Google Wallet ». */
export function googleSaveUrl(c: PassContent, pass: PassRow): string | null {
  if (!googleWalletEnabled) return null;
  const claims = {
    iss: sa!.client_email,
    aud: 'google',
    typ: 'savetowallet',
    origins: [web()],
    payload: { loyaltyClasses: [loyaltyClass(c)], loyaltyObjects: [loyaltyObject(c, pass)] },
  };
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}`;
  return `https://pay.google.com/gp/v/save/${unsigned}.${sign(unsigned)}`;
}

let cached: { token: string; until: number } | null = null;
async function accessToken(): Promise<string | null> {
  if (!googleWalletEnabled) return null;
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa!.client_email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sign(unsigned)}` }),
  });
  if (!res.ok) return null;
  const j = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) return null;
  cached = { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.token;
}

/** Met à jour la carte Google si elle a été enregistrée (404 = jamais ajoutée : rien à faire). */
export async function googleUpdate(log: FastifyBaseLogger, pass: PassRow, c: PassContent): Promise<void> {
  const tok = await accessToken();
  if (!tok) return;
  const base = `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${encodeURIComponent(objectId(pass.serial))}`;
  const res = await fetch(base, { method: 'PATCH', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(loyaltyObject(c, pass)) });
  if (res.status === 404) return;
  if (!res.ok) {
    log.warn({ status: res.status }, 'google wallet patch');
    return;
  }
  // Un message neuf du salon : notification sur le téléphone (Google en limite le nombre par jour).
  if (c.message && Date.now() - new Date(c.message.at).getTime() < 10 * 60_000) {
    await fetch(`${base}/addMessage`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { header: c.salon.name, body: c.message.text, messageType: 'TEXT_AND_NOTIFY', id: `m${Date.parse(c.message.at)}` } }),
    }).catch(() => undefined);
  }
}
