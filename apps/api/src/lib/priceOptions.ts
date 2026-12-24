/**
 * PRIX « À PARTIR DE » ET SUPPLÉMENTS (migration 0076). `create_booking_multi` fige nom, durée et prix
 * des prestations ; ce qui suit s'écrit DANS LA MÊME TRANSACTION (`create_booking_full`, 0091) :
 *  - `price_from` si une des prestations a un prix « à partir de » ;
 *  - les suppléments cochés : prix ajouté au total, noms ajoutés au nom du rendez-vous (« Piercing nez
 *    + Avec motif » — c'est ce que l'agenda, les fiches et l'historique affichent déjà), liste figée
 *    dans `bookings.options` ;
 *  - leur TEMPS EN PLUS : le rendez-vous est allongé. Les disponibilités l'ont déjà compté
 *    (`optionsMinutes`, route publique) ; si un autre rendez-vous a pris la place entre-temps,
 *    l'exclusion de la base refuse tout le rendez-vous et le créneau est dit pris ;
 *  - le versement éventuel, recalculé sur le nouveau total (même règle que `depositFor`).
 * Un identifiant de supplément qui n'appartient pas aux prestations choisies est ignoré.
 */
import type { ServiceOption } from '@salondz/types';
import { db } from './supabase';

async function loadOptions(salonId: string, serviceIds: string[]) {
  const res = await db
    .from('services')
    .select('id, price_from, options')
    .eq('salon_id', salonId)
    .in('id', serviceIds);
  if (res.error) throw res.error;
  return res.data as { id: string; price_from: boolean; options: ServiceOption[] | null }[];
}

const pick = (rows: Awaited<ReturnType<typeof loadOptions>>, serviceIds: string[], optionIds: string[]) => {
  const wanted = new Set(optionIds);
  return serviceIds.flatMap((id) => rows.find((r) => r.id === id)?.options ?? []).filter((o) => wanted.has(o.id));
};

/** Minutes en plus des suppléments cochés (créneaux de « Quand ? »). */
export async function optionsMinutes(salonId: string, serviceIds: string[], optionIds: string[]): Promise<number> {
  if (!optionIds.length) return 0;
  const chosen = pick(await loadOptions(salonId, serviceIds), serviceIds, optionIds);
  return chosen.reduce((a, o) => a + (o.minutes ?? 0), 0);
}

/** Ce que `create_booking_full` écrit avec le rendez-vous : prix « à partir de » et suppléments cochés. */
export async function priceOptionsParams(
  salonId: string,
  serviceIds: string[],
  optionIds: string[] = [],
): Promise<{ p_price_from: boolean; p_options: { id: string; name: string; priceDa: number; minutes?: number }[] | null }> {
  const rows = await loadOptions(salonId, serviceIds);
  const chosen = pick(rows, serviceIds, optionIds);
  return {
    p_price_from: rows.some((r) => r.price_from),
    p_options: chosen.length
      ? chosen.map((o) => ({ id: o.id, name: o.name, priceDa: o.priceDa, ...(o.minutes ? { minutes: o.minutes } : {}) }))
      : null,
  };
}
