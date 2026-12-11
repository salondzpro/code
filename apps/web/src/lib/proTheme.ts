/**
 * Thème « minimal éditorial » (validé par le propriétaire le 11 nov. 2026 pour l'espace pro, étendu
 * à l'espace CLIENT le 14 nov. 2026) : noir sur blanc cassé, Plus Jakarta Sans, cartes blanches à
 * ombre légère, aucun accent de couleur.
 *
 * Il se pose en classe `pro-theme` sur `<html>` — et non sur un conteneur — pour que les feuilles,
 * fenêtres et messages rendus hors de la page (portails dans `body`) le reçoivent aussi. Les règles
 * vivent dans `index.css` : bloc « THÈME PRO » (jetons, pro) puis « THÈME CLIENT » (les écrans de
 * l'espace client). Le nom `pro-theme` est resté : il désigne le THÈME, plus l'espace.
 *
 * Seules l'administration (outil interne, sa propre feuille) et la page de présentation `/home`
 * (marketing, ses propres couleurs) n'en font pas partie.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useTheme } from '@salondz/api-client';
import { NATIF, PRO_ONLY } from './flavor';

export function useProTheme() {
  const { pathname } = useLocation();
  // L'administration porte le thème aussi (14 nov. 2026) : même famille que les espaces pro et client.
  // Les pages de présentation gardent leur propre style ; sur le site, la racine en est une.
  const on = !(pathname === '/home' || pathname === '/professionnels' || (!NATIF && pathname === '/'));
  const pro = PRO_ONLY || pathname === '/pro' || pathname.startsWith('/pro/');
  // Thème de saison (11 déc. 2026) : décor de Noël de l'espace pro, réglé par le super admin (/admin/theme).
  const noel = useTheme(pro).data?.theme === 'noel';
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('pro-theme', on);
    // L'espace client reçoit en plus ses propres réglages (cartes, champs) : `client-theme`.
    root.classList.toggle('client-theme', on && !pro);
    // Espace pro : textes +15 % (14 nov. 2026), `--fz` dans `index.css`.
    root.classList.toggle('espace-pro', pro);
    root.classList.toggle('theme-noel', pro && noel);
  }, [on, pro, noel]);
}
