/**
 * Espace pro — Équipe : liste des membres ; chaque ligne ouvre la fiche du membre (page dédiée), qui mène
 * aux pages Prestations et Horaires. « Ajouter un membre » ouvre la page de création.
 */
import { useNavigate } from 'react-router';
import { CalendarOff } from 'lucide-react';
import { useProSalon } from '@salondz/api-client';
import { formatDA } from '@salondz/constants';
import type { Service, Staff } from '@salondz/types';
import { Avatar, Checkbox, Segmented } from '@/components/ui';
import { Carte, Ligne, RondPlus, Tete } from '@/components/SousPage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

/** Choix des prestations d'un membre : toutes, ou cases à cocher. */
export function ServicesPicker({
  services,
  all,
  selected,
  onAll,
  onToggle,
}: {
  services: Service[];
  all: boolean;
  selected: string[];
  onAll: (v: boolean) => void;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label={t("Prestations")}
        value={all ? 'all' : 'some'}
        onChange={(v) => onAll(v === 'all')}
        options={[
          { value: 'all', label: t("Toutes les prestations") },
          { value: 'some', label: t("Sélection") },
        ]}
      />
      {all ? (
        null
      ) : services.length === 0 ? (
        <p className="p text-[1rem]">{t("Aucune prestation au catalogue pour l'instant.")}</p>
      ) : (
        <div className="crd !gap-0 !py-1">
          {services.map((sv) => (
            <label key={sv.id} className="li cursor-pointer !py-3">
              <span className="min-w-0">
                <span className={`block text-[1rem] ${sv.isActive ? '' : 'text-subtle'}`}>
                  {sv.name}
                </span>
                <span className="s block">
                  {sv.durationMinutes} {t("min ·")}{' '}{formatDA(sv.priceDa)}
                  {sv.groupName ? ` · ${sv.groupName}` : ''}
                </span>
              </span>
              <Checkbox
                on={selected.includes(sv.id)}
                onChange={() => onToggle(sv.id)}
                label={sv.name}
              />
            </label>
          ))}
        </div>
      )}
      {!all && selected.length === 0 && services.length > 0 && (
        <p className="text-[0.857rem] text-danger">
          {t("Choisissez au moins une prestation, sinon le membre ne sera jamais proposé.")}
        </p>
      )}
    </div>
  );
}

export function Team() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  if (!salon) return <PageLoading />;

  const summary = (m: Staff) => {
    const prest = m.allServices ? t('Toutes les prestations') : t('{n} prestation(s)', { n: m.serviceIds.length });
    return m.isActive ? prest : `${t('Inactif')} · ${prest}`;
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Équipe')} retour="/pro">
        <RondPlus label={t('Ajouter un membre')} onClick={() => navigate('/pro/equipe/nouveau')} />
      </Tete>
      <Carte>
        {salon.staff.map((m) => (
          <Ligne
            key={m.id}
            pale={!m.isActive}
            onClick={() => navigate(`/pro/equipe/${m.id}`)}
            media={<Avatar src={m.avatarUrl} name={m.displayName} size={44} />}
            titre={<span className="font-serif text-[16px]">{m.displayName}</span>}
            sous={summary(m)}
            droite={m.userId === salon.ownerId ? <span className="pmx-tg off">{t('Vous')}</span> : undefined}
          />
        ))}
      </Carte>
      <div className="h-3" />
      <Carte>
        <Ligne icone={CalendarOff} titre={t('Absences et fermetures')} onClick={() => navigate('/pro/blocages')} />
      </Carte>
    </Screen>
  );
}
