/**
 * PREMIÈRE PAGE DE RECHERCHE, FAÇON PLANITY (2 déc. 2026, demande du propriétaire : « 100 % ces
 * interfaces ») : photo plein écran, titre centré, une ligne d'arguments, la barre de recherche
 * blanche au bouton noir — la toucher ouvre « Rechercher » puis « Adresse » (`SearchFlow`), qui
 * mènent aux résultats. Sur le SITE seulement, « Je suis professionnel » (règle n° 4 : l'application
 * cliente ne mène jamais vers l'espace pro).
 *
 * Affichée une fois par session à l'entrée de la place de marché (`Marketplace` y renvoie tant que
 * `salondz:recherche:vu` n'est pas posé). La position est demandée à l'ouverture (`LocationGate`).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Search } from 'lucide-react';
import { LocationGate } from '@/components/LocationGate';
import { SearchFlow, type Choix } from '@/components/SearchFlow';
import { I } from '@/components/ui';
import { useClientMarket } from '@/lib/useClientMarket';
import { MARCHE, NATIF } from '@/lib/flavor';
import { t } from '@/i18n';

export const RECHERCHE_VUE = 'salondz:recherche:vu';

export function SearchLanding() {
  const navigate = useNavigate();
  const { market } = useClientMarket();
  const [flow, setFlow] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(RECHERCHE_VUE, '1');
    } catch {
      /* rien */
    }
  }, []);

  const resultats = (c: Choix) => {
    const p = new URLSearchParams();
    if (c.q) p.set('q', c.q);
    if (c.category) p.set('category', c.category);
    const u = p.toString();
    navigate(`${MARCHE}${u ? `?${u}` : ''}`);
  };

  const fond = market === 'women' ? '/demo/cover-femmes.webp' : '/demo/cover-hommes.webp';

  return (
    <div className="sl2" style={{ ['--sl-fond' as string]: `url("${fond}")` }}>
      <LocationGate />
      <div className="sl2-in">
        <h1>{t('Réservez en un instant')}</h1>
        <p className="sl2-sub">{t('Simple · Immédiat · 24h/24')}</p>
        <button type="button" className="sl2-bar" onClick={() => setFlow(true)}>
          <span className="min-w-0 flex-1 truncate">{t('Nom du salon, prestation (coupe…)')}</span>
          <span className="sl2-go" aria-hidden>
            <I icon={Search} size={20} />
          </span>
        </button>
        {!NATIF && (
          <Link to="/professionnels" className="sl2-pro">
            {t('Je suis professionnel')}
            <br />
            {t('de la beauté ou du bien-être')}
          </Link>
        )}
      </div>
      {flow && <SearchFlow market={market} onClose={() => setFlow(false)} onDone={resultats} />}
    </div>
  );
}
