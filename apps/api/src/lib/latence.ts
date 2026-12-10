/**
 * LATENCE RÉELLE DE L'API (10 déc. 2026, moteur de croissance § performance) : p50 / p95 / p99 par
 * route, mesurés sur les vraies requêtes servies par CETTE instance depuis son démarrage.
 *
 * En mémoire, sans base ni service tiers : 500 dernières durées par route (anneau), le nombre total
 * et les erreurs 5xx. Lu par `/admin/moteur`. Le coût par requête est une insertion dans un tableau.
 * Ce n'est pas une archive : un redéploiement remet à zéro, c'est voulu (on juge la version en ligne).
 */
import type { FastifyInstance } from 'fastify';

const TAILLE = 500;

interface Anneau {
  valeurs: number[];
  pos: number;
  total: number;
  erreurs: number;
}

const routes = new Map<string, Anneau>();
const depuis = new Date().toISOString();

export function mesurerLatence(app: FastifyInstance): void {
  app.addHook('onResponse', async (req, reply) => {
    const url = req.routeOptions?.url;
    // Ni les routes inconnues (balayages), ni le cron, ni la santé : ils fausseraient la lecture.
    if (!url || url.startsWith('/internal') || url === '/health') return;
    const cle = `${req.method} ${url}`;
    let a = routes.get(cle);
    if (!a) {
      if (routes.size > 400) return;
      a = { valeurs: [], pos: 0, total: 0, erreurs: 0 };
      routes.set(cle, a);
    }
    const ms = reply.elapsedTime;
    if (a.valeurs.length < TAILLE) a.valeurs.push(ms);
    else a.valeurs[a.pos] = ms;
    a.pos = (a.pos + 1) % TAILLE;
    a.total += 1;
    if (reply.statusCode >= 500) a.erreurs += 1;
  });
}

const centile = (tri: number[], p: number) => tri[Math.min(tri.length - 1, Math.floor((p / 100) * tri.length))] ?? 0;

export function statsLatence() {
  const lignes = [...routes.entries()].map(([route, a]) => {
    const tri = [...a.valeurs].sort((x, y) => x - y);
    return {
      route,
      total: a.total,
      erreurs: a.erreurs,
      p50: Math.round(centile(tri, 50)),
      p95: Math.round(centile(tri, 95)),
      p99: Math.round(centile(tri, 99)),
    };
  });
  const toutes = [...routes.values()].flatMap((a) => a.valeurs).sort((x, y) => x - y);
  return {
    depuis,
    global: { total: [...routes.values()].reduce((s, a) => s + a.total, 0), p50: Math.round(centile(toutes, 50)), p95: Math.round(centile(toutes, 95)), p99: Math.round(centile(toutes, 99)) },
    routes: lignes.filter((l) => l.total >= 3).sort((x, y) => y.p95 - x.p95).slice(0, 25),
  };
}
