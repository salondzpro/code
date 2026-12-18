/**
 * Profil → Catalogue : Catalogue → Catégorie → Prestation. Les catégories organisent (sans image) ; chaque
 * prestation a une image représentative, un prix et une durée. « + Ajouter une prestation » : nom → catégorie →
 * prix → durée → 1 photo → enregistrer. Les photos du travail réel vont dans « Réalisations » (Mon salon).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Camera, Scissors, Tags } from 'lucide-react';
import { useProSalon, useProServiceMutations } from '@salondz/api-client';
import { groupServices, formatPrix } from '@salondz/constants';
import { formatDuration } from '@/lib/format';
import { I, IconButton, Img } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Carte, Ligne, Onglets, RondPlus, Tete, Vide } from '@/components/SousPage';
import { t } from '@/i18n';

export function ProServices() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const { remove } = useProServiceMutations();
  const [onglet, setOnglet] = useState<string | null>(null);
  if (!salon) return <PageLoading />;
  const groups = groupServices(salon.services);
  const courant = (groups.find((g) => g.name === onglet) ?? groups[0])!;
  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Prestations')} retour="/pro">
        <IconButton aria-label={t('Catégories')} title={t('Catégories')} onClick={() => navigate('/pro/categories')}>
          <I icon={Tags} size={18} />
        </IconButton>
        <RondPlus label={t('Ajouter une prestation')} onClick={() => navigate('/pro/onboarding/6')} />
      </Tete>
      <ErrorMessage error={remove.error} />
      {groups.length === 0 ? (
        <Vide
          icone={Scissors}
          titre={t('Ajoutez votre première prestation.')}
        />
      ) : (
        <>
          {groups.length > 1 ? (
            <Onglets
              value={courant.name}
              onChange={setOnglet}
              items={groups.map((g) => ({ value: g.name, label: g.name, n: g.services.length }))}
            />
          ) : (
            <div className="h-3" />
          )}
          <Carte>
            {courant.services.map((sv) => {
              const photo = sv.photos?.[0]?.url ?? null;
              return (
                <Ligne
                  key={sv.id}
                  pale={!sv.isActive}
                  onClick={() => navigate(`/pro/onboarding/6/${sv.id}`)}
                  media={
                    photo ? (
                      <Img src={photo} className="spx-ph !rounded-[12px]" />
                    ) : (
                      <span
                        role="button"
                        tabIndex={0}
                        className="spx-ph"
                        aria-label={t('Ajouter une photo')}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/pro/onboarding/7/${sv.id}`);
                        }}
                      >
                        <I icon={Camera} size={18} />
                      </span>
                    )
                  }
                  titre={sv.name}
                  sous={`${formatDuration(sv.durationMinutes)}${sv.isActive ? '' : ` · ${t('masquée')}`}`}
                  droite={<span className="spx-pr" dir="ltr">{formatPrix(sv.priceDa, sv.priceFrom)}</span>}
                />
              );
            })}
          </Carte>
        </>
      )}
    </Screen>
  );
}
