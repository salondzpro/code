/**
 * POSITION REDEMANDÉE À CHAQUE OUVERTURE (2 déc. 2026, demande du propriétaire) : tant que la position
 * n'est pas autorisée, cette fenêtre la propose à chaque session ; « Plus tard » ne vaut que pour la
 * session (). Autorisée, elle est mesurée sans fenêtre et remplace le lieu.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin } from 'lucide-react';
import { BottomSheet, Button, Dim, I } from './ui';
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
        <div className="flex flex-col items-center gap-3 pt-2 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-fill">
            <I icon={MapPin} size={30} strokeWidth={1.6} />
          </span>
          <div className="h1 !text-[1.429rem]">{t('Les salons près de vous')}</div>
          <p className="p">{t('Autorisez votre position pour voir les salons autour de vous.')}</p>
          <Button icon={ICONE.lieu} className="w-full" loading={enCours} onClick={accepter}>
            {t('Utiliser ma position')}
          </Button>
          <Button variant="g" className="w-full" onClick={refuser}>
            {t('Plus tard')}
          </Button>
        </div>
      </BottomSheet>
    </>,
    document.body,
  );
}
