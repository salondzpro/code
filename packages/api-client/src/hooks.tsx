import { createContext, createElement, useContext, useEffect, useMemo, type ReactNode } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  keepPreviousData,
} from '@tanstack/react-query';
import type {
  AvailabilityQuery,
  CreateBookingInput,
  ListBookingsQuery,
  MyBookingsQuery,
  SearchSalonsQuery,
  ClientHistoryStatus,
  ImportContactsInput,
} from '@salondz/validation';
import type { ApiClient } from './client';
import { makeQueries, queryKeys, type Queries } from './queries';
import type { AdminRdvVue, LoyaltyInput, ReviewSort, ServicePromoInput } from './client';
import type { BookingGuard, ReportReason } from '@salondz/constants';
import type { DepositSettings } from '@salondz/types';

interface ApiContextValue {
  api: ApiClient;
  queries: Queries;
}
const ApiContext = createContext<ApiContextValue | null>(null);

export function ApiProvider({ api, children }: { api: ApiClient; children: ReactNode }) {
  const value = useMemo(() => ({ api, queries: makeQueries(api) }), [api]);
  return createElement(ApiContext.Provider, { value }, children);
}

export function useApi(): ApiContextValue {
  const ctx = useContext(ApiContext);
  if (!ctx) throw new Error('useApi() doit être utilisé sous <ApiProvider>');
  return ctx;
}

// ---------- Public ----------
export const useCategories = () => useQuery(useApi().queries.categories());
/** Offres (prix et conditions) réglées par le super admin, pour les cartes d'abonnement. */
export const usePublicPlans = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['plans'], queryFn: () => api.public.plans(), staleTime: 5 * 60_000, enabled });
};
export const useWilayas = () => useQuery(useApi().queries.wilayas());
export const useSalonSearch = (q: Partial<SearchSalonsQuery>, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.salons(q), enabled });
};
export const useSalonCities = (
  q: Parameters<ReturnType<typeof useApi>['api']['public']['cities']>[0],
  enabled = true,
) => {
  const { queries } = useApi();
  return useQuery({ ...queries.cities(q), enabled });
};
export const useSalonSuggest = (
  q: Parameters<ReturnType<typeof useApi>['api']['public']['suggest']>[0],
  enabled = true,
) => {
  const { queries } = useApi();
  return useQuery({ ...queries.suggest(q), enabled, placeholderData: (prev) => prev });
};
export const useSalon = (slug: string) => useQuery(useApi().queries.salon(slug));
export const useAvailability = (salonId: string, q: AvailabilityQuery) =>
  useQuery(useApi().queries.availability(salonId, q));
export const useSalonReviews = (salonId: string) => useQuery(useApi().queries.reviews(salonId));

// ---------- Compte ----------
export const useMe = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.me(), enabled });
};
/** Peut-on réserver en ligne chez ce salon (blocage, suspension) ? Pour griser « Réserver » avant toute tentative. */
export const useBookingStanding = (salonId: string, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.bookingStanding(salonId), enabled: enabled && !!salonId });
};
export const useNotifications = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.notifications(), enabled });
};
export const useFavorites = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.favorites(), enabled });
};
export const useMyBookings = (q: Partial<MyBookingsQuery> = {}, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.myBookings(q), enabled });
};
export const useBooking = (id: string) => useQuery(useApi().queries.booking(id));
export const useMeStats = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.meStats(), enabled });
};
/** Carnet « Mes contacts » (privé au compte). */
export const useMyContacts = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.contacts(), enabled });
};

// ---------- Listes paginées (« Voir plus ») : jamais tout charger d'un coup ----------
const nextOffset = (last: { nextCursor: string | null }) =>
  last.nextCursor ? Number(last.nextCursor) : undefined;
/** Concatène les pages d'une liste paginée. */
export function pagesItems<T>(data: { pages: { items: T[] }[] } | undefined): T[] {
  return data ? data.pages.flatMap((p) => p.items) : [];
}
export const PAGE_SIZE = 20;

export const useSalonSearchInfinite = (q: Partial<SearchSalonsQuery>, enabled = true) => {
  const { api } = useApi();
  const size = q.limit ?? PAGE_SIZE;
  return useInfiniteQuery({
    queryKey: [...queryKeys.salons({ ...q, limit: size }), 'pages'] as const,
    queryFn: ({ pageParam }) => api.public.searchSalons({ ...q, limit: size, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 2 * 60_000,
    enabled,
  });
};
export const useMyBookingsInfinite = (q: Partial<MyBookingsQuery> = {}, enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: [...queryKeys.myBookings(q), 'pages'] as const,
    queryFn: ({ pageParam }) =>
      api.bookings.mine({
        ...q,
        cursor: pageParam ? String(pageParam) : undefined,
        limit: q.limit ?? PAGE_SIZE,
      }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 30_000,
    enabled,
  });
};
export const useNotificationsInfinite = (enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: [...queryKeys.notifications, 'pages'] as const,
    queryFn: ({ pageParam }) => api.me.notifications(pageParam, 30),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 30_000,
    enabled,
  });
};
/** Synthèse IA des avis : demandée seulement quand le salon a assez d'avis (`enabled`). */
export const useSalonTrust = (salonId: string) => {
  const { api } = useApi();
  return useQuery({
    queryKey: ['salon', 'trust', salonId] as const,
    queryFn: () => api.public.trust(salonId),
    staleTime: 60_000,
    enabled: !!salonId,
  });
};
export const useReviewSummary = (salonId: string, locale: string, enabled: boolean) => {
  const { api } = useApi();
  return useQuery({
    queryKey: [...queryKeys.reviews(salonId), 'summary', locale] as const,
    queryFn: () => api.public.reviewSummary(salonId, locale),
    staleTime: 10 * 60_000,
    enabled: enabled && !!salonId,
  });
};
export const useSalonReviewsInfinite = (salonId: string, size = 10, sort: ReviewSort = 'best') => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: [...queryKeys.reviews(salonId), 'pages', size, sort] as const,
    queryFn: ({ pageParam }) => api.public.reviews(salonId, pageParam, size, sort),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 5 * 60_000,
    enabled: !!salonId,
  });
};

