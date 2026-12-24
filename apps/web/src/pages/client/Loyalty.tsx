/**
 * « MES CARTES FIDÉLITÉ » (18 nov. 2026, refaite le 24 déc. 2026) : toutes les cartes du client, la plus
 * proche de la récompense d'abord, une recherche par salon et le QR code à présenter au comptoir.
 */
import { useState } from 'react';
import { useMyLoyalty } from '@salondz/api-client';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { EmptyState, LinkButton, SearchBox, Skeleton, TopBar } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { CarteFideliteClient } from '@/components/MesCartes';
import { ICONE } from '@/lib/actionIcons';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';

/** Sans accents ni majuscules : « elegance » trouve « Élégance ». */
const simple = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function Loyalty() {
  const cards = useMyLoyalty();
  const [q, setQ] = useState('');
  const visibles = (cards.data ?? []).filter((c) => simple(c.salon.name).includes(simple(q)));
  return (
    <Screen bottom={NAV_PAD} gap={12}>
      <TopBar backTo="/profil" title={t('Mes cartes fidélité')} />
      {cards.isPending ? (
        <Skeleton className="h-[9rem] w-full !rounded-[var(--radius-card)]" />
      ) : cards.isError ? (
        <ErrorMessage error={cards.error} retry={() => cards.refetch()} />
      ) : cards.data.length === 0 ? (
        <EmptyState
          icon={ICONE.fidelite}
          title={t('Aucune carte pour l’instant')}
          description={t('Réservez sur Salon DZ dans un salon qui affiche la carte fidélité : chaque visite vous rapproche d’une récompense.')}
          action={
            <LinkButton to={MARCHE} icon={ICONE.explorer}>
              {t('Trouver un salon')}
            </LinkButton>
          }
        />
      ) : (
        <>
          <SearchBox value={q} onChange={setQ} placeholder={t('Rechercher un salon')} />
          {visibles.map((c) => (
            <CarteFideliteClient key={c.salon.id} carte={c} />
          ))}
          {visibles.length === 0 && (
            <p className="mcf-vide" role="status">
              {t('Aucune carte à ce nom')}
            </p>
          )}
        </>
      )}
    </Screen>
  );
}
