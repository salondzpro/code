/**
 * Paramètres → Mon compte : identité, notifications de cet appareil, langue, publication de la page,
 * suppression du compte. Aide, CGU et confidentialité sont dans le pied de page ; la liste des
 * notifications est sur la cloche de l'accueil ; « Se déconnecter » est ici, sous « Cet appareil ».
 */
import { ICONE } from '@/lib/actionIcons';
import { useState } from 'react';
import { api } from '@/lib/api';
import { DevicePushRow } from '@/components/DevicePushRow';
import { ChevronRight, Languages, Power, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { useMe, useProSalon, useUpdateProfile } from '@salondz/api-client';
import { PickerField } from '@/components/Picker';
import { formatDZPhone } from '@salondz/constants';
import { useSignOut } from '@/lib/auth';
import { errorText } from '@/components/ErrorMessage';
import { BackButton, BottomSheet, Button, Dim, I } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { RowText } from './MonSalon';
import { LOCALES, switchLocale, t, useLocale } from '@/i18n';

export function ProAccount() {
  // État RÉEL de la permission, aussi dans l'application mobile (lu du greffon, de façon asynchrone).
  const { seDeconnecter, enCours } = useSignOut();
  const me = useMe();
  const proSalon = useProSalon().data;
  const salon = proSalon?.salon ?? null;
  // Présent seulement quand un administrateur PILOTE ce salon : `me` est alors le compte de
  // l'administrateur, et c'est l'identité du professionnel que cette page doit montrer.
  const owner = proSalon?.owner ?? null;
  const identity = owner ?? me.data?.profile ?? null;
  const updateProfile = useUpdateProfile();
  const [locale] = useLocale();
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** '…' = suppression en cours ; sinon le message d'erreur à montrer dans la feuille. */
  const [deleting, setDeleting] = useState<string | null>(null);
  if (!salon) return <PageLoading />;

  /** Exigé par Apple et Google : la suppression se fait dans l'application. Ferme aussi le salon. */
  const deleteAccount = async () => {
    setDeleting('…');
    try {
      await api.me.deleteAccount({ withSalon: true });
      await seDeconnecter();
    } catch (err) {
      setDeleting(errorText(err));
    }
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="msx rfx">
      {/* MAQUETTE VALIDÉE (17 déc. 2026, `maquettes/pages-pro/`) : votre carte, puis « Cet appareil ».
          « Page publiée » est dans Mon salon (une information, un seul endroit). */}
      <div className="mpg-hd">
        <BackButton to="/pro/parametres" />
        <h1>{t('Mon compte')}</h1>
      </div>

      {/* Piloté par un administrateur : l'identité se corrige dans l'administration, avec un motif
          et une trace — jamais ici, où l'on modifierait le compte de l'administrateur. */}
      <Link to={owner ? `/admin/comptes/${owner.id}` : '/pro/compte/informations'} className="mpg-card msx-me">
        <span className="clx-av" aria-hidden>
          {(identity?.fullName ?? '?').trim().charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <b>{identity?.fullName ?? (owner ? t('Propriétaire sans nom') : t('Vous'))}</b>
          <small dir="ltr">{identity?.phone ? formatDZPhone(identity.phone) : t('Numéro non renseigné')}</small>
        </span>
        <I icon={ChevronRight} size={20} className="shrink-0 text-disabled rtl:rotate-180" />
      </Link>

      <div className="a7-h">
        <b>{t('Cet appareil')}</b>
      </div>
      <div className="crd msx-c">
        {/* Piloté par un administrateur : ce navigateur est le sien, pas celui du professionnel. */}
        {!owner && <DevicePushRow court />}
        <div className="li">
          <RowText icon={Languages} title={t('Langue')} />
          <PickerField
            inline
            label={t('Langue')}
            value={locale}
            onChange={(v) => {
              void updateProfile.mutateAsync({ locale: v }).catch(() => undefined).finally(() => switchLocale(v));
            }}
            options={LOCALES.map((l) => ({ value: l.value, label: l.label }))}
          />
        </div>
      </div>

      <div className="crd msx-c msx-out">
        <button type="button" className="li w-full text-start" onClick={() => { if (!enCours) void seDeconnecter(); }}>
          <RowText icon={Power} title={enCours ? t('Déconnexion…') : t('Se déconnecter')} />
        </button>
      </div>

      {/* Jamais en pilotage : `/me` serait le compte de l'administrateur, pas celui du professionnel. */}
      {!owner && (
        <div className="crd msx-c msx-del">
          <button type="button" className="li w-full text-start" onClick={() => setConfirmDelete(true)}>
            <RowText icon={Trash2} title={t('Supprimer mon compte')} />
          </button>
        </div>
      )}
      {confirmDelete && (
        <>
          <Dim onClose={() => deleting === '…' || setConfirmDelete(false)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t("Supprimer mon compte et mon salon ?")}</div>
            <p className="p">
              {t("Rendez-vous à venir annulés, clients prévenus. Définitif.")}
            </p>
            {deleting && deleting !== '…' && (
              <p className="text-[1rem] text-danger" role="alert">
                {deleting}
              </p>
            )}
            <Button icon={ICONE.supprimer} variant="d" onClick={() => void deleteAccount()} disabled={deleting === '…'}>
              {deleting === '…' ? t('Suppression…') : t('Supprimer définitivement')}
            </Button>
            <Button icon={ICONE.garder} variant="g" onClick={() => setConfirmDelete(false)} disabled={deleting === '…'}>
              {t("Garder mon compte")}
            </Button>
          </BottomSheet>
        </>
      )}
      <nav className="msx-pied" aria-label={t('Informations légales')}>
        <Link to="/cgu">{t('CGU')}</Link>
        <Link to="/confidentialite">{t('Confidentialité')}</Link>
        <Link to="/pro/aide">{t('Aide')}</Link>
      </nav>
    </Screen>
  );
}
