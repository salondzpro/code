/** Réseau coupé, action gardée, action partie : un seul message flottant, le même que partout (`Toast`). */
import { useEffect, useState } from 'react';
import { CircleCheck, TriangleAlert, WifiOff } from 'lucide-react';
import { surAvis } from '@/lib/horsLigne';
import { t } from '@/i18n';
import { Toast } from './ui';

const DUREE_MS = 4_000;

export function AvisReseau() {
  const [avis, setAvis] = useState<Parameters<Parameters<typeof surAvis>[0]>[0] | null>(null);
  useEffect(() => surAvis(setAvis), []);
  useEffect(() => {
    if (!avis) return;
    const m = setTimeout(() => setAvis(null), DUREE_MS);
    return () => clearTimeout(m);
  }, [avis]);
  if (!avis) return null;
  if (typeof avis === 'object') return <Toast icon={TriangleAlert}>{t(avis.refus)}</Toast>;
  if (avis === 'envoye') return <Toast icon={CircleCheck}>{t('Connexion revenue : action envoyée.')}</Toast>;
  return <Toast icon={WifiOff}>{avis === 'garde' ? t('Action gardée : envoi au retour du réseau.') : t('Pas de réseau : derniers rendez-vous connus.')}</Toast>;
}