export function useUpdateProfile() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.me.update,
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.me }),
  });
}

/**
 * Marquer lues : une liste précise (`ids`), celles d'un rendez-vous (`bookingId`), ou toutes.
 * Le compteur de l'agenda pro (« pas encore vus ») se lit sur les mêmes lignes : il est invalidé
 * aussi, pour que les pastilles restent d'accord entre elles.
 */
export function useMarkNotificationsRead() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (scope?: { ids?: string[]; bookingId?: string }) => api.me.markNotificationsRead(scope),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.notifications });
      qc.invalidateQueries({ queryKey: queryKeys.pro.unseen });
    },
  });
}

/** Vider la boîte de notifications (lues, ou toutes) ; les pastilles suivent. */
export function useClearNotifications() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (scope: 'read' | 'all') => api.me.clearNotifications(scope),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.notifications });
      qc.invalidateQueries({ queryKey: queryKeys.pro.unseen });
    },
  });
}

/**
 * Nombre de notifications NON LUES — la pastille rouge, partout où elle s'affiche (en-tête, menu,
 * profil). Une seule requête en cache pour toutes les pastilles : elles ne peuvent pas diverger, et
 * le temps réel (nouvelle notification, lecture) les met à jour ensemble. Le serveur fait foi :
 * aucun compteur optimiste, une erreur serveur ne laisse jamais un chiffre faux.
 */
export const useUnreadNotifications = (enabled = true): number => {
  const { queries } = useApi();
  const q = useQuery({ ...queries.notifications(), enabled });
  return q.data?.unreadCount ?? 0;
};

export function useToggleFavorite() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ salonId, on }: { salonId: string; on: boolean }) =>
      on ? api.me.addFavorite(salonId) : api.me.removeFavorite(salonId),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.favorites }),
  });
}

/** Remplace tout le carnet « Mes contacts » par l'ensemble importé. */
export function useReplaceContacts() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ImportContactsInput) => api.me.replaceContacts(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.contacts }),
  });
}

/** Renommer un contact dans l'application (le répertoire du téléphone n'est jamais modifié). */
export function useRenameContact() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; customName: string | null }) => api.me.renameContact(v.id, v.customName),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.contacts }),
  });
}

/** Rapproche un contact des clients du salon (espace pro) : fiche existante ou rien. */
export function useMatchContact() {
  const { api } = useApi();
  return useMutation({ mutationFn: (phones: string[]) => api.pro.clients.matchContact(phones) });
}

/** Vider son carnet « Mes contacts ». */
export function useClearContacts() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.me.clearContacts(),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.contacts }),
  });
}

// ---------- Réservation client ----------
function invalidateClientBookings(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: queryKeys.myBookingsAll });
  qc.invalidateQueries({ queryKey: ['availability'] });
  qc.invalidateQueries({ queryKey: queryKeys.notifications });
}

export function useCreateBooking() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateBookingInput) => api.bookings.create(body),
    onSuccess: (b) => {
      qc.setQueryData(queryKeys.booking(b.id), b);
      invalidateClientBookings(qc);
    },
    onError: () => qc.invalidateQueries({ queryKey: ['availability'] }),
  });
}

export function useCancelBooking() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api.bookings.cancel(id, reason),
    onSuccess: (b) => {
      qc.setQueryData(queryKeys.booking(b.id), b);
      invalidateClientBookings(qc);
    },
  });
}

export function useRescheduleBooking() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      startsAt,
      staffId,
    }: {
      id: string;
      startsAt: string;
      staffId?: string | null;
    }) => api.bookings.reschedule(id, { startsAt, staffId }),
    onSuccess: (b) => {
      qc.setQueryData(queryKeys.booking(b.id), b);
      invalidateClientBookings(qc);
    },
  });
}

export const useMyReview = (bookingId: string, enabled: boolean) => {
  const { api } = useApi();
  return useQuery({
    queryKey: ['my-review', bookingId] as const,
    queryFn: () => api.bookings.myReview(bookingId),
    enabled: enabled && !!bookingId,
  });
};

/** Donner son avis, ou le modifier (`edit`) tant qu'il n'est pas définitif. */
export function useCreateReview() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      bookingId,
      rating,
      comment,
      edit,
    }: {
      bookingId: string;
      rating: number;
      comment?: string;
      edit?: boolean;
    }) => (edit ? api.bookings.updateReview : api.bookings.review)(bookingId, { rating, comment }),
    onSuccess: (r) => {
      qc.setQueryData(['my-review', r.bookingId], r);
      qc.invalidateQueries({ queryKey: queryKeys.booking(r.bookingId) });
      qc.invalidateQueries({ queryKey: queryKeys.reviews(r.salonId) });
      qc.invalidateQueries({ queryKey: ['salon'] }); // note moyenne / nombre d'avis
      qc.invalidateQueries({ queryKey: queryKeys.myBookingsAll });
    },
  });
}

