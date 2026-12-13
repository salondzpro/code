// Contrôle EN PRODUCTION du bouclier anti-rafale (apps/api/src/lib/antiRafale.ts) :
// un faux appareil (identifiant « zzcheck… », aucune alerte envoyée) envoie 130 requêtes d'un coup
// sur une route publique ; attendu : 429 FLOOD_BLOCKED au-delà de 120, puis l'appareil interdit
// (403 DEVICE_BLOCKED ou 429) ; une requête SANS cet appareil passe toujours. Nettoyage : interdit retiré.
//   node --env-file=.env scripts/check-anti-rafale.mjs
import { createClient } from '@supabase/supabase-js';
const API = process.env.CHECK_API ?? 'https://api.salondz.com';
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const id = 'zzcheckrafale' + Date.now().toString(36);
const H = { 'X-Salondz-Device': `v=${id}` };
let ok = 0, bloque = 0, autres = 0;
const res = await Promise.all(Array.from({ length: 130 }, () => fetch(`${API}/v1/plans`, { headers: H }).then((r) => r.status).catch(() => 0)));
for (const s of res) s === 200 ? ok++ : s === 429 ? bloque++ : autres++;
console.log(`130 requêtes : ${ok} servies, ${bloque} coupées (429), ${autres} autres`);
await new Promise((r) => setTimeout(r, 2500));
const apres = await fetch(`${API}/v1/plans`, { headers: H }).then((r) => r.status);
const temoin = await fetch(`${API}/v1/plans`).then((r) => r.status);
const ban = await db.from('fraud_bans').select('id, reason, expires_at').eq('value', `v:${id}`).is('lifted_at', null);
console.log('après la rafale, même appareil :', apres, '· autre visiteur :', temoin, '· interdit posé :', ban.data?.[0]?.reason ?? 'aucun');
const verdict = bloque > 0 && ok <= 120 && (apres === 429 || apres === 403) && temoin === 200 && (ban.data?.length ?? 0) > 0;
await db.from('fraud_bans').delete().like('value', 'v:zzcheckrafale%');
console.log(verdict ? 'OK — rafale coupée, appareil interdit, les autres passent (interdit de test retiré)' : 'ÉCHEC — voir les chiffres ci-dessus');
process.exit(verdict ? 0 : 1);
