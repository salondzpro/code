/**
 * PRIX « À PARTIR DE » ET SUPPLÉMENTS (migration 0076). `create_booking_multi` fige nom, durée et prix
 * des prestations ; ce qui suit s'écrit JUSTE APRÈS, sur le rendez-vous créé :
 *  - `price_from` si une des prestations a un prix « à partir de » ;
 *  - les suppléments cochés : prix ajouté au total, noms ajoutés au nom du rendez-vous (« Piercing nez
 *    + Avec motif » — c'est ce que l'agenda, les fiches et l'historique affichent déjà), liste figée
 *    dans `bookings.options` ;
 *  - le versement éventuel, recalculé sur le nouveau total (même règle que `depositFor`).
 * Les suppléments ne changent pas la durée : les créneaux restent l'affaire des fonctions SQL.
 * Un identifiant de supplément qui n'appartient pas aux prestations choisies est ignoré.
 */
import { depositFor, type DepositMode } from '@salondz/constants';
import type { ServiceOption } from '@salondz/types';
import { db } from './supabase';

export async function applyPriceOptions(
  bookingId: string,
  salonId: string,
  serviceIds: string[],
  optionIds: string[] = [],
): Promise<void> {
  const res = await db
    .from('services')
    .select('id, price_from, options')
    .eq('salon_id', salonId)
    .in('id', serviceIds);
  if (res.error) throw res.error;
  const rows = res.data as { id: string; price_from: boolean; options: ServiceOption[] | null }[];
  const priceFrom = rows.some((r) => r.price_from);
  const wanted = new Set(optionIds);
  const chosen = serviceIds
    .flatMap((id) => rows.find((r) => r.id === id)?.options ?? [])
    .filter((o) => wanted.has(o.id));
  if (!priceFrom && chosen.length === 0) return;

  const cur = await db
    .from('bookings')
    .select('price_da, service_name, deposit_amount, salons!inner(deposit_mode, deposit_value)')
    .eq('id', bookingId)
    .single();
  if (cur.error) throw cur.error;
  const b = cur.data as unknown as {
    price_da: number;
    service_name: string;
    deposit_amount: number | null;
    salons: { deposit_mode: DepositMode | null; deposit_value: number | null };
  };
  const patch: Record<string, unknown> = { price_from: priceFrom };
  if (chosen.length) {
    const extra = chosen.reduce((a, o) => a + o.priceDa, 0);
    const price = b.price_da + extra;
    patch.price_da = price;
    patch.service_name = [b.service_name, ...chosen.map((o) => o.name)].join(' + ').slice(0, 200);
    patch.options = chosen.map((o) => ({ id: o.id, name: o.name, priceDa: o.priceDa }));
    if (b.deposit_amount != null)
      patch.deposit_amount =
        depositFor(price, b.salons.deposit_mode ?? 'off', b.salons.deposit_value ?? 0) ?? b.deposit_amount;
  }
  const upd = await db.from('bookings').update(patch).eq('id', bookingId);
  if (upd.error) throw upd.error;
}