// ---------- Espace pro ----------
export const useProSalon = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.salon(), enabled });
};
export const useProStats = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.stats(), enabled });
};
export const useProStatsRange = (from: string, to: string, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.statsRange(from, to), enabled });
};
export const useProPageStats = (from: string, to: string, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.pageStats(from, to), enabled, retry: false });
};
export const useProBookings = (q: Partial<ListBookingsQuery> = {}, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.bookings(q), enabled });
};
export const useProPendingBookings = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.pending(), enabled });
};
/** Rendez-vous pas encore vus : le total pour l'onglet, et le compte par jour pour l'agenda. */
export const useProUnseenBookings = (enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.unseen(), enabled });
};

/**
 * Pastille « Réservations » : les demandes à valider PAS ENCORE VUES. Une demande vue (affichée dans
 * l'agenda, la liste des réservations ou l'accueil) ne fait plus clignoter l'onglet : elle reste
 * en tête de la liste « À valider » et sur l'accueil, et la relance du serveur (`request_pending`)
 * crée une notification nouvelle qui la rallume si elle traîne.
 */
export const useProPendingUnseenCount = (enabled = true) => {
  const pending = useProPendingBookings(enabled).data?.items ?? [];
  const unseen = new Set(useProUnseenBookings(enabled).data?.bookingIds ?? []);
  return pending.filter((b) => unseen.has(b.id)).length;
};

/**
 * « J'ai vu ce rendez-vous. » À appeler à l'OUVERTURE de sa fiche : le compteur du jour et celui
 * de l'onglet baissent d'autant. Les listes ne sont pas rechargées — seuls les compteurs changent.
 */
export function useMarkBookingSeen() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.pro.bookings.markSeen(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.pro.unseen });
      // « Vu » = ses notifications sont lues : le compteur de non-lues baisse d'autant.
      qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
}

/**
 * VOIR, c'est prendre connaissance : les rendez-vous qu'un écran AFFICHE (un jour de l'agenda, une
 * semaine, la liste des réservations, l'accueil) sont marqués vus, sans ouvrir leur fiche. Seuls ceux
 * qui sont encore « non vus » partent, après un court temps de présence à l'écran — faire défiler
 * les jours d'un trait ne marque pas tout au passage. Pas de compteur optimiste : on invalide.
 */
export function useSeenOnDisplay(displayedIds: readonly string[], enabled = true, delayMs = 1200) {
  const { api } = useApi();
  const qc = useQueryClient();
  const unseen = useProUnseenBookings(enabled);
  const pending = new Set(unseen.data?.bookingIds ?? []);
  const toMark = enabled ? [...new Set(displayedIds)].filter((id) => pending.has(id)).slice(0, 200) : [];
  const key = toMark.sort().join(',');
  const mark = useMutation({
    mutationFn: (ids: string[]) => api.pro.bookings.markSeenMany(ids),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: queryKeys.pro.unseen });
      qc.invalidateQueries({ queryKey: queryKeys.notifications });
    },
  });
  const { mutate } = mark;
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => mutate(key.split(',')), delayMs);
    return () => clearTimeout(timer);
  }, [key, delayMs, mutate]);
}

export const useProBooking = (id: string) => useQuery(useApi().queries.pro.booking(id));
export const useProBlocks = (from?: string, to?: string) =>
  useQuery(useApi().queries.pro.blocks(from, to));
export const useStaffHours = (id: string, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.staffHours(id), enabled: enabled && !!id });
};

function invalidatePro(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: queryKeys.pro.all });
  qc.invalidateQueries({ queryKey: queryKeys.me });
}

/** Mutations du salon : toutes renvoient la vue propriétaire → mise en cache directe. */
export function useProSalonMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  const onSalon = (salon: Awaited<ReturnType<typeof api.pro.createSalon>>) => {
    qc.setQueryData(queryKeys.pro.salon, { salon });
    qc.invalidateQueries({ queryKey: queryKeys.me });
    qc.invalidateQueries({ queryKey: queryKeys.salon(salon.slug) });
  };
  return {
    createSalon: useMutation({ mutationFn: api.pro.createSalon, onSuccess: onSalon }),
    updateSalon: useMutation({ mutationFn: api.pro.updateSalon, onSuccess: onSalon }),
    setPhotos: useMutation({ mutationFn: api.pro.setPhotos, onSuccess: onSalon }),
    setWorks: useMutation({ mutationFn: api.pro.setWorks, onSuccess: onSalon }),
    setSlug: useMutation({ mutationFn: api.pro.setSlug, onSuccess: onSalon }),
    setHours: useMutation({ mutationFn: api.pro.setHours, onSuccess: ({ outsideBookings: _o, ...salon }) => onSalon(salon) }),
  };
}

