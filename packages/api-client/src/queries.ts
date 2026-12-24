import { queryOptions } from '@tanstack/react-query';
import type {
  AvailabilityQuery,
  ListBookingsQuery,
  MyBookingsQuery,
  SearchSalonsQuery,
} from '@salondz/validation';
import type { ApiClient } from './client';

/** Clés de cache TanStack — centralisées pour des invalidations fiables (web + mobile). */
/** Garde-fou : `limit` × 10 rendez-vous sur une plage, aucun salon n'en approche. */
const PAGES_MAX = 10;

/**
 * TOUS les rendez-vous de la plage (24 déc. 2026). L'écran demandait 100 ou 200 lignes et ignorait la
 * suite : dès cinq rendez-vous par jour, la fin du mois manquait dans l'agenda, sans aucun signe.
 */
async function toutesLesPages<T extends { id: string }, Q extends { cursor?: string }>(
  q: Q,
  lire: (q: Q) => Promise<{ items: T[]; nextCursor: string | null }>,
): Promise<{ items: T[]; nextCursor: string | null }> {
  const premiere = await lire(q);
  if (!premiere.nextCursor || q.cursor) return premiere;
  const par = new Map(premiere.items.map((b) => [b.id, b]));
  let suite: string | null = premiere.nextCursor;
  for (let n = 1; suite && n < PAGES_MAX; n++) {
    const page = await lire({ ...q, cursor: suite });
    // Un rendez-vous pris pendant la lecture décale les pages : jamais deux fois le même.
    for (const b of page.items) par.set(b.id, b);
    suite = page.nextCursor;
  }
  return { items: [...par.values()], nextCursor: suite };
}

export const queryKeys = {
  categories: ['categories'] as const,
  wilayas: ['wilayas'] as const,
  salons: (q: Partial<SearchSalonsQuery>) => ['salons', q] as const,
  cities: (q: Record<string, unknown>) => ['salons', 'cities', q] as const,
  suggest: (q: Record<string, unknown>) => ['salons', 'suggest', q] as const,
  salon: (slug: string) => ['salon', slug] as const,
  availability: (salonId: string, q: AvailabilityQuery) => ['availability', salonId, q] as const,
  reviews: (salonId: string) => ['reviews', salonId] as const,
  me: ['me'] as const,
  bookingStanding: (salonId: string) => ['me', 'booking-standing', salonId] as const,
  notifications: ['me', 'notifications'] as const,
  favorites: ['me', 'favorites'] as const,
  contacts: ['me', 'contacts'] as const,
  meStats: ['me', 'stats'] as const,
  myBookings: (q: Partial<MyBookingsQuery>) => ['me', 'bookings', q] as const,
  myBookingsAll: ['me', 'bookings'] as const,
  booking: (id: string) => ['booking', id] as const,
  pro: {
    all: ['pro'] as const,
    salon: ['pro', 'salon'] as const,
    stats: ['pro', 'stats'] as const,
    statsRange: (from: string, to: string) => ['pro', 'stats', from, to] as const,
    pageStats: (from: string, to: string) => ['pro', 'page-stats', from, to] as const,
    bookings: (q: Partial<ListBookingsQuery>) => ['pro', 'bookings', q] as const,
    bookingsAll: ['pro', 'bookings'] as const,
    pending: ['pro', 'bookings', 'pending'] as const,
    unseen: ['pro', 'bookings', 'unseen'] as const,
    reviews: ['pro', 'reviews'] as const,
    reviewsUnanswered: ['pro', 'reviews', 'unanswered'] as const,
    booking: (id: string) => ['pro', 'booking', id] as const,
    blocks: (from?: string, to?: string) => ['pro', 'blocks', from, to] as const,
    blocksAll: ['pro', 'blocks'] as const,
    staffHours: (id: string) => ['pro', 'staff', id, 'hours'] as const,
    clients: ['pro', 'clients'] as const,
    clientsPage: (q: string) => ['pro', 'clients', 'page', q] as const,
    client: (key: string) => ['pro', 'clients', 'one', key] as const,
    clientHistory: (key: string) => ['pro', 'clients', key, 'history'] as const,
  },
  /** Administration de la place de marché (voir `docs/ADMIN.md`). */
  admin: {
    all: ['admin'] as const,
    me: ['admin', 'me'] as const,
    overview: ['admin', 'overview'] as const,
    salons: (q: Record<string, unknown>) => ['admin', 'salons', q] as const,
    salon: (id: string) => ['admin', 'salon', id] as const,
    profiles: (q: Record<string, unknown>) => ['admin', 'profiles', q] as const,
    profile: (id: string) => ['admin', 'profile', id] as const,
    profileContacts: (id: string) => ['admin', 'profile', id, 'contacts'] as const,
    bookings: (q: Record<string, unknown>) => ['admin', 'bookings', q] as const,
    audit: ['admin', 'audit'] as const,
    reports: ['admin', 'reports'] as const,
  },
};

const MIN = 60_000;

