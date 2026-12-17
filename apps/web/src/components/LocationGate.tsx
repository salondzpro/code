/**
 * POSITION REDEMANDÉE À CHAQUE OUVERTURE (2 déc. 2026, demande du propriétaire) : tant que la position
 * n'est pas autorisée, cette fenêtre la propose à chaque session ; « Plus tard » ne vaut que pour la
 * session (). Autorisée, elle est mesurée sans fenêtre et remplace le lieu.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin } from 'lucide-react';
import { BottomSheet, Dim, I } from './ui';
import { localiser, plusTard, positionADemander } from '@/lib/useAutoLocate';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

export function LocationGate() {
  const [ouvert, setOuvert] = useState(positionADemander);
  const [enCours, setEnCours] = useState(false);
  if (!ouvert) return null;

  const accepter = () => {
    setEnCours(true);
    localiser(() => {
      setEnCours(false);
      setOuvert(false);
    });
    // La question du système prend le relais : la fenêtre se referme sans attendre la mesure.
    window.setTimeout(() => setOuvert(false), 400);
  };
  const refuser = () => {
    plusTard();
    setOuvert(false);
  };

  return createPortal(
    <>
      <Dim onClose={refuser} />
      <BottomSheet modal>
        <div className="flex flex-col gap-4 pt-2">
          <div className="nr-txt">
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-fill">
              <I icon={MapPin} size={30} strokeWidth={1.6} />
            </span>
            <h3>{t('Les salons près de vous')}</h3>
            <p>{t('Autorisez votre position pour voir les salons autour de vous.')}</p>
          </div>
          <div className="nr-act">
            <button type="button" className="nr-go" disabled={enCours} onClick={accepter}>
              <I icon={ICONE.lieu} size={17} />
              {t('Utiliser ma position')}
            </button>
            <button type="button" className="nr-tard" onClick={refuser}>
              {t('Plus tard')}
            </button>
          </div>
        </div>
      </BottomSheet>
    </>,
    document.body,
  );
}
