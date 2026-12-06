/**
 * « 3 MOIS OFFERTS » — DÉVOILEMENT PLEIN ÉCRAN (6 déc. 2026, demande du propriétaire : « avec une
 * bonne animation comme Apple et Uber Eats »). Une carte façon Wallet monte et se pose à plat, le
 * chiffre roule 1 → 2 → 3, les avantages se cochent un à un, puis l'action.
 *
 *   mode `offre`  : salon en Gratuit qui n'a jamais eu d'essai → « Activer mes 3 mois offerts ».
 *   mode `ouvert` : essai qui vient de s'ouvrir (nouveau salon) → « C'est parti ».
 *
 * Montré une fois par salon et par appareil (`salondz:essai-vu:<salon>`), jamais en pilotage
 * administrateur. Aplats seulement (charte), rien d'animé sous `prefers-reduced-motion`.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useApi } from '@salondz/api-client';
import { PLAN_TRIAL_MONTHS, formatDateShortDZ } from '@salondz/constants';
import { Button, I } from './ui';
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

const AVANTAGES = ['Mis en avant dans votre ville', 'Versement à la réservation (CCP)', 'Programme fidélité et promotions', 'Équipe : jusqu’à 8 personnes'];

export function TrialReveal({ salonId, mode, until, onClose }: { salonId: string; mode: 'offre' | 'ouvert'; until?: string | null; onClose: () => void }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const [chiffre, setChiffre] = useState(1);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fin, setFin] = useState<string | null>(until ?? null);
  const [etat, setEtat] = useState<'offre' | 'ouvert'>(mode);

  // Le chiffre roule jusqu'à 3 pendant que la carte se pose ; une vibration courte à l'arrivée.
  useEffect(() => {
    const calme = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (calme) {
      setChiffre(PLAN_TRIAL_MONTHS);
      return;
    }
    const ids = [window.setTimeout(() => setChiffre(2), 900), window.setTimeout(() => setChiffre(PLAN_TRIAL_MONTHS), 1150)];
    ids.push(window.setTimeout(() => navigator.vibrate?.([12, 40, 18]), 1200));
    return () => ids.forEach((i) => window.clearTimeout(i));
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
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
      navigator.vibrate?.(20);
    } catch (e) {
      setErreur(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };

  return createPortal(
    <div className="tr-rv" role="dialog" aria-modal="true" aria-label={t('{n} mois offerts', { n: PLAN_TRIAL_MONTHS })}>
      <div className="tr-scene">
        <div className="tr-card">
          <div className="tr-card-hd">
            <Wordmark size={1} pro forme="nom" />
            <span className="tr-max">Max</span>
          </div>
          <div className="tr-big" aria-hidden>
            <span className="tr-roll">
              <span key={chiffre} className="tr-digit">
                {chiffre}
              </span>
            </span>
          </div>
          <p className="tr-sub">{t('mois offerts')}</p>
          {etat === 'ouvert' && fin && <p className="tr-until">{t('Jusqu’au {date}', { date: formatDateShortDZ(fin) })}</p>}
        </div>
      </div>

      <ul className="tr-list">
        {AVANTAGES.map((a, i) => (
          <li key={a} style={{ ['--i' as string]: i }}>
            <span className="tr-ck">
              <I icon={Check} size={14} strokeWidth={2.6} />
            </span>
            {t(a)}
          </li>
        ))}
      </ul>

      <div className="tr-act">
        <p className="tr-note">{t('Ensuite, Gratuit ou l’offre de votre choix. Rien n’est débité sans votre accord.')}</p>
        {erreur && (
          <p className="tr-err" role="alert">
            {erreur}
          </p>
        )}
        {etat === 'offre' ? (
          <>
            <Button icon={ICONE.essaiOffert} loading={envoi} onClick={() => void activer()} className="tr-btn">
              {t('Activer mes {n} mois offerts', { n: PLAN_TRIAL_MONTHS })}
            </Button>
            <button type="button" className="tr-later" onClick={fermer} disabled={envoi}>
              {t('Plus tard')}
            </button>
          </>
        ) : (
          <Button icon={ICONE.continuer} onClick={fermer} className="tr-btn">
            {t('C’est parti')}
          </Button>
        )}
      </div>
    </div>,
    document.body,
  );
}
