/**
 * « 3 MOIS OFFERTS » — DÉVOILEMENT PLEIN ÉCRAN (6 déc. 2026, demande du propriétaire : « avec une
 * bonne animation comme Apple et Uber Eats »). Une carte façon Wallet monte et se pose à plat, le
 * chiffre roule 1 → 2 → 3, les avantages se cochent un à un, puis l'action.
 *
 *   mode `offre`  : salon en Gratuit qui n'a jamais eu d'essai → « Activer mes 3 mois offerts ».
 *   mode `ouvert` : essai qui vient de s'ouvrir (nouveau salon) → « C'est parti ».
 *
 * BOOM (6 déc. 2026, demande du propriétaire, ouverture par la notification « 3 mois MAX offerts ») :
 * dès que l'essai est ouvert, des confettis en aplats jaillissent de la carte et un tampon « Offert »
 * vient frapper la carte, avec une vibration plus marquée.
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

// Confettis : positions tirées une fois (aplats de la charte, aucun dégradé).
const COULEURS = ['#ffffff', 'var(--color-ok)', 'var(--color-pending)', 'var(--color-info)', 'var(--color-women)', 'var(--color-danger)'];
const CONFETTIS = Array.from({ length: 64 }, (_, i) => {
  const a = (i / 64) * Math.PI * 2 + (i % 3) * 0.21;
  const d = 150 + ((i * 53) % 170);
  return {
    x: Math.round(Math.cos(a) * d),
    y: Math.round(Math.sin(a) * d * 0.8 - 40),
    r: (i * 67) % 360,
    c: COULEURS[i % COULEURS.length]!,
    w: i % 4 === 0 ? 12 : 9,
    h: i % 4 === 0 ? 12 : 18,
    rond: i % 5 === 0,
    t: ((i * 37) % 9) * 0.02,
  };
});

function Boom() {
  return (
    <div className="tr-boom" aria-hidden>
      {CONFETTIS.map((c, i) => (
        <i
          key={i}
          style={{
            ['--x' as string]: `${c.x}px`,
            ['--y' as string]: `${c.y}px`,
            ['--r' as string]: `${c.r + 540}deg`,
            ['--t' as string]: `${c.t}s`,
            background: c.c,
            width: c.w,
            height: c.h,
            borderRadius: c.rond ? 999 : 2,
          }}
        />
      ))}
    </div>
  );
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
    ids.push(window.setTimeout(() => navigator.vibrate?.(mode === 'ouvert' ? [30, 50, 60] : [12, 40, 18]), 1200));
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
      navigator.vibrate?.([30, 50, 60]);
    } catch (e) {
      setErreur(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };

  return createPortal(
    <div className="tr-rv" role="dialog" aria-modal="true" aria-label={t('{n} mois offerts', { n: PLAN_TRIAL_MONTHS })}>
      <div className="tr-scene">
        {etat === 'ouvert' && <Boom key={fin ?? 'boom'} />}
        <div className={`tr-card${etat === 'ouvert' ? ' boom' : ''}`}>
          {etat === 'ouvert' && <span className="tr-stamp">{t('Offert')}</span>}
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
