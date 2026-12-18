/**
 * PROMOTIONS SUR LES PRESTATIONS (18 nov. 2026, demandes du propriétaire : « inciter les clients »,
 * puis « design actuel, premium, tout personnalisable »).
 *
 * Charte : une liste (`.lst` + `SettingRow`) des promotions en cours — prestations, fin, badge de la
 * réduction ; toucher = l'arrêter. « Nouvelle promotion » ouvre trois lignes de réglage, chacune dans
 * une fenêtre du bas : les prestations (pastilles), la réduction (% ou DA, choix rapides ET « Autre »),
 * la durée (1 semaine, 2 semaines, 1 mois ET « Autre », en jours).
 */
import { PlanLock } from '@/components/Plans';
import { useState } from 'react';
import { CalendarClock, Clock, Percent, Scissors, X } from 'lucide-react';
import { useProPromos, useProSalon, useSaveProPromos } from '@salondz/api-client';
import { formatDA, formatDateShortDZ, promoActive, promoLabel, type PromoKind } from '@salondz/constants';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { BottomSheet, Button, Dim, I, IconButton, Pill } from '@/components/ui';
import { CapsuleBas, Carte, Ligne, RondPlus, Tete, TitreSection, Vide } from '@/components/SousPage';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { ValueSheet } from '@/components/ValueSheet';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

type Sheet = null | 'services' | 'reduction' | 'duree' | { stop: string };

