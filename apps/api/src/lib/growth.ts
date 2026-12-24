/**
 * CROISSANCE AUTOMATIQUE (9 déc. 2026, demande du propriétaire : « automatise le suivi et la
 * détection des anomalies ») — deux tâches du cron (`/internal/cron/tick`), jamais bloquantes.
 *
 * 1) RELANCE DES PROS INSCRITS SANS SALON. Constat du 8 déc. : 2 comptes pro créés pendant la
 *    campagne TikTok, 0 salon. Un compte sans salon ne rapporte rien ; une relance courte le ramène.
 *    Deux relances au plus, par notification (application Salon DZ Pro) ET par e-mail :
 *      palier 1 : 1 h après l'inscription (jusqu'à 24 h) — « Votre salon vous attend » ;
 *      palier 2 : 24 h après (jusqu'à 72 h)               — « Il ne manque que votre salon ».
 *    Entre 9 h et 21 h (heure d'Alger) seulement. Jamais un compte administrateur, suspendu ou de
 *    test (`@salondz.test`). Trace :
 *    `app_settings` `onboarding_nudge:<compte>` = { p1, p2 } (dates d'envoi).
 *
 * 2) VEILLE DU PARCOURS. Une fois par jour, à partir de 8 h (heure d'Alger), un bilan des 24 h aux
 *    administrateurs `owner` : visites, inscriptions pro et clientes, salons créés, réservations en
 *    ligne — et les ANOMALIES repérées (trafic qui repart sans rien faire, inscriptions sans salon,
 *    visites sans aucune inscription). Notification + e-mail. Trace : `growth_watch:last` = le jour.
 */
import type { FastifyBaseLogger } from 'fastify';
import { isAliasEmail, supportWhatsAppUrl } from '@salondz/constants';
import { config } from '../config';
import { db } from './supabase';
import { parLots } from './parLots';
import { proMessageMail, sendMail } from './email';

const H = 3_600_000;
const TEST_DOMAIN = '@salondz.test';
/** Réseaux payants suivis par la veille : c'est là qu'une anomalie coûte de l'argent. */
const PAYANTES = new Set(['tiktok', 'facebook', 'instagram', 'snapchat']);

const lien = (path: string) => `${config.webUrl.replace(/\/$/, '')}${path}`;
const prenomDe = (nom: string | null | undefined) => (nom ?? '').trim().split(/\s+/)[0] || null;

async function adminIds(): Promise<Set<string>> {
  const r = await db.from('platform_admins').select('user_id').is('disabled_at', null);
  if (r.error) throw r.error;
  return new Set((r.data ?? []).map((x) => x.user_id as string));
}

/** `app_settings.value` est du TEXTE : JSON écrit par `JSON.stringify`, relu par `JSON.parse` (comme `plans.ts`). */
async function lireReglage<T>(key: string): Promise<T | null> {
  const r = await db.from('app_settings').select('value').eq('key', key).maybeSingle();
  if (r.error) throw r.error;
  if (r.data?.value == null) return null;
  try {
    return JSON.parse(String(r.data.value)) as T;
  } catch {
    return String(r.data.value) as T;
  }
}

