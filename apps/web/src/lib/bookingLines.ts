/**
 * Lignes d'un rendez-vous, UNE définition pour la confirmation, la fiche cliente et la fiche pro :
 * chaque prestation (`items`), puis chaque SUPPLÉMENT retenu (migration 0076) — « + Avec motif ».
 * Le total (`priceDa` du rendez-vous) les compte déjà.
 */
import type { Booking } from '@salondz/types';

export interface BookingLine {
  id: string;
  serviceName: string;
  durationMinutes: number | null;
  priceDa: number;
}

export function bookingLines(
  b: Pick<Booking, 'id' | 'serviceName' | 'durationMinutes' | 'priceDa' | 'items' | 'options'>,
): BookingLine[] {
  if (!b.items?.length)
    return [{ id: b.id, serviceName: b.serviceName, durationMinutes: b.durationMinutes, priceDa: b.priceDa }];
  return [
    ...b.items.map((it) => ({ id: it.id, serviceName: it.serviceName, durationMinutes: it.durationMinutes, priceDa: it.priceDa })),
    ...(b.options ?? []).map((o) => ({ id: o.id, serviceName: `+ ${o.name}`, durationMinutes: null, priceDa: o.priceDa })),
  ];
}
