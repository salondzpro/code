/**
 * PHOTO D'EXEMPLE d'une réservation (22 déc. 2026, migration 0086) : ce que les routes client et pro
 * partagent. Seau privé `references`, chemin `<rendez-vous>/<aléa>.<ext>`, déposé par adresse d'envoi
 * signée et lu par adresse signée de 10 minutes. Aucun fichier n'est public.
 */
import { REFERENCE_PHOTO_TTL_DAYS, STORAGE_BUCKETS } from '@salondz/constants';
import { db } from './supabase';
import { parLots } from './parLots';
import { badRequest, notFound } from './errors';

const seau = () => db.storage.from(STORAGE_BUCKETS.references);
const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

export async function urlEnvoiPhoto(bookingId: string, type: string): Promise<{ path: string; token: string }> {
  const path = `${bookingId}/${crypto.randomUUID()}.${EXT[type] ?? 'webp'}`;
  const r = await seau().createSignedUploadUrl(path);
  if (r.error) throw r.error;
  return { path, token: r.data.token };
}

/** Rattache la photo au rendez-vous, après avoir vérifié que le fichier est bien arrivé sous CE rendez-vous. */
export async function enregistrerPhoto(bookingId: string, path: string, place: 1 | 2): Promise<void> {
  const name = path.slice(bookingId.length + 1);
  if (!path.startsWith(`${bookingId}/`) || !/^[\w-]+\.(webp|jpg|png)$/.test(name))
    throw badRequest('BAD_PHOTO', 'Photo introuvable : renvoyez-la.');
  const listed = await seau().list(bookingId, { search: name, limit: 1 });
  if (listed.error) throw listed.error;
  if (!listed.data?.some((o) => o.name === name)) throw badRequest('BAD_PHOTO', 'La photo n’est pas arrivée : renvoyez-la.');
  const up = await db.from('bookings').update(place === 2 ? { second_reference_photo_path: path } : { reference_photo_path: path }).eq('id', bookingId);
  if (up.error) throw up.error;
}

async function photoSignee(path: string): Promise<string> {
  const r = await seau().createSignedUrl(path, 600);
  if (r.error) throw r.error;
  return r.data.signedUrl;
}

/** Adresses des photos du rendez-vous, dans l'ordre. `url` (la première) reste pour les applications déjà installées. */
export async function photosSignees(b: { referencePhotoPath?: string | null; secondReferencePhotoPath?: string | null }): Promise<{ url: string; urls: string[] }> {
  const paths = [b.referencePhotoPath, b.secondReferencePhotoPath].filter((p): p is string => !!p);
  if (!paths.length) throw notFound('Photo');
  const urls = await Promise.all(paths.map(photoSignee));
  return { url: urls[0]!, urls };
}

export async function effacerPhotos(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const r = await seau().remove(paths);
  if (r.error) throw r.error;
}

type Ligne = { id: string; reference_photo_path: string; second_reference_photo_path: string | null };

async function effacerLignes(rows: Ligne[]): Promise<void> {
  if (!rows.length) return;
  await effacerPhotos(rows.flatMap((r) => [r.reference_photo_path, r.second_reference_photo_path]).filter((p): p is string => !!p));
  const up = await parLots(rows.map((r) => r.id), (lot) => db.from('bookings').update({ reference_photo_path: null, second_reference_photo_path: null }).in('id', lot));
  if (up.error) throw up.error;
}

/** Compte supprimé : les photos de ses rendez-vous (pris pour soi ou pour quelqu'un d'autre) partent avec lui. */
export const effacerPhotosDuCompte = (uid: string) => effacerToutes(`client_id.eq.${uid},booked_by.eq.${uid}`);
/** Salon supprimé : ses rendez-vous disparaissent en cascade, leurs photos aussi. */
export const effacerPhotosDuSalon = (salonId: string) => effacerToutes(`salon_id.eq.${salonId}`);

async function effacerToutes(filtre: string): Promise<void> {
  for (;;) {
    const r = await db
      .from('bookings')
      .select('id, reference_photo_path, second_reference_photo_path')
      .or(filtre)
      .not('reference_photo_path', 'is', null)
      .limit(100);
    if (r.error) throw r.error;
    await effacerLignes(r.data as Ligne[]);
    if (r.data.length < 100) return;
  }
}

/** Cron : 100 photos au plus par passage, celles dont le rendez-vous est passé depuis `REFERENCE_PHOTO_TTL_DAYS`. */
export async function purgerPhotos(): Promise<void> {
  const r = await db
    .from('bookings')
    .select('id, reference_photo_path, second_reference_photo_path')
    .not('reference_photo_path', 'is', null)
    .lt('ends_at', new Date(Date.now() - REFERENCE_PHOTO_TTL_DAYS * 86_400_000).toISOString())
    .limit(100);
  if (r.error) throw r.error;
  await effacerLignes(r.data as Ligne[]);
}
