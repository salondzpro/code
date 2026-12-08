/**
 * `salondz.com/telecharger` — la page des publicités est un fichier AUTONOME (`public/telecharger.html`,
 * fabriqué par `scripts/make-telecharger.mjs`) : elle s'affiche sans attendre le code du site. Render la
 * sert directement (réécriture `/telecharger` → `/telecharger.html`) ; on n'arrive ici que par une
 * navigation interne, qui recharge donc la page autonome en gardant les paramètres de l'annonce.
 */
import { useEffect } from 'react';
import { PageLoading } from '@/components/PageLoading';

export function Telecharger() {
  useEffect(() => {
    window.location.replace(`/telecharger.html${window.location.search}`);
  }, []);
  return <PageLoading />;
}
