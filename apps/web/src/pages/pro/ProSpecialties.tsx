/** Mon salon → Spécialités : les catégories dans lesquelles le salon apparaît (filtres de la marketplace, suggestions du catalogue). */
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useProSalon, useProSalonMutations } from '@salondz/api-client';
import type { CategoryId } from '@salondz/constants';
import { errorText } from '@/components/ErrorMessage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { CapsuleBas, Tete } from '@/components/SousPage';
import { SpecialtiesGrid, specialtiesFor } from '@/components/SpecialtiesGrid';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

export function ProSpecialties() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const { updateSalon } = useProSalonMutations();
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (salon) setChosen(salon.categoryIds);
  }, [salon]);
  if (!salon) return <PageLoading />;
  const dirty = chosen.join(',') !== salon.categoryIds.join(',');

  const save = async () => {
    setError(null);
    try {
      await updateSalon.mutateAsync({ categoryIds: chosen as CategoryId[] });
      navigate('/pro/mon-salon', { replace: true });
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Spécialités')} retour="/pro/mon-salon" />
      <SpecialtiesGrid liste items={specialtiesFor(salon.genderTarget)} chosen={chosen} onChange={setChosen} />
      {error && (
        <p className="mt-3 text-[0.929rem] text-danger" role="alert">
          {error}
        </p>
      )}
      {dirty && (
        <CapsuleBas icone={ICONE.enregistrer} onClick={() => void save()} disabled={chosen.length === 0 || updateSalon.isPending}>
          {updateSalon.isPending ? t('Enregistrement…') : t('Enregistrer')}
        </CapsuleBas>
      )}
    </Screen>
  );
}
