/**
 * ALERTE PAR E-MAIL À CHAQUE RETOUR D'UN FRAUDEUR (12 déc. 2026, demande du propriétaire :
 * « envoie-moi une alerte à chaque fois qu'il réessaye de chercher ou de revenir vers Salon DZ »).
 *
 * Appelée par le bouclier (`lib/appareils.ts`) à chaque requête refusée, et quand l'application
 * bloquée se rouvre (`/v1/device/status`). Destinataires : les administrateurs de niveau `owner`.
 *
 * UNE alerte par fraudeur et par 10 minutes : en s'ouvrant, une application envoie une dizaine de
 * requêtes à la fois — dix e-mails pour un seul geste noieraient l'information. Les tentatives
 * suivantes de la fenêtre sont comptées et annoncées dans l'alerte d'après. En mémoire (une seule
 * instance API) : un redémarrage remet seulement le compteur à zéro.
 */
import type { FastifyBaseLogger } from 'fastify';
import { db } from './supabase';
import { sendMail } from './email';

const FENETRE_MS = 10 * 60_000;
const suivi = new Map<string, { dernier: number; enAttente: number }>();

export interface Tentative {
  source: string | null; // compte du fraudeur d'origine
  banKind: string;
  path: string;
  ip: string | null;
  ua: string | null;
  app: string | null;
  nouveauCompte: { id: string; email: string | null } | null;
}

const echapper = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function geste(path: string): string {
  if (path === '/v1/device/status') return 'Il rouvre Salon DZ (écran « Accès refusé »)';
  if (path.startsWith('/v1/auth/signup') || path.startsWith('/v1/auth/oauth') || path.startsWith('/v1/auth/google')) return 'Il tente de créer un compte ou de se connecter';
  if (path.startsWith('/v1/auth')) return 'Il tente de se connecter';
  if (path.startsWith('/v1/pro/salon')) return 'Il tente de créer ou d’ouvrir un salon';
  if (path.startsWith('/v1/pro')) return 'Il tente d’ouvrir l’espace pro';
  if (path.startsWith('/v1/bookings')) return 'Il tente de réserver';
  if (path.startsWith('/v1/salons') || path.startsWith('/v1/search') || path.startsWith('/v1/promos') || path.startsWith('/v1/plans')) return 'Il cherche sur la place de marché';
  if (path.startsWith('/v1/me')) return 'Il ouvre un compte';
  return 'Il ouvre Salon DZ';
}

function appareil(ua: string | null, app: string | null): string {
  const u = ua ?? '';
  const sys = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : 'Appareil';
  const ver = u.match(/OS (\d+)_(\d+)/)?.slice(1).join('.') ?? u.match(/Android (\d+)/)?.[1] ?? '';
  const ou = app === 'pro' ? 'application Salon DZ Pro' : app === 'client' ? 'application Salon DZ' : /CriOS|Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari ou application' : 'navigateur';
  return `${sys}${ver ? ` ${ver}` : ''} · ${ou}`;
}

async function destinataires(): Promise<string[]> {
  const a = await db.from('platform_admins').select('user_id').eq('level', 'owner').is('disabled_at', null);
  const ids = ((a.data ?? []) as { user_id: string }[]).map((r) => r.user_id);
  const mails = await Promise.all(ids.map((id) => db.auth.admin.getUserById(id).then((r) => r.data.user?.email ?? null)));
  return [...new Set(mails.filter((m): m is string => !!m && !m.includes('@alias.')))];
}

async function qui(source: string | null): Promise<string> {
  if (!source) return 'Fraudeur bloqué';
  const [p, s] = await Promise.all([
    db.from('profiles').select('full_name').eq('id', source).maybeSingle(),
    db.from('salons').select('name').eq('owner_id', source).limit(1).maybeSingle(),
  ]);
  const nom = (p.data as { full_name: string | null } | null)?.full_name ?? 'Sans nom';
  const salon = (s.data as { name: string } | null)?.name;
  return salon ? `${nom} (« ${salon} »)` : nom;
}

/** Une tentative refusée : alerte tout de suite, ou comptée pour la prochaine alerte. */
export function alerterTentative(log: FastifyBaseLogger, t: Tentative) {
  const cle = t.source ?? `ip:${t.ip}`;
  const now = Date.now();
  const s = suivi.get(cle);
  if (s && now - s.dernier < FENETRE_MS) {
    s.enAttente++;
    return;
  }
  const avant = s?.enAttente ?? 0;
  suivi.set(cle, { dernier: now, enAttente: 0 });
  if (suivi.size > 5000) suivi.clear();
  void envoyer(log, t, avant).catch((err) => log.warn({ err }, 'alerte fraude'));
}

async function envoyer(log: FastifyBaseLogger, t: Tentative, avant: number) {
  const [a, nom] = await Promise.all([destinataires(), qui(t.source)]);
  if (!a.length) return;
  const heure = new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Algiers', dateStyle: 'full', timeStyle: 'short' });
  const action = geste(t.path);
  const parIp = t.banKind === 'ip';
  const lignes: [string, string][] = [
    ['Quand', heure],
    ['Ce qu’il fait', action],
    ['Appareil', appareil(t.ua, t.app)],
    ['Adresse IP', t.ip ?? '—'],
    ['Reconnu par', { device: 'son appareil', fingerprint: 'l’empreinte de son téléphone + son adresse IP', user: 'son compte', email: 'son adresse e-mail', phone: 'son numéro', ip: 'son adresse IP seulement' }[t.banKind] ?? t.banKind],
  ];
  if (t.nouveauCompte) lignes.push(['Nouveau compte', `${t.nouveauCompte.email ?? t.nouveauCompte.id} — bloqué automatiquement`]);
  if (avant > 0) lignes.push(['Depuis l’alerte précédente', `${avant} autre(s) tentative(s) refusée(s)`]);
  const note = parIp
    ? 'Reconnu à son adresse IP seulement : en Algérie une IP mobile est partagée, ce peut être un autre abonné. Rien n’a été bloqué d’autre que la création de compte.'
    : 'Tout a été refusé. Ce que portait cette tentative (appareil, navigateur, compte) est désormais bloqué aussi.';
  const lien = 'https://salondz.com/admin/fraude';
  const subject = `Alerte fraude : ${nom} — ${action.toLowerCase()}`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f5f6;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#17181a">
<div style="max-width:520px;margin:0 auto;padding:24px 16px">
<div style="background:#fff;border:1px solid #e8e6dc;border-radius:14px;padding:20px">
<p style="margin:0 0 4px;font-size:13px;color:#c6613f;font-weight:600">Alerte fraude</p>
<p style="margin:0 0 16px;font-size:19px;font-weight:600">${echapper(nom)} revient sur Salon DZ</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${lignes
    .map(([k, v]) => `<tr><td style="padding:6px 0;color:#6b6b6b;vertical-align:top;width:42%">${echapper(k)}</td><td style="padding:6px 0">${echapper(v)}</td></tr>`)
    .join('')}</table>
<p style="margin:16px 0;font-size:13px;color:#6b6b6b">${echapper(note)}</p>
<a href="${lien}" style="display:inline-block;background:#121215;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-size:14px">Voir la page Fraude</a>
</div></div></body></html>`;
  const text = `${nom} revient sur Salon DZ\n\n${lignes.map(([k, v]) => `${k} : ${v}`).join('\n')}\n\n${note}\n\n${lien}`;
  for (const to of a) await sendMail(log, { to, subject, html, text, from: 'Salon DZ <contact@salondz.com>', replyTo: 'contact@salondz.com' });
}
