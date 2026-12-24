import { createClient, type Session } from '@supabase/supabase-js';
import { REALTIME_EVENTS_PER_SECOND } from '@salondz/constants';
import { env } from './env';

const CLE_SESSION = 'salondz-auth';

/**
 * SESSION GARDÉE SUR L'APPAREIL, telle quelle. Jeton expiré et réseau coupé : Supabase rend « pas de
 * session » (après 30 s d'essais), et l'application renvoyait à la connexion quelqu'un de connecté. Il
 * n'efface la session gardée que si le serveur l'a REFUSÉE : présente, elle est encore bonne.
 */
export function sessionGardee(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLE_SESSION) ?? 'null') as Session | null;
    return s?.refresh_token && s.access_token && s.user?.id ? s : null;
  } catch {
    return null;
  }
}

/** Client navigateur (clé publique) : auth, realtime (affichage), storage. */
export const supabase = createClient(env.supabaseUrl, env.supabasePublishableKey, {
  auth: {
    /**
     * Flux IMPLICITE : le lien reçu par e-mail porte la session (jetons dans le fragment de
     * l'URL) et fonctionne depuis n'importe quel navigateur. En PKCE, le lien n'ouvrait de
     * session que dans le navigateur qui l'avait demandé : ouvert depuis l'application
     * Gmail ou un autre navigateur, il retombait sur la connexion.
     */
    flowType: 'implicit',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: CLE_SESSION,
  },
  realtime: { params: { eventsPerSecond: REALTIME_EVENTS_PER_SECOND } },
});
