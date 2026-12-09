/**
 * `salondz.com/app` — ADRESSE OFFICIELLE UNIQUE des campagnes (9 déc. 2026). C'est une page AUTONOME
 * (`public/app-page.html`, fabriquée par `scripts/make-app-page.mjs`) que Render sert directement
 * (réécriture `/app` → `/app-page.html` ; `/telecharger` → 301 vers `/app`). On n'arrive ici que par une
 * navigation INTERNE du site : on recharge donc la page autonome en gardant les paramètres de campagne.
 * Dans l'application, il n'y a rien à télécharger : retour à l'accueil.
 */
import { useEffect } from 'react';
import { Navigate } from 'react-router';
import { PageLoading } from '@/components/PageLoading';
import { MARCHE, NATIF } from '@/lib/flavor';

export function AppRedirect() {
  useEffect(() => {
    if (NATIF) return;
    // En local, Vite ne connaît pas la réécriture de Render : on vise le fichier lui-même. Garde-fou :
    // si l'on revient ici aussitôt (réécriture absente), le fichier aussi — jamais de boucle.
    let recent = false;
    try {
      recent = Date.now() - Number(sessionStorage.getItem('salondz:app-relais') ?? 0) < 10_000;
      sessionStorage.setItem('salondz:app-relais', String(Date.now()));
    } catch {
      recent = true;
    }
    window.location.replace(`${import.meta.env.DEV || recent ? '/app-page.html' : '/app'}${window.location.search}`);
  }, []);
  if (NATIF) return <Navigate to={MARCHE} replace />;
  return <PageLoading />;
}
