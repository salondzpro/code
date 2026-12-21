/**
 * ÉVÉNEMENTS DE CONVERSION ENVOYÉS À META PAR LE SERVEUR (21 déc. 2026, plan growth étape 1).
 *
 * L'application est le site embarqué (Capacitor) : pas de SDK Meta à ajouter, pas de nouveau binaire.
 * Le serveur lit les faits en base (`growth_evenements`, migration 0085) et les envoie à l'API Conversions
 * de Meta, pour que les pubs s'optimisent sur de VRAIS pros et non sur des clics :
 *   - `CompleteRegistration` (custom_data.role = pro | client)
 *   - `salon_publie` (premier salon visible du pro)
 *   - `premier_rdv` (première réservation en ligne d'une vraie cliente)
 *
 * ÉTEINT tant que `META_DATASET_ID` et `META_CAPI_TOKEN` ne sont pas posés sur Render. À l'allumage, rien
 * n'est rattrapé : on part de l'instant présent (`app_settings` `meta_capi:depuis`, texte JSON).
 * Données envoyées : identifiant du compte, adresse e-mail et numéro, HACHÉS en SHA-256 (exigé par Meta
 * pour relier l'événement à la personne qui a vu la pub). À annoncer dans la politique de confidentialité
 * avant l'allumage. Jamais bloquant ; un échec réessaie au tick suivant (l'horodatage n'avance pas).
 */
import { createHash } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { db } from './supabase';

const CLE = 'meta_capi:depuis';
const VERSION = 'v21.0';
const NOMS: Record<string, string> = {
  inscription_pro: 'CompleteRegistration',
  inscription_client: 'CompleteRegistration',
  salon_publie: 'salon_publie',
  premier_rdv: 'premier_rdv',
};

interface Evenement {
  kind: string;
  user_id: string;
  salon_id: string | null;
  at: string;
  src: string;
  campagne: string;
}

const sha = (v: string) => createHash('sha256').update(v.trim().toLowerCase()).digest('hex');

export const metaActif = () => Boolean(process.env.META_DATASET_ID && process.env.META_CAPI_TOKEN);

async function lireDepuis(): Promise<string | null> {
  const r = await db.from('app_settings').select('value').eq('key', CLE).maybeSingle();
  if (!r.data?.value) return null;
  try {
    return JSON.parse(String(r.data.value)) as string;
  } catch {
    return null;
  }
}

async function ecrireDepuis(iso: string): Promise<void> {
  await db.from('app_settings').upsert({ key: CLE, value: JSON.stringify(iso), updated_at: new Date().toISOString() }, { onConflict: 'key' });
}

async function identite(userId: string): Promise<Record<string, string[]>> {
  const u: Record<string, string[]> = { external_id: [sha(userId)] };
  const a = await db.auth.admin.getUserById(userId).catch(() => null);
  const email = a?.data.user?.email;
  // Adresse interne d'un second compte (`…@alias…`) : ne dit rien à Meta.
  if (email && !email.includes('@alias')) u.em = [sha(email)];
  const p = await db.from('profiles').select('phone').eq('id', userId).maybeSingle();
  const tel = p.data?.phone?.replace(/\D/g, '');
  if (tel) u.ph = [sha(tel)];
  u.country = [sha('dz')];
  return u;
}

/** Envoie les faits apparus depuis le dernier passage. Rend le nombre d'événements acceptés par Meta. */
export async function envoyerEvenementsMeta(log: FastifyBaseLogger): Promise<number> {
  if (!metaActif()) return 0;
  const maintenant = new Date().toISOString();
  const depuis = await lireDepuis();
  if (!depuis) {
    await ecrireDepuis(maintenant);
    return 0;
  }
  const r = await db.rpc('growth_evenements', { p_depuis: depuis });
  if (r.error) throw r.error;
  const evs = ((r.data ?? []) as Evenement[]).filter((e) => e.at <= maintenant).slice(0, 200);
  if (!evs.length) {
    await ecrireDepuis(maintenant);
    return 0;
  }
  const data = [];
  for (const e of evs) {
    data.push({
      event_name: NOMS[e.kind] ?? e.kind,
      event_time: Math.floor(new Date(e.at).getTime() / 1000),
      // Même fait = même identifiant : Meta écarte un doublon si un tick renvoie le lot.
      event_id: `${e.kind}:${e.salon_id ?? e.user_id}`,
      action_source: 'website',
      event_source_url: e.kind.endsWith('client') ? 'https://salondz.com/' : 'https://salondz.com/pro',
      user_data: await identite(e.user_id),
      custom_data: {
        role: e.kind === 'inscription_client' ? 'client' : 'pro',
        source: e.src,
        ...(e.campagne ? { campagne: e.campagne } : {}),
      },
    });
  }
  const url = `https://graph.facebook.com/${VERSION}/${process.env.META_DATASET_ID}/events?access_token=${encodeURIComponent(process.env.META_CAPI_TOKEN!)}`;
  const rep = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}) }),
  });
  const corps = (await rep.json().catch(() => ({}))) as { events_received?: number; error?: { message?: string } };
  if (!rep.ok) {
    log.warn({ statut: rep.status, erreur: corps.error?.message }, 'meta: événements refusés');
    return 0;
  }
  // Lot plein : on avance jusqu'au dernier envoyé, le reste part au tick suivant.
  await ecrireDepuis(evs.length === 200 ? evs[evs.length - 1]!.at : maintenant);
  return corps.events_received ?? data.length;
}
