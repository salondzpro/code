/**
 * PREMIÈRE PAGE DE RECHERCHE, FAÇON PLANITY (2 déc. 2026, demande du propriétaire) : une grande
 * photo, un titre, UN SEUL champ (« quoi ») — le « où » est la position EXACTE de la personne,
 * mesurée à l'ouverture (`useAutoLocate` / `LocationGate`). Valider mène à l'accueil de la place de
 * marché, qui porte alors les DEUX champs (quoi + où) et les résultats.
 *
 * Affichée une fois par session à l'entrée de la place de marché (`Marketplace` y renvoie tant que
 * `salondz:recherche:vu` n'est pas posé) ; l'onglet Marketplace mène ensuite directement aux
 * résultats.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { categoriesForMarket, categoryLabel } from '@salondz/constants';
import { LocationGate } from '@/components/LocationGate';
import { I } from '@/components/ui';
import { useLocationPrefs } from '@/lib/clientPrefs';
import { useClientMarket } from '@/lib/useClientMarket';
import { localiser } from '@/lib/useAutoLocate';
import { extraireLieu, retenirRecherche } from '@/lib/smartSearch';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';

export const RECHERCHE_VUE = 'salondz:recherche:vu';

const TITRE = {
  men: 'Votre barbier, réservé en un instant',
  women: 'Votre salon, réservé en un instant',
} as const;
const PLACEHOLDER = {
  men: 'Barbier, coupe, barbe…',
  women: 'Coiffure, ongles, cils…',
} as const;

export function SearchLanding() {
  const navigate = useNavigate();
  const { market } = useClientMarket();
  const [prefs, setPrefs] = useLocationPrefs();
  const [q, setQ] = useState('');
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(RECHERCHE_VUE, '1');
    } catch {
      /* rien */
    }
  }, []);

  const aller = (params: Record<string, string>) => {
    const u = new URLSearchParams(params).toString();
    navigate(`${MARCHE}${u ? `?${u}` : ''}`);
  };
  const chercher = async () => {
    const brut = q.trim();
    if (!brut) return aller({});
    retenirRecherche(brut);
    // « coupe akbou » : le lieu écrit dans la saisie règle le lieu, le reste part en recherche.
    try {
      const { lieu, reste } = await extraireLieu(brut);
      if (lieu) setPrefs(lieu.kind === 'wilaya' ? { city: null, wilaya: lieu.wilaya, lat: null, lng: null, label: lieu.label } : { city: null, lat: lieu.lat, lng: lieu.lng, label: lieu.label });
      aller(reste.trim() ? { q: reste.trim() } : {});
    } catch {
      aller({ q: brut });
    }
  };
  const maPosition = () => {
    setLocating(true);
    localiser(() => setLocating(false));
  };

  const fond = market === 'women' ? '/demo/cover-femmes.webp' : '/demo/cover-hommes.webp';
  const situe = prefs.lat != null && prefs.lng != null;

  return (
    <div className="sl rd h-app">
      <LocationGate />
      <section className="sl-hero" style={{ ['--sl-fond' as string]: `url("${fond}")` }}>
        <h1>{t(TITRE[market])}</h1>
        <form
          className="sl-form"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            void chercher();
          }}
        >
          <I icon={Search} size={20} className="flex-none text-muted" />
          <input
            aria-label={t('Que cherchez-vous ?')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t(PLACEHOLDER[market])}
            enterKeyHint="search"
          />
          <button type="submit" className="sl-go" aria-label={t('Rechercher')}>
            <I icon={Search} size={18} />
          </button>
        </form>
        <button type="button" className="sl-where" onClick={maPosition} disabled={locating}>
          <I icon={situe ? LocateFixed : MapPin} size={16} />
          <span className="min-w-0 truncate">
            {locating ? t('Localisation…') : situe ? t('Autour de {lieu}', { lieu: prefs.label === 'Ma position' ? t('Ma position') : prefs.label }) : t('Utiliser ma position')}
          </span>
        </button>
      </section>

      <section className="sl-cats" aria-label={t('Prestations')}>
        {categoriesForMarket(market).map((c) => (
          <button key={c.id} type="button" className="sl-cat" onClick={() => aller({ category: c.id })}>
            {categoryLabel(c.id)}
          </button>
        ))}
      </section>

      <button type="button" className="sl-all" onClick={() => aller({})}>
        {t('Voir tous les salons autour de moi')}
      </button>
    </div>
  );
}
