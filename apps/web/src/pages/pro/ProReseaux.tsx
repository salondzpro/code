/**
 * Paramètres → Réseaux sociaux (11 déc. 2026, demande du propriétaire) : comptes Instagram et
 * Snapchat, bouton affiché sur la page du salon (oui par défaut) et le réseau montré (un seul).
 * Les comptes sont les mêmes que ceux de l'étiquette et de « Ma pub ».
 */
import { useEffect, useState } from 'react';
import { nettoyerCompte, reseauAffiche, type ReseauPage, type ReseauxPro } from '@salondz/constants';
import { useProReseaux, useSaveProReseaux } from '@salondz/api-client';
import { Segmented, Toggle } from '@/components/ui';
import { Eye } from 'lucide-react';
import { CapsuleBas, Carte, Ligne, Tete } from '@/components/SousPage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { ChampReseau, NOM_RESEAU } from '@/components/Reseaux';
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
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Réseaux sociaux')} retour="/pro/parametres" />
      <Carte className="spx-rs">
        <ChampReseau reseau="instagram" value={d.instagram} onChange={(v) => setD({ ...d, instagram: v })} />
        <ChampReseau reseau="snapchat" value={d.snapchat} onChange={(v) => setD({ ...d, snapchat: v })} />
      </Carte>
      <div className="h-3" />
      <Carte>
        <Ligne
          icone={Eye}
          titre={t('Afficher sur ma page')}
          droite={<Toggle on={d.visible} onChange={(v) => setD({ ...d, visible: v })} label={t('Afficher sur ma page')} />}
        />
        {d.visible && ig && sc && (
          <Ligne
            titre={t('Réseau affiché')}
            droite={
              <Segmented<ReseauPage>
                sm
                label={t('Réseau affiché')}
                value={affiche?.reseau ?? d.reseau}
                onChange={(v) => setD({ ...d, reseau: v })}
                options={(['instagram', 'snapchat'] as const).map((r) => ({ value: r, label: NOM_RESEAU[r] }))}
              />
            }
          />
        )}
      </Carte>
      {erreur && (
        <p className="mt-3 text-[0.929rem] text-danger" role="alert">
          {erreur}
        </p>
      )}
      {(change || ok) && (
        <CapsuleBas icone={ICONE.enregistrer} disabled={save.isPending || !change} onClick={() => void enregistrer()}>
          {ok ? t('Enregistré') : save.isPending ? t('Enregistrement…') : t('Enregistrer')}
        </CapsuleBas>
      )}
    </Screen>
  );
}
