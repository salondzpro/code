/**
 * ANNONCE « NOUVEAUTÉ : VOTRE RÉEL EST PRÊT » (14 déc. 2026, demande du propriétaire : « une très bonne
 * animation et des couleurs qui attirent l'œil quand le professionnel arrive sur Salon DZ »). S'ouvre UNE
 * fois par salon, 1,2 s après l'arrivée sur l'accueil, dans la fenêtre commune des ronds : un mini
 * téléphone rejoue le parcours du reel (Instagram → sa page → « Confirmé »), des étiquettes flottent
 * autour, puis « Voir mon Réel » ouvre Ma pub. « Plus tard » la referme pour de bon.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { Check, Play } from 'lucide-react';
import { Fenetre } from './Fenetre';
import { I } from './ui';
import { InstagramLogo } from './BrandIcons';
import { t } from '@/i18n';

const CLE = (salonId: string) => `salondz:nouveaute:reel-14dec:${salonId}`;

export function useNouveauteReel(salonId: string | undefined): [boolean, () => void] {
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => {
    if (!salonId) return;
    let vue = false;
    try {
      vue = localStorage.getItem(CLE(salonId)) === '1';
    } catch {
      vue = true;
    }
    if (vue) return;
    // Une seule fenêtre à la fois : on attend que celle déjà ouverte (3 mois offerts, réseaux, vitrine) soit refermée.
    let id = 0;
    const essayer = () => {
      if (document.querySelector('[aria-modal="true"]')) id = window.setTimeout(essayer, 1000);
      else setOuverte(true);
    };
    id = window.setTimeout(essayer, 1200);
    return () => window.clearTimeout(id);
  }, [salonId]);
  const fermer = () => {
    setOuverte(false);
    try {
      if (salonId) localStorage.setItem(CLE(salonId), '1');
    } catch {
      /* navigation privée */
    }
  };
  return [ouverte, fermer];
}

export function NouveauteReel({ onClose, onVoir }: { onClose: () => void; onVoir: () => void }) {
  return (
    <Fenetre label={t('Nouveauté')} className="nr" onClose={onClose}>
      {(fermer) => (
        <>
          <div className="nr-scene" aria-hidden>
            {/* étiquettes qui flottent autour du téléphone */}
            <span className="nr-tag" style={{ ['--x' as string]: '8%', ['--y' as string]: '18%', ['--d' as string]: '0s' } as CSSProperties}>
              <InstagramLogo size={16} />
              {t('Reels')}
            </span>
            <span className="nr-tag rose" style={{ ['--x' as string]: '68%', ['--y' as string]: '12%', ['--d' as string]: '.6s' } as CSSProperties}>
              {t('Vos prix')}
            </span>
            <span className="nr-tag" style={{ ['--x' as string]: '70%', ['--y' as string]: '70%', ['--d' as string]: '1.2s' } as CSSProperties}>
              <I icon={Check} size={14} strokeWidth={3} />
              {t('Réservé')}
            </span>
            <span className="nr-tag encre" style={{ ['--x' as string]: '4%', ['--y' as string]: '72%', ['--d' as string]: '1.8s' } as CSSProperties}>
              {t('Votre lien')}
            </span>
            {/* le mini téléphone : les trois écrans du reel défilent */}
            <div className="nr-tel">
              <div className="nr-ecrans">
                <div className="nr-e ig">
                  <i className="av" />
                  <b />
                  <b className="c" />
                  <span className="lien" />
                  <div className="grille">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
                <div className="nr-e page">
                  <span className="cov" />
                  <b />
                  <div className="lg">
                    <span />
                    <em />
                  </div>
                  <div className="lg">
                    <span />
                    <em />
                  </div>
                  <div className="lg">
                    <span />
                    <em />
                  </div>
                </div>
                <div className="nr-e ok">
                  <span className="rond">
                    <I icon={Check} size={22} strokeWidth={3} />
                  </span>
                  <b />
                  <b className="c" />
                </div>
              </div>
              <span className="nr-lire">
                <Play size={16} strokeWidth={2.6} fill="currentColor" />
              </span>
            </div>
          </div>
          <div className="nr-txt">
            <span className="nr-nouveau">{t('NOUVEAU')}</span>
            <h3>{t('Votre Réel est prêt')}</h3>
            <p>{t('Il montre à vos clients comment réserver chez vous, avec vos prix et votre lien.')}</p>
          </div>
          <div className="nr-act">
            <button type="button" className="nr-go" onClick={() => (fermer(), onVoir())}>
              <Play size={16} strokeWidth={2.6} fill="currentColor" aria-hidden />
              {t('Voir mon Réel')}
            </button>
            <button type="button" className="nr-tard" onClick={fermer}>
              {t('Plus tard')}
            </button>
          </div>
        </>
      )}
    </Fenetre>
  );
}
