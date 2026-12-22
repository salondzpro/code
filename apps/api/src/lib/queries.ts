import type {
  Booking,
  BookingWithSalon,
  BookingWithStaff,
  SalonOwnerView,
  SalonPublic,
  BookingItem,
} from '@salondz/types';
import { db } from './supabase';
import { camelize, hm } from './mappers';
import { notFound, unwrap } from './errors';
import { mapSalon, SALON_COLUMNS } from '../plugins/auth';
import { maskSalonPhones } from './salonContact';

export const PHOTO_COLS = 'id, salon_id, url, sort_order, kind';
export const SERVICE_COLS =
  'id, salon_id, name, description, duration_minutes, price_da, category_id, group_name, is_active, sort_order, price_from, options';
export const STAFF_COLS =
  'id, salon_id, user_id, display_name, phone, avatar_url, is_active, sort_order, all_services, deleted_at';
export const STAFF_SELECT = `${STAFF_COLS}, staff_services(service_id)`;
export const HOURS_COLS = 'id, salon_id, day_of_week, opens_at, closes_at, is_closed';
export const BOOKING_COLS =
  'id, salon_id, client_id, staff_id, service_id, service_name, duration_minutes, price_da, starts_at, ends_at, status, source, client_name, client_phone, notes, cancelled_at, cancelled_by, cancellation_reason, cancellation_kind, client_reschedules, booked_by, booked_by_name, deposit_amount, deposit_status, deposit_proof_type, deposit_submitted_at, deposit_reviewed_at, deposit_reject_reason, reference_photo_path, second_reference_photo_path, price_from, options, created_at, updated_at';

export const SERVICE_PHOTO_COLS = 'id, url, sort_order';
const FULL_SALON_SELECT = `${SALON_COLUMNS}, salon_photos(${PHOTO_COLS}), services(${SERVICE_COLS}, service_photos(${SERVICE_PHOTO_COLS})), staff(${STAFF_SELECT}), opening_hours(${HOURS_COLS})`;

type Row = Record<string, unknown>;

function sortBy<T extends { sortOrder: number }>(arr: T[]): T[] {
  return [...arr].sort((a, b) => a.sortOrder - b.sortOrder);
}

function mapHours(rows: Row[]) {
  return camelize<SalonOwnerView['openingHours']>(rows)
    .map((h) => ({ ...h, opensAt: hm(h.opensAt), closesAt: hm(h.closesAt) }))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.opensAt.localeCompare(b.opensAt));
}

/** Membre + prestations affectées (staff_services). */
export function mapStaff(row: Row): SalonOwnerView['staff'][number] {
  const { staff_services, ...rest } = row as Row & {
    staff_services?: { service_id: string }[] | null;
  };
  return {
    ...camelize<SalonOwnerView['staff'][number]>(rest),
    serviceIds: (staff_services ?? []).map((x) => x.service_id),
  };
}

function composeSalon(row: Row): SalonOwnerView {
  const { salon_photos, services, staff, opening_hours, ...salonRow } = row as Row & {
    salon_photos: Row[];
    services: Row[];
    staff: Row[];
    opening_hours: Row[];
  };
  return {
    ...mapSalon(salonRow),
    photos: sortBy(
      camelize<SalonOwnerView['photos']>(salon_photos ?? []).filter((ph) => ph.kind !== 'work'),
    ),
    works: sortBy(
      camelize<SalonOwnerView['works']>(salon_photos ?? []).filter((ph) => ph.kind === 'work'),
    ),
    services: sortBy(
      (services ?? []).map((svc) => {
        const { service_photos, ...rest } = svc as Row & { service_photos?: Row[] | null };
        return {
          ...camelize<SalonOwnerView['services'][number]>(rest),
          photos: sortBy(
            camelize<{ id: string; url: string; sortOrder: number }[]>(service_photos ?? []),
          ),
        };
      }),
    ),
    // Membres SUPPRIMÉS (0058) : hors de l'équipe et de l'agenda ; leur nom reste sur l'historique.
    staff: sortBy((staff ?? []).filter((m) => !m.deleted_at).map((m) => mapStaff(m))),
    openingHours: mapHours(opening_hours ?? []),
  };
}

