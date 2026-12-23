import { db } from './supabase';

/** Durée de la session d'administration du propriétaire, comptée depuis sa DERNIÈRE requête. */
export const OWNER_SESSION_HOURS = 36;
const DUREE_MS = OWNER_SESSION_HOURS * 3_600_000;
/** On n'écrit en base qu'une fois par tranche : une page d'administration fait plusieurs requêtes. */
const PAS_MS = 5 * 60_000;

/** Dernière activité ÉCRITE en base, par session : évite une lecture à chaque requête. */
const connues = new Map<string, number>();

/**
 * La session du propriétaire est-elle encore ouverte ? Si oui, cette requête la prolonge de 36 h.
 * Une session échue n'est jamais ranimée : il faut une nouvelle connexion, avec le code.
 * Base injoignable : seule l'heure de connexion compte, on n'ouvre rien de plus.
 */
export async function prolongerSessionOwner(
  s: { userId: string; sessionId: string | null; authAt: number | null },
  signaler: (err: unknown) => void,
): Promise<boolean> {
  const maintenant = Date.now();
  const connexion = (s.authAt ?? 0) * 1000;
  const ouverte = (vue: number) => maintenant - Math.max(connexion, vue) <= DUREE_MS;
  if (!s.sessionId) return ouverte(0);

  let vue = connues.get(s.sessionId) ?? 0;
  if (maintenant - vue < PAS_MS) return true;

  const lue = await db.from('admin_sessions').select('last_seen').eq('session_id', s.sessionId).maybeSingle();
  if (lue.error) signaler(lue.error);
  else if (lue.data) vue = Math.max(vue, Date.parse((lue.data as { last_seen: string }).last_seen));
  if (!ouverte(vue)) {
    connues.delete(s.sessionId);
    return false;
  }

  const ecrite = await db
    .from('admin_sessions')
    .upsert({ session_id: s.sessionId, user_id: s.userId, last_seen: new Date(maintenant).toISOString() });
  if (ecrite.error) signaler(ecrite.error);
  else connues.set(s.sessionId, maintenant);
  return true;
}