/** Fabriques de queryOptions typées — à utiliser avec useQuery / prefetchQuery. */
export function makeQueries(api: ApiClient) {
  return {
    categories: () =>
      queryOptions({
        queryKey: queryKeys.categories,
        queryFn: () => api.public.categories(),
        staleTime: 24 * 60 * MIN,
        gcTime: 7 * 24 * 60 * MIN,
      }),
    wilayas: () =>
      queryOptions({
        queryKey: queryKeys.wilayas,
        queryFn: () => api.public.wilayas(),
        staleTime: Infinity,
      }),
    salons: (q: Partial<SearchSalonsQuery>) =>
      queryOptions({
        queryKey: queryKeys.salons(q),
        queryFn: () => api.public.searchSalons(q),
        staleTime: 2 * MIN,
      }),
    cities: (q: Parameters<typeof api.public.cities>[0]) =>
      queryOptions({
        queryKey: queryKeys.cities(q),
        queryFn: () => api.public.cities(q),
        staleTime: 10 * MIN,
      }),
    suggest: (q: Parameters<typeof api.public.suggest>[0]) =>
      queryOptions({
        queryKey: queryKeys.suggest(q),
        queryFn: () => api.public.suggest(q),
        staleTime: 5 * MIN,
      }),
    salon: (slug: string) =>
      queryOptions({
        queryKey: queryKeys.salon(slug),
        queryFn: () => api.public.salon(slug),
        staleTime: 5 * MIN,
        enabled: !!slug,
      }),
    availability: (salonId: string, q: AvailabilityQuery) =>
      queryOptions({
        queryKey: queryKeys.availability(salonId, q),
        queryFn: () => api.public.availability(salonId, q),
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        enabled: !!salonId && (!!q.serviceId || !!q.serviceIds) && !!q.date,
      }),
    reviews: (salonId: string) =>
      queryOptions({
        queryKey: queryKeys.reviews(salonId),
        queryFn: () => api.public.reviews(salonId),
        staleTime: 5 * MIN,
        enabled: !!salonId,
      }),
    me: () =>
      queryOptions({
        queryKey: queryKeys.me,
        queryFn: () => api.me.get(),
        staleTime: 5 * MIN,
        retry: false,
      }),
    bookingStanding: (salonId: string) =>
      queryOptions({
        queryKey: queryKeys.bookingStanding(salonId),
        queryFn: () => api.me.bookingStanding(salonId),
        staleTime: 30_000,
        retry: false,
        enabled: !!salonId,
      }),
    notifications: () =>
      queryOptions({
        queryKey: queryKeys.notifications,
        queryFn: () => api.me.notifications(),
        staleTime: 30_000,
      }),
    favorites: () =>
      queryOptions({
        queryKey: queryKeys.favorites,
        queryFn: () => api.me.favorites(),
        staleTime: 2 * MIN,
      }),
    meStats: () =>
      queryOptions({
        queryKey: queryKeys.meStats,
        queryFn: () => api.me.stats(),
        staleTime: 30_000,
      }),
    contacts: () =>
      queryOptions({
        queryKey: queryKeys.contacts,
        queryFn: () => api.me.contacts(),
        staleTime: 5 * MIN,
      }),
    myBookings: (q: Partial<MyBookingsQuery> = {}) =>
      queryOptions({
        queryKey: queryKeys.myBookings(q),
        queryFn: () => api.bookings.mine(q),
        staleTime: 30_000,
      }),
    booking: (id: string) =>
      queryOptions({
        queryKey: queryKeys.booking(id),
        queryFn: () => api.bookings.get(id),
        enabled: !!id,
      }),
    pro: {
      salon: () =>
        queryOptions({
          queryKey: queryKeys.pro.salon,
          queryFn: () => api.pro.salon(),
          staleTime: 2 * MIN,
          retry: false,
        }),
      clients: () =>
        queryOptions({
          queryKey: queryKeys.pro.clients,
          queryFn: () => api.pro.clients.list({ limit: 100 }),
          staleTime: MIN,
        }),
      client: (key: string) =>
        queryOptions({
          queryKey: queryKeys.pro.client(key),
          queryFn: () => api.pro.clients.one(key),
          staleTime: MIN,
          enabled: !!key,
        }),
      clientHistory: (key: string) =>
        queryOptions({
          queryKey: queryKeys.pro.clientHistory(key),
          queryFn: () => api.pro.clients.history(key),
          staleTime: MIN,
        }),
      stats: () =>
        queryOptions({
          queryKey: queryKeys.pro.stats,
          queryFn: () => api.pro.stats(),
          staleTime: 30_000,
        }),
      statsRange: (from: string, to: string) =>
        queryOptions({
          queryKey: queryKeys.pro.statsRange(from, to),
          queryFn: () => api.pro.statsRange(from, to),
          staleTime: 30_000,
        }),
      pageStats: (from: string, to: string) =>
        queryOptions({
          queryKey: queryKeys.pro.pageStats(from, to),
          queryFn: () => api.pro.pageStats(from, to),
          staleTime: 60_000,
        }),
      bookings: (q: Partial<ListBookingsQuery> = {}) =>
        queryOptions({
          queryKey: queryKeys.pro.bookings(q),
          queryFn: () => toutesLesPages(q, api.pro.bookings.list),
          staleTime: 15_000,
        }),
      pending: () =>
        queryOptions({
          queryKey: queryKeys.pro.pending,
          queryFn: () => api.pro.bookings.pending(),
          staleTime: 15_000,
        }),
      unseen: () =>
        queryOptions({
          queryKey: queryKeys.pro.unseen,
          queryFn: () => api.pro.bookings.unseen(),
          staleTime: 15_000,
        }),
      booking: (id: string) =>
        queryOptions({
          queryKey: queryKeys.pro.booking(id),
          queryFn: () => api.pro.bookings.get(id),
          enabled: !!id,
        }),
      blocks: (from?: string, to?: string) =>
        queryOptions({
          queryKey: queryKeys.pro.blocks(from, to),
          queryFn: () => api.pro.blocks.list(from, to),
          staleTime: MIN,
        }),
      staffHours: (id: string) =>
        queryOptions({
          queryKey: queryKeys.pro.staffHours(id),
          queryFn: () => api.pro.staff.hours(id),
          enabled: !!id,
        }),
    },
  };
}
export type Queries = ReturnType<typeof makeQueries>;