export function ProPromos() {
  const salon = useProSalon().data?.salon ?? null;
  const promos = useProPromos();
  const save = useSaveProPromos();
  const [creating, setCreating] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [kind, setKind] = useState<PromoKind>('percent');
  const [value, setValue] = useState(20);
  const [days, setDays] = useState(14);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [error, setError] = useState<string | null>(null);

  if (!salon || promos.isPending) return <PageLoading />;
  const services = salon.services.filter((s) => s.isActive);
  const list = (promos.data ?? []).filter((p) => promoActive(p) || new Date(p.startsAt) > new Date());
  const nameOf = (id: string) => services.find((s) => s.id === id)?.name ?? '';
  const dureeTxt = days === 7 ? t('1 semaine') : days === 14 ? t('2 semaines') : days === 30 ? t('1 mois') : t('{n} jours', { n: days });

  const launch = async () => {
    setError(null);
    if (chosen.length === 0) {
      setSheet('services');
      return setError(t('Choisissez au moins une prestation.'));
    }
    const now = new Date();
    try {
      await save.mutateAsync([...(promos.data ?? []), { serviceIds: chosen, kind, value, startsAt: now.toISOString(), endsAt: new Date(now.getTime() + days * 86_400_000).toISOString() }]);
      setCreating(false);
      setChosen([]);
    } catch (err) {
      setError(errorText(err));
    }
  };
  const stop = async (id: string) => {
    setSheet(null);
    try {
      await save.mutateAsync((promos.data ?? []).filter((p) => p.id !== id));
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Promotions')} retour="/pro/parametres">
        {creating ? (
          <IconButton aria-label={t('Annuler')} title={t('Annuler')} onClick={() => setCreating(false)}>
            <I icon={X} size={19} />
          </IconButton>
        ) : (
          <RondPlus label={t('Nouvelle promotion')} onClick={() => setCreating(true)} />
        )}
      </Tete>
      <PlanLock need="pro" what={t('Les promotions')} />

      {!creating && list.length === 0 && (
        <Vide icone={Percent} titre={t('Aucune promotion en cours')} action={<button type="button" className="spx-cap !h-11 !w-auto px-5" onClick={() => setCreating(true)}>{t('Nouvelle promotion')}</button>} />
      )}
      {!creating &&
        list.map((p) => (
          <button key={p.id} type="button" className="spx-c spx-promo" onClick={() => setSheet({ stop: p.id })}>
            <span className="flex items-center justify-between gap-2">
              <span className="spx-big" dir="ltr">{promoLabel(p)}</span>
              <span className="pmx-tg ok">
                <Clock size={12} strokeWidth={2.6} />
                {t('Jusqu’au {date}', { date: formatDateShortDZ(p.endsAt) })}
              </span>
            </span>
            <small>{p.serviceIds.map(nameOf).filter(Boolean).join(' · ')}</small>
          </button>
        ))}

      {creating && (
        <>
          <TitreSection>{t('Nouvelle promotion')}</TitreSection>
          <Carte>
            <Ligne
              icone={Scissors}
              titre={t('Les prestations')}
              sous={chosen.length ? chosen.map(nameOf).join(' · ') : undefined}
              onClick={() => setSheet('services')}
              valeur={chosen.length || '—'}
            />
            <Ligne icone={Percent} titre={t('La réduction')} onClick={() => setSheet('reduction')} valeur={<span dir="ltr">{promoLabel({ kind, value })}</span>} />
            <Ligne icone={CalendarClock} titre={t('Pendant')} onClick={() => setSheet('duree')} valeur={dureeTxt} />
          </Carte>
        </>
      )}

      {sheet === 'services' && (
        <>
          <Dim onClose={() => setSheet(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Les prestations')}</div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Les prestations')}>
              {services.map((s) => {
                const on = chosen.includes(s.id);
                return (
                  <Pill key={s.id} lg on={on} aria-pressed={on} onClick={() => setChosen((v) => (on ? v.filter((x) => x !== s.id) : [...v, s.id]))}>
                    {s.name} · <span dir="ltr">{formatDA(s.priceDa)}</span>
                  </Pill>
                );
              })}
            </div>
            <Button icon={ICONE.valider} onClick={() => setSheet(null)}>
              {t('Valider')}
            </Button>
          </BottomSheet>
        </>
      )}
      {sheet === 'reduction' && (
        <ValueSheet<PromoKind>
          title={t('La réduction')}
          value={value}
          min={kind === 'percent' ? 1 : 50}
          max={kind === 'percent' ? 90 : 100_000}
          unitLabel={kind === 'percent' ? '%' : 'DA'}
          units={[
            { value: 'percent', label: t('Pourcentage') },
            { value: 'amount', label: t('Montant (DA)') },
          ]}
          unit={kind}
          onUnit={(u) => {
            setKind(u);
            setValue(u === 'percent' ? 20 : 500);
          }}
          choices={(kind === 'percent' ? [10, 20, 30] : [200, 500, 1000]).map((n) => ({ value: n, label: kind === 'percent' ? `−${n} %` : `−${formatDA(n)}` }))}
          onClose={() => setSheet(null)}
          onDone={(n) => {
            setValue(n);
            setSheet(null);
          }}
        />
      )}
      {sheet === 'duree' && (
        <ValueSheet
          title={t('Pendant')}
          value={days}
          min={1}
          max={90}
          unitLabel={t('jours')}
          choices={[
            { value: 7, label: t('1 semaine') },
            { value: 14, label: t('2 semaines') },
            { value: 30, label: t('1 mois') },
          ]}
          onClose={() => setSheet(null)}
          onDone={(n) => {
            setDays(n);
            setSheet(null);
          }}
        />
      )}
      {sheet && typeof sheet === 'object' && (
        <>
          <Dim onClose={() => setSheet(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Arrêter cette promotion ?')}</div>
            <Button icon={ICONE.supprimer} variant="d" onClick={() => void stop(sheet.stop)} loading={save.isPending}>
              {t('Arrêter la promotion')}
            </Button>
            <Button icon={ICONE.garder} variant="g" onClick={() => setSheet(null)}>
              {t('Garder')}
            </Button>
          </BottomSheet>
        </>
      )}

      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}
      {creating && (
        <CapsuleBas icone={ICONE.publier} onClick={() => void launch()} disabled={save.isPending}>
          {t('Lancer la promotion')}
        </CapsuleBas>
      )}
    </Screen>
  );
}
