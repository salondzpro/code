/**
 * C-H 01 / C-F 01 — Marketplace « Pour Hommes » / « Pour Femmes ».
 *
 * L'écran ne garde que ce qui INFORME : la recherche en cours, le marché affiché et les
 * résultats. Les CHOIX (prestations, disponibilité, note, tri) vivent dans les deux
 * panneaux de `SearchTools` — avant, une quinzaine de cibles s'empilaient avant le premier
 * salon (localisation, titre, avatar, champ, toutes les catégories, trois puces, Liste/Carte,
 * tri), et il fallait défiler pour voir un seul professionnel.
 *
 * L'avatar a disparu d'ici : l'en-tête client porte déjà le bouton de compte à droite, et la
 * même destination deux fois sur un écran ne sert personne. C-H 08 — aucun résultat.
 */
import { AmbianceFemmes } from '@/components/AmbianceFemmes';
import { LocationGate } from '@/components/LocationGate';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { RECHERCHE_VUE } from './SearchLanding';
import { Pencil, Search } from 'lucide-react';
import { SearchFlow } from '@/components/SearchFlow';
import { pagesItems, useMe, useSalonSearchInfinite, useUnreadNotifications } from '@salondz/api-client';
import { formatLocale } from '@salondz/constants';
import { useAuth } from '@/lib/auth';
import { useDesktop } from '@/lib/breakpoint';
import { LoadMore } from '@/components/LoadMore';
import {
  MARKET_LABELS_FR,
  categoryLabel,
  type CategoryId,
  type Market,
} from '@salondz/constants';
import { useLocationPrefs } from '@/lib/clientPrefs';
import { useClientMarket } from '@/lib/useClientMarket';
import { I, Pill, Skeleton } from '@/components/ui';
import { SearchField, SearchTools } from '@/components/SearchTools';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { SalonListCard } from '@/components/SalonListCard';
import { ErrorMessage } from '@/components/ErrorMessage';
import { t } from '@/i18n';
import { MARCHE } from '@/lib/flavor';

const NOUN: Record<Market, [string, string]> = {
  men: ['barbier', 'barbiers'],
  women: ['salon', 'salons'],
};

