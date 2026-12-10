/**
 * PRIX « À PARTIR DE » ET SUPPLÉMENTS (migration 0076). `create_booking_multi` fige nom, durée et prix
 * des prestations ; ce qui suit s'écrit JUSTE APRÈS, sur le rendez-vous créé :
 *  - `price_from` si une des prestations a un prix « à partir de » ;
 *  - les suppléments cochés : prix ajouté au total, noms ajoutés au nom du rendez-vous (« Piercing nez
 *    + Avec motif » — c'est ce que l'agenda, les fiches et l'historique affichent déjà), liste figée
 *    dans `bookings.options` ;
 *  - leur TEMPS EN PLUS : le rendez-vous est allongé. Les disponibilités l'ont déjà compté
 *    (`optionsMinutes`, route publique) ; si un autre rendez-vous a pris la place entre-temps,
 *    l'exclusion de la base refuse l'allongement : le rendez-vous est retiré et le créneau dit pris ;
 *  - le versement éventuel, recalculé sur le nouveau total (même règle que `depositFor`).
 * Un identifiant de supplément qui n'appartient pas aux prestations choisies est ignoré.
 */
import { depositFor, type DepositMode } from '@salondz/constants';
import type { ServiceOption } from '@salondz/types';
import { db } from './supabase';
import { conflict } from './errors';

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

export async function applyPriceOptions(
  bookingId: string,
  salonId: string,
  serviceIds: string[],
  optionIds: string[] = [],
): Promise<void> {
  const rows = await loadOptions(salonId, serviceIds);
  const priceFrom = rows.some((r) => r.price_from);
  const chosen = pick(rows, serviceIds, optionIds);
  if (!priceFrom && chosen.length === 0) return;

  const cur = await db
    .from('bookings')
    .select('price_da, service_name, duration_minutes, starts_at, deposit_amount, salons!inner(deposit_mode, deposit_value)')
    .eq('id', bookingId)
    .single();
  if (cur.error) throw cur.error;
  const b = cur.data as unknown as {
    price_da: number;
    service_name: string;
    duration_minutes: number;
    starts_at: string;
    deposit_amount: number | null;
    salons: { deposit_mode: DepositMode | null; deposit_value: number | null };
  };
  const patch: Record<string, unknown> = { price_from: priceFrom };
  if (chosen.length) {
    const extra = chosen.reduce((a, o) => a + o.priceDa, 0);
    const minutes = chosen.reduce((a, o) => a + (o.minutes ?? 0), 0);
    const price = b.price_da + extra;
    patch.price_da = price;
    patch.service_name = [b.service_name, ...chosen.map((o) => o.name)].join(' + ').slice(0, 200);
    patch.options = chosen.map((o) => ({ id: o.id, name: o.name, priceDa: o.priceDa, ...(o.minutes ? { minutes: o.minutes } : {}) }));
    if (minutes > 0) {
      const duration = b.duration_minutes + minutes;
      patch.duration_minutes = duration;
      patch.ends_at = new Date(new Date(b.starts_at).getTime() + duration * 60_000).toISOString();
    }
    if (b.deposit_amount != null)
      patch.deposit_amount =
        depositFor(price, b.salons.deposit_mode ?? 'off', b.salons.deposit_value ?? 0) ?? b.deposit_amount;
  }
  const upd = await db.from('bookings').update(patch).eq('id', bookingId);
  if (upd.error) {
    // 23P01 = exclusion : le temps en plus chevauche un autre rendez-vous pris entre-temps.
    if (upd.error.code === '23P01') {
      await db.from('bookings').delete().eq('id', bookingId);
      throw conflict('SLOT_TAKEN', 'Ce créneau ne laisse plus le temps du supplément. Choisissez une autre heure.');
    }
    throw upd.error;
  }
}
