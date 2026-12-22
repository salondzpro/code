#!/usr/bin/env node
/**
 * RÉEL EN COLLABORATION INSTAGRAM (22 déc. 2026) — UN salon à la fois. Voir `apps/api/src/lib/reelCollab.ts`.
 *
 *   node --env-file=.env scripts/reel-collab.mjs <salon>                               aperçu, ne fait RIEN
 *   … <salon> --video <fichier.mp4> --publier      publie sur @salondz.officiel et invite le compte du salon
 *   … <salon> --interne --publier                  essai sans Instagram (fenêtre et notification seulement)
 *   … <salon> --abonnes 12400                      pose le vrai nombre d'abonnés du pro (compteur)
 *   … <salon> --notifier                           notification au propriétaire du salon (une seule fois)
 *   … <salon> --etat                               état de la publication et collaborateurs retirés
 *
 * Retirer un Réel : le supprimer dans Instagram, puis `--oublier` (la fenêtre ne s'affiche plus).
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const a = process.argv.slice(2);
const slug = a[0];
const a1 = (n) => a.includes(`--${n}`);
const val = (n) => (a1(n) ? a[a.indexOf(`--${n}`) + 1] : undefined);
if (!slug || slug.startsWith('--')) throw new Error('Quel salon ?');
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const Z = 'https://zernio.com/api';
const z = async (chemin, body) => {
  const r = await fetch(Z + chemin, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${process.env.ZERNIO_API_KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Zernio ${r.status} ${chemin} : ${txt.slice(0, 500)}`);
  return JSON.parse(txt);
};

const s = await db.from('salons').select('id, slug, name, city, owner_id, is_published').eq('slug', slug).single();
if (s.error) throw s.error;
const salon = s.data;
const cle = `reel_collab:${salon.id}`;
const lire = async (k) => {
  const r = await db.from('app_settings').select('value').eq('key', k).maybeSingle();
  if (r.error) throw r.error;
  return r.data?.value ? JSON.parse(r.data.value) : null;
};
const ecrire = async (d) => {
  const r = await db.from('app_settings').upsert({ key: cle, value: JSON.stringify(d), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) throw r.error;
};
const compte = ((await lire(`label_socials:${salon.id}`)) ?? []).find((x) => x.id === 'instagram')?.handle?.trim().replace(/^@\s*/, '').toLowerCase() ?? '';
const { accounts } = await z('/v1/accounts');
const nous = accounts.find((x) => x.platform === 'instagram' && x.username === 'salondz.officiel');
if (!nous) throw new Error('@salondz.officiel absent de Zernio');
let dossier = await lire(cle);
const texte = `${salon.name} : réservez en ligne, 24h/24.\nsalondz.com/${salon.slug}\n\n@${compte}\n#${(salon.city ?? 'algerie').normalize('NFD').replace(/[^a-zA-Z]/g, '').toLowerCase()} #algerie #beaute #الجزائر`;
console.log(`Salon : ${salon.name} (@${compte || '—'})\nAbonnés @salondz.officiel : ${nous.followersCount}\nDossier : ${dossier ? JSON.stringify(dossier) : 'aucun'}\nLégende :\n${texte}\n`);

if (a1('oublier')) {
  const r = await db.from('app_settings').delete().eq('key', cle);
  if (r.error) throw r.error;
  console.log('Dossier retiré.');
  process.exit(0);
}

if (a1('publier')) {
  if (dossier) throw new Error('Déjà publié pour ce salon : rien refait.');
  if (!salon.is_published) throw new Error('Salon non publié.');
  const base = { compte, publieLe: new Date().toISOString(), abonnesPro: null, abonnesNous: nous.followersCount ?? null };
  if (a1('interne')) {
    dossier = { ...base, postId: null, lien: 'https://www.instagram.com/salondz.officiel/' };
  } else {
    if (!/^[a-z0-9._]{1,30}$/.test(compte) || compte === nous.username) throw new Error(`Compte Instagram inutilisable : « ${compte} »`);
    const fichier = val('video');
    if (!fichier) throw new Error('--video <fichier.mp4> requis');
    const p = await z('/v1/media/presign', { filename: `reel-${salon.slug}.mp4`, contentType: 'video/mp4' });
    const up = await fetch(p.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: readFileSync(fichier) });
    if (!up.ok) throw new Error(`Envoi de la vidéo refusé : ${up.status}`);
    const r = await z('/v1/posts', {
      content: texte,
      profileId: nous.profileId?._id ?? nous.profileId,
      platforms: [{ platform: 'instagram', accountId: nous._id, platformSpecificData: { contentType: 'reels', shareToFeed: true, collaborators: [compte] } }],
      mediaItems: [{ type: 'video', url: p.publicUrl }],
      publishNow: true,
    });
    const id = r.post?._id ?? r._id;
    console.log('Publication :', id);
    let lien = null;
    for (let i = 0; i < 40 && !lien; i++) {
      const e = await z(`/v1/posts/${id}`);
      const pl = (e.post ?? e).platforms?.find((x) => x.platform === 'instagram');
      if (pl?.status === 'failed') throw new Error(`Instagram a refusé : ${pl.errorMessage ?? pl.errorCode ?? '?'}`);
      lien = pl?.platformPostUrl ?? null;
      if (!lien) await new Promise((ok) => setTimeout(ok, 8000));
    }
    if (!lien) throw new Error(`Publication ${id} : pas encore de lien. Vérifier avant toute reprise, ne pas republier.`);
    dossier = { ...base, postId: id, lien };
  }
  await ecrire(dossier);
  console.log('Dossier posé :', dossier.lien);
}

if (a1('abonnes')) {
  const n = Number(val('abonnes'));
  if (!dossier || !Number.isInteger(n) || n < 0) throw new Error('Publier d’abord, puis un nombre entier.');
  dossier = { ...dossier, abonnesPro: n, abonnesNous: nous.followersCount ?? dossier.abonnesNous };
  await ecrire(dossier);
  console.log('Audience réunie :', n + dossier.abonnesNous);
}

if (a1('etat') && dossier?.postId) {
  const e = await z(`/v1/posts/${dossier.postId}`).catch((err) => ({ erreur: err.message }));
  const txt = JSON.stringify(e);
  console.log('Collaborateurs retirés :', txt.match(/"droppedCollaborators":\[[^\]]*\]/)?.[0] ?? e.erreur ?? 'aucun');
}

if (a1('notifier')) {
  if (!dossier) throw new Error('Rien de publié.');
  if (dossier.notifieLe) throw new Error('Déjà prévenu.');
  const ins = await db
    .from('notifications')
    .insert({ user_id: salon.owner_id, type: 'booking_completed', title: `${salon.name.split('|')[0].trim()}, votre Réel est en ligne`, body: 'Acceptez l’invitation : il s’affiche aussi sur votre profil Instagram, avec votre lien de réservation.', data: { kind: 'campaign', audience: 'pro', url: '/pro?reel=1' }, booking_id: null })
    .select('id')
    .single();
  if (ins.error) throw ins.error;
  await ecrire({ ...dossier, notifieLe: new Date().toISOString() });
  const c = await fetch('https://api.salondz.com/internal/cron/tick', { method: 'POST', headers: { Authorization: `Bearer ${process.env.INTERNAL_CRON_TOKEN}` } });
  const n = await db.from('notifications').select('push_outcome, push_error').eq('id', ins.data.id).single();
  console.log('Cron', c.status, '· notification :', n.data?.push_outcome ?? 'en attente', n.data?.push_error ?? '');
}
