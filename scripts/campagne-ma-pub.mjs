// Campagne du 14 déc. 2026 (demande du propriétaire) : prévenir TOUS les professionnels du nouveau reel de
// « Ma pub », le toucher ouvre directement la vidéo (/pro?pub=1). Passe par le moteur officiel des campagnes
// (`apps/api/src/lib/campaigns.ts`) : la campagne est inscrite « à envoyer maintenant », puis le cron l'exécute
// (une notification par pro, envoi poussé, historique visible dans /admin/notifications).
//   node --env-file=.env scripts/campagne-ma-pub.mjs            → aperçu (nombre de pros), n'envoie rien
//   node --env-file=.env scripts/campagne-ma-pub.mjs --envoyer  → envoie
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
// Toujours la production : le .env local pointe VITE_API_URL sur localhost.
const API = 'https://api.salondz.com';
const TITRE = 'Nouveau : votre reel Instagram est prêt';
const TEXTE = 'Une vidéo qui montre à vos clients comment réserver chez vous, avec vos prix et votre lien. Touchez pour la télécharger et la publier en Reel.';

let pros = 0;
for (let from = 0; ; from += 1000) {
  const r = await db.from('profiles').select('id', { count: 'exact' }).eq('role', 'pro').range(from, from + 999);
  if (r.error) throw r.error;
  pros += r.data.length;
  if (r.data.length < 1000) break;
}
console.log(`Professionnels visés : ${pros}`);
console.log(`Titre : ${TITRE} (${TITRE.length}/65)`);
console.log(`Texte : ${TEXTE} (${TEXTE.length}/240)`);
if (!process.argv.includes('--envoyer')) process.exit(0);

const owner = await db.rpc('auth_user_by_email', { p_email: 'admin@salondz.com' });
const createdBy = (Array.isArray(owner.data) ? owner.data[0]?.id : owner.data?.id) ?? null;
const lu = await db.from('app_settings').select('value').eq('key', 'push_campaigns').maybeSingle();
const liste = lu.data?.value ? JSON.parse(lu.data.value) : [];
const now = new Date().toISOString();
const c = {
  id: randomUUID(),
  title: TITRE,
  body: TEXTE,
  urlClient: null,
  urlPro: '/pro?pub=1',
  audience: { role: 'pro', device: 'any', plan: 'any', market: 'any', newSinceDays: null, olderThanDays: null },
  repeat: 'none',
  status: 'scheduled',
  nextAt: now,
  createdAt: now,
  createdBy,
  runs: [],
};
const w = await db.from('app_settings').upsert({ key: 'push_campaigns', value: JSON.stringify([c, ...liste].slice(0, 100)), updated_at: now }, { onConflict: 'key' });
if (w.error) throw w.error;
const r = await fetch(`${API}/internal/cron/tick`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.INTERNAL_CRON_TOKEN}` } });
console.log('Cron :', r.status, (await r.text()).slice(0, 300));
const apres = await db.from('app_settings').select('value').eq('key', 'push_campaigns').maybeSingle();
const fait = JSON.parse(apres.data.value).find((x) => x.id === c.id);
console.log('Campagne :', fait.status, JSON.stringify(fait.runs[0] ?? {}));
