/**
 * Paramètres → Mon compte : identité, notifications de cet appareil, langue, publication de la page,
 * suppression du compte. Aide, CGU et confidentialité sont dans le pied de page ; la liste des
 * notifications est sur la cloche de l'accueil ; « Se déconnecter » est dans le menu « Plus ».
 */
import { ICONE } from '@/lib/actionIcons';
import { useState } from 'react';
import { api } from '@/lib/api';
import { DevicePushRow } from '@/components/DevicePushRow';
import { Globe, Languages, Trash2, User } from 'lucide-react';
import { useMe, useProSalon, useProSalonMutations, useUpdateProfile } from '@salondz/api-client';
import { PickerField } from '@/components/Picker';
import { formatDZPhone } from '@salondz/constants';
import { useSignOut } from '@/lib/auth';
import { errorText } from '@/components/ErrorMessage';
import { BottomSheet, Button, Dim, I, ListRow, SectionLabel, Toggle, TopBar } from '@/components/ui';
import { BrandFooter } from '@/components/BrandFooter';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { RowText } from './MonSalon';
import { LOCALES, switchLocale, t, useLocale } from '@/i18n';

export function ProAccount() {
  // État RÉEL de la permission, aussi dans l'application mobile (lu du greffon, de façon asynchrone).
  const { seDeconnecter } = useSignOut();
  const me = useMe();
  const proSalon = useProSalon().data;
  const salon = proSalon?.salon ?? null;
  // Présent seulement quand un administrateur PILOTE ce salon : `me` est alors le compte de
  // l'administrateur, et c'est l'identité du professionnel que cette page doit montrer.
  const owner = proSalon?.owner ?? null;
  const identity = owner ?? me.data?.profile ?? null;
  const { updateSalon } = useProSalonMutations();
  const updateProfile = useUpdateProfile();
  const [locale] = useLocale();
  const [error, setError] = useState<string | null>(null);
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
    <Screen bottom={NAV_PAD} gap={16}>
      <TopBar backTo="/pro/parametres" title={t("Mon compte")} />

      <div className="crd !gap-0 !py-1">
        {/* Piloté par un administrateur : l'identité se corrige dans l'administration, avec un motif
            et une trace — jamais ici, où l'on modifierait le compte de l'administrateur. */}
        <ListRow to={owner ? `/admin/comptes/${owner.id}` : '/pro/compte/informations'}>
          <RowText
            icon={User}
            title={identity?.fullName ?? (owner ? t('Propriétaire sans nom') : t('Vous'))}
            sub={identity?.phone ? formatDZPhone(identity.phone) : t('Numéro non renseigné')}
          />
        </ListRow>
        {/* Piloté par un administrateur : ce navigateur est le sien, pas celui du professionnel. */}
        {!owner && (
          <DevicePushRow />
        )}
      </div>

      {/* Carnet personnel : suit le compte connecté, donc caché en pilotage (ce serait celui de l'administrateur). */}
      {!owner && (
        <div className="crd !gap-0 !py-1">
          <ListRow to="/pro/compte/contacts">
            <RowText icon={ICONE.contacts} title={t('Mes contacts')} />
          </ListRow>
        </div>
      )}

      <div className="crd !gap-0 !py-1">
        <div className="li">
          <RowText icon={Languages} title={t("Langue")} />
          <PickerField
            inline
            label={t("Langue")}
            value={locale}
            onChange={(v) => {
              void updateProfile.mutateAsync({ locale: v }).catch(() => undefined).finally(() => switchLocale(v));
            }}
            options={LOCALES.map((l) => ({ value: l.value, label: l.label }))}
          />
        </div>
        <div className="li">
          <RowText icon={Globe} title={t("Page publiée")} />
          <Toggle
            on={salon.isPublished}
            onChange={(v) =>
              updateSalon.mutate({ isPublished: v }, { onError: (e) => setError(errorText(e)) })
            }
            label={t("Page publiée")}
          />
        </div>
        {/* Plus de bascule vers l'espace client : décision du 24 sept. 2026, symétrique de celle prise
            côté client. Un professionnel qui veut réserver ailleurs passe par le site. */}
      </div>
      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}

      {/* Jamais en pilotage : `/me` serait le compte de l'administrateur, pas celui du professionnel. */}
      {!owner && (
        <div className="crd !gap-0 !py-1">
          <button type="button" className="li w-full text-start" onClick={() => setConfirmDelete(true)}>
            <span className="flex items-center gap-3.5 text-danger">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-cancel-bg">
                <I icon={Trash2} size={18} />
              </span>
              <span className="text-[1rem] font-semibold">{t("Supprimer mon compte et mon salon")}</span>
            </span>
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
      <BrandFooter />
    </Screen>
  );
}
