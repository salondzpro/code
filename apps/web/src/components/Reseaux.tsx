/**
 * RÉSEAUX SOCIAUX (11 déc. 2026, demande du propriétaire) — règles `packages/constants/src/reseaux.ts`.
 *
 *  - `ChampReseau` : le champ « @nom d'utilisateur » précédé du logo de la plateforme (fenêtre et réglage) ;
 *  - `ReseauxDemande` : la fenêtre de fin d'inscription, sur l'accueil pro, UNE fois (rien d'obligatoire) ;
 *  - `BoutonReseau` : le bouton de la page du salon, côté clientes (un seul réseau).
 */
import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { nettoyerCompte, RESEAU_COMPTE_MAX, type ReseauPage, type ReseauPublic } from '@salondz/constants';
import { useSaveProReseaux } from '@salondz/api-client';
import { BottomSheet, Button, Dim, I } from '@/components/ui';
import { InstagramLogo, SnapchatLogo } from '@/components/BrandIcons';
import { errorText } from '@/components/ErrorMessage';
import { openExternal } from '@/lib/openExternal';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

export const NOM_RESEAU: Record<ReseauPage, string> = { instagram: 'Instagram', snapchat: 'Snapchat' };

export function LogoReseau({ reseau, size = 24 }: { reseau: ReseauPage; size?: number }) {
  return reseau === 'instagram' ? <InstagramLogo size={size} /> : <SnapchatLogo size={size} />;
}

export function ChampReseau({
  reseau,
  value,
  onChange,
  style,
}: {
  reseau: ReseauPage;
  value: string;
  onChange: (v: string) => void;
  style?: React.CSSProperties;
}) {
  const id = `rs-${reseau}`;
  return (
    <label htmlFor={id} className={`rs-champ rs-${reseau}`} style={style}>
      <span className="rs-champ-logo" aria-hidden>
        <LogoReseau reseau={reseau} size={26} />
      </span>
      <span className="rs-champ-txt">
        <span className="rs-champ-nom">{NOM_RESEAU[reseau]}</span>
        <span className="rs-champ-ligne" dir="ltr">
          <span className="rs-at">@</span>
          <input
            id={id}
            value={value}
            maxLength={RESEAU_COMPTE_MAX + 40}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => onChange(nettoyerCompte(value))}
            placeholder={t("nom d'utilisateur")}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-label={t('Compte {reseau}', { reseau: NOM_RESEAU[reseau] })}
          />
        </span>
      </span>
    </label>
  );
}

/** Fenêtre de fin d'inscription : logos qui arrivent, deux champs, Enregistrer ou Plus tard. */
export function ReseauxDemande({ onClose }: { onClose: () => void }) {
  const save = useSaveProReseaux();
  const [instagram, setInstagram] = useState('');
  const [snapchat, setSnapchat] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => navigator.vibrate?.(12), 650);
    return () => window.clearTimeout(id);
  }, []);

  // « Plus tard » : la fenêtre ne revient pas ; tout se retrouve dans Paramètres → Réseaux sociaux.
  const plusTard = () => {
    save.mutate({ demande: true });
    onClose();
  };
  const enregistrer = async () => {
    const ig = nettoyerCompte(instagram);
    const sc = nettoyerCompte(snapchat);
    if (!ig && !sc) return plusTard();
    setErreur(null);
    try {
      await save.mutateAsync({ instagram: ig, snapchat: sc, reseau: ig ? 'instagram' : 'snapchat', demande: true });
      onClose();
    } catch (e) {
      setErreur(errorText(e));
    }
  };

  return (
    <>
      <Dim onClose={plusTard} />
      <BottomSheet modal className="rs-sheet">
        <div className="rs-logos" aria-hidden>
          <span className="rs-tuile ig">
            <InstagramLogo size={44} />
          </span>
          <span className="rs-tuile sc">
            <SnapchatLogo size={56} />
          </span>
        </div>
        <div className="rs-t">{t('Vos réseaux sociaux')}</div>
        <p className="rs-p">{t('Vos clientes vous suivent depuis votre page.')}</p>
        <div className="rs-champs">
          <ChampReseau reseau="instagram" value={instagram} onChange={setInstagram} style={{ ['--i' as string]: 0 }} />
          <ChampReseau reseau="snapchat" value={snapchat} onChange={setSnapchat} style={{ ['--i' as string]: 1 }} />
        </div>
        {erreur && (
          <p className="text-[0.929rem] text-danger" role="alert">
            {erreur}
          </p>
        )}
        <div className="g2 rs-act">
          <Button icon={ICONE.plusTard} variant="g" onClick={plusTard}>
            {t('Plus tard')}
          </Button>
          <Button icon={ICONE.enregistrer} loading={save.isPending} onClick={() => void enregistrer()}>
            {t('Enregistrer')}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}

/** Bouton de la page du salon : logo, @compte, flèche — ouvre le profil hors de l'application. */
export function BoutonReseau({ reseau, apercu }: { reseau: ReseauPublic; apercu?: boolean }) {
  return (
    <a
      href={reseau.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`rs-btn rs-${reseau.reseau}${apercu ? ' apercu' : ''}`}
      onClick={(e) => {
        e.preventDefault();
        void openExternal(reseau.url);
      }}
    >
      <span className="rs-btn-logo" aria-hidden>
        <LogoReseau reseau={reseau.reseau} size={reseau.reseau === 'instagram' ? 22 : 30} />
      </span>
      <span className="rs-btn-txt">
        <span className="rs-btn-nom">{NOM_RESEAU[reseau.reseau]}</span>
        <span className="rs-btn-compte" dir="ltr">
          @{reseau.compte}
        </span>
      </span>
      <I icon={ArrowUpRight} size={18} className="rs-btn-fl" />
    </a>
  );
}
