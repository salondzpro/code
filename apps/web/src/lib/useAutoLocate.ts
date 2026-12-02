/**
 * POSITION À CHAQUE OUVERTURE (2 déc. 2026, demande du propriétaire : « toujours demander la
 * localisation et chercher par rapport à la localisation EXACTE ACTUELLE ») — remplace la règle du
 * 20 nov. (une seule demande par appareil, « Rester sur Alger » définitif).
 *
 * À chaque SESSION (ouverture de l'application ou de l'onglet) :
 *   - position déjà autorisée (`fait` / `demande` sur l'appareil) → on la MESURE sans rien demander,
 *     et elle REMPLACE le lieu retenu : on cherche toujours autour de là où l'on est ;
 *   - sinon → la fenêtre `LocationGate` la redemande (« Utiliser ma position » / « Plus tard ») ;
 *     « Plus tard » ne vaut que pour cette session.
 * Un lieu choisi à la main pendant la session est respecté jusqu'à la prochaine ouverture.
 *
 * Même code sur le site et dans l'application : la coque remplace `navigator.geolocation` par le
 * greffon natif (`lib/native.ts`).
 */
import { useEffect } from 'react';
import { reverseGeocode } from '@salondz/constants';
import { writeLocationPrefs } from './clientPrefs';
import { arrondir, positionPrecise } from './position';

/** État sur l'appareil : `demande` | `fait` | `refuse` (dernier refus du système). */
const TENTE = 'salondz:location:auto';
/** Cette session a déjà réglé la question (mesure lancée, ou « Plus tard »). */
const SESSION = 'salondz:location:session';

const lire = (): string | null => {
  try {
    return localStorage.getItem(TENTE);
  } catch {
    return null;
  }
};
const ecrire = (v: string) => {
  try {
    localStorage.setItem(TENTE, v);
  } catch {
    /* stockage indisponible : la fenêtre reviendra, rien de grave */
  }
};
const sessionReglee = (): boolean => {
  try {
    return sessionStorage.getItem(SESSION) === '1';
  } catch {
    return false;
  }
};
const reglerSession = () => {
  try {
    sessionStorage.setItem(SESSION, '1');
  } catch {
    /* rien */
  }
};
/** Autorisation déjà donnée sur cet appareil : on mesure sans fenêtre. */
const dejaAutorise = () => {
  const v = lire();
  return v === 'fait' || v === 'demande';
};

/** La fenêtre « Les salons près de vous » doit-elle s'afficher dans cette session ? */
export function positionADemander(): boolean {
  return !sessionReglee() && !dejaAutorise();
}

/** « Plus tard » : plus de fenêtre jusqu'à la prochaine ouverture. */
export function plusTard(): void {
  reglerSession();
}

/**
 * Mesure la position et la pose comme lieu de recherche. Rend une fonction d'arrêt.
 * `onFin` reçoit `true` si une position a été posée, `false` sinon (refus, échec).
 */
export function localiser(onFin?: (ok: boolean) => void): () => void {
  reglerSession();
  if (lire() !== 'fait') ecrire('demande');
  let pose = false;
  const ctrl = new AbortController();
  const arret = positionPrecise(
    (m) => {
      ecrire('fait');
      const lat = arrondir(m.lat);
      const lng = arrondir(m.lng);
      // Une deuxième mesure, plus précise, ne réécrit pas le libellé déjà obtenu.
      writeLocationPrefs({ lat, lng, city: null, ...(pose ? {} : { label: 'Ma position' }) });
      if (pose) return;
      pose = true;
      onFin?.(true);
      // Le libellé est posé MÊME HORS D'ALGÉRIE (« Roubaix, France ») : il explique une liste vide.
      void reverseGeocode(lat, lng, ctrl.signal).then((r) => {
        if (r?.label) writeLocationPrefs({ label: r.label });
      });
    },
    (err) => {
      // Refus : retenu, mais la question reviendra à la prochaine ouverture.
      if (err.code === err.PERMISSION_DENIED) ecrire('refuse');
      if (!pose) onFin?.(false);
    },
  );
  return () => {
    ctrl.abort();
    arret();
  };
}

/** À l'ouverture : position déjà autorisée → mesurée tout de suite, sans fenêtre. */
export function useAutoLocate(): void {
  useEffect(() => {
    if (sessionReglee() || !dejaAutorise()) return;
    // Pas d'arrêt au démontage : quitter l'écran pendant la mesure ne doit pas la perdre.
    localiser();
  }, []);
}