/** Vue propriétaire complète (inclut inactifs). */
export async function loadOwnerView(salonId: string): Promise<SalonOwnerView> {
  const res = await db.from('salons').select(FULL_SALON_SELECT).eq('id', salonId).maybeSingle();
  return composeSalon(unwrap(res, 'Salon') as Row);
}

/** Vue publique (services/staff actifs uniquement). Retourne null si absent. */
/** `ownerId` est renvoyé pour le contrôle d'accès de la route, qui le retire de la réponse publique. */
export async function loadPublicBySlug(
  slug: string,
): Promise<(SalonPublic & { ownerId: string; isVisible: boolean }) | null> {
  const res = await db
    .from('salons')
    .select(`${FULL_SALON_SELECT}, is_visible`)
    .eq('slug', slug)
    .eq('services.is_active', true)
    .eq('staff.is_active', true)
    .maybeSingle();
  if (res.error) throw res.error;
  if (!res.data) return null;
  const full = composeSalon(res.data as Row);
  return {
    ...full,
    // Visible = publié par le pro ET non masqué par la plateforme (colonne calculée, migration
    // 0045). Elle sert au contrôle d'accès de la route, qui la retire ensuite de la réponse.
    isVisible: (res.data as Row).is_visible === true,
    staff: full.staff.map((s) => ({
      id: s.id,
      displayName: s.displayName,
      avatarUrl: s.avatarUrl,
    })),
  };
}

export function mapBooking(row: Row): Booking {
  return camelize<Booking>(row);
}

export function mapBookingWithStaff(row: Row): BookingWithStaff {
  const { staff, booking_items, ...rest } = row as Row & {
    staff: Row | null;
    booking_items?: Row[] | null;
  };
  return {
    ...mapBooking(rest),
    staff: staff ? camelize(staff) : null,
    items: mapItems(booking_items),
  };
}

function mapItems(rows: Row[] | null | undefined): BookingItem[] {
  return (rows ?? [])
    .map((r) => camelize<BookingItem>(r))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function mapBookingWithSalon(row: Row): BookingWithSalon {
  const { staff, salons, booking_items, reviews, ...rest } = row as Row & {
    staff: Row | null;
    salons: Row;
    booking_items?: Row[] | null;
    reviews?: { rating: number }[] | { rating: number } | null;
  };
  // `reviews.booking_id` est unique : PostgREST renvoie un objet ou un tableau d'un élément selon la version.
  const review = Array.isArray(reviews) ? reviews[0] : reviews;
  return {
    ...mapBooking(rest),
    salon: camelize(salons),
    staff: staff ? camelize(staff) : null,
    items: mapItems(booking_items),
    reviewRating: review?.rating ?? null,
  };
}

export const BOOKING_ITEM_COLS =
  'id, service_id, service_name, duration_minutes, price_da, sort_order';
export const BOOKING_WITH_SALON_SELECT = `${BOOKING_COLS}, salons!inner(id, slug, name, city, cover_url, logo_url, address, cancel_min_hours, allow_client_reschedule, phone), staff(id, display_name), booking_items(${BOOKING_ITEM_COLS}), reviews(rating)`;
export const BOOKING_WITH_STAFF_SELECT = `${BOOKING_COLS}, staff(id, display_name), booking_items(${BOOKING_ITEM_COLS})`;

export async function getBookingWithSalon(id: string): Promise<BookingWithSalon> {
  const res = await db
    .from('bookings')
    .select(BOOKING_WITH_SALON_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (res.error) throw res.error;
  if (!res.data) throw notFound('Réservation');
  // Numéro du salon : seulement si le professionnel l'a choisi (26 nov. 2026, `lib/salonContact.ts`).
  return (await maskSalonPhones([mapBookingWithSalon(res.data as Row)]))[0]!;
}

export async function getBookingWithStaff(id: string): Promise<BookingWithStaff> {
  const res = await db
    .from('bookings')
    .select(BOOKING_WITH_STAFF_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (res.error) throw res.error;
  if (!res.data) throw notFound('Réservation');
  return mapBookingWithStaff(res.data as Row);
}
