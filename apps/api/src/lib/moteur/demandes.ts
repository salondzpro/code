/**
 * DEMANDE EXPIRÉE → LE PRO L'APPREND ET PEUT L'ÉVITER (11 déc. 2026, audit du moteur de croissance :
 * 37 % des demandes en ligne du premier salon perdues, 4 sur 5 prises le jour même).
 *
 * Quand une demande expire sans réponse (cron, étape 3b), le propriétaire du salon reçoit une
 * notification qui mène à ses règles de réservation (confirmation automatique). Au plus UNE par salon
 * et par semaine (`app_settings` `expire_nudge:<salon>`, posé avant l'envoi), seulement si le salon
 * confirme encore à la main. Texte écrit dans la langue du pro (`data.kind = 'expire_nudge'`, laissé
 * tel quel par `notifI18n`). Jamais bloquant.
 */
import type { FastifyBaseLogger } from 'fastify';
import { db } from '../supabase';
import { parLots } from '../parLots';
import { dispatchPendingPush } from '../push';
import { langueDe, type Langue } from '../notifI18n';

const SEMAINE = 7 * 86_400_000;
const URL_REGLES = '/pro/profil/regles';

function heure(iso: string, l: Langue): string {
  return new Intl.DateTimeFormat(l === 'ar' ? 'ar-DZ' : l === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Algiers' }).format(new Date(iso));
}

export function texteExpiration(l: Langue, h: string): { title: string; body: string } {
  return {
    title: { fr: 'Une cliente n’a pas eu de réponse', ar: 'زبونة لم تتلقَّ ردًا', en: 'A client got no answer' }[l],
    body: {
      fr: `Sa demande pour ${h} a expiré. Activez la confirmation automatique pour ne plus en perdre.`,
      ar: `انتهت صلاحية طلبها لموعد ${h}. فعّل التأكيد التلقائي حتى لا تخسر طلبات أخرى.`,
      en: `Her request for ${h} expired. Turn on automatic confirmation so you don’t lose more.`,
    }[l],
  };
}

export async function relancerApresExpiration(log: FastifyBaseLogger, expirees: { salon_id: string; starts_at: string }[]): Promise<number> {
  const parSalon = new Map<string, string>();
  for (const b of expirees) if (!parSalon.has(b.salon_id)) parSalon.set(b.salon_id, b.starts_at);
  if (!parSalon.size) return 0;
  const salons = await parLots([...parSalon.keys()], (lot) => db.from('salons').select('id, owner_id, auto_confirm, is_visible').in('id', lot));
  if (salons.error) throw salons.error;
  let n = 0;
  for (const s of (salons.data ?? []) as { id: string; owner_id: string | null; auto_confirm: boolean; is_visible: boolean }[]) {
    if (!s.owner_id || s.auto_confirm || !s.is_visible) continue;
    const cle = `expire_nudge:${s.id}`;
    const prec = await db.from('app_settings').select('value').eq('key', cle).maybeSingle();
    if (prec.error) throw prec.error;
    const derniere = prec.data?.value ? new Date(JSON.parse(String(prec.data.value)) as string).getTime() : 0;
    if (Date.now() - derniere < SEMAINE) continue;
    const pose = await db.from('app_settings').upsert({ key: cle, value: JSON.stringify(new Date().toISOString()), updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (pose.error) throw pose.error;
    const prof = await db.from('profiles').select('locale').eq('id', s.owner_id).maybeSingle();
    const l = langueDe(prof.data?.locale);
    const ins = await db.from('notifications').insert({
      user_id: s.owner_id,
      type: 'booking_completed',
      ...texteExpiration(l, heure(parSalon.get(s.id)!, l)),
      data: { kind: 'expire_nudge', audience: 'pro', url: URL_REGLES, salonId: s.id },
      booking_id: null,
    });
    if (ins.error) throw ins.error;
    n += 1;
  }
  if (n) await dispatchPendingPush(log).catch((err) => log.error({ err }, 'relance expiration : envoi poussé'));
  return n;
}
