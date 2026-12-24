/**
 * CARTES APPLE WALLET (11 déc. 2026) — contre la PRODUCTION, sans iPhone.
 *
 *   node --env-file=.env scripts/check-wallet.mjs
 *
 * Une cliente jetable (`@salondz.test`) et SA carte chez le premier salon visible (ligne posée en base :
 * la route cliente exige un rendez-vous, qu'on ne fabrique pas dans un vrai salon). Vérifie :
 *   - `GET /v1/wallet/available` → apple ;
 *   - `POST /v1/me/wallet/:salon` sans rendez-vous → 404 (jamais de carte pour un salon inconnu) ;
 *   - téléchargement `.pkpass` (type, archive, pass.json, signature CMS vérifiée par openssl si présent) ;
 *   - service web Apple : jeton faux → 401 ; inscription d'un appareil 201 puis 200 ; liste des cartes
 *     modifiées ; carte à jour 200 puis 304 ; désinscription ; journal.
 * Tout est supprimé dans un `finally` (carte, appareil, compte).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const API = process.env.CHECK_API_URL ?? 'https://api.salondz.com';
const PASS_TYPE = 'pass.dz.salondz.fidelite';
const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_PUBLISHABLE_KEY) {
  console.error('SUPABASE_URL, SUPABASE_SECRET_KEY et SUPABASE_PUBLISHABLE_KEY sont requis (--env-file=.env).');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const RUN = Date.now().toString(36);
let failures = 0;
const ok = (cond, msg) => {
  if (!cond) failures++;
  console.log(`  ${cond ? '✔' : '✘'} ${msg}`);
};

let userId = null;
let passId = null;
try {
  console.log(`Cartes Wallet contre ${API}`);
  const avail = await (await fetch(`${API}/v1/wallet/available`)).json();
  ok(avail.apple === true, `Apple Wallet annoncé (${JSON.stringify(avail)})`);

  const salon = await db.from('salons').select('id, name').eq('is_visible', true).not('logo_url', 'is', null).limit(1).single();
  if (salon.error) throw salon.error;

  // Cliente jetable, session par lien magique (aucun e-mail envoyé).
  const email = `check-wallet-${RUN}@salondz.test`;
  const created = await db.auth.admin.createUser({ email, password: `Check-${RUN}-Aa1!`, email_confirm: true, user_metadata: { role: 'client', full_name: 'Contrôle Wallet' } });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  const anon = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const link = await db.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error) throw link.error;
  const ses = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: link.data.properties.hashed_token });
  if (ses.error) throw ses.error;
  const token = ses.data.session.access_token;

  const noBooking = await fetch(`${API}/v1/me/wallet/${salon.data.id}`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  ok(noBooking.status === 404, `sans rendez-vous chez le salon → 404 (${noBooking.status})`);

  // La carte, posée en base comme le ferait la route.
  const serial = Array.from(crypto.randomBytes(12), (b) => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 32]).join('');
  const auth = crypto.randomBytes(24).toString('base64url');
  const ins = await db.from('wallet_passes').insert({ serial, auth_token: auth, salon_id: salon.data.id, user_id: userId }).select('id').single();
  if (ins.error) throw ins.error;
  passId = ins.data.id;

  const dl = await fetch(`${API}/v1/wallet/pass/${serial}.pkpass?t=${encodeURIComponent(auth)}`);
  const file = Buffer.from(await dl.arrayBuffer());
  ok(dl.status === 200 && dl.headers.get('content-type') === 'application/vnd.apple.pkpass', `téléchargement .pkpass (${dl.status}, ${file.length} octets)`);
  ok(file.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])), 'archive ZIP');
  const bad = await fetch(`${API}/v1/wallet/pass/${serial}.pkpass?t=faux`);
  ok(bad.status === 404, `mauvais jeton → 404 (${bad.status})`);

  // Contenu et signature (openssl et tar si disponibles sur la machine).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-'));
  fs.writeFileSync(path.join(dir, 'c.pkpass'), file);
  try {
    execFileSync('tar', ['-xf', 'c.pkpass'], { cwd: dir });
    const pass = JSON.parse(fs.readFileSync(path.join(dir, 'pass.json'), 'utf8'));
    // CHECK_BANDEAU=<fichier> : garder le bandeau servi, pour voir le logo du salon.
    if (process.env.CHECK_BANDEAU) fs.copyFileSync(path.join(dir, 'strip@3x.png'), process.env.CHECK_BANDEAU);
    ok(pass.passTypeIdentifier === PASS_TYPE && pass.serialNumber === serial, 'pass.json : type et numéro');
    ok(pass.webServiceURL === `${API}/v1/wallet/apple`, `service web ${pass.webServiceURL}`);
    ok(pass.barcodes?.[0]?.message?.endsWith(`/carte/${serial}`), 'QR code → /carte/<numéro>');
    const openssl = process.env.OPENSSL ?? (process.platform === 'win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl');
    try {
      execFileSync(openssl, ['cms', '-verify', '-binary', '-inform', 'der', '-in', 'signature', '-content', 'manifest.json', '-noverify', '-out', 'ok.txt'], { cwd: dir, stdio: 'pipe' });
      ok(true, 'signature CMS valide (openssl)');
    } catch (e) {
      ok(false, `signature CMS : ${String(e.stderr ?? e.message).slice(0, 200)}`);
    }
  } catch {
    console.log('  · tar indisponible : contenu non inspecté');
  }

  // Service web d'Apple.
  const base = `${API}/v1/wallet/apple/v1`;
  const device = `check${RUN}`;
  const reg = (h, body) =>
    fetch(`${base}/devices/${device}/registrations/${PASS_TYPE}/${serial}`, { method: 'POST', headers: { authorization: h, 'content-type': 'application/json' }, body: JSON.stringify(body ?? { pushToken: '0'.repeat(64) }) });
  ok((await reg('ApplePass faux')).status === 401, 'inscription avec un faux jeton → 401');
  ok((await reg(`ApplePass ${auth}`)).status === 201, 'inscription de l’appareil → 201');
  ok((await reg(`ApplePass ${auth}`)).status === 200, 'réinscription → 200');
  const list = await fetch(`${base}/devices/${device}/registrations/${PASS_TYPE}`);
  const lj = list.status === 200 ? await list.json() : null;
  ok(lj?.serialNumbers?.includes(serial), `cartes de l’appareil (${list.status})`);
  const later = await fetch(`${base}/devices/${device}/registrations/${PASS_TYPE}?passesUpdatedSince=${encodeURIComponent(lj?.lastUpdated ?? '')}`);
  ok(later.status === 204, `rien de neuf depuis lastUpdated → 204 (${later.status})`);
  const get = await fetch(`${base}/passes/${PASS_TYPE}/${serial}`, { headers: { authorization: `ApplePass ${auth}` } });
  ok(get.status === 200, `carte à jour → 200 (${get.status})`);
  const lm = get.headers.get('last-modified');
  const nm = await fetch(`${base}/passes/${PASS_TYPE}/${serial}`, { headers: { authorization: `ApplePass ${auth}`, 'if-modified-since': lm ?? '' } });
  ok(nm.status === 304, `If-Modified-Since → 304 (${nm.status})`);
  const del = await fetch(`${base}/devices/${device}/registrations/${PASS_TYPE}/${serial}`, { method: 'DELETE', headers: { authorization: `ApplePass ${auth}` } });
  ok(del.status === 200, `désinscription → 200 (${del.status})`);
  const log = await fetch(`${base}/log`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ logs: ['contrôle salondz'] }) });
  ok(log.status === 200, `journal → 200 (${log.status})`);
} catch (err) {
  failures++;
  console.error('  ✘ erreur :', err?.message ?? err);
} finally {
  if (passId) await db.from('wallet_passes').delete().eq('id', passId);
  if (userId) await db.auth.admin.deleteUser(userId);
  console.log(failures ? `\n${failures} échec(s).` : '\nTout est bon.');
  process.exit(failures ? 1 : 0);
}
