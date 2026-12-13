/**
 * BOUCLIER ANTI-RAFALE (13 déc. 2026, demande du propriétaire : « que personne ne puisse envoyer
 * beaucoup de requêtes d'un coup et saturer le serveur ; alerte urgente et blocage direct de
 * l'appareil »).
 *
 * TROIS GESTES, du moins cher au plus fort, tous en mémoire sur le chemin d'une requête :
 *
 *  1. COMPTER chaque requête par APPAREIL (`X-Salondz-Device`, n: / v:) et par ADRESSE IP, sur
 *     10 s et 60 s. Aucune base, aucune attente : deux compteurs par clé.
 *  2. COUPER une rafale : au-delà du seuil, la clé est mise en quarantaine et TOUTES ses requêtes
 *     reçoivent aussitôt 429 `FLOOD_BLOCKED`, sans authentification ni route exécutée — l'attaque
 *     ne coûte plus rien au serveur. Appareil : 30 min. IP seule : 15 min (en Algérie une IP mobile
 *     est partagée par des milliers d'abonnés : on ne la ferme jamais longtemps).
 *  3. BLOQUER L'APPAREIL et PRÉVENIR : l'appareil fautif reçoit un interdit `device` de 24 h dans
 *     `fraud_bans` (survit à un redémarrage, visible et levable dans /admin/fraude), et les
 *     propriétaires reçoivent un e-mail URGENT (un par attaquant et par 10 min). Sans aller plus
 *     loin tout seul : le compte de l'appareil n'est PAS suspendu (une appli en panne qui boucle ne
 *     doit pas faire fermer le salon d'une vraie pro) — l'administration décide d'aller plus loin.
 *
 * Une QUATRIÈME garde surveille le total : une charge anormale répartie sur beaucoup d'adresses
 * (attaque distribuée) ne déclenche aucun blocage mais une alerte urgente avec les plus gros
 * émetteurs.
 *
 * Seuils : une application qui s'ouvre envoie 10 à 30 requêtes ; une personne qui navigue vite en
 * fait au plus 3 à 5 par seconde. Rien de tel n'approche 120 requêtes en 10 s.
 */
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from 'fastify';
import { db } from './supabase';
import { sendMail } from './email';
import { lireEntete, rafraichirInterdits } from './appareils';

export const FLOOD_MESSAGE = 'Trop de requêtes en même temps depuis cet appareil. L’accès est suspendu quelques minutes.';

/** Seuils (requêtes) par fenêtre. */
export const SEUILS = {
  appareil: { court: 120, long: 600 }, // 10 s, 60 s
  ip: { court: 300, long: 1500 },
  total: { court: 2500 }, // toute la plateforme, 10 s (≈ 250 requêtes / s)
};
const COURT_MS = 10_000;
const LONG_MS = 60_000;
const QUARANTAINE_APPAREIL_MS = 30 * 60_000;
const QUARANTAINE_IP_MS = 15 * 60_000;
const INTERDIT_APPAREIL_H = 24;
const ALERTE_MS = 10 * 60_000;

interface Compteur {
  court: number;
  debutCourt: number;
  long: number;
  debutLong: number;
}
const compteurs = new Map<string, Compteur>();
const quarantaine = new Map<string, { jusqua: number; motif: string }>();
const alertees = new Map<string, number>();
let total = { n: 0, debut: Date.now(), parIp: new Map<string, number>() };
let derniereAlerteTotale = 0;

/** Chemins jamais comptés : santé, tâches internes, webhooks des prestataires, administration. */
function exempt(path: string) {
  return (
    path.startsWith('/health') ||
    path.startsWith('/internal') ||
    path.startsWith('/v1/webhooks') ||
    path.startsWith('/v1/admin') ||
    path.startsWith('/v1/wallet/apple')
  );
}

function compter(cle: string, now: number): Compteur {
  let c = compteurs.get(cle);
  if (!c) {
    c = { court: 0, debutCourt: now, long: 0, debutLong: now };
    compteurs.set(cle, c);
  }
  if (now - c.debutCourt > COURT_MS) {
    c.court = 0;
    c.debutCourt = now;
  }
  if (now - c.debutLong > LONG_MS) {
    c.long = 0;
    c.debutLong = now;
  }
  c.court++;
  c.long++;
  return c;
}

// Ménage : les compteurs et quarantaines finis ne restent pas en mémoire.
setInterval(() => {
  const now = Date.now();
  for (const [k, c] of compteurs) if (now - c.debutLong > LONG_MS * 2) compteurs.delete(k);
  for (const [k, q] of quarantaine) if (q.jusqua < now) quarantaine.delete(k);
  for (const [k, t] of alertees) if (now - t > ALERTE_MS) alertees.delete(k);
}, 30_000).unref();

