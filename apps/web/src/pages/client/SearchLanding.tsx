/**
 * ENTRÉE DE SALON DZ (9 déc. 2026, demande du propriétaire — REMPLACE définitivement la page « Réservez
 * en un instant »). DANS L'ERGONOMIE DE SALON DZ (demande du propriétaire) : fond blanc, logo encre,
 * titres Lora, cartes blanches à trait fin, rond blanc de retour, boutons encre de `ui.tsx`.
 *
 *   1. (10 déc. 2026, vitrine « fiche App Store ») surtitre, « Bienvenue sur / Salon DZ » en deux tons et
 *      l'iPhone avec le vrai écran des salons (SiteApp.tsx) ; avant : photo du métier, carte en verre
 *      clair ; « Je suis client » (carte encre, le choix principal) / « Je suis professionnel » (carte
 *      blanche, badge « Gratuit ») → porte pro `/pro/commencer` ;
 *   2. client : « Vous êtes… » Femme / Homme en tuiles photo → marché de la place de marché ;
 *   (25 déc. 2026) SITE seulement : l'étape « qui » est la page `components/SiteJour.tsx`.
 *   3. position demandée SEULEMENT si elle ne l'est pas encore (`positionADemander`), puis la place de
 *      marché, déjà filtrée sur le bon côté.
 *
 * Montrée au VISITEUR sans compte qui n'a pas encore choisi son côté (`Marketplace` y renvoie). Hors
 * `ClientLayout` : ni en-tête ni barre du bas. Styles `.ch-*` en fin de `claude.css` (modificateur
 * d'étape `.ch--<étape>`).
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronLeft, ChevronRight, Search, Store } from 'lucide-react';
import type { Market } from '@salondz/constants';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { TeteVitrine, Telephone } from '@/components/SiteApp';
import { Button, I, IconButton } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { etape as mesurer } from '@/lib/audience';
import { localiser, plusTard, positionADemander } from '@/lib/useAutoLocate';
import { useClientMarket } from '@/lib/useClientMarket';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';

export const RECHERCHE_VUE = 'salondz:recherche:vu';

/** Page du SITE « Une journée au salon » (25 déc. 2026), chargée à part : l'application ne la télécharge jamais. */
const SiteJour = lazy(() => import('@/components/SiteJour').then((m) => ({ default: m.SiteJour })));

type Etape = 'qui' | 'genre' | 'position';

/**
 * `site` (10 déc. 2026) : salondz.com s'ouvre sur CET écran, professionnels d'abord (carte encre
 * « Je suis professionnel », puis « Je suis client » en carte blanche) ; compte `landing_page_view`.
 */
export function SearchLanding({ site = false }: { site?: boolean } = {}) {
  const navigate = useNavigate();
  const { market, setMarket } = useClientMarket();
  const [etape, setEtape] = useState<Etape>('qui');
  const [choix, setChoix] = useState<Market | null>(null);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (site) mesurer('landing_page_view');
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
    navigate(site ? '/pro/acces/creer' : '/pro/commencer');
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

  const hommes = (choix ?? market) === 'men';
  // Vraies photos de métier (`public/site/`, licence libre, aucune enseigne) : onglerie d'abord.
  const vignettes = hommes
    ? ['/site/hommes-barbe.webp', '/site/h-barbe.webp', '/site/coiffure-ciseaux.webp']
    : ['/site/ongles.webp', '/site/cils.webp', '/site/coiffure.webp'];
  const titreLigne = etape === 'genre' ? t('Vous êtes…') : null;

  if (site && etape === 'qui')
    return (
      <Suspense fallback={<div className="h-app bg-bg" />}>
        <SiteJour
          onPro={pro}
          onClient={() => {
            window.scrollTo({ top: 0, behavior: 'instant' });
            client();
          }}
        />
      </Suspense>
    );

  return (
    <div className={`ch vt ch--${etape} h-app`}>
      <div className="ch-hd">
        {etape === 'qui' ? (
          <>
            <Wordmark size={1} />
            <LangSwitch tone="light" />
          </>
        ) : (
          <>
            <IconButton lg aria-label={t('Retour')} onClick={() => setEtape(etape === 'position' ? 'genre' : 'qui')}>
              <I icon={ChevronLeft} className="rtl:-scale-x-100" />
            </IconButton>
            {titreLigne && <h1 className="ch-t-ligne">{titreLigne}</h1>}
          </>
        )}
      </div>

      <main className="ch-main" key={etape}>
        {etape === 'qui' && (
          <>
            <TeteVitrine k="" t1={t('Bienvenue')} t2="" h1 />
            <div className="vt-entree">
              <Telephone src="/site/ecrans/c-salons.webp" />
            </div>
            <div className="ch-cards">
              <button type="button" className="ch-card main" onClick={client}>
                <span className="ch-stack" aria-hidden>
                  {vignettes.map((v) => (
                    <img key={v} src={v} alt="" />
                  ))}
                  <span className="ch-stack-i">
                    <I icon={Search} size={13} strokeWidth={2.4} />
                  </span>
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
          <div className="ch-genre">
            <button
              type="button"
              className={`ch-g${choix === 'women' ? ' on' : ''}`}
              aria-pressed={choix === 'women'}
              onClick={() => genre('women')}
            >
              <img className="ch-g-ph" src="/site/ongles.webp" alt="" />
              <span className="ch-gv">
                <span className="ch-gv-t">
                  <b>{t('Femme')}</b>
                  <small>{t('Ongles · Cils · Coiffure')}</small>
                </span>
                <span className="ch-gv-go">
                  <I icon={ChevronRight} size={18} strokeWidth={2.4} className="rtl:-scale-x-100" />
                </span>
              </span>
            </button>
            <button
              type="button"
              className={`ch-g${choix === 'men' ? ' on' : ''}`}
              aria-pressed={choix === 'men'}
              onClick={() => genre('men')}
            >
              <img className="ch-g-ph" src="/site/hommes-barbe.webp" alt="" />
              <span className="ch-gv">
                <span className="ch-gv-t">
                  <b>{t('Homme')}</b>
                  <small>{t('Coupe · Barbe · Soins')}</small>
                </span>
                <span className="ch-gv-go">
                  <I icon={ChevronRight} size={18} strokeWidth={2.4} className="rtl:-scale-x-100" />
                </span>
              </span>
            </button>
          </div>
        )}

        {etape === 'position' && (
          <div className="ch-pos">
            <span className="ch-pin" aria-hidden>
              <span className="ch-onde" />
              <span className="ch-onde d2" />
              <I icon={ICONE.lieu} size={30} strokeWidth={1.6} />
            </span>
            <h1 className="ch-h1 centre">{t('Les salons près de vous')}</h1>
            <div className="ch-actions">
              <Button icon={ICONE.lieu} loading={enCours} onClick={position}>
                {t('Utiliser ma position')}
              </Button>
              <Button variant="g" icon={ICONE.plusTard} onClick={passer}>
                {t('Plus tard')}
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
