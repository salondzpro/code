import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@salondz/api-client';
import { lireOuGarder } from './horsLigne';

/**
 * Le client de l'API reprend déjà quatre fois une lecture (`api-client`) : la reprendre encore trois fois
 * ici faisait DOUZE requêtes pour un seul écran, sur le réseau le plus faible. Seule une erreur qui ne
 * vient pas de lui est retentée une fois.
 */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) return false;
  return failureCount < 1;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Réseau coupé : ce qui était affiché le reste (`horsLigne.ts`).
      persister: lireOuGarder as never,
      retry: shouldRetry,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      networkMode: 'offlineFirst',
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
      networkMode: 'offlineFirst',
    },
  },
});
