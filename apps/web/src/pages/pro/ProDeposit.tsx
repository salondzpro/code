/**
 * VERSEMENT À LA RÉSERVATION (14 nov. 2026, demande du propriétaire, migration 0057).
 *
 * Refait le 14 nov. au soir (demande du propriétaire) : thème pro actuel, et le plus court possible.
 * - Montant : des choix PRÉDÉFINIS d'un toucher (20 %, 30 %, 50 %, 1 000 DA, 2 000 DA), « Autre » seulement
 *   pour une valeur libre. Chaque pourcentage montre ce qu'il donne sur une vraie prestation du catalogue.
 * - Compte : UN seul champ, le numéro CCP (BaridiMob). Plus de choix banque / CCP / BaridiMob, plus de
 *   titulaire ni de consigne à remplir.
 * Un versement exigé reste une DEMANDE jusqu'à la validation du justificatif.
 */
import { PlanLock } from '@/components/Plans';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { CreditCard } from 'lucide-react';
import { useDepositSettings, useProSalon, useSaveDepositSettings } from '@salondz/api-client';
import { formatDA, type DepositMode, type DepositScope } from '@salondz/constants';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { I, Segmented } from '@/components/ui';
import { CapsuleBas, Carte, Onglets, PiluleEtat, Puces, Tete, TitreSection } from '@/components/SousPage';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { ACCOUNT_PLACEHOLDER } from '@/lib/deposit';
import { t } from '@/i18n';

type Mode = Exclude<DepositMode, 'off'>;
const PRESETS: { mode: Mode; value: number }[] = [
  { mode: 'percent', value: 20 },
  { mode: 'percent', value: 30 },
  { mode: 'percent', value: 50 },
  { mode: 'fixed', value: 1000 },
  { mode: 'fixed', value: 2000 },
];
const isPreset = (m: Mode, v: number) => PRESETS.some((p) => p.mode === m && p.value === v);

export function ProDeposit() {
  const navigate = useNavigate();
  const settings = useDepositSettings();
  const salon = useProSalon().data?.salon ?? null;
  const save = useSaveDepositSettings();

  const [on, setOn] = useState(false);
  const [mode, setMode] = useState<Mode>('percent');
  const [value, setValue] = useState(30);
  const [custom, setCustom] = useState(false);
  const [scope, setScope] = useState<DepositScope>('all');
  const [account, setAccount] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setOn(s.mode !== 'off');
    if (s.mode !== 'off') {
      setMode(s.mode);
      setValue(s.value);
      setCustom(!isPreset(s.mode, s.value));
    }
    setScope(s.scope);
    setAccount(s.account ?? '');
  }, [settings.data]);

  if (settings.isPending || !salon) return <PageLoading />;

  const pick = (m: Mode, v: number) => {
    setCustom(false);
    setMode(m);
    setValue(v);
  };

  const submit = async () => {
    setError(null);
    if (on) {
      if (!(value > 0)) return setError(t('Indiquez le montant du versement.'));
      if (mode === 'percent' && value > 100) return setError(t('Un pourcentage va de 1 à 100.'));
      if (!account.trim()) return setError(t('Indiquez votre numéro CCP (BaridiMob).'));
    }
    try {
      await save.mutateAsync({
        mode: on ? mode : 'off',
        value: on ? value : 0,
        scope,
        method: 'ccp',
        holder: settings.data?.holder ?? null,
        account: account.trim() || null,
        note: settings.data?.note ?? null,
      });
      navigate('/pro/parametres');
    } catch (err) {
      setError(errorText(err));
    }
  };

  const choix = custom ? 'autre' : `${mode}:${value}`;
  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Versement')} retour="/pro/parametres">
        <PiluleEtat on={on} label={t('Actif')} offLabel={t('Désactivé')} onClick={() => setOn(!on)} />
      </Tete>
      <PlanLock need="pro" what={t('Le versement à la réservation')} />

      {on && (
        <>
          <TitreSection>{t('Montant')}</TitreSection>
          <Puces<string>
            value={choix}
            onChange={(v) => {
              if (v === 'autre') return setCustom(true);
              const [m, n] = v.split(':');
              pick(m as Mode, Number(n));
            }}
            items={[
              ...PRESETS.map((p) => ({ value: `${p.mode}:${p.value}`, label: p.mode === 'percent' ? `${p.value} %` : formatDA(p.value) })),
              { value: 'autre', label: t('Autre') },
            ]}
          />
          {custom && (
            <div className="spx-c mt-3 flex items-center gap-3 !py-2.5">
              <input
                className="min-w-0 flex-1 bg-transparent font-serif text-[20px] outline-none"
                inputMode="numeric"
                dir="ltr"
                value={value || ''}
                onChange={(e) => setValue(Math.min(mode === 'percent' ? 100 : 1_000_000, Number(e.target.value.replace(/\D/g, '')) || 0))}
                aria-label={mode === 'percent' ? t('Pourcentage du total') : t('Montant en DA')}
                placeholder={mode === 'percent' ? '25' : '1500'}
              />
              <Segmented
                sm
                label={t('Unité')}
                value={mode}
                onChange={(m) => {
                  setMode(m);
                  setValue(0);
                }}
                options={[
                  { value: 'percent', label: '%' },
                  { value: 'fixed', label: 'DA' },
                ]}
              />
            </div>
          )}

          <TitreSection>{t('Pour')}</TitreSection>
          <Onglets<DepositScope>
            value={scope}
            onChange={setScope}
            items={[
              { value: 'all', label: t('Toutes les clientes') },
              { value: 'new', label: t('Premières visites') },
            ]}
          />

          <TitreSection>{t('Votre compte')}</TitreSection>
          <Carte>
            <label className="spx-l">
              <span className="spx-i"><I icon={CreditCard} size={19} /></span>
              <span className="spx-tx">
                <small className="!mt-0">{t('Numéro CCP (BaridiMob)')}</small>
                <input
                  className="w-full bg-transparent text-[15.5px] font-medium outline-none placeholder:font-normal placeholder:text-subtle"
                  inputMode="numeric"
                  dir="ltr"
                  value={account}
                  maxLength={40}
                  onChange={(e) => setAccount(e.target.value.replace(/[^\d ]/g, ''))}
                  placeholder={t(ACCOUNT_PLACEHOLDER)}
                  aria-label={t('Numéro CCP (BaridiMob)')}
                />
              </span>
            </label>
          </Carte>
        </>
      )}

      {error && (
        <p className="mt-3 text-[0.929rem] text-danger" role="alert">
          {error}
        </p>
      )}
      <CapsuleBas icone={ICONE.enregistrer} disabled={save.isPending} onClick={() => void submit()}>
        {save.isPending ? t('Enregistrement…') : t('Enregistrer')}
      </CapsuleBas>
    </Screen>
  );
}
