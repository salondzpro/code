/**
 * Paramètres → Réseaux sociaux (11 déc. 2026, demande du propriétaire) : comptes Instagram et
 * Snapchat, bouton affiché sur la page du salon (oui par défaut) et le réseau montré (un seul).
 * Les comptes sont les mêmes que ceux de l'étiquette et de « Ma pub ».
 */
import { useEffect, useState } from 'react';
import { nettoyerCompte, reseauAffiche, type ReseauPage, type ReseauxPro } from '@salondz/constants';
import { useProReseaux, useSaveProReseaux } from '@salondz/api-client';
import { Button, Segmented, Toggle, TopBar } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { BoutonReseau, ChampReseau, NOM_RESEAU } from '@/components/Reseaux';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

type Brouillon = Pick<ReseauxPro, 'instagram' | 'snapchat' | 'visible' | 'reseau'>;

export function ProReseaux() {
  const q = useProReseaux();
  const save = useSaveProReseaux();
  const [d, setD] = useState<Brouillon | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (q.data && !d) setD({ instagram: q.data.instagram, snapchat: q.data.snapchat, visible: q.data.visible, reseau: q.data.reseau });
  }, [q.data, d]);
  useEffect(() => {
    if (!ok) return;
    const id = window.setTimeout(() => setOk(false), 1800);
    return () => window.clearTimeout(id);
  }, [ok]);

  if (!d) return <PageLoading />;
  const ig = nettoyerCompte(d.instagram);
  const sc = nettoyerCompte(d.snapchat);
  const affiche = reseauAffiche(d);
  const change =
    !q.data || ig !== q.data.instagram || sc !== q.data.snapchat || d.visible !== q.data.visible || (affiche?.reseau ?? d.reseau) !== q.data.reseau;

  const enregistrer = async () => {
    setErreur(null);
    try {
      const r = await save.mutateAsync({ instagram: ig, snapchat: sc, visible: d.visible, reseau: affiche?.reseau ?? d.reseau, demande: true });
      setD({ instagram: r.instagram, snapchat: r.snapchat, visible: r.visible, reseau: r.reseau });
      setOk(true);
    } catch (e) {
      setErreur(errorText(e));
    }
  };

  return (
    <Screen bottom={NAV_PAD} gap={16}>
      <TopBar backTo="/pro/parametres" title={t('Réseaux sociaux')} />
      <div className="rs-champs">
        <ChampReseau reseau="instagram" value={d.instagram} onChange={(v) => setD({ ...d, instagram: v })} />
        <ChampReseau reseau="snapchat" value={d.snapchat} onChange={(v) => setD({ ...d, snapchat: v })} />
      </div>
      <div className="lst">
        <div className="li">
          <span className="text-[1rem] font-semibold">{t('Afficher sur ma page')}</span>
          <Toggle on={d.visible} onChange={(v) => setD({ ...d, visible: v })} label={t('Afficher sur ma page')} />
        </div>
        {d.visible && ig && sc && (
          <div className="li">
            <span className="text-[1rem] font-semibold">{t('Réseau affiché')}</span>
            <Segmented<ReseauPage>
              sm
              label={t('Réseau affiché')}
              value={d.reseau}
              onChange={(v) => setD({ ...d, reseau: v })}
              options={(['instagram', 'snapchat'] as const).map((r) => ({ value: r, label: NOM_RESEAU[r] }))}
            />
          </div>
        )}
      </div>
      {/* Ce que voient les clientes, tel quel. */}
      {affiche && (
        <div className="rs-apercu">
          <BoutonReseau reseau={affiche} apercu />
        </div>
      )}
      {erreur && (
        <p className="text-[0.929rem] text-danger" role="alert">
          {erreur}
        </p>
      )}
      <Button icon={ICONE.enregistrer} loading={save.isPending} disabled={!change && !ok} onClick={() => void enregistrer()}>
        {ok ? t('Enregistré') : t('Enregistrer')}
      </Button>
    </Screen>
  );
}
