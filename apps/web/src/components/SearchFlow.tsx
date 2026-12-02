/**
 * RECHERCHE EN DEUX ÉCRANS, FAÇON PLANITY (2 déc. 2026, demande du propriétaire : « 100 % ces
 * interfaces ») — plein écran, au-dessus de tout :
 *   1. « Rechercher » : ✕ + titre, un champ (nom du salon, prestation), et sur fond gris les
 *      recherches récentes puis fréquentes ; en tapant, prestations, catégories et salons ;
 *   2. « Adresse » : ← + titre, « Où (adresse, ville…) », « Autour de moi » ; en tapant, communes,
 *      wilayas et adresses.
 * Choisir un salon ouvre sa page ; tout le reste mène aux résultats (`onDone`).
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { ArrowLeft, MapPin, Search, X } from 'lucide-react';
import { useSalonSuggest } from '@salondz/api-client';
import { categoriesForMarket, reverseGeocode, type Market } from '@salondz/constants';
import { useLocationPrefs } from '@/lib/clientPrefs';
import { useDebounced } from '@/lib/useDebounced';
import { prechargerLieux, useLieux, type Lieu } from '@/lib/places';
import { recherchesRecentes, retenirRecherche } from '@/lib/smartSearch';
import { arrondir, positionPrecise } from '@/lib/position';
import { I } from './ui';
import { PlaceSuggestions } from './PlaceSuggestions';
import { t } from '@/i18n';

export interface Choix {
  q?: string;
  category?: string;
}

const PLACEHOLDER: Record<Market, string> = {
  men: 'Nom du salon, prestation (coupe…)',
  women: 'Nom du salon, prestation (ongles…)',
};

export function SearchFlow({
  market,
  start = 'quoi',
  initial = {},
  onClose,
  onDone,
}: {
  market: Market;
  start?: 'quoi' | 'ou';
  initial?: Choix;
  onClose: () => void;
  onDone: (c: Choix) => void;
}) {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useLocationPrefs();
  const [etape, setEtape] = useState<'quoi' | 'ou'>(start);
  const [choix, setChoix] = useState<Choix>(initial);
  const [q, setQ] = useState(initial.q ?? '');
  const [ou, setOu] = useState('');
  const [locating, setLocating] = useState(false);
  const arret = useRef<(() => void) | null>(null);
  useEffect(() => () => arret.current?.(), []);
  // Le fond ne défile pas sous l'écran de recherche.
  useEffect(() => {
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = avant;
    };
  }, []);

  const dq = useDebounced(q.trim(), 220);
  const situe = prefs.lat != null && prefs.lng != null;
  const suggest = useSalonSuggest(
    {
      q: dq,
      gender: market,
      wilaya: prefs.city || situe ? undefined : prefs.wilaya,
      city: situe ? undefined : (prefs.city ?? undefined),
      lat: situe ? prefs.lat! : undefined,
      lng: situe ? prefs.lng! : undefined,
      radiusKm: situe ? prefs.radiusKm : undefined,
    },
    etape === 'quoi' && dq.length >= 2,
  );
  const data = etape === 'quoi' && dq.length >= 2 ? suggest.data : undefined;
  const dou = useDebounced(ou.trim(), 200);
  const lieux = useLieux(etape === 'ou' ? dou : '');
  useEffect(() => {
    if (etape === 'ou') prechargerLieux();
  }, [etape]);

  const versOu = (c: Choix) => {
    if (c.q) retenirRecherche(c.q);
    setChoix(c);
    setEtape('ou');
  };
  const fin = () => onDone(choix);
  const pickLieu = (l: Lieu) => {
    setPrefs(
      l.kind === 'wilaya'
        ? { city: null, wilaya: l.wilaya, lat: null, lng: null, label: l.label }
        : l.kind === 'commune'
          ? { city: null, wilaya: l.wilaya, lat: l.lat, lng: l.lng, label: l.label, radiusKm: Math.max(prefs.radiusKm, 10) }
          : { city: null, lat: l.lat, lng: l.lng, label: l.label },
    );
    fin();
  };
  const autourDeMoi = () => {
    setLocating(true);
    arret.current?.();
    const ctrl = new AbortController();
    let fait = false;
    arret.current = positionPrecise(
      (m) => {
        const lat = arrondir(m.lat);
        const lng = arrondir(m.lng);
        setPrefs({ lat, lng, city: null, label: 'Ma position' });
        void reverseGeocode(lat, lng, ctrl.signal).then((r) => r?.label && setPrefs({ label: r.label }));
        if (fait) return;
        fait = true;
        setLocating(false);
        fin();
      },
      () => setLocating(false),
    );
  };

  const recentes = recherchesRecentes();
  const ligne = (cle: string, texte: string, onClick: () => void, sous?: string) => (
    <button key={cle} type="button" className="srf-li" onClick={onClick}>
      <span className="min-w-0">
        <span className="block truncate">{texte}</span>
        {sous && <small className="block truncate">{sous}</small>}
      </span>
    </button>
  );

  return createPortal(
    <div className="srf" role="dialog" aria-modal="true" aria-label={etape === 'quoi' ? t('Rechercher') : t('Adresse')}>
      <header className="srf-hd">
        {etape === 'quoi' ? (
          <button type="button" className="srf-x" aria-label={t('Fermer')} onClick={onClose}>
            <I icon={X} size={22} />
          </button>
        ) : (
          <button type="button" className="srf-x" aria-label={t('Retour')} onClick={() => (start === 'ou' ? onClose() : setEtape('quoi'))}>
            <I icon={ArrowLeft} size={22} className="rtl:rotate-180" />
          </button>
        )}
        <h2>{etape === 'quoi' ? t('Rechercher') : t('Adresse')}</h2>
        <span className="srf-x" aria-hidden />
      </header>

      {etape === 'quoi' ? (
        <>
          <form
            className="srf-in"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              versOu(q.trim() ? { q: q.trim() } : {});
            }}
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t(PLACEHOLDER[market])}
              aria-label={t('Que cherchez-vous ?')}
              enterKeyHint="search"
            />
            <button type="submit" aria-label={t('Rechercher')}>
              <I icon={Search} size={20} />
            </button>
          </form>
          <div className="srf-body">
            {!data ? (
              <>
                {recentes.length > 0 && (
                  <>
                    <p className="srf-t">{t('Recherches récentes')}</p>
                    {recentes.slice(0, 4).map((r) => ligne(`r-${r}`, r, () => versOu({ q: r })))}
                  </>
                )}
                <p className="srf-t">{t('Recherches fréquentes')}</p>
                {categoriesForMarket(market).map((c) => ligne(c.id, t(c.labelFr), () => versOu({ category: c.id })))}
              </>
            ) : (
              <>
                {ligne('tout', `« ${dq} »`, () => versOu({ q: dq }))}
                {(data.categories ?? []).map((c) => ligne(`c-${c.id}`, t(c.label), () => versOu({ category: c.id })))}
                {data.services.map((h) => ligne(`s-${h.name}`, h.name, () => versOu({ q: h.name })))}
                {data.salons.length > 0 && <p className="srf-t">{t('Salons')}</p>}
                {data.salons.map((s) =>
                  ligne(`sa-${s.id}`, s.name, () => {
                    onClose();
                    navigate(`/s/${s.slug}`);
                  }, s.zone ?? s.city ?? undefined),
                )}
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <form
            className="srf-in"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const premier = lieux.locaux[0] ?? lieux.adresses[0];
              if (premier) pickLieu(premier);
            }}
          >
            <input
              value={ou}
              onChange={(e) => setOu(e.target.value)}
              placeholder={t('Où (adresse, ville…)')}
              aria-label={t('Où ?')}
              enterKeyHint="search"
            />
            <button type="submit" aria-label={t('Rechercher')}>
              <I icon={Search} size={20} />
            </button>
          </form>
          <div className="srf-body">
            <button type="button" className="srf-moi" onClick={autourDeMoi} disabled={locating}>
              <I icon={MapPin} size={20} />
              <span>{locating ? t('Recherche de votre position…') : t('Autour de moi')}</span>
            </button>
            {dou.length >= 1 && (
              <PlaceSuggestions
                lieux={lieux.locaux}
                adresses={lieux.adresses}
                geocodage={lieux.geocodage}
                onPick={pickLieu}
                vide={t('Aucune ville de ce nom. Essayez une wilaya.')}
                className="srf-places"
              />
            )}
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
