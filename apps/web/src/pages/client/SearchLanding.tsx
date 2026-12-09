/**
 * ENTRÉE DE SALON DZ (9 déc. 2026, demande du propriétaire — REMPLACE définitivement la page « Réservez
 * en un instant »). MÊME ERGONOMIE QUE LA PORTE PRO ET LA PAGE PRINCIPALE (captures du propriétaire) :
 * fond blanc, grand titre aux pastilles rondes dans la phrase (mots gris en `em`), pilule noire puis
 * pilule grise, cartes grises empilées (icône dans un carré blanc, titre, phrase), points d'étape.
 * Classes `.pc-*` de `portes.css`, quelques compléments `.ch-*` en fin de `claude.css`.
 *
 *   1. « Je suis client » (pilule noire) / « Je suis professionnel » (pilule grise) → `/pro/commencer` ;
 *   2. client : « Vous êtes… » Femme / Homme en cartes, « Continuer » → marché de la place de marché ;
 *   3. position demandée SEULEMENT si elle ne l'est pas encore (`positionADemander`), puis la place de
 *      marché, déjà filtrée sur le bon côté.
 *
 * Montrée au VISITEUR sans compte qui n'a pas encore choisi son côté (`Marketplace` y renvoie).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, ChevronLeft, MapPin, Navigation, Search, Star } from 'lucide-react';
import type { Market } from '@salondz/constants';
import { VisageFemme, VisageHomme } from '@/components/GenderFaces';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { I, IconButton } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { etape as mesurer } from '@/lib/audience';
import { localiser, plusTard, positionADemander } from '@/lib/useAutoLocate';
import { useClientMarket } from '@/lib/useClientMarket';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';

export const RECHERCHE_VUE = 'salondz:recherche:vu';

type Etape = 'qui' | 'genre' | 'position';
const ETAPES: Etape[] = ['qui', 'genre', 'position'];

export function SearchLanding() {
  const navigate = useNavigate();
  const { setMarket } = useClientMarket();
  const [etape, setEtape] = useState<Etape>('qui');
  const [choix, setChoix] = useState<Market | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(RECHERCHE_VUE, '1');
    } catch {
      /* rien */
    }
  }, []);

  const marche = () => navigate(MARCHE, { replace: true });

  const client = () => {
    mesurer('client_cta_click');
    setEtape('genre');
  };
  const pro = () => {
    mesurer('professional_cta_click');
    navigate('/pro/commencer');
  };
  const continuer = () => {
    if (!choix) return;
    setMarket(choix);
    if (positionADemander()) setEtape('position');
    else marche();
  };
  const position = () => {
    setEnCours(true);
    localiser(() => marche());
    // La question du système prend le relais : on n'attend pas la mesure pour avancer.
    window.setTimeout(marche, 1200);
  };
  const passer = () => {
    plusTard();
    marche();
  };

  const haut = (
    <div className="pc-top">
      <IconButton lg aria-label={t('Retour')} onClick={() => setEtape(etape === 'position' ? 'genre' : 'qui')}>
        <I icon={ChevronLeft} className="rtl:-scale-x-100" />
      </IconButton>
    </div>
  );
  const points = (
    <div className="pc-points" aria-hidden>
      {ETAPES.map((e) => (
        <button key={e} type="button" tabIndex={-1} aria-selected={e === etape} />
      ))}
    </div>
  );

  // ------------------------------------------------------------------ 1. client ou professionnel
  if (etape === 'qui') {
    return (
      <div className="pc ch h-app">
        <div className="pc-top">
          <Wordmark size={1} />
          <LangSwitch tone="light" />
        </div>
        <section className="pc-ecran pc-fin ch-qui">
          <h1 className="pc-grand">
            <span className="ch-nw">
              {t('Votre salon')}{' '}
              <span className="pc-puce ch-ph">
                <img src="/site/ongles.webp" alt="" />
              </span>
            </span>{' '}
            <em>{t('près de chez vous,')}</em>{' '}
            <span className="ch-nw">
              {t('réservé')}{' '}
              <span className="pc-puce ch-ok">
                <I icon={Check} size={20} strokeWidth={2.6} />
              </span>
            </span>{' '}
            <em>{t('en')}</em>{' '}
            <span className="ch-nw">
              {t('un geste')}{' '}
              <span className="pc-puce ch-ph">
                <img src="/site/hommes-barbe.webp" alt="" />
              </span>
            </span>
          </h1>
        </section>
        <footer className="pc-bas">
          <button type="button" className="pc-btn" onClick={client}>
            <I icon={Search} size={18} />
            {t('Je suis client')}
          </button>
          <button type="button" className="pc-btn g" onClick={pro}>
            <I icon={ICONE.creerEspace} size={18} />
            {t('Je suis professionnel')}
          </button>
          {points}
        </footer>
      </div>
    );
  }

  // ------------------------------------------------------------------ 2. femme ou homme
  if (etape === 'genre') {
    const carte = (m: Market, k: number, nom: string, sous: string) => (
      <button
        key={m}
        type="button"
        className={`pc-carte ch-choix${choix === m ? ' on' : ''}`}
        style={{ ['--k' as string]: k }}
        aria-pressed={choix === m}
        onClick={() => setChoix(m)}
      >
        <span className={`pc-ic ch-face ${m === 'women' ? 'f' : 'h'}`}>
          {m === 'women' ? <VisageFemme size={40} /> : <VisageHomme size={40} />}
        </span>
        <b>{t(nom)}</b>
        <small>{t(sous)}</small>
        <span className="ch-coche" aria-hidden>
          {choix === m && <I icon={Check} size={14} strokeWidth={2.8} />}
        </span>
      </button>
    );
    return (
      <div className="pc ch h-app">
        {haut}
        <section className="pc-ecran" aria-hidden={false}>
          <div className="pc-cartes">
            {carte('women', 0, 'Femme', 'Onglerie, coiffure, cils, esthétique')}
            {carte('men', 1, 'Homme', 'Barbier, coiffure, esthétique')}
          </div>
          <div className="pc-txt">
            <h1>{t('Vous êtes…')}</h1>
            <p>{t('Nous vous montrons les salons faits pour vous.')}</p>
          </div>
        </section>
        <footer className="pc-bas">
          <button type="button" className="pc-btn" disabled={!choix} onClick={continuer}>
            <I icon={ICONE.continuer} size={18} className="rtl:-scale-x-100" />
            {t('Continuer')}
          </button>
          {points}
        </footer>
      </div>
    );
  }

  // ------------------------------------------------------------------ 3. position
  const lignes = [
    { ic: MapPin, titre: 'Les plus proches d’abord', sous: 'Triés selon la distance' },
    { ic: Star, titre: 'Leurs avis', sous: 'Laissés par les clientes après leur visite' },
    { ic: Navigation, titre: 'Itinéraire', sous: 'En un geste, jusqu’au salon' },
  ];
  return (
    <div className="pc ch h-app">
      {haut}
      <section className="pc-ecran" aria-hidden={false}>
        <div className="pc-cartes">
          {lignes.map((l, k) => (
            <div key={l.titre} className="pc-carte" style={{ ['--k' as string]: k }}>
              <span className="pc-ic">
                <I icon={l.ic} size={24} />
              </span>
              <b>{t(l.titre)}</b>
              <small>{t(l.sous)}</small>
            </div>
          ))}
        </div>
        <div className="pc-txt">
          <h1>{t('Les salons près de vous')}</h1>
        </div>
      </section>
      <footer className="pc-bas">
        <button type="button" className="pc-btn" disabled={enCours} onClick={position}>
          <I icon={ICONE.lieu} size={18} />
          {t('Utiliser ma position')}
        </button>
        <button type="button" className="pc-btn g" onClick={passer}>
          <I icon={ICONE.plusTard} size={18} />
          {t('Plus tard')}
        </button>
        {points}
      </footer>
    </div>
  );
}
