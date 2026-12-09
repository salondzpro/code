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
import { ChevronRight, Search, Store } from 'lucide-react';
import type { Market } from '@salondz/constants';
import { VisageFemme, VisageHomme } from '@/components/GenderFaces';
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
  const fond = cote === 'men' ? '/demo/cover-hommes.webp' : '/demo/cover-femmes.webp';

  return (
    <div className="ch" style={{ ['--ch-fond' as string]: `url("${fond}")` }}>
      <div className="ch-hd">
        {etape !== 'qui' ? (
          <button
            type="button"
            className="ch-back"
            aria-label={t('Retour')}
            onClick={() => setEtape(etape === 'position' ? 'genre' : 'qui')}
          >
            <I icon={ICONE.retour} size={20} className="rtl:-scale-x-100" />
          </button>
        ) : (
          <span className="ch-back-place" />
        )}
        <Wordmark light size={1.15} />
        <span className="ch-back-place" />
      </div>

      <main className="ch-main" key={etape}>
        {etape === 'qui' && (
          <>
            <h1 className="ch-h1">
              {t('Bienvenue sur')}
              <br />
              <em>Salon DZ</em>
            </h1>
            <p className="ch-sub">{t('Réservez votre salon en quelques secondes, 24h/24.')}</p>
            <div className="ch-cards">
              <button type="button" className="ch-card main" onClick={client}>
                <span className="ch-ic">
                  <I icon={Search} size={22} />
                </span>
                <span className="ch-txt">
                  <b>{t('Je suis client')}</b>
                  <small>{t('Trouver un salon et réserver')}</small>
                </span>
                <I icon={ChevronRight} size={20} className="ch-chev rtl:-scale-x-100" />
              </button>
              <button type="button" className="ch-card" onClick={pro}>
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
                <span className="ch-g-i f">
                  <VisageFemme size={76} />
                </span>
                {t('Femme')}
              </button>
              <button
                type="button"
                className={`ch-g${choix === 'men' ? ' on' : ''}`}
                aria-pressed={choix === 'men'}
                onClick={() => genre('men')}
              >
                <span className="ch-g-i h">
                  <VisageHomme size={76} />
                </span>
                {t('Homme')}
              </button>
            </div>
          </>
        )}

        {etape === 'position' && (
          <>
            <span className="ch-pin" aria-hidden>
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
