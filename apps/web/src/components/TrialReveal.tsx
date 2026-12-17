/**
 * « 3 MOIS OFFERTS » (refait le 17 déc. 2026, demande du propriétaire : « même design et même animation
 * que la fenêtre du Réel, dans l'UI de Salon DZ »). Même gabarit que `NouveauteReel` : la fenêtre commune
 * (`Fenetre`) qui monte du bas, la scène pastel aux étiquettes qui flottent autour d'un objet — ici la
 * carte de l'offre Max, dont le chiffre roule 1 → 2 → 3 —, la pastille, le titre Lora, une phrase,
 * le bouton noir et « Plus tard ». Mêmes classes `nr-*` ; seule la carte a ses styles (`.tv-*`).
 *
 *   mode `offre`  : salon en Gratuit qui n'a jamais eu d'essai → « Activer mes 3 mois offerts ».
 *   mode `ouvert` : essai qui vient de s'ouvrir (nouveau salon) → « C'est parti ».
 *
 * Montré une fois par salon et par appareil (`salondz:essai-vu:<salon>`), jamais en pilotage
 * administrateur. Rien d'animé sous `prefers-reduced-motion`.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useApi } from '@salondz/api-client';
import { PLAN_TRIAL_MONTHS, formatDateShortDZ } from '@salondz/constants';
import { Fenetre } from './Fenetre';
import { I } from './ui';
import { Wordmark } from './Wordmark';
import { errorText } from './ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

const vuKey = (salonId: string) => `salondz:essai-vu:${salonId}`;
export function essaiDejaVu(salonId: string): boolean {
  try {
    return localStorage.getItem(vuKey(salonId)) === '1';
  } catch {
    return true;
  }
}
function marquerVu(salonId: string) {
  try {
    localStorage.setItem(vuKey(salonId), '1');
  } catch {
    /* stockage plein ou interdit : on le remontrera, sans gravité */
  }
}

const tag = (x: string, y: string, d: string) => ({ ['--x' as string]: x, ['--y' as string]: y, ['--d' as string]: d }) as CSSProperties;

export function TrialReveal({ salonId, mode, until, onClose }: { salonId: string; mode: 'offre' | 'ouvert'; until?: string | null; onClose: () => void }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const [chiffre, setChiffre] = useState(1);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fin, setFin] = useState<string | null>(until ?? null);
  const [etat, setEtat] = useState<'offre' | 'ouvert'>(mode);

  // Le chiffre roule jusqu'à 3 pendant que la carte se pose.
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setChiffre(PLAN_TRIAL_MONTHS);
      return;
    }
    const ids = [window.setTimeout(() => setChiffre(2), 900), window.setTimeout(() => setChiffre(PLAN_TRIAL_MONTHS), 1150)];
    return () => ids.forEach((i) => window.clearTimeout(i));
  }, []);

  const fermer = () => {
    marquerVu(salonId);
    onClose();
  };

  const activer = async () => {
    setErreur(null);
    setEnvoi(true);
    try {
      const p = await api.pro.planTrial();
      qc.setQueryData(['pro', 'plan'], p);
      setFin(p.until);
      setEtat('ouvert');
      navigator.vibrate?.([20, 40, 30]);
    } catch (e) {
      setErreur(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Fenetre label={t('{n} mois offerts', { n: PLAN_TRIAL_MONTHS })} className="nr" onClose={fermer}>
      {(close) => (
        <>
          <div className="nr-scene" aria-hidden>
            <span className="nr-tag encre" style={tag('6%', '14%', '0s')}>
              {t('Fidélité')}
            </span>
            <span className="nr-tag rose" style={tag('66%', '10%', '.6s')}>
              {t('Promotions')}
            </span>
            <span className="nr-tag" style={tag('56%', '76%', '1.2s')}>
              <I icon={Check} size={14} strokeWidth={3} />
              {t('Versement CCP')}
            </span>
            <span className="nr-tag" style={tag('4%', '74%', '1.8s')}>
              {t('Équipe')}
            </span>
            <div className="tv-carte">
              <div className="tv-hd">
                <Wordmark size={0.7} pro forme="nom" />
                <span className="tv-max">Max</span>
              </div>
              <span className="tv-roll">
                <span key={chiffre} className="tv-digit">
                  {chiffre}
                </span>
              </span>
              <span className="tv-mois">{t('mois offerts')}</span>
              {etat === 'ouvert' && (
                <span className="tv-ok">
                  <I icon={Check} size={16} strokeWidth={3} />
                </span>
              )}
            </div>
          </div>
          <div className="nr-txt">
            <span className="nr-nouveau">{etat === 'ouvert' ? t('ACTIVÉ') : t('OFFERT')}</span>
            <h3>{t('{n} mois de Max offerts', { n: PLAN_TRIAL_MONTHS })}</h3>
            <p>
              {etat === 'ouvert' && fin
                ? t('Jusqu’au {date}. Rien n’est débité sans votre accord.', { date: formatDateShortDZ(fin) })
                : t('Toutes les fonctions Max. Rien n’est débité sans votre accord.')}
            </p>
            {erreur && (
              <p className="tv-err" role="alert">
                {erreur}
              </p>
            )}
          </div>
          <div className="nr-act">
            {etat === 'offre' ? (
              <>
                <button type="button" className="nr-go" disabled={envoi} onClick={() => void activer()}>
                  <I icon={ICONE.essaiOffert} size={17} />
                  {envoi ? t('Activation…') : t('Activer mes {n} mois offerts', { n: PLAN_TRIAL_MONTHS })}
                </button>
                <button type="button" className="nr-tard" onClick={close} disabled={envoi}>
                  {t('Plus tard')}
                </button>
              </>
            ) : (
              <button type="button" className="nr-go" onClick={close}>
                <I icon={ICONE.continuer} size={17} />
                {t('C’est parti')}
              </button>
            )}
          </div>
        </>
      )}
    </Fenetre>
  );
}