async function ecrireReglage(key: string, value: unknown): Promise<void> {
  const r = await db.from('app_settings').upsert({ key, value: JSON.stringify(value), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (r.error) throw r.error;
}

async function adresseDe(userId: string): Promise<string | null> {
  const u = await db.auth.admin.getUserById(userId).catch(() => null);
  const mail = u?.data.user?.email ?? null;
  return mail && !isAliasEmail(mail) ? mail : null;
}

/* -------------------------------------------------------------------------------- 1. Relance */

const PALIERS = {
  p1: {
    titre: 'Votre salon vous attend',
    corps: '2 minutes pour le mettre en ligne : vos clientes pourront réserver. 3 mois de Max offerts.',
    sujet: 'Votre salon vous attend sur Salon DZ',
    paragraphes: [
      'Votre espace professionnel est prêt. Il ne manque que votre salon : son nom et son adresse, et il est en ligne.',
      'Vos clientes réservent ensuite seules, 24 h/24, avec rappels automatiques. Vos 3 mois de Max sont offerts.',
    ],
  },
  p2: {
    titre: 'Il ne manque que votre salon',
    corps: 'Nom, adresse, et c’est en ligne. Vos 3 mois de Max offerts vous attendent.',
    sujet: 'Il ne manque que votre salon',
    paragraphes: [
      'Vous avez créé votre espace Salon DZ hier. Votre salon n’est pas encore en ligne : deux écrans suffisent.',
      'Besoin d’aide ? Répondez à cet e-mail ou écrivez-nous sur WhatsApp, on le crée avec vous.',
    ],
  },
} as const;

/** Salon créé mais PAS EN LIGNE (sans prestation) : invisible aux clientes — même relance, autre texte. */
const PALIERS_EN_LIGNE = {
  p1: {
    titre: 'Votre salon n’est pas encore visible',
    corps: 'Un toucher sur vos prestations et vos clientes peuvent réserver.',
    sujet: 'Votre salon n’est pas encore visible sur Salon DZ',
    paragraphes: [
      'Votre salon est créé, mais vos clientes ne le voient pas encore : il lui manque ses prestations.',
      'Elles sont déjà remplies aux prix courants : vérifiez-les et touchez « Mettre mon salon en ligne ».',
    ],
  },
  p2: {
    titre: 'Plus qu’une étape',
    corps: 'Vos prestations sont prêtes : mettez votre salon en ligne.',
    sujet: 'Plus qu’une étape pour votre salon',
    paragraphes: [
      'Votre salon n’est toujours pas visible. Vos prestations sont déjà remplies : un toucher suffit.',
      'Besoin d’aide ? Répondez à cet e-mail ou écrivez-nous sur WhatsApp, on le met en ligne avec vous.',
    ],
  },
} as const;

export async function nudgeProsWithoutSalon(log: FastifyBaseLogger): Promise<number> {
  // Jamais la nuit : une notification à 1 h du matin est une mauvaise première impression.
  const { heure } = alger();
  if (heure < 9 || heure >= 21) return 0;
  const now = Date.now();
  const comptes = await db
    .from('profiles')
    .select('id, full_name, created_at, suspended_at')
    .eq('role', 'pro')
    .gte('created_at', new Date(now - 72 * H).toISOString())
    .lte('created_at', new Date(now - 1 * H).toISOString())
    .limit(200);
  if (comptes.error) throw comptes.error;
  const liste = (comptes.data ?? []).filter((c) => !c.suspended_at);
  if (!liste.length) return 0;
  const [salons, admins] = await Promise.all([
    parLots(liste.map((c) => c.id as string), (lot) => db.from('salons').select('owner_id, is_published').in('owner_id', lot)),
    adminIds(),
  ]);
  if (salons.error) throw salons.error;
  // Activé = salon EN LIGNE ; un salon créé mais non publié est relancé lui aussi (9 déc. 2026).
  const enLigne = new Set((salons.data ?? []).filter((s) => s.is_published).map((s) => s.owner_id as string));
  const horsLigne = new Set((salons.data ?? []).filter((s) => !s.is_published).map((s) => s.owner_id as string));

  let envoyees = 0;
  for (const c of liste) {
    const id = c.id as string;
    if (enLigne.has(id) || admins.has(id)) continue;
    try {
      const age = now - new Date(c.created_at as string).getTime();
      const lu = await lireReglage<{ p1?: string; p2?: string } | string>(`onboarding_nudge:${id}`);
      // Une trace présente mais illisible vaut « déjà relancé » : jamais deux fois la même personne.
      if (lu !== null && typeof lu !== 'object') continue;
      const deja = lu ?? {};
      const palier: 'p1' | 'p2' | null = age < 24 * H ? (deja.p1 ? null : 'p1') : deja.p2 ? null : 'p2';
      if (!palier) continue;
      const adresse = await adresseDe(id);
      if (adresse?.toLowerCase().endsWith(TEST_DOMAIN)) continue;
      // Adresse pas encore confirmée : personne n'a de session, rien à relancer (23 déc. 2026).
      const compte = await db.auth.admin.getUserById(id);
      if (!compte.data.user?.email_confirmed_at) continue;
      // Trace d'abord : une erreur d'envoi ne doit jamais faire relancer deux fois la même personne.
      await ecrireReglage(`onboarding_nudge:${id}`, { ...deja, [palier]: new Date().toISOString() });
      const m = (horsLigne.has(id) ? PALIERS_EN_LIGNE : PALIERS)[palier];
      const ins = await db.from('notifications').insert({
        user_id: id,
        type: 'booking_completed',
        title: m.titre,
        body: m.corps,
        data: { kind: 'onboarding_nudge', palier, audience: 'pro', url: '/pro/onboarding/1' },
        booking_id: null,
      });
      if (ins.error) throw ins.error;
      if (adresse)
        await sendMail(log, {
          to: adresse,
          ...proMessageMail({
            prenom: prenomDe(c.full_name as string | null),
            subject: m.sujet,
            paragraphs: [...m.paragraphes],
            cta: horsLigne.has(id) ? 'Mettre mon salon en ligne' : 'Créer mon salon',
            url: lien('/pro/onboarding/1'),
            whatsapp: supportWhatsAppUrl(),
          }),
        }).catch((err) => log.error({ err }, 'relance pro : e-mail'));
      envoyees++;
    } catch (err) {
      log.error({ err, compte: id }, 'relance pro sans salon');
    }
  }
  return envoyees;
}

/* -------------------------------------------------------------------------------- 2. Veille */

interface Segment {
  dim: string;
  val: string;
  sessions: number;
  rebonds: number;
}

/** Jour d'Alger (UTC+1, sans heure d'été) et son heure. */
function alger(t = Date.now()) {
  const d = new Date(t + H);
  return { jour: d.toISOString().slice(0, 10), heure: d.getUTCHours() };
}

export async function runGrowthWatch(log: FastifyBaseLogger): Promise<boolean> {
  const { jour, heure } = alger();
  if (heure < 8) return false;
  if ((await lireReglage<string>('growth_watch:last')) === jour) return false;
  // Marqué AVANT le calcul : une erreur ne déclenche pas un bilan toutes les 10 minutes.
  await ecrireReglage('growth_watch:last', jour);

  const to = new Date();
  const from = new Date(to.getTime() - 24 * H);
  const [stats, pros, clientes, salons, rdv, sansSalon] = await Promise.all([
    db.rpc('site_stats', { p_from: from.toISOString(), p_to: to.toISOString() }),
    db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'pro').gte('created_at', from.toISOString()),
    db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'client').gte('created_at', from.toISOString()),
    db.from('salons').select('id', { count: 'exact', head: true }).gte('created_at', from.toISOString()),
    db.from('bookings').select('id', { count: 'exact', head: true }).eq('source', 'online').gte('created_at', from.toISOString()),
    prosSansSalon(),
  ]);
  for (const r of [stats, pros, clientes, salons, rdv]) if (r.error) throw r.error;
  const s = (stats.data ?? {}) as { total?: { sessions?: number }; segments?: Segment[] };
  const visites = s.total?.sessions ?? 0;
  const n = { pros: pros.count ?? 0, clientes: clientes.count ?? 0, salons: salons.count ?? 0, rdv: rdv.count ?? 0 };

  const anomalies: string[] = [];
  for (const seg of s.segments ?? []) {
    if (seg.dim !== 'src' || !PAYANTES.has(seg.val) || seg.sessions < 100) continue;
    const part = seg.rebonds / seg.sessions;
    if (part >= 0.9)
      anomalies.push(
        `${seg.val} : ${seg.sessions} visites, ${Math.round(part * 100)} % repartent sans rien faire — clics accidentels probables (vérifier que la pub ne tourne que dans l'application, pas sur son réseau partenaire).`,
      );
  }
  if (visites >= 300 && n.pros + n.clientes === 0) anomalies.push(`${visites} visites et aucune inscription en 24 h.`);
  if (sansSalon > 0) anomalies.push(`${sansSalon} pro(s) inscrit(s) depuis 3 jours sans salon (relance automatique en cours).`);

  const resume = `${visites} visites · ${n.pros} pro(s) · ${n.salons} salon(s) · ${n.clientes} cliente(s) · ${n.rdv} réservation(s) en ligne`;
  const admins = await db.from('platform_admins').select('user_id').eq('level', 'owner').is('disabled_at', null);
  if (admins.error) throw admins.error;
  for (const a of admins.data ?? []) {
    const id = a.user_id as string;
    try {
      const ins = await db.from('notifications').insert({
        user_id: id,
        type: 'booking_completed',
        title: anomalies.length ? `Bilan 24 h · ${anomalies.length} alerte(s)` : 'Bilan 24 h',
        body: (anomalies.length ? `${resume}. ${anomalies[0]}` : resume).slice(0, 240),
        data: { kind: 'growth_watch', url: '/admin/statistiques' },
        booking_id: null,
      });
      if (ins.error) throw ins.error;
      const adresse = await adresseDe(id);
      if (adresse)
        await sendMail(log, {
          to: adresse,
          ...proMessageMail({
            prenom: null,
            subject: anomalies.length ? `Salon DZ · bilan 24 h · ${anomalies.length} alerte(s)` : 'Salon DZ · bilan 24 h',
            paragraphs: [resume, ...(anomalies.length ? anomalies.map((x) => `⚠ ${x}`) : ['Aucune anomalie repérée.'])],
            cta: 'Voir les statistiques',
            url: lien('/admin/statistiques'),
            whatsapp: supportWhatsAppUrl(),
          }),
        }).catch((err) => log.error({ err }, 'veille : e-mail'));
    } catch (err) {
      log.error({ err }, 'veille du parcours');
    }
  }
  log.info({ resume, anomalies }, 'veille du parcours');
  return true;
}

async function prosSansSalon(): Promise<number> {
  const r = await db
    .from('profiles')
    .select('id')
    .eq('role', 'pro')
    .gte('created_at', new Date(Date.now() - 72 * H).toISOString())
    .limit(500);
  if (r.error) throw r.error;
  const ids = (r.data ?? []).map((x) => x.id as string);
  if (!ids.length) return 0;
  const [salons, admins] = await Promise.all([parLots(ids, (lot) => db.from('salons').select('owner_id').in('owner_id', lot)), adminIds()]);
  if (salons.error) throw salons.error;
  const avec = new Set((salons.data ?? []).map((s) => s.owner_id as string));
  return ids.filter((id) => !avec.has(id) && !admins.has(id)).length;
}
