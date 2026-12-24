/**
 * LE PRO A-T-IL L'APPLICATION ? (17 déc. 2026, demande du propriétaire : « vérifie si les
 * professionnels sont bien sur l'application, écris-le dans le super admin, il faut être sûr »).
 *
 * Seules des PREUVES comptent, jamais une supposition :
 *   1. un passage de l'application sur ce compte (`device_sightings`, identifiant NATIF `n:…`, que
 *      seul un binaire Salon DZ / Salon DZ Pro envoie ; `app = 'pro'` = Salon DZ Pro) — enregistré
 *      depuis le 12 déc. 2026, avec la date de la dernière ouverture ;
 *   2. un jeton de notification de téléphone (`push_tokens`, ios / android) : seul un binaire en
 *      inscrit un. Apple et Google le déclarent mort quand l'application est désinstallée, et
 *      l'envoi le retire (`retirerJetons`) : un jeton présent = application encore là au dernier envoi.
 *
 * `notifications` = un appareil qui RECEVRA une notification pour ce compte (`appareilPourRole`) —
 * exactement ce que fait l'envoi. Une application ouverte sans jeton = notifications refusées ou
 * jamais accordées sur ce téléphone.
 */
import { db } from './supabase';
import { parLots } from './parLots';
import { appareilPourRole } from './push';

export interface AppliEtat {
  /** Application vue sur ce compte : Salon DZ Pro, Salon DZ (application cliente), ou aucune. */
  appli: 'pro' | 'salondz' | null;
  systeme: 'ios' | 'android' | null;
  /** Dernière ouverture connue de l'application (ISO), ou nul si seul un jeton le prouve. */
  vueLe: string | null;
  /** Une notification envoyée maintenant arriverait sur un téléphone. */
  notifications: boolean;
}

const systemeDe = (ua: string | null | undefined): 'ios' | 'android' | null =>
  !ua ? null : /Android/i.test(ua) ? 'android' : /iPhone|iPad|iOS/i.test(ua) ? 'ios' : null;

/** État de l'application pour chaque compte demandé (absent de la base = aucune preuve). */
export async function etatsAppli(ids: string[], role: 'pro' | 'client' = 'pro'): Promise<Map<string, AppliEtat>> {
  const out = new Map<string, AppliEtat>();
  if (!ids.length) return out;
  const [vus, jetons] = await Promise.all([
    parLots(ids, (lot) => db.from('device_sightings').select('user_key, app, ua, last_seen').in('user_key', lot).like('device', 'n:%')),
    parLots(ids, (lot) => db.from('push_tokens').select('user_id, app_id, platform').in('user_id', lot)),
  ]);
  if (vus.error) throw vus.error;
  if (jetons.error) throw jetons.error;

  for (const id of ids) {
    const mesVus = ((vus.data ?? []) as { user_key: string; app: string | null; ua: string | null; last_seen: string }[])
      .filter((v) => v.user_key === id)
      .sort((a, b) => (a.last_seen < b.last_seen ? 1 : -1));
    const mesJetons = ((jetons.data ?? []) as { user_id: string; app_id: string | null; platform: string | null }[]).filter(
      (t) => t.user_id === id && (t.platform === 'ios' || t.platform === 'android'),
    );
    const dernier = mesVus.find((v) => v.app === 'pro') ?? mesVus[0] ?? null;
    const jeton = mesJetons.find((t) => t.app_id === 'pro.salondz.app') ?? mesJetons[0] ?? null;
    const appli: AppliEtat['appli'] = mesVus.some((v) => v.app === 'pro') || mesJetons.some((t) => t.app_id === 'pro.salondz.app')
      ? 'pro'
      : mesVus.length || mesJetons.length
        ? 'salondz'
        : null;
    out.set(id, {
      appli,
      systeme: systemeDe(dernier?.ua) ?? (jeton?.platform as 'ios' | 'android' | undefined) ?? null,
      vueLe: dernier?.last_seen ?? null,
      notifications: mesJetons.some((t) => appareilPourRole(t, role)),
    });
  }
  return out;
}

export async function etatAppli(id: string, role: 'pro' | 'client' = 'pro'): Promise<AppliEtat> {
  return (await etatsAppli([id], role)).get(id)!;
}
