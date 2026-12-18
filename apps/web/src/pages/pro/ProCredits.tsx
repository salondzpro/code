/**
 * CRÉDITS CLIENTS (18 nov. 2026) : qui doit combien, le plus gros d'abord, et le total dû en tête.
 * Chaque ligne ouvre la fiche du client, où l'on encaisse.
 */
import { HandCoins } from 'lucide-react';
import { useProCredits } from '@salondz/api-client';
import { formatDA, formatDateShortDZ } from '@salondz/constants';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { Avatar, Skeleton } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Carte, Ligne, Tete, TitreSection, Vide } from '@/components/SousPage';
import { t } from '@/i18n';

export function ProCredits() {
  const q = useProCredits();
  const total = (q.data ?? []).reduce((a, r) => a + Math.max(0, r.balance), 0);
  const avances = (q.data ?? []).reduce((a, r) => a + Math.max(0, -r.balance), 0);
  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Crédits clients')} retour="/pro/parametres" />
      {q.isPending ? (
        <Skeleton className="h-[8rem] w-full !rounded-[14px]" />
      ) : q.isError ? (
        <ErrorMessage error={q.error} retry={() => q.refetch()} />
      ) : q.data.length === 0 ? (
        <Vide icone={HandCoins} titre={t('Aucun crédit en cours')} sous={t('Se note depuis la fiche d’une cliente.')} />
      ) : (
        <>
          <div className="spx-c">
            <div className="spx-l" style={{ display: 'block' }}>
              <small className="block text-[12.5px] text-subtle">{t('Total dû')}</small>
              <span className="spx-big text-danger" dir="ltr">{formatDA(total)}</span>
              {avances > 0 && (
                <span className="pmx-tg ok mt-2" dir="ltr">
                  {t('Avances des clients')} +{formatDA(avances)}
                </span>
              )}
            </div>
          </div>
          <TitreSection>{t('Clientes')}</TitreSection>
          <Carte>
            {q.data.map((r) => (
              <Ligne
                key={r.clientKey}
                to={`/pro/clients/${encodeURIComponent(r.clientKey)}`}
                media={<Avatar name={r.name} size={40} />}
                titre={r.name}
                sous={r.lastAt ? formatDateShortDZ(r.lastAt) : undefined}
                droite={
                  <b className={`spx-pr ${r.balance > 0 ? 'text-danger' : 'text-ok-fg'}`} dir="ltr">
                    {r.balance > 0 ? formatDA(r.balance) : `+${formatDA(-r.balance)}`}
                  </b>
                }
              />
            ))}
          </Carte>
        </>
      )}
    </Screen>
  );
}
