/** C-F 23 — Réglages client : préférences (langue, catalogue, ville), compte (session, confidentialité, données, déconnexion). */
import { ICONE } from '@/lib/actionIcons';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { PickerField } from '@/components/Picker';
import { useMe, useUpdateProfile } from '@salondz/api-client';
import { MARKET_LABELS_FR } from '@salondz/constants';
import { useSignOut } from '@/lib/auth';
import { useLocationPrefs } from '@/lib/clientPrefs';
import { BottomSheet, Button, ListRow, SectionLabel, TopBar, Dim, Toggle } from '@/components/ui';
import { api } from '@/lib/api';
import { errorText } from '@/components/ErrorMessage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { LOCALES, switchLocale, t, useLocale } from '@/i18n';

export function Settings() {
  const { seDeconnecter } = useSignOut();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  // Erreur de l'export : affichée SOUS la ligne, pas dans la feuille de suppression (fermée), où elle disparaissait.
  const [exportError, setExportError] = useState<string | null>(null);
  const exportData = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const data = await api.me.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'salondz-mes-donnees.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5_000);
    } catch (err) {
      setExportError(errorText(err));
    } finally {
      setExporting(false);
    }
  };
  const deleteAccount = async () => {
    setDeleting('…');
    try {
      await api.me.deleteAccount();
      await seDeconnecter();
    } catch (err) {
      setDeleting(errorText(err));
    }
  };
  const me = useMe();
  const update = useUpdateProfile();
  const [prefs] = useLocationPrefs();
  const p = me.data?.profile;
  const [locale] = useLocale();
  // Suggestions personnalisées (11 déc. 2026, loi 18-07) : messages du moteur de croissance, acceptés par
  // défaut ; coupées ici, plus aucune relance commerciale. Les notifications de SES rendez-vous restent.
  const qc = useQueryClient();
  const suggestions = useQuery({ queryKey: ['me', 'suggestions'], queryFn: () => api.me.suggestions(), staleTime: 60_000 });
  const setSuggestions = useMutation({
    mutationFn: (v: boolean) => api.me.setSuggestions(v),
    onSuccess: (r) => qc.setQueryData(['me', 'suggestions'], r),
  });

  return (
    <Screen bottom={NAV_PAD} gap={14}>
      <TopBar backTo="/profil" title={t("Réglages")} />

      <SectionLabel>{t("Préférences")}</SectionLabel>
      <div className="crd !gap-0 !py-1">
        <div className="li">
          <span>
            <span className="block text-[1rem] font-semibold">{t("Langue")}</span>
          </span>
          <PickerField
            inline
            label={t("Langue")}
            value={locale}
            onChange={(v) => {
              // Mémorisée dans le profil quand on est connecté, puis rechargement : les
              // libellés calculés au chargement des modules se relisent dans la langue.
              // Enregistrée d'abord : le rechargement annulerait une requête encore en vol.
              void update.mutateAsync({ locale: v }).catch(() => undefined).finally(() => switchLocale(v));
            }}
            options={LOCALES.map((l) => ({ value: l.value, label: l.label }))}
          />
        </div>
        <div className="li">
          <span>
            <span className="block text-[1rem] font-semibold">{t("Catalogue affiché")}</span>
          </span>
          <PickerField
            inline
            label={t("Catalogue affiché")}
            value={p?.market ?? ''}
            placeholder="—"
            onChange={(v) => v && update.mutate({ market: v as 'men' | 'women' })}
            options={[
              { value: 'men', label: t(MARKET_LABELS_FR.men).replace('Pour ', ''), hint: t("Barbiers, coiffure homme") },
              { value: 'women', label: t(MARKET_LABELS_FR.women).replace('Pour ', ''), hint: t("Coiffure, ongles, cils, soins") },
            ]}
          />
        </div>
        <Link to="/localisation" className="li">
          <span>
            <span className="block text-[1rem] font-semibold">{t("Ville")}</span>
            <span className="p block text-[0.857rem]">{prefs.lat != null ? t('Autour de vous · {n} km', { n: prefs.radiusKm }) : prefs.city ? t('Quartier choisi') : t('Toute la wilaya')}</span>
          </span>
          <span className="text-[1rem] text-muted">{prefs.label}</span>
        </Link>
        <div className="li">
          <span>
            <span className="block text-[1rem] font-semibold">{t('Suggestions personnalisées')}</span>
          </span>
          <Toggle
            on={setSuggestions.isPending ? !!setSuggestions.variables : (suggestions.data?.enabled ?? true)}
            onChange={(v) => setSuggestions.mutate(v)}
            label={t('Suggestions personnalisées')}
            disabled={suggestions.isPending || setSuggestions.isPending}
          />
        </div>
      </div>

      <SectionLabel>{t("Compte")}</SectionLabel>
      <div className="crd !gap-0 !py-1" id="contact">
        <ListRow to="/compte/contacts">
          <span className="text-[1rem]">{t('Mes contacts')}</span>
        </ListRow>
        <ListRow onClick={() => void exportData()}>
          <span className="text-[1rem]">{exporting ? t('Préparation…') : t("Télécharger mes données")}</span>
        </ListRow>
        {exportError && (
          <p className="px-4 py-2 text-[1rem] text-danger" role="alert">
            {exportError}
          </p>
        )}
        <ListRow onClick={() => setConfirmDelete(true)} chevron={false}>
          <span className="text-[1rem] text-danger">{t("Supprimer mon compte")}</span>
        </ListRow>
      </div>
      {confirmDelete && (
        <>
          <Dim onClose={() => deleting === '…' || setConfirmDelete(false)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t("Supprimer mon compte ?")}</div>
            <p className="p">{t("Vos rendez-vous à venir seront perdus, vos favoris et avis effacés, et vos rendez-vous passés anonymisés chez les salons. Cette action est définitive.")}</p>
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
    </Screen>
  );
}
