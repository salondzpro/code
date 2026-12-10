/**
 * MARKETING CIBLÉ du salon (11 déc. 2026) : `GET/PUT /v1/pro/marketing`. Le pro garde la main sur ce que
 * Salon DZ fait en son nom : relances de ses clientes (oui par défaut) et offres avec réduction (seulement
 * s'il les autorise, entre 10 % et son maximum). Voir `lib/moteur/marketing.ts`.
 */
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { MARKETING_REMISE_MIN, MARKETING_REMISE_PLAFOND } from '@salondz/constants';
import { ecrireMarketingSalon, lireMarketingSalon, statsMarketing } from '../../lib/moteur/marketing';

const proMarketingRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('preHandler', app.requireSalon);

  app.get('/marketing', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store');
    const [reglage, stats] = await Promise.all([lireMarketingSalon(req.salon!.id), statsMarketing(req.salon!.id, 30)]);
    return { ...reglage, stats };
  });

  app.put(
    '/marketing',
    {
      schema: {
        body: z.object({
          programme: z.boolean(),
          remises: z.boolean(),
          remiseMax: z.number().int().min(MARKETING_REMISE_MIN).max(MARKETING_REMISE_PLAFOND),
        }),
      },
    },
    async (req) => ecrireMarketingSalon(req.salon!.id, req.body),
  );
};

export default proMarketingRoutes;
