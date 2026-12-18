/**
 * Mes informations : nom et numéro de téléphone modifiables (numéro contrôlé en format,
 * comme à l'inscription), adresse e-mail en lecture seule (c'est l'identifiant du compte).
 * Sert au client comme au professionnel.
 */
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Check, ChevronDown, Mail, Phone, UserCircle } from 'lucide-react';
import { Carte, Ligne, Tete } from '@/components/SousPage';
import { useMe, useMyCredits, useUpdateProfile } from '@salondz/api-client';
import { phoneDZ } from '@salondz/validation';
import { useAuth } from '@/lib/auth';
import { visibleEmail } from '@/lib/alias';
import { groupLocalDigits, phoneDigits } from '@/lib/authFlow';
import { ErrorMessage, errorText } from '@/components/ErrorMessage';
import { Badge, Button, Field, I, Input, TopBar } from '@/components/ui';
import { Screen, NAV_PAD, SHEET_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

export function AccountInfo({ backTo: defaut = '/profil' }: { backTo?: string }) {
  // `?retour=` : on vient d'un parcours (réservation) et l'on y revient après l'enregistrement.
  const retour = new URLSearchParams(window.location.search).get('retour');
  const backTo = retour && retour.startsWith('/s/') ? retour : defaut;
  const navigate = useNavigate();
  const { user } = useAuth();
  const me = useMe();
  // Crédit en cours chez un salon : identité gelée (le serveur refuse aussi, CREDIT_LOCKED).
  const gele = !!useMyCredits().data?.some((c) => c.balance > 0);
  const update = useUpdateProfile();
  const [name, setName] = useState('');
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<{ field: 'name' | 'phone' | 'form'; msg: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const p = me.data?.profile;

  useEffect(() => {
    if (p) {
      setName(p.fullName ?? '');
      setDigits((p.phone ?? '').replace(/^\+213/, ''));
    }
  }, [p]);

  if (me.isError) return <ErrorMessage error={me.error} retry={() => me.refetch()} />;
  if (me.isPending || !p) return <PageLoading />;
  const dirty = name.trim() !== (p.fullName ?? '') || `+213${digits}` !== (p.phone ?? '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError({ field: 'name', msg: t('Indiquez votre prénom et votre nom.') });
    const parsed = phoneDZ.safeParse(`0${digits.replace(/\D/g, '')}`);
    if (!parsed.success) return setError({ field: 'phone', msg: t('Numéro algérien invalide : 9 chiffres après +213.') });
    setError(null);
    try {
      await update.mutateAsync({ fullName: name.trim(), phone: parsed.data });
      setSaved(true);
      window.setTimeout(() => navigate(backTo), 600);
    } catch (err) {
      setError({ field: 'form', msg: errorText(err) });
    }
  };

  // ESPACE PRO (18 déc. 2026, maquette `maquettes/autres-pages/`) : une ligne par information, valeur à droite.
  if (defaut.startsWith('/pro')) {
    const champ = 'spx-in';
    return (
      <Screen bottom={SHEET_PAD} gap={0} className="spx rfx">
        <Tete titre={t('Mes informations')} retour={backTo} />
        {gele && (
          <p className="mt-2 text-[0.929rem] text-danger" role="status">
            {t('Crédit en cours : vos informations seront modifiables après règlement.')}
          </p>
        )}
        <form onSubmit={submit} noValidate>
          <fieldset disabled={gele} className="contents">
            <Carte className="mt-3">
              <Ligne
                icone={UserCircle}
                titre={t('Nom')}
                droite={<input className={champ} value={name} aria-label={t('Prénom et nom')} autoComplete="name" onChange={(e) => { setName(e.target.value); setError(null); }} />}
              />
              <Ligne
                icone={Phone}
                titre={t('Téléphone')}
                droite={<input className={champ} dir="ltr" type="tel" inputMode="numeric" autoComplete="tel-national" aria-label={t('Numéro de téléphone')} value={digits ? `0${groupLocalDigits(digits)}` : ''} placeholder="05 50 00 00 00" onChange={(e) => { setDigits(phoneDigits(e.target.value)); setError(null); }} />}
              />
              {visibleEmail(user) && (
                <Ligne icone={Mail} titre={t('E-mail')} sous={visibleEmail(user)} droite={<span className="spx-pill ok"><Check size={12} strokeWidth={2.6} />{t('Vérifié')}</span>} />
              )}
            </Carte>
            {error && (
              <p className="mt-3 text-[0.929rem] text-danger" role="alert">
                {error.msg}
              </p>
            )}
            {(dirty || saved) && (
              <div className="spx-bas">
                <button type="submit" className="spx-cap" disabled={update.isPending || saved}>
                  <Check size={18} />
                  {saved ? t('Enregistré') : update.isPending ? t('Enregistrement…') : t('Enregistrer')}
                </button>
              </div>
            )}
          </fieldset>
        </form>
      </Screen>
    );
  }

  return (
    <Screen bottom={NAV_PAD} gap={16}>
      <TopBar backTo={backTo} title={t('Mes informations')} />
      {gele && (
        <p className="text-[0.929rem] font-semibold text-danger" role="status">
          {t('Crédit en cours : vos informations seront modifiables après règlement.')}
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <fieldset disabled={gele} className="contents">
        <Field label={t('Prénom et nom')} htmlFor="ai-name" error={error?.field === 'name' ? error.msg : null}>
          <Input
            id="ai-name"
            lg
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            autoComplete="name"
          />
        </Field>
        <div>
          <label className="lbl" htmlFor="ai-phone">
            {t('Numéro de téléphone')}
          </label>
          <div className="flex gap-2.5">
            <div className="fld flex flex-none items-center gap-2 rounded-[var(--radius-input)] px-4 text-[0.857rem] font-medium" aria-label={t('Indicatif +213')}>
              +213 <I icon={ChevronDown} size={16} className="text-subtle" />
            </div>
            <Input
              id="ai-phone"
              lg
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={groupLocalDigits(digits)}
              onChange={(e) => {
                setDigits(phoneDigits(e.target.value));
                setError(null);
              }}
              err={error?.field === 'phone'}
            />
          </div>
          {error?.field === 'phone' && <p className="mt-1.5 text-[0.857rem] text-danger">{error.msg}</p>}
        </div>
        {visibleEmail(user) && (
          <div>
            <span className="lbl">{t('E-mail')}</span>
            <div className="flex items-center justify-between gap-3 rounded-[var(--radius-input)] bg-fill px-4 py-[1.125rem] text-[0.857rem]">
              <span className="truncate">{visibleEmail(user)}</span>
              <Badge tone="ok" md>
                {t('Vérifié')}
              </Badge>
            </div>
            <p className="t3 mt-1.5">{t("L'adresse e-mail est l'identifiant du compte : elle ne se modifie pas ici.")}</p>
          </div>
        )}
        {error?.field === 'form' && (
          <p className="text-[1rem] text-danger" role="alert">
            {error.msg}
          </p>
        )}
        <Button icon={ICONE.enregistrer} type="submit" disabled={gele || update.isPending || (!dirty && !saved)}>
          {saved ? t('Enregistré') : update.isPending ? t('Enregistrement…') : t('Enregistrer')}
        </Button>
        </fieldset>
      </form>
    </Screen>
  );
}
