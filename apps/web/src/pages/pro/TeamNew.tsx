/** Espace pro — Nouveau membre (page dédiée) : prénom, prestations réalisées (toutes ou une sélection). */
import { PlanLock } from '@/components/Plans';
import { ICONE } from '@/lib/actionIcons';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useProSalon, useProStaffMutations } from '@salondz/api-client';
import { errorText } from '@/components/ErrorMessage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { CapsuleBas, Tete, TitreSection } from '@/components/SousPage';
import { PageLoading } from '@/components/PageLoading';
import { ServicesPicker } from './Team';
import { t } from '@/i18n';

export function TeamNew() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const { create } = useProStaffMutations();
  const [name, setName] = useState('');
  const [all, setAll] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const activeServices = useMemo(
    () => (salon?.services ?? []).filter((s) => s.isActive),
    [salon?.services],
  );
  if (!salon) return <PageLoading />;
  const invalid = !name.trim() || (!all && selected.length === 0 && activeServices.length > 0);

  const add = async () => {
    if (invalid) return;
    setError(null);
    try {
      await create.mutateAsync({
        displayName: name.trim(),
        allServices: all,
        serviceIds: all ? [] : selected,
      });
      navigate('/pro/equipe', { replace: true });
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Nouveau membre')} retour="/pro/equipe" />
      <PlanLock need="salon" what={t('Une équipe de plusieurs personnes')} />
      <div className="spx-c !py-3">
        <small className="block text-[12.5px] text-subtle">{t('Prénom')}</small>
        <input
          id="staff-name"
          className="w-full bg-transparent font-serif text-[22px] outline-none placeholder:text-disabled"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void add();
          }}
          placeholder={t('Prénom du membre')}
          aria-label={t('Nouveau membre')}
          maxLength={60}
        />
      </div>
      <TitreSection>{t('Prestations')}</TitreSection>
      <ServicesPicker
        services={activeServices}
        all={all}
        selected={selected}
        onAll={setAll}
        onToggle={(id) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))}
      />
      {error && (
        <p className="mt-3 text-[0.929rem] text-danger" role="alert">
          {error}
        </p>
      )}
      <CapsuleBas icone={ICONE.ajouterMembre} onClick={() => void add()} disabled={create.isPending || invalid}>
        {create.isPending ? t('Ajout…') : t('Ajouter le membre')}
      </CapsuleBas>
    </Screen>
  );
}
