/**
 * PRIX D'UNE PRESTATION, avec sa PROMOTION en cours (18 nov. 2026) : tag « −20 % », nouveau prix, ancien
 * prix barré. Sans promotion : le prix seul. Une requête en cache pour toute la page.
 */
import { usePromos } from '@salondz/api-client';
import { formatDA, formatPrix, promoFor, promoLabel, promoPrice } from '@salondz/constants';

/** `from` : prix « à partir de » (migration 0076), dit devant le prix. */
export function PromoPrice({ salonId, serviceId, priceDa, from }: { salonId: string; serviceId: string; priceDa: number; from?: boolean }) {
  const promos = usePromos().data?.find((x) => x.salonId === salonId)?.promos ?? [];
  const p = promoFor(serviceId, priceDa, promos);
  if (!p) return <>{formatPrix(priceDa, from)}</>;
  return (
    <>
      <span className="badge b-cn me-1.5 align-[1px]">{promoLabel(p)}</span>
      {formatPrix(promoPrice(priceDa, p), from)}
      <span className="promo-old">{formatDA(priceDa)}</span>
    </>
  );
}
