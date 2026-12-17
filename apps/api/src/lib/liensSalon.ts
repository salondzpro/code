/**
 * Lien d'un salon (`salondz.com/<lien>`) : changeable par le professionnel (17 déc. 2026, demande du
 * propriétaire). Chaque ancien lien reste au salon qui l'a porté (`salon_slug_aliases`, migration
 * 0084) : un QR imprimé ou un lien partagé continue d'ouvrir SA page, jamais celle d'un autre.
 */
import { isRootSlug, SALON_SLUG_CHANGES_MAX } from '@salondz/constants';
import { db } from './supabase';
import { conflict } from './errors';

export type LienStatut = 'available' | 'current' | 'taken' | 'reserved';

/** Ce lien peut-il être pris par ce salon ? Un ancien lien du même salon se reprend. */
export async function statutLien(slug: string, salonId: string | null): Promise<LienStatut> {
  if (!isRootSlug(slug)) return 'reserved';
  const [salon, alias] = await Promise.all([
    db.from('salons').select('id').eq('slug', slug).maybeSingle(),
    db.from('salon_slug_aliases').select('salon_id').eq('slug', slug).maybeSingle(),
  ]);
  if (salon.error) throw salon.error;
  if (alias.error) throw alias.error;
  if (salon.data) return salon.data.id === salonId ? 'current' : 'taken';
  if (alias.data && alias.data.salon_id !== salonId) return 'taken';
  return 'available';
}

/** Change le lien du salon ; l’ancien est gardé et continue de mener à la même page.
 *  `parAdmin` : l’administration (pilotage) n’a pas de limite de changements. */
export async function changerLien(salonId: string, ancien: string, nouveau: string, parAdmin = false): Promise<void> {
  const statut = await statutLien(nouveau, salonId);
  if (statut === 'current') return;
  if (statut === 'reserved') throw conflict('SLUG_RESERVED', 'Ce lien est réservé par Salon DZ. Choisissez-en un autre.');
  if (statut === 'taken') throw conflict('SLUG_TAKEN', 'Ce lien est déjà pris par un autre salon.');

  const anciens = await db.from('salon_slug_aliases').select('slug').eq('salon_id', salonId);
  if (anciens.error) throw anciens.error;
  const dejaPorte = (anciens.data ?? []).some((a) => a.slug === nouveau);
  if (!parAdmin && !dejaPorte && (anciens.data ?? []).length >= SALON_SLUG_CHANGES_MAX)
    throw conflict('SLUG_CHANGES_LIMIT', 'Vous avez déjà changé de lien plusieurs fois. Écrivez-nous pour le changer encore.');

  // L'ancien lien d'abord : s'il manquait, un autre salon pourrait le prendre entre-temps.
  const garde = await db.from('salon_slug_aliases').upsert({ slug: ancien, salon_id: salonId }, { onConflict: 'slug' });
  if (garde.error) throw garde.error;
  const maj = await db.from('salons').update({ slug: nouveau }).eq('id', salonId);
  if (maj.error) {
    if ((maj.error as { code?: string }).code === '23505') throw conflict('SLUG_TAKEN', 'Ce lien est déjà pris par un autre salon.');
    throw maj.error;
  }
  if (dejaPorte) {
    const del = await db.from('salon_slug_aliases').delete().eq('slug', nouveau).eq('salon_id', salonId);
    if (del.error) throw del.error;
  }
}

/** Lien actuel du salon qui a porté cet ancien lien, ou `null`. */
export async function lienActuel(ancien: string): Promise<string | null> {
  const res = await db.from('salon_slug_aliases').select('salons(slug)').eq('slug', ancien).maybeSingle();
  if (res.error) throw res.error;
  const s = (res.data as { salons: { slug: string } | { slug: string }[] | null } | null)?.salons;
  return (Array.isArray(s) ? s[0]?.slug : s?.slug) ?? null;
}