export function useProServiceMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: queryKeys.pro.salon });
  return {
    renameCategory: useMutation({ mutationFn: api.pro.services.renameCategory, onSuccess: done }),
    deleteCategory: useMutation({ mutationFn: api.pro.services.deleteCategory, onSuccess: done }),
    create: useMutation({ mutationFn: api.pro.services.create, onSuccess: done }),
    update: useMutation({
      mutationFn: ({
        id,
        ...body
      }: { id: string } & Parameters<typeof api.pro.services.update>[1]) =>
        api.pro.services.update(id, body),
      onSuccess: done,
    }),
    remove: useMutation({ mutationFn: api.pro.services.remove, onSuccess: done }),
    reorder: useMutation({ mutationFn: api.pro.services.reorder, onSuccess: done }),
    setPhotos: useMutation({
      mutationFn: ({ id, photos }: { id: string; photos: { url: string }[] }) =>
        api.pro.services.setPhotos(id, photos),
      onSuccess: done,
    }),
  };
}

export const useProClients = () => useQuery(useApi().queries.pro.clients());
export const useProClient = (key: string) => useQuery(useApi().queries.pro.client(key));
export const useProClientsInfinite = (q = '', enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: [...queryKeys.pro.clientsPage(q), 'pages'] as const,
    queryFn: ({ pageParam }) =>
      api.pro.clients.list({
        q: q || undefined,
        cursor: pageParam ? String(pageParam) : undefined,
        limit: 30,
      }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 60_000,
    enabled,
  });
};
export const useProClientHistoryInfinite = (key: string, enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: [...queryKeys.pro.clientHistory(key), 'pages'] as const,
    queryFn: ({ pageParam }) =>
      api.pro.clients.history(key, pageParam ? String(pageParam) : undefined, 50),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 60_000,
    enabled: enabled && !!key,
  });
};
/**
 * Historique d'un client PAR PAGE (fiche client) : page de taille fixe, décalage = page × taille,
 * filtre de statut côté serveur. `placeholderData` garde la page précédente affichée le temps
 * que la suivante arrive, pour que le pied de liste ne saute pas.
 */
export const useProClientHistoryPage = (
  key: string,
  page: number,
  size: number,
  status?: ClientHistoryStatus,
  enabled = true,
) => {
  const { api } = useApi();
  return useQuery({
    queryKey: [...queryKeys.pro.clientHistory(key), 'page', { page, size, status: status ?? null }] as const,
    queryFn: () => api.pro.clients.history(key, page ? String(page * size) : undefined, size, status),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    enabled: enabled && !!key,
  });
};
export const useProClientHistory = (key: string, enabled = true) => {
  const { queries } = useApi();
  return useQuery({ ...queries.pro.clientHistory(key), enabled });
};
/** Avis du salon, plus récents d'abord. `unanswered` ne garde que ceux qui attendent une réponse. */
export const useProReviewsInfinite = (unanswered = false, enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: [...queryKeys.pro.reviews, { unanswered }] as const,
    queryFn: ({ pageParam }) =>
      api.pro.reviews.list({
        cursor: pageParam ? String(pageParam) : undefined,
        limit: 20,
        unanswered: unanswered || undefined,
      }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 60_000,
    enabled,
  });
};

/** Compteur des avis sans réponse (pastille du menu pro). */
export const useProReviewsUnanswered = (enabled = true) => {
  const { api } = useApi();
  return useQuery({
    queryKey: queryKeys.pro.reviewsUnanswered,
    queryFn: () => api.pro.reviews.unanswered(),
    staleTime: 60_000,
    enabled,
  });
};

export function useProReviewMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  return {
    reply: useMutation({
      mutationFn: ({ id, reply }: { id: string; reply: string }) =>
        api.pro.reviews.reply(id, { reply }),
      onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.pro.reviews }),
    }),
  };
}

// ---------------------------------------------------------------------------------------------
// Administration de la place de marché (lot 1 : lecture). Le garde est côté serveur ; ces crochets
// ne servent qu'à afficher. `useAdminMe` répond aussi à « suis-je administrateur ? » : une erreur
// 403 est une réponse valable, pas une panne — l'écran redirige sans bruit.
// ---------------------------------------------------------------------------------------------

export const useAdminMe = (enabled = true) => {
  const { api } = useApi();
  return useQuery({
    queryKey: queryKeys.admin.me,
    queryFn: () => api.admin.me(),
    retry: false,
    staleTime: 5 * 60_000,
    enabled,
  });
};

export const useAdminOverview = (enabled = true) => {
  const { api } = useApi();
  return useQuery({
    queryKey: queryKeys.admin.overview,
    queryFn: () => api.admin.overview(),
    staleTime: 30_000,
    enabled,
  });
};

export const useAdminSalons = (q: { q?: string; status?: 'published' | 'draft'; wilaya?: number; activite?: 'actifs' | 'sans' } = {}, enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: queryKeys.admin.salons(q),
    queryFn: ({ pageParam }) => api.admin.salons({ ...q, cursor: pageParam ? String(pageParam) : undefined, limit: 30 }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 30_000,
    enabled,
  });
};

export const useAdminSalon = (id: string, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.admin.salon(id), queryFn: () => api.admin.salon(id), enabled: enabled && !!id });
};

export const useAdminProfiles = (q: { q?: string; role?: 'client' | 'pro' } = {}, enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: queryKeys.admin.profiles(q),
    queryFn: ({ pageParam }) => api.admin.profiles({ ...q, cursor: pageParam ? String(pageParam) : undefined, limit: 30 }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 30_000,
    enabled,
  });
};

export const useAdminProfile = (id: string, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.admin.profile(id), queryFn: () => api.admin.profile(id), enabled: enabled && !!id });
};

export const useAdminProfileContacts = (id: string, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.admin.profileContacts(id), queryFn: () => api.admin.profileContacts(id), enabled: enabled && !!id });
};

