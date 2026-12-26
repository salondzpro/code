/**
 * Toute page s'ouvre en haut, sur sa première section : le navigateur restaure sinon la position de la page
 * précédente (impression de « page déjà défilée »). Le retour navigateur garde son comportement naturel.
 */
import { noterPage } from '@/lib/pageView';
import { useEffect, useState } from 'react';
import { languageChosen } from '@/i18n';
import { isNative } from '@/lib/native';
import { PRO_ONLY } from '@/lib/flavor';
import { LangChoice } from '@/components/LangChoice';
import { ContinuerAppli } from '@/components/ContinuerAppli';
import { HERO_MIXTE, HERO_PRO } from '@/components/HeroSlides';
import { Outlet, useLocation, useMatches, useNavigationType } from 'react-router';
import { cheminNormalise, vuePage } from '@/lib/audience';
import { useProTheme } from '@/lib/proTheme';

export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const type = useNavigationType();
  // Racine de toutes les routes : seul endroit qui voit chaque changement de page.
  useProTheme();
  // PREMIER LANCEMENT DE L'APPLICATION (14 nov. 2026) : la langue d'abord, quelle que soit la page
  // d'arrivée (l'application cliente s'ouvre sur la place de marché, la pro sur sa bienvenue). Une
  // seule fois ; ensuite, la langue se change dans les réglages. Jamais sur le site.
  const [langue, setLangue] = useState(() => !isNative() || languageChosen());
  useEffect(() => noterPage(pathname), [pathname]);
  // Mesure d'audience anonyme (8 déc. 2026) : la page, chemin normalisé (`lib/audience.ts`).
  const matches = useMatches();
  const params = matches[matches.length - 1]?.params ?? {};
  const page = cheminNormalise(pathname, params);
  useEffect(() => vuePage(page), [page]);
  useEffect(() => {
    // Lien vers une section (`/confidentialite#donnees-collectees`) : on y va au lieu de remonter.
    if (hash) {
      // La page peut être encore en chargement (`lazy`) : on attend la section, 5 s au plus.
      const id = decodeURIComponent(hash.slice(1));
      let essais = 0;
      const h = window.setInterval(() => {
        const cible = document.getElementById(id);
        if (cible) cible.scrollIntoView({ block: 'start' });
        if (cible || ++essais >= 80) window.clearInterval(h);
      }, 60);
      return () => window.clearInterval(h);
    }
    if (type === 'POP') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname, hash, type]);
  if (!langue) return <LangChoice photos={PRO_ONLY ? HERO_PRO : HERO_MIXTE} pro={PRO_ONLY} onDone={() => setLangue(true)} />;
  return (
    <>
      <Outlet />
      {/* Après une connexion sur le site d'un téléphone : « Continuer dans l'application » (26 nov. 2026). */}
      {!isNative() && <ContinuerAppli />}
    </>
  );
}
