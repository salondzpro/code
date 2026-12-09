/**
 * ENTRÉE DE SALON DZ (9 déc. 2026, demande du propriétaire — REMPLACE définitivement la page « Réservez
 * en un instant ») : plein écran en VERRE sur la photo du salon floutée, deux choix.
 *
 *   1. « Je suis client » (carte blanche, le choix principal) / « Je suis professionnel » (verre foncé
 *      → porte pro `/pro/commencer`) ;
 *   2. client : « Vous êtes » Femme / Homme → marché de la place de marché (`setMarket`) ;
 *   3. position demandée SEULEMENT si elle ne l'est pas encore (`positionADemander`), puis la place de
 *      marché, déjà filtrée sur le bon côté.
 *
 * Montrée au VISITEUR sans compte qui n'a pas encore choisi son côté (`Marketplace` y renvoie) ; un
 * compte connecté a déjà son marché. Hors `ClientLayout` : ni en-tête ni barre du bas.
 * Styles `.ch-*` en fin de `claude.css`.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, ChevronRight, Search, Store } from 'lucide-react';
import type { Market } from '@salondz/constants';
import { VisageFemme, VisageHomme } from '@/components/GenderFaces';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { etape as mesurer } from '@/lib/audience';
import { localiser, plusTard, positionADemander } from '@/lib/useAutoLocate';
import { useClientMarket } from '@/lib/useClientMarket';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';

export const RECHERCHE_VUE = 'salondz:recherche:vu';

type Etape = 'qui' | 'genre' | 'position';

export function SearchLanding() {
  const navigate = useNavigate();
  const { market, setMarket } = useClientMarket();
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
  const genre = (m: Market) => {
    setChoix(m);
    setMarket(m);
    // Un court temps pour voir la tuile choisie, puis la suite.
    window.setTimeout(() => (positionADemander() ? setEtape('position') : marche()), 220);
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

  const cote = choix ?? market;
  const hommes = cote === 'men';
  // Vraies photos de métier (`public/site/`, licence libre, aucune enseigne) : onglerie d'abord.
  const fond = hommes ? '/site/h-salon.webp' : '/site/ongles-salon.webp';
  const vignettes = hommes
    ? ['/site/hommes-barbe.webp', '/site/h-barbe.webp', '/site/coiffure-ciseaux.webp']
    : ['/site/ongles.webp', '/site/cils.webp', '/site/coiffure.webp'];

  return (
    <div className={`ch ch--${etape}`} style={{ ['--ch-fond' as string]: `url("${fond}")` }}>
      <div className="ch-photo" aria-hidden />
      <div className="ch-hd">
        {etape === 'qui' ? (
          <>
            <Wordmark light size={1} />
            <LangSwitch className="ch-lang" />
          </>
        ) : (
          <>
            <button
              type="button"
              className="ch-back"
              aria-label={t('Retour')}
              onClick={() => setEtape(etape === 'position' ? 'genre' : 'qui')}
            >
              <I icon={ICONE.retour} size={20} className="rtl:-scale-x-100" />
            </button>
            <Wordmark light size={1} />
            <span className="ch-back-place" />
          </>
        )}
      </div>

      <main className="ch-main" key={etape}>
        {etape === 'qui' && (
          <>
            <div className="ch-notif" aria-hidden>
              <span className="ch-notif-i">
                <I icon={Check} size={16} strokeWidth={2.6} />
              </span>
              <span className="min-w-0">
                <b>{t('Rendez-vous confirmé')}</b>
                <small dir="auto">
                  {hommes ? t('Coupe et barbe · Aujourd’hui · 14:30') : t('Pose gel · Aujourd’hui · 14:30')}
                </small>
              </span>
            </div>
            <h1 className="ch-h1">
              {t('Bienvenue sur')}
              <br />
              <em>Salon DZ</em>
            </h1>
            <p className="ch-sub">{t('Réservez votre salon en quelques secondes, 24h/24.')}</p>
            <div className="ch-cards">
              <button type="button" className="ch-card main" onClick={client}>
                <span className="ch-stack" aria-hidden>
                  {vignettes.map((v) => (
                    <img key={v} src={v} alt="" />
                  ))}
                  <span className="ch-stack-i">
                    <I icon={Search} size={15} strokeWidth={2.2} />
                  </span>
                </span>
                <span className="ch-txt">
                  <b>{t('Je suis client')}</b>
                  <small>{t('Trouver un salon et réserver')}</small>
                </span>
                <I icon={ChevronRight} size={20} className="ch-chev rtl:-scale-x-100" />
              </button>
              <button type="button" className="ch-card" onClick={pro}>
                <span className="ch-free">{t('Gratuit')}</span>
                <span className="ch-ic">
                  <I icon={Store} size={22} />
                </span>
                <span className="ch-txt">
                  <b>{t('Je suis professionnel')}</b>
                  <small>{t('Gérer mon salon et mes réservations')}</small>
                </span>
                <I icon={ChevronRight} size={20} className="ch-chev rtl:-scale-x-100" />
              </button>
            </div>
          </>
        )}

        {etape === 'genre' && (
          <>
            <h1 className="ch-h1">{t('Vous êtes…')}</h1>
            <div className="ch-genre">
              <button
                type="button"
                className={`ch-g${choix === 'women' ? ' on' : ''}`}
                aria-pressed={choix === 'women'}
                onClick={() => genre('women')}
              >
                <img className="ch-g-ph" src="/site/coiffure.webp" alt="" />
                <span className="ch-g-l">
                  <span className="ch-g-i f">
                    <VisageFemme size={40} />
                  </span>
                  {t('Femme')}
                </span>
              </button>
              <button
                type="button"
                className={`ch-g${choix === 'men' ? ' on' : ''}`}
                aria-pressed={choix === 'men'}
                onClick={() => genre('men')}
              >
                <img className="ch-g-ph" src="/site/hommes-barbe.webp" alt="" />
                <span className="ch-g-l">
                  <span className="ch-g-i h">
                    <VisageHomme size={40} />
                  </span>
                  {t('Homme')}
                </span>
              </button>
            </div>
          </>
        )}

        {etape === 'position' && (
          <>
            <span className="ch-pin" aria-hidden>
              <span className="ch-onde" />
              <span className="ch-onde d2" />
              <I icon={ICONE.lieu} size={34} strokeWidth={1.6} />
            </span>
            <h1 className="ch-h1">{t('Les salons près de vous')}</h1>
            <div className="ch-actions">
              <button type="button" className="ch-btn" disabled={enCours} onClick={position}>
                <I icon={ICONE.lieu} size={18} />
                {t('Utiliser ma position')}
              </button>
              <button type="button" className="ch-btn g" onClick={passer}>
                <I icon={ICONE.plusTard} size={18} />
                {t('Plus tard')}
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