export const useAdminBookings = (q: { q?: string; status?: string; vue?: AdminRdvVue } = {}, enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: queryKeys.admin.bookings(q),
    queryFn: ({ pageParam }) => api.admin.bookings({ ...q, cursor: pageParam ? String(pageParam) : undefined, limit: 30 }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    enabled,
  });
};

export const useAdminAudit = (enabled = true) => {
  const { api } = useApi();
  return useInfiniteQuery({
    queryKey: queryKeys.admin.audit,
    queryFn: ({ pageParam }) => api.admin.audit({ cursor: pageParam ? String(pageParam) : undefined, limit: 50 }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
    staleTime: 15_000,
    enabled,
  });
};

/**
 * Les gestes de la plateforme (lot 2). Chacun porte un motif, et le serveur l'exige — inutile de
 * l'oublier dans l'interface, la requête serait refusée.
 *
 * Après chaque geste on invalide TOUT `admin` : une suspension change la fiche, la liste, le
 * tableau de bord et le journal d'un coup. Recharger ces quatre choses coûte moins cher que de
 * laisser une seule d'entre elles mentir.
 */
/** File des signalements d'avis ouverts (administration). */
/** Modèles d'étiquettes proposés (côté pro) — réglage de plateforme, rarement modifié. */
export const useLabelSettings = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['label-settings'], queryFn: () => api.me.labelSettings(), staleTime: 5 * 60_000, enabled });
};
/** Réseaux de l'étiquette « Vitrine noire » du salon (pro), ou d'un salon donné (administration). */
export const useLabelSocials = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'label-socials'], queryFn: () => api.pro.labelSocials(), staleTime: 5 * 60_000, enabled });
};
export const useAdminSalonLabelSocials = (salonId: string | null) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['admin', 'label-socials', salonId], queryFn: () => api.admin.salonLabelSocials(salonId!), staleTime: 30_000, enabled: !!salonId });
};
export function useSaveLabelSocials() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof api.pro.saveLabelSocials>[0]) => api.pro.saveLabelSocials(body),
    onSuccess: (data) => qc.setQueryData(['pro', 'label-socials'], data),
  });
}
export const useLabelStyle = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'label-style'], queryFn: () => api.pro.labelStyle(), staleTime: 5 * 60_000, enabled });
};
export const useAdminSalonLabelStyle = (salonId: string | null) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['admin', 'label-style', salonId], queryFn: () => api.admin.salonLabelStyle(salonId!), staleTime: 30_000, enabled: !!salonId });
};
export function useSaveLabelStyle() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof api.pro.saveLabelStyle>[0]) => api.pro.saveLabelStyle(body),
    onSuccess: (data) => qc.setQueryData(['pro', 'label-style'], data),
  });
}
/** Thème de saison : `noel` ou `original` (11 déc. 2026). */
export const useTheme = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['theme'], queryFn: () => api.public.theme(), staleTime: 5 * 60_000, retry: false, enabled });
};
export const useAdminTheme = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['admin', 'theme'], queryFn: () => api.admin.theme(), enabled });
};
export function useSaveAdminTheme() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (mode: Parameters<typeof api.admin.saveTheme>[0]) => api.admin.saveTheme(mode),
    onSuccess: (data) => {
      qc.setQueryData(['admin', 'theme'], data);
      qc.setQueryData(['theme'], data);
    },
  });
}export const useAdminLabelSettings = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['admin', 'label-settings'], queryFn: () => api.admin.labelSettings(), staleTime: 30_000, enabled });
};
export function useSaveLabelSettings() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof api.admin.saveLabelSettings>[0]) => api.admin.saveLabelSettings(body),
    onSuccess: (data) => {
      qc.setQueryData(['admin', 'label-settings'], data);
      void qc.invalidateQueries({ queryKey: ['label-settings'] });
    },
  });
}
export const useAdminReports = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: queryKeys.admin.reports, queryFn: () => api.admin.reports(), staleTime: 15_000, enabled });
};

/** Signaler un avis : toute personne connectée sauf son auteur. */
export function useReportReview() {
  const { api } = useApi();
  return useMutation({
    mutationFn: ({ id, reason, message }: { id: string; reason: ReportReason; message?: string }) =>
      api.bookings.reportReview(id, { reason, message }),
  });
}

/** Bouclier anti-fraude : ce qu'il sait d'un compte. */
export function useAdminProfileFraud(id: string, enabled = true) {
  const { api } = useApi();
  return useQuery({ queryKey: [...queryKeys.admin.all, 'fraud', id], queryFn: () => api.admin.profileFraud(id), enabled: enabled && !!id });
}

/** Comptes supprimés (fiches 2 ans) et réinscriptions reconnues ; `q` = e-mail ou numéro exacts. */
export function useAdminDeleted(q: string) {
  const { api } = useApi();
  return useQuery({ queryKey: [...queryKeys.admin.all, 'fraud', 'deleted', q], queryFn: () => api.admin.deleted(q || undefined), staleTime: 15_000 });
}

/** Bouclier anti-fraude : interdits, multi-comptes, tentatives refusées. */
export function useAdminFraud() {
  const { api } = useApi();
  return useQuery({ queryKey: [...queryKeys.admin.all, 'fraud'], queryFn: () => api.admin.fraud(), staleTime: 15_000 });
}