/** Crochet `onRequest`, AVANT l'authentification : le moins cher possible. */
export async function gardeAntiRafale(req: FastifyRequest, reply: FastifyReply) {
  if (req.method === 'OPTIONS') return;
  const path = (req.url ?? '').split('?')[0]!;
  if (exempt(path)) return;
  const now = Date.now();
  const e = lireEntete(req);
  const appareils = e.devices;
  const ip = e.ip ?? 'inconnue';

  // Déjà en quarantaine : refus immédiat, rien d'autre ne s'exécute.
  for (const cle of [...appareils.map((d) => `d|${d}`), `ip|${ip}`]) {
    const q = quarantaine.get(cle);
    if (q && q.jusqua > now) {
      reply.header('Retry-After', String(Math.ceil((q.jusqua - now) / 1000)));
      return reply.code(429).send({ error: { code: 'FLOOD_BLOCKED', message: FLOOD_MESSAGE } });
    }
  }

  // Charge totale de la plateforme (attaque répartie sur beaucoup d'adresses).
  if (now - total.debut > COURT_MS) total = { n: 0, debut: now, parIp: new Map() };
  total.n++;
  total.parIp.set(ip, (total.parIp.get(ip) ?? 0) + 1);
  if (total.n === SEUILS.total.court && now - derniereAlerteTotale > ALERTE_MS) {
    derniereAlerteTotale = now;
    const top = [...total.parIp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    void alerter(req.log, {
      titre: 'Charge anormale sur le serveur',
      quoi: `${total.n} requêtes en moins de 10 s sur toute la plateforme (attaque répartie possible).`,
      lignes: top.map(([k, n]) => [`IP ${k}`, `${n} requêtes`]),
      bloque: 'Rien n’est bloqué automatiquement pour une charge répartie : chaque adresse reste soumise à ses propres seuils.',
    }).catch(() => undefined);
  }

  // Par appareil : rafale = quarantaine + interdit de 24 h + alerte.
  for (const d of appareils) {
    const c = compter(`d|${d}`, now);
    if (c.court > SEUILS.appareil.court || c.long > SEUILS.appareil.long) {
      const motif = `Attaque : ${c.court > SEUILS.appareil.court ? `${c.court} requêtes en 10 s` : `${c.long} requêtes en 60 s`}`;
      for (const autre of appareils) quarantaine.set(`d|${autre}`, { jusqua: now + QUARANTAINE_APPAREIL_MS, motif });
      void bloquerAppareils(req, appareils, e.fingerprint, ip, motif).catch((err) => req.log.warn({ err }, 'anti-rafale : interdit'));
      reply.header('Retry-After', String(QUARANTAINE_APPAREIL_MS / 1000));
      return reply.code(429).send({ error: { code: 'FLOOD_BLOCKED', message: FLOOD_MESSAGE } });
    }
  }

  // Par adresse IP (scripts sans en-tête d'appareil, ou appareils qui changent d'identifiant).
  const c = compter(`ip|${ip}`, now);
  if (c.court > SEUILS.ip.court || c.long > SEUILS.ip.long) {
    const motif = `Attaque : ${c.court > SEUILS.ip.court ? `${c.court} requêtes en 10 s` : `${c.long} requêtes en 60 s`} depuis une même adresse IP`;
    quarantaine.set(`ip|${ip}`, { jusqua: now + QUARANTAINE_IP_MS, motif });
    if (!alertees.has(`ip|${ip}`)) {
      alertees.set(`ip|${ip}`, now);
      void alerter(req.log, {
        titre: 'Attaque bloquée : rafale de requêtes',
        quoi: motif,
        lignes: [['Adresse IP', ip], ['Appareil', decrire(e.ua, e.app)], ['Route visée', path]],
        bloque: `Cette adresse IP est coupée ${QUARANTAINE_IP_MS / 60_000} minutes (une IP mobile algérienne est partagée : jamais plus longtemps).`,
      }).catch(() => undefined);
    }
    reply.header('Retry-After', String(QUARANTAINE_IP_MS / 1000));
    return reply.code(429).send({ error: { code: 'FLOOD_BLOCKED', message: FLOOD_MESSAGE } });
  }
}

/** Interdit `device` de 24 h (et l'empreinte, liée à cette IP) : survit au redémarrage, levable. */
async function bloquerAppareils(req: FastifyRequest, appareils: string[], empreinte: string | null, ip: string, motif: string) {
  const cle = appareils[0] ?? ip;
  if (alertees.has(`d|${cle}`)) return;
  alertees.set(`d|${cle}`, Date.now());
  const expire = new Date(Date.now() + INTERDIT_APPAREIL_H * 3600_000).toISOString();
  const lignes: { kind: string; value: string; ips: string[]; expires_at: string; reason: string }[] = appareils.map((d) => ({
    kind: 'device',
    value: d,
    ips: ip ? [ip] : [],
    expires_at: expire,
    reason: motif,
  }));
  if (empreinte) lignes.push({ kind: 'fingerprint', value: empreinte, ips: ip ? [ip] : [], expires_at: expire, reason: motif });
  for (const l of lignes) {
    const ins = await db.from('fraud_bans').insert(l);
    // Déjà interdit (index unique) : sans gravité.
    if (ins.error && ins.error.code !== '23505') req.log.warn({ err: ins.error }, 'anti-rafale : fraud_bans');
  }
  rafraichirInterdits();
  req.log.warn({ appareils, ip, motif }, 'anti-rafale : appareil bloqué');
  // Appareil de contrôle (`scripts/check-anti-rafale.mjs`) : bloqué comme un vrai, mais sans alerte.
  if (appareils.some((d) => d.includes('zzcheck'))) return;
  await alerter(req.log, {
    titre: 'Attaque bloquée : appareil coupé',
    quoi: motif,
    lignes: [
      ['Appareil', decrire(req.headers['user-agent'] as string | undefined ?? null, (req.headers['x-salondz-app'] as string | undefined) ?? null)],
      ['Adresse IP', ip],
      ['Route visée', (req.url ?? '').split('?')[0]!.slice(0, 120)],
      ['Compte', req.headers.authorization ? 'connecté (jeton présent)' : 'aucun'],
    ],
    bloque: `L’appareil est coupé immédiatement, puis interdit ${INTERDIT_APPAREIL_H} h (page Fraude, où vous pouvez lever l’interdit ou bloquer définitivement son compte).`,
  });
}

function decrire(ua: string | null, app: string | null): string {
  const u = ua ?? '';
  const sys = /iPhone/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : /curl|python|node|axios|go-http|java/i.test(u) ? 'Script automatique' : 'Inconnu';
  const ou = app === 'pro' ? 'application Pro' : app === 'client' ? 'application cliente' : 'navigateur ou script';
  return `${sys} · ${ou}${u ? ` — ${u.slice(0, 80)}` : ''}`;
}

const echapper = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function destinataires(): Promise<string[]> {
  const a = await db.from('platform_admins').select('user_id').eq('level', 'owner').is('disabled_at', null);
  const ids = ((a.data ?? []) as { user_id: string }[]).map((r) => r.user_id);
  const mails = await Promise.all(ids.map((id) => db.auth.admin.getUserById(id).then((r) => r.data.user?.email ?? null)));
  return [...new Set(mails.filter((m): m is string => !!m && !m.includes('@alias.')))];
}

/** E-mail URGENT aux propriétaires (le titre commence par « URGENT » pour sortir du lot). */
async function alerter(log: FastifyBaseLogger, a: { titre: string; quoi: string; lignes: [string, string][]; bloque: string }) {
  const dest = await destinataires();
  if (!dest.length) return;
  const heure = new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Algiers', dateStyle: 'full', timeStyle: 'medium' });
  const lignes: [string, string][] = [['Quand', heure], ['Ce qui se passe', a.quoi], ...a.lignes];
  const lien = 'https://salondz.com/admin/fraude';
  const subject = `URGENT — ${a.titre}`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f5f6;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#17181a">
<div style="max-width:520px;margin:0 auto;padding:24px 16px">
<div style="background:#fff;border:1px solid #ecc9bb;border-radius:14px;padding:20px">
<p style="margin:0 0 4px;font-size:13px;color:#c6613f;font-weight:600">URGENT · Sécurité du serveur</p>
<p style="margin:0 0 16px;font-size:19px;font-weight:600">${echapper(a.titre)}</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${lignes
    .map(([k, v]) => `<tr><td style="padding:6px 0;color:#6b6b6b;vertical-align:top;width:38%">${echapper(k)}</td><td style="padding:6px 0;word-break:break-word">${echapper(v)}</td></tr>`)
    .join('')}</table>
<p style="margin:16px 0;font-size:13px;color:#6b6b6b">${echapper(a.bloque)}</p>
<a href="${lien}" style="display:inline-block;background:#121215;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-size:14px">Ouvrir la page Fraude</a>
</div></div></body></html>`;
  const text = `${a.titre}\n\n${lignes.map(([k, v]) => `${k} : ${v}`).join('\n')}\n\n${a.bloque}\n\n${lien}`;
  for (const to of dest) await sendMail(log, { to, subject, html, text, from: 'Salon DZ <contact@salondz.com>', replyTo: 'contact@salondz.com' }).catch((err) => log.warn({ err }, 'anti-rafale : e-mail'));
}

/** Pour les tests de contrôle : remet les compteurs à zéro. */
export function _reinitialiserAntiRafale() {
  compteurs.clear();
  quarantaine.clear();
  alertees.clear();
}
