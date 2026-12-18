/**
 * Catalogue → Catégories : une catégorie n'est qu'un titre qui range les prestations (ni image, ni description).
 * Le pro la renomme sur place, ou la supprime avec un choix explicite : emporter les prestations, ou les garder
 * en « Sans catégorie ». Une prestation déjà réservée n'est jamais effacée : elle est archivée, l'historique
 * financier (chiffre d'affaires, fiches client) reste intact.
 */
import { ICONE } from '@/lib/actionIcons';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, MoreHorizontal, Pencil, Tags, Trash2, X } from 'lucide-react';
import { useProSalon, useProServiceMutations } from '@salondz/api-client';
import { groupServices } from '@salondz/constants';
import { errorText } from '@/components/ErrorMessage';
import { BottomSheet, Button, I, Input, Dim } from '@/components/ui';
import { Carte, Ligne, RondPlus, Tete, Vide } from '@/components/SousPage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

type Mode = 'with-services' | 'keep-services';

export function ProCategories() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const { renameCategory, deleteCategory } = useProServiceMutations();
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [del, setDel] = useState<{ name: string; count: number; mode?: Mode } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!salon) return <PageLoading />;
  const groups = groupServices(salon.services.filter((sv) => sv.isActive));

  const save = async (from: string) => {
    const name = draft.trim();
    if (name.length < 2) return setError(t("Indiquez un nom de catégorie (2 caractères minimum)."));
    setError(null);
    try {
      if (name !== from) await renameCategory.mutateAsync({ from, name });
      setEditing(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const confirmDelete = async () => {
    if (!del?.mode) return;
    setError(null);
    try {
      await deleteCategory.mutateAsync({ name: del.name, mode: del.mode });
      setDel(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Catégories')} retour="/pro/catalogue">
        <RondPlus label={t('Nouvelle catégorie avec une prestation')} onClick={() => navigate('/pro/onboarding/6')} />
      </Tete>
      {groups.length === 0 ? (
        <Vide icone={Tags} titre={t('Aucune catégorie.')} />
      ) : (
        <Carte>
          {groups.map((g) =>
            editing === g.name ? (
              <div key={g.name} className="spx-l">
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={60}
                  aria-label={`Nouveau nom de ${g.name}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void save(g.name);
                    if (e.key === 'Escape') setEditing(null);
                  }}
                />
                <button type="button" className="spx-i !border-0 !bg-ink !text-white" aria-label={t('Enregistrer')} onClick={() => void save(g.name)} disabled={renameCategory.isPending}>
                  <I icon={Check} size={16} />
                </button>
                <button type="button" className="spx-i" aria-label={t('Annuler')} onClick={() => setEditing(null)}>
                  <I icon={X} size={16} />
                </button>
              </div>
            ) : (
              <Ligne
                key={g.name}
                icone={Tags}
                titre={g.name}
                sous={g.services.length > 1 ? t('{n} prestations', { n: g.services.length }) : t('1 prestation')}
                droite={
                  menu !== g.name ? (
                    <button type="button" className="spx-i !h-9 !w-9 !border-0" aria-label={`Renommer ou supprimer ${g.name}`} onClick={() => setMenu(g.name)}>
                      <I icon={MoreHorizontal} size={18} />
                    </button>
                  ) : (
                  <span className="flex flex-none gap-2">
                    <button
                      type="button"
                      className="spx-i !h-9 !w-9"
                      aria-label={`Renommer ${g.name}`}
                      onClick={() => {
                        setDraft(g.name);
                        setEditing(g.name);
                        setError(null);
                      }}
                    >
                      <I icon={Pencil} size={15} />
                    </button>
                    <button
                      type="button"
                      className="spx-i !h-9 !w-9 !text-danger"
                      aria-label={`Supprimer ${g.name}`}
                      onClick={() => {
                        setDel({ name: g.name, count: g.services.length });
                        setError(null);
                      }}
                    >
                      <I icon={Trash2} size={15} />
                    </button>
                  </span>
                  )
                }
              />
            ),
          )}
        </Carte>
      )}
      {error && (
        <p className="mt-3 text-[0.929rem] text-danger" role="alert">
          {error}
        </p>
      )}

      {del && (
        <>
          <Dim onClose={() => setDel(null)} />
          <BottomSheet modal className="!z-50">
            <div className="h2 text-center !text-[1.143rem]">{t("Supprimer «")}{' '}{del.name} » ?</div>
            {del.mode ? (
              <>
                <p className="p text-center">
                  {del.mode === 'with-services'
                    ? `Les ${del.count} prestation${del.count > 1 ? 's' : ''} de cette catégorie seront retirées du catalogue. Celles déjà réservées sont archivées : vos rendez-vous, revenus et statistiques ne changent pas.`
                    : `La catégorie disparaît, ses ${del.count} prestation${del.count > 1 ? 's' : ''} restent réservables dans « Sans catégorie ».`}
                </p>
                <div className="g2">
                  <Button icon={ICONE.retour} variant="g" onClick={() => setDel({ ...del, mode: undefined })}>
                    {t("Retour")}
                  </Button>
                  <Button
                    variant="d"
                    onClick={() => void confirmDelete()}
                    disabled={deleteCategory.isPending}
                  >
                    <I icon={Trash2} size={18} />{' '}
                    {deleteCategory.isPending ? t('Suppression…') : t('Confirmer')}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <Button icon={ICONE.supprimer} variant="g" onClick={() => setDel({ ...del, mode: 'keep-services' })}>
                  {t("Supprimer la catégorie seulement")}
                </Button>
                <p className="s -mt-2 text-center">
                  {t("Les prestations restent réservables, sans catégorie.")}
                </p>
                <Button icon={ICONE.supprimer} variant="d" onClick={() => setDel({ ...del, mode: 'with-services' })}>
                  {t("Supprimer avec les")}{' '}{del.count} {t("prestation")}{del.count > 1 ? 's' : ''}
                </Button>
                <button type="button" className="py-2 text-[1rem]" onClick={() => setDel(null)}>
                  {t("Annuler")}
                </button>
              </>
            )}
          </BottomSheet>
        </>
      )}
    </Screen>
  );
}