export function useAdminActions() {
  const { api } = useApi();
  const qc = useQueryClient();
  const fait = () => qc.invalidateQueries({ queryKey: queryKeys.admin.all });
  return {
    suspendSalon: useMutation({
      mutationFn: ({ id, level, reason }: { id: string; level: 'frozen' | 'hidden'; reason: string }) =>
        api.admin.suspendSalon(id, { level, reason }),
      onSuccess: fait,
    }),
    unsuspendSalon: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason?: string }) => api.admin.unsuspendSalon(id, reason),
      onSuccess: fait,
    }),
    banProfile: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) => api.admin.banProfile(id, reason),
      onSuccess: fait,
    }),
    liftFraudBan: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) => api.admin.liftFraudBan(id, reason),
      onSuccess: fait,
    }),
    suspendProfile: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) => api.admin.suspendProfile(id, reason),
      onSuccess: fait,
    }),
    unsuspendProfile: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason?: string }) => api.admin.unsuspendProfile(id, reason),
      onSuccess: fait,
    }),
    editProfile: useMutation({
      mutationFn: ({ id, ...body }: { id: string; fullName?: string; phone?: string; reason: string }) =>
        api.admin.editProfile(id, body),
      onSuccess: fait,
    }),
    deleteProfile: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) => api.admin.deleteProfile(id, reason),
      onSuccess: fait,
    }),
    hideReview: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) => api.admin.hideReview(id, reason),
      onSuccess: fait,
    }),
    unhideReview: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason?: string }) => api.admin.unhideReview(id, reason),
      onSuccess: fait,
    }),
    /** Message prédéfini au professionnel (e-mail et/ou notification), 5 déc. 2026. */
    messageSalon: useMutation({
      mutationFn: ({ id, ...body }: { id: string; message: string; email: boolean; push: boolean }) => api.admin.messageSalon(id, body),
      onSuccess: fait,
    }),
    /** Notification personnalisée à un compte (7 déc. 2026). */
    notifyProfile: useMutation({
      mutationFn: ({ id, ...body }: { id: string; title: string; body: string; url?: string }) => api.admin.notifyProfile(id, body),
    }),
    cancelBooking: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason: string }) => api.admin.cancelBooking(id, reason),
      onSuccess: fait,
    }),
    /**
     * Entrer dans l'espace d'un professionnel / en sortir. Volontairement SANS `fait` : ni l'un ni
     * l'autre ne change rien à ce que montre l'administration (l'appelant vide de toute façon tout
     * le cache en changeant de contexte).
     */
    closeReport: useMutation({
      mutationFn: ({ id, outcome, note }: { id: string; outcome: 'handled' | 'rejected'; note?: string }) =>
        api.admin.closeReport(id, outcome, note),
      onSuccess: fait,
    }),
    enterSalon: useMutation({ mutationFn: (id: string) => api.admin.control(id) }),
    leaveSalon: useMutation({ mutationFn: (id: string) => api.admin.endControl(id) }),
  };
}

export function useProClientMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: queryKeys.pro.clients });
  return {
    block: useMutation({ mutationFn: api.pro.clients.block, onSuccess: done }),
    unblock: useMutation({ mutationFn: api.pro.clients.unblock, onSuccess: done }),
    setNotes: useMutation({
      mutationFn: ({ key, notes }: { key: string; notes: string }) =>
        api.pro.clients.setNotes(key, notes),
      onSuccess: done,
    }),
  };
}

export function useProStaffMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: queryKeys.pro.salon });
  return {
    create: useMutation({ mutationFn: api.pro.staff.create, onSuccess: done }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string } & Parameters<typeof api.pro.staff.update>[1]) =>
        api.pro.staff.update(id, body),
      onSuccess: done,
    }),
    remove: useMutation({ mutationFn: api.pro.staff.remove, onSuccess: done }),
    setHours: useMutation({
      mutationFn: ({
        id,
        hours,
      }: {
        id: string;
        hours: Parameters<typeof api.pro.staff.setHours>[1];
      }) => api.pro.staff.setHours(id, hours),
      onSuccess: (_r, v) => qc.invalidateQueries({ queryKey: queryKeys.pro.staffHours(v.id) }),
    }),
  };
}

export function useProBlockMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: queryKeys.pro.blocksAll });
    qc.invalidateQueries({ queryKey: ['availability'] });
  };
  return {
    create: useMutation({ mutationFn: api.pro.blocks.create, onSuccess: done }),
    remove: useMutation({ mutationFn: api.pro.blocks.remove, onSuccess: done }),
  };
}

