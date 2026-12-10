/**
 * LE PRO APPREND QU'ON L'A MIS EN FAVORI (10 déc. 2026, demande du propriétaire : « le satisfaire et
 * le pousser à rester sur Salon DZ »).
 *
 * Un favori est un signal que le pro ne voyait nulle part : une cliente le garde pour revenir réserver.
 * Le lui dire, chiffre à l'appui (« vous êtes dans les favoris de 12 clientes »), c'est lui montrer ce
 * que la plateforme lui apporte — la même raison de rester que « Ma page », où la notification mène.
 *
 * Règles, pour que le signal reste une bonne nouvelle et jamais du bruit :
 *   - ANONYME : le favori est un geste privé de la cliente, le pro n'apprend jamais qui. Seuls le genre
 *     (« Une cliente » / « Un client ») et le total sont dits.
 *   - UNE FOIS PAR PERSONNE ET PAR SALON, pour toujours (`app_settings` `fav_notif:<salon>:<compte>`,
 *     posé AVANT l'envoi : deux touchers simultanés n'envoient qu'une fois). Retirer puis remettre le
 *     cœur n'est pas une nouvelle.
 *   - REGROUPÉES : tant qu'une notification de favori de moins de `REGROUPEMENT_H` heures n'est pas
 *     lue, les suivantes la METTENT À JOUR (« 3 clientes ont ajouté votre salon… ») sans nouvel envoi
 *     poussé — un salon qui plaît ne fait pas vibrer le téléphone dix fois dans la journée.
 *   - PALIERS fêtés à part (`PALIERS` : le premier, 5, 10, 25…) : toujours une notification neuve.
 *   - Salon visible seulement (`is_visible`), jamais le propriétaire lui-même.
 * Jamais bloquant : la route du favori répond sans attendre, une erreur se journalise.
 * Textes traduits dans `lib/notifI18n.ts` (même phrases, même ordre).
 */
import type { FastifyBaseLogger } from 'fastify';
import { db } from './supabase';
import { dispatchPendingPush } from './push';

/** Totaux fêtés par une notification à eux. */
export const PALIERS = [1, 5, 10, 25, 50, 100, 250, 500, 1000];
/** Fenêtre de regroupement des favoris non encore lus. */
const REGROUPEMENT_H = 6;
/** Où mène la notification : ce que Salon DZ apporte au salon. */
const URL_PRO = '/pro/ma-page';

interface Mots {
  /** « Une cliente » / « Un client » : la personne qui vient d'ajouter le salon. */
  un: string;
  /** « elle » / « il ». */
  pronom: string;
  /** « clientes » / « clients » : la clientèle du salon, pour les totaux. */
  pluriel: string;
  /** « elles » / « ils ». */
  pronomPluriel: string;
}

function mots(genreClient: string | null, cible: string | null): Mots {
  const femmes = cible === 'women';
  const elle = genreClient ? genreClient === 'female' : femmes;
  return {
    un: elle ? 'Une cliente' : 'Un client',
    pronom: elle ? 'elle' : 'il',
    pluriel: femmes ? 'clientes' : 'clients',
    pronomPluriel: femmes ? 'elles' : 'ils',
  };
}

/** Titre et message d'une notification de favori ; `nouveaux` = favoris réunis dans la même notification. */
export function texteFavori(total: number, nouveaux: number, m: Mots): { title: string; body: string } {
  if (total === 1) {
    return {
      title: 'Votre premier favori',
      body: `${m.un} vient d’ajouter votre salon à ses favoris : ${m.pronom} vous retrouvera en un toucher pour réserver.`,
    };
  }
  if (PALIERS.includes(total) && nouveaux === 1) {
    return {
      title: `Déjà ${total} favoris`,
      body: `Votre salon est dans les favoris de ${total} ${m.pluriel} sur Salon DZ : ${m.pronomPluriel} vous retrouvent en un toucher pour réserver.`,
    };
  }
  if (nouveaux > 1) {
    return {
      title: 'Nouveaux favoris',
      body: `${nouveaux} ${m.pluriel} ont ajouté votre salon à leurs favoris. Vous êtes dans les favoris de ${total} ${m.pluriel}.`,
    };
  }
  return {
    title: 'Nouveau favori',
    body: `${m.un} vient d’ajouter votre salon à ses favoris. Vous êtes dans les favoris de ${total} ${m.pluriel}.`,
  };
}

export async function notifierFavori(log: FastifyBaseLogger, userId: string, salonId: string): Promise<void> {
  const [salonRes, clientRes] = await Promise.all([
    db.from('salons').select('owner_id, gender_target, is_visible').eq('id', salonId).maybeSingle(),
    db.from('profiles').select('gender').eq('id', userId).maybeSingle(),
  ]);
  if (salonRes.error) throw salonRes.error;
  const salon = salonRes.data as { owner_id: string | null; gender_target: string | null; is_visible: boolean } | null;
  if (!salon?.owner_id || !salon.is_visible || salon.owner_id === userId) return;

  // Une fois par personne et par salon : la clé est posée d'abord, le conflit dit « déjà prévenu ».
  const marque = await db
    .from('app_settings')
    .insert({ key: `fav_notif:${salonId}:${userId}`, value: new Date().toISOString() });
  if (marque.error) {
    if (marque.error.code === '23505') return;
    throw marque.error;
  }

  const compte = await db.from('favorites').select('user_id', { count: 'exact', head: true }).eq('salon_id', salonId);
  if (compte.error) throw compte.error;
  const total = Math.max(1, compte.count ?? 1);
  const m = mots((clientRes.data?.gender as string | null) ?? null, salon.gender_target);

  // Regroupement : une notification de favori encore non lue et récente absorbe celle-ci (pas de palier).
  if (!PALIERS.includes(total)) {
    const depuis = new Date(Date.now() - REGROUPEMENT_H * 3_600_000).toISOString();
    const ouverte = await db
      .from('notifications')
      .select('id, data')
      .eq('user_id', salon.owner_id)
      .eq('data->>kind', 'favorite')
      .eq('data->>salonId', salonId)
      .is('read_at', null)
      .gte('created_at', depuis)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (ouverte.error) throw ouverte.error;
    if (ouverte.data) {
      const data = (ouverte.data.data ?? {}) as Record<string, unknown>;
      const nouveaux = (Number(data.count) || 1) + 1;
      const maj = await db
        .from('notifications')
        .update({ ...texteFavori(total, nouveaux, m), data: { ...data, count: nouveaux, total } })
        .eq('id', ouverte.data.id);
      if (maj.error) throw maj.error;
      return;
    }
  }

  const ins = await db.from('notifications').insert({
    user_id: salon.owner_id,
    type: 'booking_completed',
    ...texteFavori(total, 1, m),
    data: { kind: 'favorite', audience: 'pro', url: URL_PRO, salonId, count: 1, total },
    booking_id: null,
  });
  if (ins.error) throw ins.error;
  await dispatchPendingPush(log);
}