export function Marketplace() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { session } = useAuth();
  const me = useMe(!!session);
  const desktop = useDesktop();
  const { market, setMarket, ready } = useClientMarket();
  const [prefs, setPrefs] = useLocationPrefs();
  const category = params.get('category') ?? '';
  const q = params.get('q') ?? '';
  /**
   * `?market=men|women` (tiroir, lien de catégorie) : on bascule le marché du compte, puis on
   * retire le paramètre. Une catégorie « femmes » ouverte depuis un compte réglé sur les
   * hommes donnait zéro résultat sans explication ; ici le marché suit ce qu'on a touché.
   */
  const wantedMarket = params.get('market');
  useEffect(() => {
    if (!ready || (wantedMarket !== 'men' && wantedMarket !== 'women')) return;
    if (market !== wantedMarket) setMarket(wantedMarket);
    const next = new URLSearchParams(params);
    next.delete('market');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedMarket, market, ready]);

  const query = useSalonSearchInfinite({
    q: q || undefined,
    gender: market,
    category: category ? (category as CategoryId) : undefined,
    city: prefs.city ?? undefined,
    wilaya: prefs.city ? undefined : prefs.wilaya,
    lat: prefs.lat ?? undefined,
    lng: prefs.lng ?? undefined,
    radiusKm: prefs.lat != null ? prefs.radiusKm : undefined,
    sort: prefs.sort,
    availableToday: prefs.availableToday || undefined,
    ratingMin: prefs.ratingMin ?? undefined,
    limit: 20,
  });

  const setCategory = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set('category', id);
    else next.delete('category');
    setParams(next, { replace: true });
  };

  const setQuery = (v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set('q', v);
    else next.delete('q');
    setParams(next, { replace: true });
  };

  const [flow, setFlow] = useState(false);
  const quoi = q || (category ? categoryLabel(category) : t('Tous les salons'));
  const lieu = prefs.label === 'Ma position' ? t('Autour de moi') : prefs.label;
  const swapMarket = () => setMarket(market === 'men' ? 'women' : 'men');

  const all = pagesItems(query.data);
  // « Ouvert maintenant » se filtre côté client : l'état d'ouverture est déjà dans chaque carte.
  const items = prefs.openNow ? all.filter((s) => s.isOpenNow) : all;
  const total = prefs.openNow ? items.length : (query.data?.pages[0]?.total ?? items.length);

  const noun = t(NOUN[market][total > 1 ? 1 : 0]);
  // Compteur honnête : « disponibles aujourd'hui » seulement si des créneaux du jour existent dans la page.
  const todayCount = items.filter((x) => x.nextSlots.length > 0).length;
  const countLabel =
    todayCount > 0
      ? t('{n} {noun} disponible(s) aujourd’hui', { n: todayCount, noun: t(NOUN[market][todayCount > 1 ? 1 : 0]) })
      : t('{n} {noun} · prochaines disponibilités ci-dessous', { n: total, noun });

  // ACCUEIL CLIENT = ACCUEIL PRO (14 nov. 2026) : la date, « Bonjour », la cloche, sur la photo du
  // premier salon proposé, très floutée (`.h12-top.photo`, thème minimal éditorial). Sur ordinateur,
  // l'en-tête de la coque porte déjà la cloche : on ne la répète pas.
  const firstName = (me.data?.profile.fullName ?? '').split(' ')[0];
  // Façon Planity (19 nov. 2026) : fond uni, plus de photo floutée ; cloche et compte sont dans l'en-tête.
  const fond: string | null = null;
  const dateLine = new Intl.DateTimeFormat(formatLocale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Algiers' }).format(new Date());

  // PREMIÈRE PAGE DE RECHERCHE (2 déc. 2026) : à l'entrée de la place de marché, une fois par
  // session, la page façon Planity à un seul champ ; elle revient ici avec la recherche.
  let vue = true;
  try {
    vue = sessionStorage.getItem(RECHERCHE_VUE) === '1';
  } catch {
    /* rien */
  }
  if (!vue && !params.toString()) return <Navigate to="/recherche" replace />;

  return (
    <Screen bottom={NAV_PAD} gap={12} width="page" className="h12 cl-home">
      <LocationGate />
      <AmbianceFemmes actif={ready && market === 'women'} />
      {/* FAÇON PLANITY (2 déc. 2026, « 100 % ces interfaces ») : bandeau gris, la recherche résumée en
          une carte (quoi · où, quand) avec le crayon qui rouvre « Rechercher », puis les trois boutons. */}
      <div className="mk-top">
        <button type="button" className="mk-sum" onClick={() => setFlow(true)} aria-label={t('Modifier la recherche')}>
          <I icon={Search} size={22} className="mk-sum-ic" />
          <span className="min-w-0 flex-1">
            <b className="block truncate">
              {quoi}
              <span className="mk-dot" aria-hidden> · </span>
              {lieu}
            </b>
            <small className="block truncate">{prefs.availableToday ? t('Aujourd’hui') : t('À tout moment')}</small>
          </span>
          <I icon={Pencil} size={20} className="mk-sum-ic" />
        </button>
        <SearchTools
          market={market}
          category={category}
          onCategory={setCategory}
          view="list"
          onView={() => navigate(`/carte${category ? `?category=${category}` : ''}`)}
        />
      </div>
      <div className="mk-head">
        <h2>{market === 'men' ? t('Sélectionnez un barbier') : t('Sélectionnez un salon')}</h2>
        <p>{t('Les meilleurs {noms} autour de {lieu} : réservation en ligne', { noms: t(NOUN[market][1]), lieu })}</p>
        <button type="button" onClick={swapMarket} className={market === 'men' ? 'mk-to-women' : 'mk-to-men'}>
          {market === 'men' ? t('Voir Pour Femmes') : t('Voir Pour Hommes')}
        </button>
      </div>
      {flow && (
        <SearchFlow
          market={market}
          initial={{ q: q || undefined, category: category || undefined }}
          onClose={() => setFlow(false)}
          onDone={(c) => {
            setFlow(false);
            const next = new URLSearchParams(params);
            if (c.q) next.set('q', c.q);
            else next.delete('q');
            if (c.category) next.set('category', c.category);
            else next.delete('category');
            setParams(next, { replace: true });
          }}
        />
      )}

      {/* Résultats */}
      {query.isPending ? (
        // La silhouette de deux cartes de salon : photo, nom, lieu — à la place exacte des vraies.
        <div className="flex flex-col gap-5">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col gap-2.5">
              <Skeleton className="h-[11.5rem] w-full !rounded-[var(--radius-card)]" />
              <Skeleton className="h-[1.05rem] w-[58%] !rounded-[8px]" />
              <Skeleton className="h-[0.8rem] w-[38%] !rounded-[8px]" />
            </div>
          ))}
        </div>
      ) : query.isError ? (
        <ErrorMessage error={query.error} retry={() => query.refetch()} />
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-2 pt-6 text-center">
          <div className="flex h-[5rem] w-[5rem] items-center justify-center rounded-full bg-fill text-subtle">
            <I icon={Search} size={44} />
          </div>
          <div className="mt-2 text-[1.429rem] font-semibold leading-tight tracking-[-0.4px]">
            {t("Aucun professionnel")}{category ? ` « ${categoryLabel(category)} »` : ''} {t("à")}{' '}{prefs.label}
          </div>
          <p className="p">{t("Essayez d'élargir le rayon ou de retirer un filtre.")}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2.5">
            {prefs.radiusKm < 10 && (
              <Pill lg onClick={() => setPrefs({ radiusKm: 10 })}>
                {t("Rayon 10 km")}
              </Pill>
            )}
            {(prefs.availableToday || prefs.openNow || prefs.ratingMin != null) && (
              <Pill
                lg
                onClick={() => setPrefs({ availableToday: false, openNow: false, ratingMin: null })}
              >
                {t("Retirer les filtres")}
              </Pill>
            )}
            {category && (
              <Pill lg onClick={() => setCategory('')}>
                {t("Retirer «")}{' '}{categoryLabel(category).split(' ')[0]} »
              </Pill>
            )}
            <Link to="/localisation" className="pill lg">
              {t("Autres quartiers")}
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* `gr` : la liste se range en colonnes dès qu'il y a la place (rien en dessous de 768 px). */}
          <div className="gr flex flex-col gap-3.5">
            {items.map((s) => (
              <SalonListCard key={s.id} salon={s} />
            ))}
          </div>
          <LoadMore
            hasMore={query.hasNextPage}
            loading={query.isFetchingNextPage}
            onMore={() => void query.fetchNextPage()}
            label={t("Voir plus de professionnels")}
          />
        </>
      )}
    </Screen>
  );
}