// ---------------------------------------------------------------------------------------------
// Versement à la réservation (migration 0057).
// ---------------------------------------------------------------------------------------------
export const useDepositSettings = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'deposit-settings'], queryFn: () => api.pro.depositSettings(), staleTime: 60_000, enabled });
};
export function useSaveDepositSettings() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DepositSettings) => api.pro.saveDepositSettings(body),
    onSuccess: (data) => {
      qc.setQueryData(['pro', 'deposit-settings'], data);
      qc.invalidateQueries({ queryKey: queryKeys.pro.salon });
    },
  });
}
/** Bouclier de réservation (26 nov. 2026) : réglage du pro et limites lues par l'écran client. */
export const useBookingGuard = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'booking-guard'], queryFn: () => api.pro.bookingGuard(), staleTime: 60_000, enabled });
};
export function useSaveBookingGuard() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BookingGuard) => api.pro.saveBookingGuard(body),
    onSuccess: (data) => qc.setQueryData(['pro', 'booking-guard'], data),
  });
}
/** Numéro visible par les clients (26 nov. 2026) : réglage du pro. */
export const useContactSettings = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'contact-settings'], queryFn: () => api.pro.contactSettings(), staleTime: 60_000, enabled });
};
export function useSaveContactSettings() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { showPhone: boolean }) => api.pro.saveContactSettings(body),
    onSuccess: (data) => qc.setQueryData(['pro', 'contact-settings'], data),
  });
}
/** Réseaux sociaux du pro (11 déc. 2026). */
export const useProReseaux = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'reseaux'], queryFn: () => api.pro.reseaux(), staleTime: 60_000, enabled });
};
export function useSaveProReseaux() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof api.pro.saveReseaux>[0]) => api.pro.saveReseaux(body),
    onSuccess: (data) => {
      qc.setQueryData(['pro', 'reseaux'], data);
      // Mêmes comptes que l'atelier des étiquettes et « Ma pub ».
      void qc.invalidateQueries({ queryKey: ['pro', 'label-socials'] });
      void qc.invalidateQueries({ queryKey: ['salon', 'reseau'] });
    },
  });
}
/** Réseau social montré sur la page d'un salon. */
export const useSalonReseau = (salonId: string | undefined) => {
  const { api } = useApi();
  return useQuery({
    queryKey: ['salon', 'reseau', salonId],
    queryFn: async () => (await api.public.reseau(salonId!)).reseau,
    staleTime: 60_000,
    enabled: !!salonId,
  });
};
export const useSalonBookingLimits = (salonId: string | undefined) => {
  const { api } = useApi();
  return useQuery({
    queryKey: ['salon', 'booking-limits', salonId],
    queryFn: () => api.public.bookingLimits(salonId!),
    staleTime: 60_000,
    enabled: !!salonId,
  });
};
/** Ce que la cliente voit pour verser (montant, compte, état, heure limite). */
export const useBookingDeposit = (id: string, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['booking', id, 'deposit'], queryFn: () => api.bookings.deposit(id), enabled: !!id && enabled, staleTime: 15_000 });
};
/** Justificatif côté pro : adresse signée courte, jamais gardée longtemps en cache. */
export const useDepositProof = (id: string, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'booking', id, 'proof'], queryFn: () => api.pro.bookings.depositProof(id), enabled: !!id && enabled, staleTime: 5 * 60_000, gcTime: 8 * 60_000 });
};
/** Photo d'exemple d'un rendez-vous : adresse signée courte, lue par la cliente ou par le salon. `path` renouvelle la lecture quand la photo change. */
export const useReferencePhoto = (id: string, path: string | null | undefined, cote: 'client' | 'pro', enabled = true) => {
  const { api } = useApi();
  return useQuery({
    queryKey: ['reference-photo', cote, id, path],
    queryFn: () => (cote === 'pro' ? api.pro.bookings.photo(id) : api.bookings.photo(id)),
    enabled: !!path && enabled,
    staleTime: 5 * 60_000,
    gcTime: 8 * 60_000,
  });
};
export function useDecideDeposit() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, reason }: { id: string; decision: 'accept' | 'reject'; reason?: string }) =>
      api.pro.bookings.decideDeposit(id, { decision, reason }),
    onSuccess: (b) => {
      qc.setQueryData(queryKeys.pro.booking(b.id), b);
      qc.invalidateQueries({ queryKey: queryKeys.pro.bookingsAll });
      qc.invalidateQueries({ queryKey: queryKeys.pro.unseen });
      qc.invalidateQueries({ queryKey: queryKeys.pro.stats });
    },
  });
}

export function useProBookingMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  const done = (b?: { id: string }) => {
    if (b) qc.setQueryData(queryKeys.pro.booking(b.id), b);
    qc.invalidateQueries({ queryKey: queryKeys.pro.bookingsAll });
    qc.invalidateQueries({ queryKey: queryKeys.pro.stats });
    qc.invalidateQueries({ queryKey: queryKeys.pro.clients });
    qc.invalidateQueries({ queryKey: ['availability'] });
  };
  return {
    createWalkIn: useMutation({ mutationFn: api.pro.bookings.createWalkIn, onSuccess: done }),
    setStatus: useMutation({
      mutationFn: ({ id, status, priceDa }: { id: string; status: 'confirmed' | 'completed' | 'no_show'; priceDa?: number }) =>
        api.pro.bookings.setStatus(id, status, priceDa),
      onSuccess: done,
    }),
    cancel: useMutation({
      mutationFn: ({ id, reason, late }: { id: string; reason?: string; late?: boolean }) =>
        api.pro.bookings.cancel(id, reason, late),
      onSuccess: done,
    }),
    reschedule: useMutation({
      mutationFn: ({
        id,
        startsAt,
        staffId,
      }: {
        id: string;
        startsAt: string;
        staffId?: string | null;
      }) => api.pro.bookings.reschedule(id, { startsAt, staffId }),
      onSuccess: done,
    }),
    invalidateAll: () => invalidatePro(qc),
  };
}

// ---------------------------------------------------------------------------------------------
// Administration — santé de la plateforme et équipe (14 nov. 2026).
// ---------------------------------------------------------------------------------------------
export const useAdminHealth = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['admin', 'health'], queryFn: () => api.admin.health(), staleTime: 15_000, refetchInterval: 60_000, enabled });
};

export const useAdminMembers = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['admin', 'members'], queryFn: () => api.admin.admins(), staleTime: 15_000, retry: false, enabled });
};

export function useAdminTeamMutations() {
  const { api } = useApi();
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['admin'] });
  return {
    grant: useMutation({ mutationFn: (b: { email: string; level: 'support' | 'owner'; reason: string }) => api.admin.grantAdmin(b), onSuccess: done }),
    revoke: useMutation({ mutationFn: (b: { id: string; reason: string }) => api.admin.revokeAdmin(b.id, b.reason), onSuccess: done }),
  };
}

// ---------------------------------------------------------------------------------------------
// Programme fidélité (18 nov. 2026).
// ---------------------------------------------------------------------------------------------
/** Programmes actifs : une requête en cache pour toutes les cartes de la place de marché. */
export const useLoyaltyPrograms = () => {
  const { api } = useApi();
  return useQuery({ queryKey: ['loyalty', 'programs'], queryFn: () => api.public.loyaltyPrograms(), staleTime: 5 * 60_000, retry: false });
};
export const useMyLoyalty = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['me', 'loyalty'], queryFn: () => api.me.loyalty(), enabled, retry: false });
};
export const useMyLoyaltyAt = (salonId: string | undefined, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['me', 'loyalty', salonId], queryFn: () => api.me.loyaltyAt(salonId!), enabled: enabled && !!salonId, retry: false });
};
export const useProLoyalty = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'loyalty'], queryFn: () => api.pro.loyalty(), enabled });
};
export function useSaveProLoyalty() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LoyaltyInput) => api.pro.saveLoyalty(body),
    onSuccess: (data) => {
      qc.setQueryData(['pro', 'loyalty'], data);
      qc.invalidateQueries({ queryKey: ['pro', 'loyalty', 'clients'] });
      qc.invalidateQueries({ queryKey: ['loyalty', 'programs'] });
    },
  });
}
export const useBookingLoyalty = (bookingId: string | undefined, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'booking-loyalty', bookingId], queryFn: () => api.pro.bookingLoyalty(bookingId!), enabled: enabled && !!bookingId, retry: false });
};
export const useProLoyaltyClients = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'loyalty', 'clients'], queryFn: () => api.pro.loyaltyClients(), enabled, retry: false });
};

// ---------------------------------------------------------------------------------------------
// Cartes Wallet (11 déc. 2026) : Apple Wallet, Google Wallet quand il sera ouvert.
// ---------------------------------------------------------------------------------------------
export const useWalletAvailable = () => {
  const { api } = useApi();
  return useQuery({ queryKey: ['wallet', 'available'], queryFn: () => api.public.walletAvailable(), staleTime: 10 * 60_000, retry: false });
};
/** Liens d'ajout de MA carte chez un salon (la carte est créée au premier appel). */
export const useWalletPass = (salonId: string | undefined, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['me', 'wallet', salonId], queryFn: () => api.me.walletPass(salonId!), enabled: enabled && !!salonId, staleTime: 10 * 60_000, retry: false });
};
export const useProWallet = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'wallet'], queryFn: () => api.pro.wallet(), enabled, retry: false });
};
export function useSendWalletMessage() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (text: string) => api.pro.walletMessage(text),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pro', 'wallet'] }),
  });
}

// ---------------------------------------------------------------------------------------------
// Promotions sur les prestations et crédit client (18 nov. 2026).
// ---------------------------------------------------------------------------------------------
export const usePromos = () => {
  const { api } = useApi();
  return useQuery({ queryKey: ['promos'], queryFn: () => api.public.promos(), staleTime: 5 * 60_000, retry: false });
};
/** Marketing ciblé du salon (11 déc. 2026). */
export const useProMarketing = () => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'marketing'], queryFn: () => api.pro.marketing() });
};
export function useSaveProMarketing() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { programme: boolean; remises: boolean; remiseMax: number }) => api.pro.saveMarketing(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['pro', 'marketing'] }),
  });
}
/** Offres ciblées de la cliente connectée (écran « Confirmer »). */
export const useMesOffres = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['me', 'offres'], queryFn: () => api.me.offres(), enabled, staleTime: 60_000 });
};
export const useProPromos = () => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'promos'], queryFn: () => api.pro.promos() });
};
export function useSaveProPromos() {
  const { api } = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ServicePromoInput[]) => api.pro.savePromos(body),
    onSuccess: (data) => {
      qc.setQueryData(['pro', 'promos'], data);
      qc.invalidateQueries({ queryKey: ['promos'] });
    },
  });
}
export const useMyCredits = (enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['me', 'credits'], queryFn: () => api.me.credits(), enabled, retry: false });
};
export const useProCredits = () => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'credits'], queryFn: () => api.pro.credits() });
};
export const useClientCredit = (key: string, enabled = true) => {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'credit', key], queryFn: () => api.pro.clientCredit(key), enabled: enabled && !!key });
};
export function useCreditMutations(key: string) {
  const { api } = useApi();
  const qc = useQueryClient();
  const done = (data: unknown) => {
    qc.setQueryData(['pro', 'credit', key], data);
    qc.invalidateQueries({ queryKey: ['pro', 'credits'] });
  };
  return {
    add: useMutation({ mutationFn: (body: { kind: 'debt' | 'payment'; amount: number; note?: string }) => api.pro.addCredit(key, body), onSuccess: done }),
    remove: useMutation({ mutationFn: (entryId: string) => api.pro.removeCredit(key, entryId), onSuccess: done }),
  };
}
