/**
 * Routeur de la démonstration : les mêmes chemins, formes et codes d'erreur que l'API Salon DZ, servis
 * depuis le monde en mémoire (`world.ts`). Chaque appel fait d'abord avancer le monde (`advance`), puis
 * répond. Les règles métier (délais, horizon, créneau pris, anti-abus, transitions) sont reprises de
 * l'API et des fonctions SQL pour que la démonstration se comporte comme la vraie application.
 */
import {
  CANCEL_ABUSE_WINDOW_DAYS,
  CATEGORIES,
  categoriesForMarket,
  BOOKING_GUARD_DEFAULT,
  cleanBookingGuard,
  type BookingGuard,
  CLIENT_CANCEL_MIN_HOURS,
  LATE_TOLERANCE_MINUTES,
  MAX_CLIENT_RESCHEDULES,
  RESCHEDULE_MAX_DAYS_AFTER,
  rescheduleMinHours,
  MAX_SERVICES_PER_SALON,
  MAX_STAFF_PER_SALON,
  MAX_UPCOMING_BOOKINGS_PER_CLIENT,
  NO_SHOW_ABUSE_MAX,
  NO_SHOW_ABUSE_WINDOW_DAYS,
  SLOT_ALERT_MAX_PER_CLIENT,
  WILAYAS,
  phoneKey,
  addDaysToKey,
  categoryLabel,
  dayOfWeekFromKey,
  isLate,
  localDateTimeToISO,
  toLocalDateKey,
  REVIEW_PROBLEM_MAX_RATING,
  REVIEW_SUMMARY_MIN_REVIEWS,
  reviewEditDaysLeft,
  DEFAULT_LABEL_SETTINGS,
  normalizeLabelSocials,
  nettoyerCompte,
  reseauAffiche,
  type ReseauPage,
  type ReseauxPro,
  normalizeLabelStyle,
  PENDING_REQUEST_TTL_HOURS,
  depositFor,
  loyaltyCloseness,
  themeActif,
  loyaltyDiscount,
  loyaltyReward,
  loyaltyState,
  normalizeLoyalty,
  promoValid,
  promoActive,
  promoDiscount,
  promoLabel,
  creditBalance,
  type ServicePromo,
  type CreditFile,
  type LoyaltyProgram,
  isRootSlug,
  slugifier,
} from '@salondz/constants';
import type { DepositAccount, DepositSettings } from '@salondz/types';
import type { Booking, BookingOrigin, BookingWithSalon, BookingWithStaff, OutsideBooking, SalonOwnerView, SalonPublic, Service, Staff, StaffHour, TimeBlock } from '@salondz/types';
import { availableSlots, clientKeyOf, clientStanding, concerns, dashboardStats, daysUntilMax, hm, nextAvailability, proClients, statsRange, summary, unaccent } from './engine';
import { advance, bookingRow, fmtWhen, getWorld, notify, onBookingChange, refreshRating, resetWorld, saveWorld, uid, type DemoProfile, type World } from './world';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
const bad = (code: string, msg: string, details?: unknown) => new HttpError(400, code, msg, details);
const conflict = (code: string, msg: string, details?: unknown) => new HttpError(409, code, msg, details);
const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what} introuvable.`);
const unauthorized = () => new HttpError(401, 'UNAUTHORIZED', 'Connectez-vous pour continuer.');

export interface Ctx {
  w: World;
  user: DemoProfile | null;
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
  now: number;
}
export interface Result {
  status: number;
  body?: unknown;
}
type Handler = (c: Ctx, p: Record<string, string>) => Result;
interface Route {
  m: string;
  re: RegExp;
  keys: string[];
  h: Handler;
}
const routes: Route[] = [];
function on(m: string, pattern: string, h: Handler) {
  const keys: string[] = [];
  const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_m, k: string) => {
    keys.push(k);
    return '([^/]+)';
  }) + '$');
  routes.push({ m, re, keys, h });
}
const ok = (body: unknown): Result => ({ status: 200, body });
const created = (body: unknown): Result => ({ status: 201, body });
const none = (): Result => ({ status: 204 });
const num = (v: string | null, d: number) => (v == null || v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const page = <T,>(items: T[], offset: number, limit: number) => ({ items: items.slice(offset, offset + limit), nextCursor: offset + limit < items.length ? String(offset + limit) : null });

// ---------------------------------------------------------------------------------------------
// Aides
// ---------------------------------------------------------------------------------------------
const requireUser = (c: Ctx): DemoProfile => {
  if (!c.user) throw unauthorized();
  return c.user;
};
const ownedSalon = (c: Ctx): SalonOwnerView => {
  const u = requireUser(c);
  const s = c.w.salons.find((x) => x.ownerId === u.id);
  if (!s) throw new HttpError(404, 'NO_SALON', "Vous n'avez pas encore de salon.");
  return s;
};
const salonById = (w: World, id: string) => w.salons.find((s) => s.id === id);
const staffPick = (s: SalonOwnerView, id: string | null | undefined) => (id ? s.staff.find((x) => x.id === id && x.isActive) ?? null : null);

function withSalon(w: World, b: Booking): BookingWithSalon {
  const s = salonById(w, b.salonId)!;
  const st = s.staff.find((x) => x.id === b.staffId);
  const review = w.reviews.find((r) => r.bookingId === b.id);
  return {
    ...b,
    salon: { id: s.id, slug: s.slug, name: s.name, city: s.city, coverUrl: s.coverUrl, logoUrl: s.logoUrl, phone: s.phone, address: s.address, cancelMinHours: s.cancelMinHours, allowClientReschedule: s.allowClientReschedule },
    staff: st ? { id: st.id, displayName: st.displayName } : null,
    items: [],
    reviewRating: review?.rating ?? null,
  };
}
function withStaff(w: World, b: Booking): BookingWithStaff {
  const s = salonById(w, b.salonId)!;
  const st = s.staff.find((x) => x.id === b.staffId);
  return { ...b, staff: st ? { id: st.id, displayName: st.displayName } : null, items: [] };
}
const publicView = (s: SalonOwnerView): SalonPublic => {
  const { ownerId: _o, ...rest } = s;
  return { ...rest, services: s.services.filter((x) => x.isActive), staff: s.staff.filter((x) => x.isActive).map((x) => ({ id: x.id, displayName: x.displayName, avatarUrl: x.avatarUrl })) };
};
const touch = (w: World, s: SalonOwnerView) => {
  s.updatedAt = new Date().toISOString();
  saveWorld();
  return s;
};

function syncCategories(s: SalonOwnerView) {
  const ids = [...new Set(s.services.filter((x) => x.isActive).map((x) => x.categoryId).filter((x): x is string => !!x))].sort();
  if (ids.length) s.categoryIds = ids;
}

/** Rendez-vous à venir hors des plages données (port de `bookingsOutsideHours`). */
function outsideHours(w: World, salonId: string, ranges: { dayOfWeek: number; start: string; end: string }[], staffId?: string, now = Date.now()): OutsideBooking[] {
  const nowI = new Date(now).toISOString();
  return w.bookings
    .filter((b) => b.salonId === salonId && (b.status === 'pending' || b.status === 'confirmed') && b.startsAt >= nowI && (!staffId || b.staffId === staffId))
    .filter((b) => {
      const key = toLocalDateKey(new Date(b.startsAt));
      const dow = dayOfWeekFromKey(key);
      const s = hm(b.startsAt);
      const endKey = toLocalDateKey(new Date(b.endsAt));
      const e = endKey !== key || hm(b.endsAt) === '00:00' ? '24:00' : hm(b.endsAt);
      return !ranges.some((r) => r.dayOfWeek === dow && r.start.slice(0, 5) <= s && e <= r.end.slice(0, 5));
    })
    .map((b) => ({ id: b.id, clientName: b.clientName, serviceName: b.serviceName, startsAt: b.startsAt }));
}

function standingMessage(c: Ctx, salonId: string) {
  const u = requireUser(c);
  const standing = clientStanding(c.w, { id: u.id, phone: u.phone }, c.now);
  const blocked = c.w.blocked.some((x) => x.salonId === salonId && ((x.clientId && x.clientId === u.id) || (x.phone && x.phone === u.phone)));
  let message: string | null = null;
  if (blocked) message = "Ce salon n'accepte pas vos réservations en ligne. Contactez-le directement.";
  else if (standing.suspendedUntil) {
    const why = standing.noShows >= NO_SHOW_ABUSE_MAX ? `${standing.noShows} absences signalées en ${NO_SHOW_ABUSE_WINDOW_DAYS} jours` : `${standing.cancellations} annulations en ${CANCEL_ABUSE_WINDOW_DAYS} jours`;
    message = `Réservation en ligne suspendue jusqu'au ${fmtWhen(standing.suspendedUntil)} (${why}).`;
  }
  return { ...standing, blocked, canBook: message === null, message };
}

/** Le créneau est-il libre pour ce membre (ou pour n'importe lequel) ? Renvoie le membre retenu. */
function pickStaffFor(w: World, s: SalonOwnerView, startsAt: string, duration: number, staffId: string | null | undefined, serviceIds: string[] | undefined, enforce: boolean, exclude?: string, now = Date.now()): Staff {
  const key = toLocalDateKey(new Date(startsAt));
  const slots = availableSlots(w, s, key, duration, { staffId: staffId ?? undefined, serviceIds, enforceLeadTime: enforce, excludeBookingId: exclude, now });
  const wanted = new Date(startsAt).toISOString();
  const slot = slots.find((x) => x.startsAt === wanted);
  if (!slot) {
    // Diagnostic fidèle à la base : hors horaires, ou simplement pris.
    const dow = dayOfWeekFromKey(key);
    const open = s.openingHours.some((h) => h.dayOfWeek === dow && !h.isClosed && h.opensAt <= hm(startsAt) && hm(startsAt) < h.closesAt);
    if (!open) throw conflict('OUTSIDE_OPENING_HOURS', 'Le salon est fermé à cet horaire.');
    throw conflict(staffId ? 'STAFF_UNAVAILABLE' : 'SLOT_TAKEN', staffId ? "Ce membre n'est pas disponible à cet horaire." : 'Ce créneau vient d’être pris. Choisissez-en un autre.');
  }
  const id = staffId && slot.staffIds.includes(staffId) ? staffId : slot.staffIds[0]!;
  return s.staff.find((x) => x.id === id)!;
}

const setStatus = (w: World, b: Booking, patch: Partial<Booking>) => {
  const before = { ...b };
  Object.assign(b, patch, { updatedAt: new Date().toISOString() });
  onBookingChange(w, before, b);
  saveWorld();
};

// ---------------------------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------------------------
on('GET', '/categories', () => ok(CATEGORIES.filter((c) => !c.legacy).map((c) => ({ id: c.id, labelFr: c.labelFr, labelAr: c.labelAr, icon: c.icon, sortOrder: c.sortOrder, market: c.market }))));
on('GET', '/wilayas', () => ok(WILAYAS));

const published = (w: World) => w.salons.filter((s) => s.isPublished);
const matchGender = (s: SalonOwnerView, g: string | null) => !g || s.genderTarget === g || s.genderTarget === 'unisex';

on('GET', '/salons/cities', (c) => {
  const q = c.query;
  const gender = q.get('gender');
  const wilaya = q.get('wilaya');
  const text = q.get('q') ? unaccent(q.get('q')!) : '';
  const map = new Map<string, { city: string; parentCity: string | null; wilayaCode: number; salonCount: number; distanceKm: number | null }>();
  for (const s of published(c.w)) {
    if (!matchGender(s, gender) || (wilaya && s.wilayaCode !== Number(wilaya))) continue;
    const city = s.zone ?? s.city;
    if (text && !unaccent(city).includes(text) && !unaccent(s.city).includes(text)) continue;
    const cur = map.get(city) ?? { city, parentCity: s.zone && s.zone !== s.city ? 'Alger' : null, wilayaCode: s.wilayaCode, salonCount: 0, distanceKm: null };
    cur.salonCount++;
    map.set(city, cur);
  }
  return ok({ items: [...map.values()].sort((a, b) => b.salonCount - a.salonCount || a.city.localeCompare(b.city)) });
});

on('GET', '/salons/suggest', (c) => {
  const text = unaccent(c.query.get('q') ?? '');
  const gender = c.query.get('gender');
  const list = published(c.w).filter((s) => matchGender(s, gender));
  const salons = list
    .filter((s) => unaccent(s.name).includes(text))
    .slice(0, 5)
    .map((s) => ({ id: s.id, slug: s.slug, name: s.name, city: s.city, zone: s.zone, wilayaCode: s.wilayaCode, logoUrl: s.logoUrl, coverUrl: s.coverUrl, ratingAvg: s.ratingAvg, ratingCount: s.ratingCount, categoryId: s.categoryIds[0] ?? null }));
  const svc = new Map<string, { salonCount: number; minPriceDa: number | null }>();
  for (const s of list)
    for (const x of s.services.filter((v) => v.isActive && unaccent(v.name).includes(text))) {
      const cur = svc.get(x.name) ?? { salonCount: 0, minPriceDa: null };
      cur.salonCount++;
      cur.minPriceDa = cur.minPriceDa == null ? x.priceDa : Math.min(cur.minPriceDa, x.priceDa);
      svc.set(x.name, cur);
    }
  const places = new Map<string, { city: string; parentCity: string | null; wilayaCode: number; salonCount: number }>();
  for (const s of list) {
    const city = s.zone ?? s.city;
    if (!unaccent(city).includes(text)) continue;
    const cur = places.get(city) ?? { city, parentCity: s.zone && s.zone !== s.city ? 'Alger' : null, wilayaCode: s.wilayaCode, salonCount: 0 };
    cur.salonCount++;
    places.set(city, cur);
  }
  const cats = categoriesForMarket(gender === 'women' ? 'women' : 'men')
    .filter((x) => text.length >= 2 && unaccent(x.labelFr).includes(text))
    .slice(0, 3)
    .map((x) => ({ id: x.id, label: x.labelFr, salonCount: list.filter((s) => s.categoryIds.includes(x.id)).length }))
    .filter((x) => x.salonCount > 0);
  return ok({ categories: cats, salons, services: [...svc.entries()].slice(0, 6).map(([name, v]) => ({ name, ...v })), places: [...places.values()].slice(0, 5) });
});

on('GET', '/salons', (c) => {
  const q = c.query;
  const gender = q.get('gender');
  const wilaya = q.get('wilaya');
  const city = q.get('city') ? unaccent(q.get('city')!) : null;
  const category = q.get('category');
  const text = q.get('q') ? unaccent(q.get('q')!) : '';
  const lat = q.get('lat') ? Number(q.get('lat')) : null;
  const lng = q.get('lng') ? Number(q.get('lng')) : null;
  const radius = q.get('radiusKm') ? Number(q.get('radiusKm')) : null;
  const sort = q.get('sort') ?? 'relevance';
  const availableToday = ['1', 'true'].includes(q.get('availableToday') ?? '');
  const ratingMin = q.get('ratingMin') ? Number(q.get('ratingMin')) : null;
  const limit = num(q.get('limit'), 20);
  const offset = num(q.get('offset'), 0);
  const today = toLocalDateKey(new Date(c.now));
  const origin = lat != null && lng != null ? { lat, lng } : undefined;
  let items = published(c.w)
    .filter((s) => matchGender(s, gender))
    .filter((s) => !wilaya || s.wilayaCode === Number(wilaya))
    .filter((s) => !city || unaccent(s.city) === city || unaccent(s.zone ?? '') === city)
    .filter((s) => !category || s.categoryIds.includes(category))
    .filter((s) => !text || unaccent(`${s.name} ${s.city} ${s.zone ?? ''}`).includes(text) || s.services.some((v) => v.isActive && unaccent(v.name).includes(text)))
    .filter((s) => ratingMin == null || (s.ratingCount > 0 && s.ratingAvg >= ratingMin))
    .map((s) => summary(c.w, s, origin, c.now))
    .filter((s) => radius == null || s.distanceKm == null || s.distanceKm <= radius)
    .filter((s) => !availableToday || s.nextAvailable?.date === today);
  const rank = (s: ReturnType<typeof summary>) => (s.nextSlots.length ? 0 : s.nextAvailable ? 1 : 2);
  items = items.sort((a, b) => {
    if (sort === 'rating') return b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount;
    if (sort === 'price_asc') return (a.minPriceDa ?? 1e9) - (b.minPriceDa ?? 1e9);
    if (sort === 'price_desc') return (b.minPriceDa ?? -1) - (a.minPriceDa ?? -1);
    return rank(a) - rank(b) || (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9) || b.ratingAvg - a.ratingAvg;
  });
  const p = page(items, offset, limit);
  return ok({ ...p, total: items.length });
});

on('GET', '/salons/:slug', (c, p) => {
  const s = c.w.salons.find((x) => x.slug === p.slug);
  if (!s) throw notFound('Salon');
  if (!s.isPublished && c.user?.id !== s.ownerId) throw notFound('Salon');
  return ok(publicView(s));
});

on('GET', '/salons/:id/availability', (c, p) => {
  const s = salonById(c.w, p.id!);
  if (!s) throw notFound('Salon');
  if (!s.isPublished && c.user?.id !== s.ownerId) throw notFound('Salon');
  const ids = [...(c.query.get('serviceIds')?.split(',') ?? []), ...(c.query.get('serviceId') ? [c.query.get('serviceId')!] : [])].filter((v, i, a) => a.indexOf(v) === i);
  const services = ids.map((id) => s.services.find((x) => x.id === id && x.isActive)).filter((x): x is Service => !!x);
  if (services.length !== ids.length) throw bad('SERVICE_INACTIVE', "Ce service n'est plus proposé.");
  const duration = services.reduce((a, x) => a + x.durationMinutes, 0);
  const date = c.query.get('date')!;
  const staffId = c.query.get('staffId') ?? undefined;
  const slots = availableSlots(c.w, s, date, duration, { staffId, serviceIds: ids, enforceLeadTime: true, now: c.now });
  const nextAvailable = slots.length ? null : nextAvailability(c.w, s, duration, date, daysUntilMax(s), { staffId, serviceIds: ids, enforceLeadTime: true, now: c.now });
  return ok({ salonId: s.id, serviceId: ids[0]!, serviceIds: ids, date, slotIntervalMinutes: s.slotIntervalMinutes, durationMinutes: duration, slots, nextAvailable });
});

on('GET', '/salons/:id/trust', (c, p) => {
  const honored = c.w.bookings.filter((b) => b.salonId === p.id && b.status === 'completed' && b.source === 'online').length;
  return ok({ honored, noIssue: honored > 0 && !c.w.reviews.some((r) => r.salonId === p.id && r.rating <= REVIEW_PROBLEM_MAX_RATING) });
});
on('GET', '/salons/:id/reviews', (c, p) => {
  const limit = num(c.query.get('limit'), 20);
  const offset = num(c.query.get('offset'), 0);
  const sort = c.query.get('sort') ?? 'best';
  const rows = c.w.reviews
    .filter((r) => r.salonId === p.id)
    .sort((a, b) => (sort === 'best' ? b.rating - a.rating : 0) || b.createdAt.localeCompare(a.createdAt))
    .map((r) => {
      const b = c.w.bookings.find((x) => x.id === r.bookingId);
      return { id: r.id, rating: r.rating, comment: r.comment, createdAt: r.createdAt, authorName: r.authorName, reply: r.reply ?? null, repliedAt: r.repliedAt ?? null, serviceId: b?.serviceId ?? null, serviceName: b?.serviceName ?? null };
    });
  return ok(page(rows, offset, limit));
});
// Synthèse des avis : pas d'IA en démonstration, une phrase composée d'après les prestations les plus
// notées, sous le même seuil que le serveur.
on('GET', '/salons/:id/reviews/summary', (c, p) => {
  const commentes = c.w.reviews.filter((r) => r.salonId === p.id && r.comment?.trim());
  if (commentes.length < REVIEW_SUMMARY_MIN_REVIEWS) return ok({ summary: null });
  const parService = new Map<string, number>();
  for (const r of commentes) {
    const name = c.w.bookings.find((x) => x.id === r.bookingId)?.serviceName;
    if (name) parService.set(name, (parService.get(name) ?? 0) + 1);
  }
  const top = [...parService.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
  const locale = c.query.get('locale') ?? 'fr';
  const quoi = top.join(locale === 'ar' ? ' و' : locale === 'en' ? ' and ' : ' et ');
  const summary =
    locale === 'ar'
      ? `يُشاد به خاصةً في ${quoi}: عمل متقن واستقبال ودود والتزام بالمواعيد.`
      : locale === 'en'
        ? `Praised above all for ${quoi}: careful work, warm welcome, on time.`
        : `Salué surtout pour ${quoi} : travail soigné, accueil chaleureux, ponctuel.`;
  return ok({ summary });
});

// ---------------------------------------------------------------------------------------------
// Moi
// ---------------------------------------------------------------------------------------------
on('GET', '/me', (c) => {
  const u = requireUser(c);
  const s = c.w.salons.find((x) => x.ownerId === u.id);
  const { email: _e, ...profile } = u;
  return ok({ profile, salon: s ? { id: s.id, slug: s.slug, name: s.name, isPublished: s.isPublished } : null, standing: u.role === 'client' ? clientStanding(c.w, { id: u.id, phone: u.phone }, c.now) : null });
});
on('GET', '/me/booking-standing/:salonId', (c, p) => ok(standingMessage(c, p.salonId!)));
on('PATCH', '/me', (c) => {
  const u = requireUser(c);
  const b = c.body as Partial<DemoProfile>;
  if (b.phone && b.phone !== u.phone && u.phone && c.w.bookings.some((x) => x.clientId === u.id))
    throw conflict('PHONE_LOCKED', 'Votre numéro est lié à vos rendez-vous : écrivez à support@salondz.com pour le modifier.');
  for (const k of ["fullName", "phone", "gender", "locale", "avatarUrl", "market", "remindersEnabled", "notifyConfirmations"] as const) if (k in b) (u as unknown as Record<string, unknown>)[k] = b[k];
  saveWorld();
  const { email: _e, ...profile } = u;
  return ok(profile);
});
on('POST', '/me/role', (c) => {
  const u = requireUser(c);
  u.role = c.body.role as 'client' | 'pro';
  saveWorld();
  const { email: _e, ...profile } = u;
  return ok(profile);
});
on('POST', '/me/push-tokens', () => none());
// Démonstration : le signalement d'un avis est accepté sans rien envoyer (comme tout le reste de la démonstration).
on('POST', '/reviews/:id/report', () => none());
// Visite de page (compteur anonyme) : rien à compter dans un monde de démonstration.
on('POST', '/salons/:id/view', () => none());
on('DELETE', '/me/push-tokens/:token', () => none());
on('POST', '/push-tokens/forget', () => none());
// La démonstration n'enregistre aucun appareil : le site se comporte comme pour un compte sans application.
on('GET', '/me/push-devices', () => ok({ app: 0, web: 0 }));
on('POST', '/me/push-test', () => ok({ devices: [] }));
// Étiquettes : en démonstration, tous les modèles sont proposés (réglage d'origine de la plateforme).
on('GET', '/me/label-settings', () => ok(DEFAULT_LABEL_SETTINGS));
on('GET', '/me/notifications', (c) => {
  const u = requireUser(c);
  const limit = num(c.query.get('limit'), 30);
  const cursor = num(c.query.get('cursor'), 0);
  const mine = c.w.notifications.filter((n) => n.userId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return ok({ ...page(mine, cursor, limit), unreadCount: mine.filter((n) => !n.readAt).length });
});
on('POST', '/me/notifications/read', (c) => {
  const u = requireUser(c);
  const ids = c.body.ids as string[] | undefined;
  const bookingId = c.body.bookingId as string | undefined;
  const now = new Date().toISOString();
  for (const n of c.w.notifications)
    if (n.userId === u.id && !n.readAt && (!ids?.length || ids.includes(n.id)) && (!bookingId || n.bookingId === bookingId)) n.readAt = now;
  saveWorld();
  return none();
});
on('POST', '/me/notifications/clear', (c) => {
  const u = requireUser(c);
  const all = c.body.scope === 'all';
  const before = c.w.notifications.length;
  c.w.notifications = c.w.notifications.filter((n) => n.userId !== u.id || (!all && !n.readAt));
  saveWorld();
  return ok({ deleted: before - c.w.notifications.length });
});
on('GET', '/me/stats', (c) => {
  const u = requireUser(c);
  return ok({
    bookings: c.w.bookings.filter((b) => b.clientId === u.id && b.status !== 'cancelled').length,
    favorites: c.w.favorites.filter((f) => f.userId === u.id).length,
    reviews: c.w.reviews.filter((r) => r.clientId === u.id).length,
  });
});
on('GET', '/me/favorites', (c) => {
  const u = requireUser(c);
  const items = c.w.favorites
    .filter((f) => f.userId === u.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((f) => salonById(c.w, f.salonId))
    .filter((s): s is SalonOwnerView => !!s && s.isPublished)
    .map((s) => summary(c.w, s, undefined, c.now));
  return ok({ items });
});
on('PUT', '/me/favorites/:salonId', (c, p) => {
  const u = requireUser(c);
  if (!c.w.favorites.some((f) => f.userId === u.id && f.salonId === p.salonId)) c.w.favorites.push({ userId: u.id, salonId: p.salonId!, createdAt: new Date().toISOString() });
  saveWorld();
  return none();
});
on('DELETE', '/me/favorites/:salonId', (c, p) => {
  const u = requireUser(c);
  c.w.favorites = c.w.favorites.filter((f) => !(f.userId === u.id && f.salonId === p.salonId));
  saveWorld();
  return none();
});
// Carnet « Mes contacts » (démonstration : en mémoire, par appareil et par compte).
type DemoContact = { id: string; displayName: string; customName: string | null; phones: string[]; emails: string[]; source: 'device' | 'manual'; importedAt: string; createdAt: string };
const demoContacts = new Map<string, DemoContact[]>();
on('GET', '/me/contacts', (c) => {
  const u = requireUser(c);
  return ok({ items: demoContacts.get(u.id) ?? [] });
});
on('PUT', '/me/contacts', (c) => {
  const u = requireUser(c);
  const src = Array.isArray(c.body.contacts) ? (c.body.contacts as Array<Record<string, unknown>>) : [];
  const mode = c.body.mode === 'merge' || c.body.mode === 'mirror' ? c.body.mode : 'replace';
  const now = new Date().toISOString();
  const cur = demoContacts.get(u.id) ?? [];
  const keys = (ps: string[]) => ps.map((p) => phoneKey(p)).filter((k): k is string => k !== null);
  const used = new Set<string>();
  const next: DemoContact[] = [...cur];
  for (const x of src) {
    const phones = Array.isArray(x.phones) ? (x.phones as string[]) : [];
    const k = keys(phones);
    const hit = next.find((e) => !used.has(e.id) && (k.length ? keys(e.phones).some((y) => k.includes(y)) : !e.phones.length && e.displayName.toLowerCase() === String(x.name ?? '').toLowerCase()));
    if (hit) {
      used.add(hit.id);
      if (x.source !== 'manual') Object.assign(hit, { displayName: String(x.name ?? ''), phones, emails: Array.isArray(x.emails) ? (x.emails as string[]) : [], source: 'device' as const, importedAt: now });
    } else {
      const id = `dc-${uid()}`;
      used.add(id);
      next.push({ id, displayName: String(x.name ?? ''), customName: null, phones, emails: Array.isArray(x.emails) ? (x.emails as string[]) : [], source: x.source === 'manual' ? 'manual' : 'device', importedAt: now, createdAt: now });
    }
  }
  const kept = mode === 'merge' ? next : next.filter((e) => used.has(e.id) || (mode === 'mirror' && e.source === 'manual'));
  demoContacts.set(u.id, kept);
  return ok({ count: src.length });
});
on('PATCH', '/me/contacts/:id', (c, p) => {
  const u = requireUser(c);
  const one = (demoContacts.get(u.id) ?? []).find((x) => x.id === p.id);
  if (!one) throw notFound('Contact');
  const v = typeof c.body.customName === 'string' ? c.body.customName.trim() : '';
  one.customName = v || null;
  return none();
});
on('POST', '/pro/contacts/match', (c) => {
  const s = ownedSalon(c);
  const wanted = new Set((Array.isArray(c.body.phones) ? (c.body.phones as string[]) : []).map((p) => phoneKey(p)).filter((k): k is string => k !== null));
  const hit = proClients(c.w, s.id, c.now).find((x) => { const k = phoneKey(x.phone); return k !== null && wanted.has(k); });
  return ok({ client: hit ? { clientKey: hit.clientKey, name: hit.name, phone: hit.phone } : null });
});
on('DELETE', '/me/contacts', (c) => {
  const u = requireUser(c);
  demoContacts.delete(u.id);
  return none();
});
on('GET', '/me/export', (c) => {
  const u = requireUser(c);
  const { email, ...profile } = u;
  return ok({
    exportedAt: new Date().toISOString(),
    account: { id: u.id, email },
    profile,
    bookings: c.w.bookings.filter((b) => b.clientId === u.id || b.bookedBy === u.id),
    reviews: c.w.reviews.filter((r) => r.clientId === u.id),
    favorites: c.w.favorites.filter((f) => f.userId === u.id),
    contacts: demoContacts.get(u.id) ?? [],
  });
});
on('DELETE', '/me', (c) => {
  const u = requireUser(c);
  if (c.w.salons.some((s) => s.ownerId === u.id)) throw conflict('HAS_SALON', 'Votre compte porte un salon : écrivez à support@salondz.com pour le fermer avant de supprimer le compte.');
  // Démonstration : le monde repart de zéro sur cet appareil.
  resetWorld();
  return none();
});
on('GET', '/me/slot-alerts', (c) => {
  const u = requireUser(c);
  const today = toLocalDateKey(new Date(c.now));
  const salonId = c.query.get('salonId');
  return ok({ items: c.w.slotAlerts.filter((a) => a.clientId === u.id && a.day >= today && (!salonId || a.salonId === salonId)).map(({ clientId: _c, ...a }) => a) });
});
on('POST', '/me/slot-alerts', (c) => {
  const u = requireUser(c);
  const today = toLocalDateKey(new Date(c.now));
  const open = c.w.slotAlerts.filter((a) => a.clientId === u.id && a.day >= today);
  if (open.length >= SLOT_ALERT_MAX_PER_CLIENT) throw conflict('TOO_MANY_ALERTS', `Vous avez déjà ${SLOT_ALERT_MAX_PER_CLIENT} alertes actives : retirez-en une avant d'en ajouter.`);
  const body = c.body as { salonId: string; day: string; serviceId?: string };
  c.w.slotAlerts = c.w.slotAlerts.filter((a) => !(a.clientId === u.id && a.salonId === body.salonId && a.day === body.day));
  const a = { id: uid(), clientId: u.id, salonId: body.salonId, serviceId: body.serviceId ?? null, day: body.day, createdAt: new Date().toISOString() };
  c.w.slotAlerts.push(a);
  saveWorld();
  const { clientId: _c, ...out } = a;
  return created(out);
});
on('DELETE', '/me/slot-alerts/:id', (c, p) => {
  const u = requireUser(c);
  c.w.slotAlerts = c.w.slotAlerts.filter((a) => !(a.id === p.id && a.clientId === u.id));
  saveWorld();
  return none();
});

// ---------------------------------------------------------------------------------------------
// Réservations (client)
// ---------------------------------------------------------------------------------------------
const mineBooking = (b: Booking, uid: string) => b.clientId === uid || b.bookedBy === uid;

on('POST', '/bookings', (c) => {
  const u = requireUser(c);
  const body = c.body as { origin?: BookingOrigin; salonId: string; serviceId?: string; serviceIds?: string[]; staffId?: string | null; startsAt: string; notes?: string; clientName?: string; clientPhone?: string; beneficiary?: { fullName: string; phone: string } };
  const s = salonById(c.w, body.salonId);
  if (!s) throw notFound('Salon');
  if (!s.isPublished) throw conflict('SALON_NOT_PUBLISHED', "Ce salon n'accepte pas encore de réservations.");
  const forOther = !!body.beneficiary && body.beneficiary.phone !== u.phone;
  const who = forOther ? { id: Object.values(c.w.profiles).find((p) => p.phone === body.beneficiary!.phone)?.id ?? null, phone: body.beneficiary!.phone } : { id: u.id, phone: u.phone };
  const clientName = forOther ? body.beneficiary!.fullName : (body.clientName ?? u.fullName);
  if (!clientName) throw bad('NAME_REQUIRED', 'Indiquez votre nom pour réserver.');
  const ids = body.serviceIds?.length ? body.serviceIds : [body.serviceId!];
  const services = ids.map((id) => s.services.find((x) => x.id === id && x.isActive)).filter((x): x is Service => !!x);
  if (services.length !== ids.length) throw bad('SERVICE_INACTIVE', "Ce service n'est plus proposé.");
  const standing = clientStanding(c.w, who, c.now);
  if (standing.suspendedUntil) {
    const why = standing.noShows >= NO_SHOW_ABUSE_MAX ? `${standing.noShows} absences signalées en ${NO_SHOW_ABUSE_WINDOW_DAYS} jours` : `${standing.cancellations} annulations en ${CANCEL_ABUSE_WINDOW_DAYS} jours`;
    throw conflict('BOOKING_SUSPENDED', `Réservation en ligne suspendue jusqu'au ${fmtWhen(standing.suspendedUntil)} (${why}).`);
  }
  if (c.w.blocked.some((x) => x.salonId === s.id && ((who.id && x.clientId === who.id) || (who.phone && x.phone === who.phone)))) throw conflict('CLIENT_BLOCKED', "Ce salon n'accepte pas vos réservations en ligne.");
  const nowI = new Date(c.now).toISOString();
  const upcoming = c.w.bookings.filter((b) => concerns(b, who) && (b.status === 'pending' || b.status === 'confirmed') && b.endsAt >= nowI);
  if (upcoming.length >= MAX_UPCOMING_BOOKINGS_PER_CLIENT) throw conflict('TOO_MANY_BOOKINGS', `Vous avez déjà ${MAX_UPCOMING_BOOKINGS_PER_CLIENT} rendez-vous à venir. Annulez-en un pour réserver.`);
  const duration = services.reduce((a, x) => a + x.durationMinutes, 0);
  const startMs = new Date(body.startsAt).getTime();
  if (startMs < c.now) throw conflict('IN_PAST', 'Cet horaire est passé.');
  if (startMs < c.now + s.bookingLeadTimeMinutes * 60_000) throw conflict('TOO_SOON', `Réservez au moins ${s.bookingLeadTimeMinutes} min à l'avance.`);
  if (startMs > c.now + s.bookingHorizonDays * 86_400_000) throw conflict('TOO_FAR', `Ce salon prend les réservations jusqu'à ${s.bookingHorizonDays} jours à l'avance.`);
  const endIso = new Date(startMs + duration * 60_000).toISOString();
  if (upcoming.some((b) => b.salonId === s.id && b.startsAt < endIso && b.endsAt > body.startsAt)) throw conflict('ALREADY_BOOKED', 'Vous avez déjà un rendez-vous dans ce salon à cet horaire.');
  const staff = pickStaffFor(c.w, s, body.startsAt, duration, body.staffId, ids, true, undefined, c.now);
  const first = services[0]!;
  const totalDa = services.reduce((a, x) => a + x.priceDa, 0);
  const isNew = !c.w.bookings.some((x) => x.salonId === s.id && x.status === 'completed' && ((who.id && x.clientId === who.id) || (who.phone && x.clientPhone === who.phone)));
  const deposit = s.depositScope === 'all' || isNew ? depositFor(totalDa, s.depositMode ?? 'off', s.depositValue ?? 0) : null;
  const b = bookingRow(s, { ...first, name: services.map((x) => x.name).join(' + '), durationMinutes: duration, priceDa: totalDa }, staff.id, new Date(startMs).toISOString(), deposit != null ? 'pending' : s.autoConfirm ? 'confirmed' : 'pending', { id: who.id, name: clientName, phone: who.phone ?? body.clientPhone ?? null }, {
    source: 'online',
    origin: body.origin ?? null,
    notes: body.notes ?? null,
    bookedBy: forOther ? u.id : null,
    bookedByName: forOther ? u.fullName : null,
  });
  if (deposit != null) Object.assign(b, { depositAmount: deposit, depositStatus: 'awaiting' });
  c.w.bookings.push(b);
  onBookingChange(c.w, null, b);
  saveWorld();
  return created(withSalon(c.w, b));
});

on('GET', '/me/bookings', (c) => {
  const u = requireUser(c);
  const scope = c.query.get('scope') ?? 'upcoming';
  const limit = num(c.query.get('limit'), 20);
  const cursor = num(c.query.get('cursor'), 0);
  const nowI = new Date(c.now).toISOString();
  let rows = c.w.bookings.filter((b) => mineBooking(b, u.id));
  if (scope === 'upcoming') rows = rows.filter((b) => b.endsAt >= nowI && (b.status === 'pending' || b.status === 'confirmed')).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  else if (scope === 'cancelled') rows = rows.filter((b) => b.status === 'cancelled').sort((a, b) => String(b.cancelledAt).localeCompare(String(a.cancelledAt)));
  else rows = rows.filter((b) => b.status !== 'cancelled' && (b.endsAt < nowI || b.status === 'completed' || b.status === 'no_show')).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return ok(page(rows.map((b) => withSalon(c.w, b)), cursor, limit));
});

on('GET', '/bookings/:id', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id && mineBooking(x, u.id));
  if (!b) throw notFound('Réservation');
  return ok(withSalon(c.w, b));
});

// ---- Versement à la réservation (migration 0057), le temps de la session de démonstration.
// Gardés DANS le monde (localStorage) : la démonstration passe d'un compte à l'autre dans le même navigateur.
type DepositExtras = { photosExemple?: string[]; depositAccount?: DepositAccount; depositProof?: { url: string; type: string } };
const xs = (o: object) => o as DepositExtras;
const depositSettingsOf = (s: SalonOwnerView): DepositSettings => {
  const a = xs(s).depositAccount;
  return { mode: s.depositMode ?? 'off', value: s.depositValue ?? 0, scope: s.depositScope ?? 'all', method: a?.method ?? 'ccp', holder: a?.holder ?? null, account: a?.account ?? null, note: a?.note ?? null };
};
// Bouclier de réservation (26 nov. 2026) : réglage du pro, gardé dans le monde de la démonstration.
const gardes = new Map<string, BookingGuard>();
on('GET', '/pro/booking-guard', (c) => ok(gardes.get(ownedSalon(c).id) ?? { ...BOOKING_GUARD_DEFAULT }));
on('PUT', '/pro/booking-guard', (c) => {
  const v = cleanBookingGuard({ ...gardes.get(ownedSalon(c).id), ...(c.body as Partial<BookingGuard>) });
  gardes.set(ownedSalon(c).id, v);
  return ok(v);
});
const contacts = new Map<string, boolean>();
on('GET', '/pro/contact-settings', (c) => ok({ showPhone: contacts.get(ownedSalon(c).id) ?? false }));
on('PUT', '/pro/contact-settings', (c) => {
  const v = (c.body as { showPhone?: unknown }).showPhone === true;
  contacts.set(ownedSalon(c).id, v);
  return ok({ showPhone: v });
});
on('GET', '/salons/:id/booking-limits', (_c, p) => ok(gardes.get(p.id!) ?? { ...BOOKING_GUARD_DEFAULT }));
on('GET', '/pro/deposit-settings', (c) => ok(depositSettingsOf(ownedSalon(c))));
on('PUT', '/pro/deposit-settings', (c) => {
  const s = ownedSalon(c);
  const b = c.body as unknown as DepositSettings;
  if (b.mode !== 'off' && !b.account) throw bad('VALIDATION', 'Indiquez votre numéro CCP (BaridiMob).');
  xs(s).depositAccount = { method: b.method, holder: b.holder ?? null, account: b.account ?? null, note: b.note ?? null };
  Object.assign(s, { depositMode: b.mode, depositValue: b.mode === 'off' ? 0 : b.value, depositScope: b.scope });
  touch(c.w, s);
  return ok(depositSettingsOf(s));
});
on('GET', '/bookings/:id/deposit', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id && mineBooking(x, u.id));
  if (!b || !b.depositAmount || !b.depositStatus) throw notFound('Versement');
  const s = salonById(c.w, b.salonId)!;
  const open = b.status === 'pending' && (b.depositStatus === 'awaiting' || b.depositStatus === 'rejected');
  const acc = xs(s).depositAccount ?? { method: 'ccp' as const, holder: s.name, account: '00799999001234567890', note: null };
  const deadline = new Date(Math.min(new Date(b.createdAt).getTime() + PENDING_REQUEST_TTL_HOURS * 3_600_000, new Date(b.startsAt).getTime())).toISOString();
  return ok({ amount: b.depositAmount, status: b.depositStatus, account: open ? acc : null, rejectReason: b.depositRejectReason ?? null, submittedAt: b.depositSubmittedAt ?? null, deadline });
});
on('POST', '/bookings/:id/deposit/proof', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id && mineBooking(x, u.id));
  if (!b || !b.depositStatus) throw notFound('Versement');
  if (b.status !== 'pending') throw conflict('DEPOSIT_CLOSED', 'Ce versement n’attend plus de justificatif.');
  const url = String(c.body.path ?? '');
  const type = url.slice(5, url.indexOf(';')) || 'image/webp';
  xs(b).depositProof = { url, type };
  Object.assign(b, { depositStatus: 'submitted', depositProofType: type, depositSubmittedAt: new Date(c.now).toISOString(), depositRejectReason: null });
  const s = salonById(c.w, b.salonId)!;
  notify(c.w, s.ownerId, 'deposit_submitted', 'Justificatif de versement reçu', `${b.clientName} · à vérifier pour confirmer`, b);
  saveWorld();
  return ok(withSalon(c.w, b));
});
// Photo d'exemple (migration 0086) : l'image reste dans ce navigateur.
on('POST', '/bookings/:id/photo', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id && mineBooking(x, u.id));
  if (!b) throw notFound('Réservation');
  const photos = [...(xs(b).photosExemple ?? [])];
  const place = Number(c.body.place) === 2 && photos.length ? 1 : 0;
  photos[place] = String(c.body.path ?? '');
  xs(b).photosExemple = photos;
  const chemin = `${b.id}/${c.now}.webp`;
  if (place) b.secondReferencePhotoPath = chemin;
  else b.referencePhotoPath = chemin;
  saveWorld();
  return ok(withSalon(c.w, b));
});
on('GET', '/bookings/:id/photo', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id && mineBooking(x, u.id));
  const urls = b && xs(b).photosExemple;
  if (!urls?.length) throw notFound('Photo');
  return ok({ url: urls[0], urls });
});
on('GET', '/pro/bookings/:id/photo', (c, p) => {
  const urls = xs(proBooking(c, p.id!).b).photosExemple;
  if (!urls?.length) throw notFound('Photo');
  return ok({ url: urls[0], urls });
});
on('GET', '/pro/bookings/:id/deposit-proof', (c, p) => {
  const { b } = proBooking(c, p.id!);
  const proof = xs(b).depositProof;
  if (!proof) throw notFound('Justificatif');
  return ok(proof);
});
on('POST', '/pro/bookings/:id/deposit', (c, p) => {
  const { s, b } = proBooking(c, p.id!);
  if (b.status !== 'pending' || b.depositStatus !== 'submitted') throw conflict('DEPOSIT_NOT_SUBMITTED', 'Aucun justificatif n’attend votre vérification sur ce rendez-vous.');
  const now = new Date(c.now).toISOString();
  if (c.body.decision === 'accept') {
    Object.assign(b, { depositStatus: 'accepted', depositReviewedAt: now });
    setStatus(c.w, b, { status: 'confirmed' });
  } else {
    const reason = String(c.body.reason ?? '').trim();
    if (!reason) throw bad('REASON_REQUIRED', 'Dites à la cliente ce qui ne va pas (montant, nom, reçu illisible…).');
    Object.assign(b, { depositStatus: 'rejected', depositReviewedAt: now, depositRejectReason: reason });
    if (b.clientId) notify(c.w, b.clientId, 'deposit_rejected', 'Justificatif à renvoyer', `${s.name} · ${reason}`, b);
    saveWorld();
  }
  return ok(withStaff(c.w, b));
});

on('POST', '/bookings/:id/cancel', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id && mineBooking(x, u.id));
  if (!b) throw notFound('Réservation');
  if (b.status !== 'pending' && b.status !== 'confirmed') throw conflict('BOOKING_NOT_CANCELLABLE', 'Cette réservation ne peut plus être annulée.');
  const s = salonById(c.w, b.salonId)!;
  const minHours = s.cancelMinHours ?? CLIENT_CANCEL_MIN_HOURS;
  if ((new Date(b.startsAt).getTime() - c.now) / 3_600_000 < minHours) throw conflict('CANCEL_TOO_LATE', `Annulation en ligne impossible à moins de ${minHours} h. Contactez le salon.`);
  setStatus(c.w, b, { status: 'cancelled', cancelledAt: new Date(c.now).toISOString(), cancelledBy: 'client', cancellationReason: (c.body.reason as string | undefined) ?? null });
  return ok(withSalon(c.w, b));
});

on('POST', '/bookings/:id/reschedule', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id && mineBooking(x, u.id));
  if (!b) throw notFound('Réservation');
  const s = salonById(c.w, b.salonId)!;
  if (b.status !== 'pending' && b.status !== 'confirmed') throw conflict('BOOKING_NOT_CANCELLABLE', 'Cette réservation ne peut plus être déplacée.');
  if (!s.allowClientReschedule) throw conflict('RESCHEDULE_DISABLED', 'Ce salon ne permet pas le report en ligne. Contactez-le.');
  if (b.clientReschedules >= MAX_CLIENT_RESCHEDULES) throw conflict('RESCHEDULE_LIMIT', 'Ce rendez-vous a déjà été déplacé une fois. Contactez le salon.');
  const minReport = rescheduleMinHours(s.cancelMinHours);
  if ((new Date(b.startsAt).getTime() - c.now) / 3_600_000 < minReport) throw conflict('RESCHEDULE_TOO_LATE', `Report en ligne possible jusqu’à ${minReport} h avant le rendez-vous. Contactez le salon.`);
  const startsAt = new Date(c.body.startsAt as string).toISOString();
  const startMs = new Date(startsAt).getTime();
  if (startMs > new Date(b.startsAt).getTime() + (RESCHEDULE_MAX_DAYS_AFTER + 1) * 86_400_000) throw conflict('RESCHEDULE_TOO_FAR', 'Choisissez un nouveau créneau dans les 14 jours qui suivent la date prévue.');
  if (startMs < c.now + s.bookingLeadTimeMinutes * 60_000) throw conflict('TOO_SOON', `Réservez au moins ${s.bookingLeadTimeMinutes} min à l'avance.`);
  if (startMs > c.now + s.bookingHorizonDays * 86_400_000) throw conflict('TOO_FAR', `Ce salon prend les réservations jusqu'à ${s.bookingHorizonDays} jours à l'avance.`);
  const staff = pickStaffFor(c.w, s, startsAt, b.durationMinutes, (c.body.staffId as string | null | undefined) ?? b.staffId, [b.serviceId], true, b.id, c.now);
  const before = { ...b };
  Object.assign(b, { startsAt, endsAt: new Date(startMs + b.durationMinutes * 60_000).toISOString(), staffId: staff.id, clientReschedules: b.clientReschedules + 1, updatedAt: new Date().toISOString() });
  onBookingChange(c.w, before, b);
  if (c.w.profiles[s.ownerId]) notify(c.w, s.ownerId, 'booking_rescheduled', 'Rendez-vous déplacé', `${b.clientName} · ${b.serviceName} · ${fmtWhen(b.startsAt)}`, b);
  saveWorld();
  return ok(withSalon(c.w, b));
});

const monAvis = (c: Ctx, bookingId: string | undefined) => {
  const u = requireUser(c);
  const r = c.w.reviews.find((x) => x.bookingId === bookingId && x.clientId === u.id);
  if (!r) throw notFound('Avis');
  return r;
};
on('GET', '/bookings/:id/review', (c, p) => ok(monAvis(c, p.id)));
on('PATCH', '/bookings/:id/review', (c, p) => {
  const r = monAvis(c, p.id);
  if (!reviewEditDaysLeft(r.createdAt)) throw conflict('REVIEW_LOCKED', 'Votre avis est définitif : il ne peut plus être modifié.');
  Object.assign(r, { rating: c.body.rating, comment: (c.body.comment as string | undefined) ?? null });
  refreshRating(c.w, r.salonId);
  saveWorld();
  return ok(r);
});
on('POST', '/bookings/:id/review', (c, p) => {
  const u = requireUser(c);
  const b = c.w.bookings.find((x) => x.id === p.id);
  if (!b || b.clientId !== u.id) throw new HttpError(403, 'FORBIDDEN', 'Accès refusé.');
  if (b.status !== 'completed') throw conflict('BOOKING_NOT_COMPLETED', 'Vous pourrez laisser un avis après le rendez-vous.');
  if (c.w.reviews.some((r) => r.bookingId === b.id)) throw conflict('ALREADY_REVIEWED', 'Vous avez déjà noté ce rendez-vous.');
  const r = { id: uid(), salonId: b.salonId, bookingId: b.id, clientId: u.id, rating: c.body.rating as 1 | 2 | 3 | 4 | 5, comment: (c.body.comment as string | undefined) ?? null, createdAt: new Date().toISOString(), authorName: u.fullName ? `${u.fullName.split(' ')[0]} ${u.fullName.split(' ')[1]?.[0] ?? ''}`.trim() : 'Client', reply: null, repliedAt: null };
  c.w.reviews.push(r);
  refreshRating(c.w, b.salonId);
  saveWorld();
  const { authorName: _a, ...review } = r;
  return created(review);
});

// ---------------------------------------------------------------------------------------------
// Espace pro : salon
// ---------------------------------------------------------------------------------------------
on('GET', '/pro/salon', (c) => {
  const u = requireUser(c);
  const s = c.w.salons.find((x) => x.ownerId === u.id) ?? null;
  // Membres supprimés (comme l'API, 0058) : hors de l'équipe et de l'agenda.
  return ok({ salon: s ? { ...s, staff: s.staff.filter((m) => !(m as { deletedAt?: string }).deletedAt) } : null });
});
on('POST', '/pro/salon', (c) => {
  requireUser(c);
  throw conflict('SALON_EXISTS', 'Vous avez déjà un salon.');
});
on('PATCH', '/pro/salon', (c) => {
  const s = ownedSalon(c);
  const { categoryIds, ...rest } = c.body as Partial<SalonOwnerView> & { categoryIds?: string[] };
  if (rest.isPublished === true && !s.isPublished) {
    const problems: string[] = [];
    if (!s.services.some((x) => x.isActive)) problems.push('Ajoutez au moins un service.');
    if (!s.openingHours.some((h) => !h.isClosed)) problems.push("Définissez vos horaires d'ouverture.");
    if (!s.staff.some((x) => x.isActive)) problems.push('Ajoutez au moins un membre à votre équipe.');
    if (problems.length) throw bad('CANNOT_PUBLISH', 'Le salon ne peut pas encore être publié.', problems);
  }
  for (const [k, v] of Object.entries(rest)) if (v !== undefined && k !== 'slug' && k !== 'id' && k !== 'ownerId') (s as unknown as Record<string, unknown>)[k] = v;
  if (categoryIds) s.categoryIds = [...categoryIds].sort();
  return ok(touch(c.w, s));
});
// Réseaux de l'étiquette « Vitrine noire » : gardés le temps de la session de démonstration.
const demoSocials = new Map<string, ReturnType<typeof normalizeLabelSocials>>();
// Conseils & nouveautés de l'administration (20 nov. 2026) : aucune publication dans la démonstration.
on('GET', '/pro/news', () => ok({ items: [] }));
// Démonstration : l'offre Max, pour tout montrer.
// Monter ou descendre d'offre (7 déc. 2026) est retenu le temps de la session.
let demoPlan: 'free' | 'pro' | 'salon' = 'salon';
const demoPlanInfo = () => ({ plan: demoPlan, until: null, note: null, updatedAt: null, trialAvailable: false });
on('GET', '/pro/plan', () => ok(demoPlanInfo()));
on('POST', '/pro/plan/trial', () => ok(demoPlanInfo()));
on('POST', '/pro/plan/change', (c) => {
  const p = (c.body as { plan?: string }).plan;
  if (p === 'free' || p === 'pro' || p === 'salon') demoPlan = p;
  return ok(demoPlanInfo());
});
on('GET', '/pro/label-socials', (c) => ok(demoSocials.get(ownedSalon(c).id) ?? normalizeLabelSocials([])));
on('PUT', '/pro/label-socials', (c) => {
  const v = normalizeLabelSocials(c.body as unknown);
  demoSocials.set(ownedSalon(c).id, v);
  return ok(v);
});
// Réseaux sociaux (11 déc. 2026) : mêmes comptes que l'étiquette ; la fenêtre de fin d'inscription ne s'ouvre pas en démonstration.
const demoReseauxPage = new Map<string, { visible: boolean; reseau: ReseauPage; demande: boolean }>();
const demoReseaux = (salonId: string): ReseauxPro => {
  const socials = demoSocials.get(salonId) ?? normalizeLabelSocials([]);
  const compte = (id: string) => socials.find((x) => x.id === id)?.handle ?? '';
  return { instagram: compte('instagram'), snapchat: compte('snapchat'), ...(demoReseauxPage.get(salonId) ?? { visible: true, reseau: 'instagram', demande: true }) };
};
on('GET', '/pro/reel-collab', () => ok({ reel: null }));
on('POST', '/pro/reel-collab', () => ok({ reel: null }));
on('GET', '/pro/reseaux', (c) => ok(demoReseaux(ownedSalon(c).id)));
on('PUT', '/pro/reseaux', (c) => {
  const id = ownedSalon(c).id;
  const b = c.body as Partial<ReseauxPro>;
  const avant = demoReseaux(id);
  const socials = (demoSocials.get(id) ?? normalizeLabelSocials([])).map((x) =>
    (x.id === 'instagram' || x.id === 'snapchat') && typeof b[x.id] === 'string' ? { ...x, handle: nettoyerCompte(b[x.id] as string), shown: true } : x,
  );
  demoSocials.set(id, normalizeLabelSocials(socials));
  demoReseauxPage.set(id, { visible: b.visible ?? avant.visible, reseau: b.reseau ?? avant.reseau, demande: true });
  return ok(demoReseaux(id));
});
on('GET', '/salons/:id/reseau', (_c, p) => ok({ reseau: reseauAffiche(demoReseaux(p.id!)) }));
// PROGRAMME FIDÉLITÉ (18 nov. 2026) : les deux salons de démonstration en ont un d'office (passages chez
// le barbier, points chez l'institut), pour le voir partout. Mêmes règles que l'API (`loyaltyState`).
// Gardé dans le navigateur : le réglage du pro doit se voir côté cliente après un rechargement.
const LOYALTY_KEY = 'salondz:demo:loyalty';
const demoLoyalty = {
  all: (): Record<string, LoyaltyProgram> => {
    try {
      return JSON.parse(localStorage.getItem(LOYALTY_KEY) ?? '{}') as Record<string, LoyaltyProgram>;
    } catch {
      return {};
    }
  },
  get(k: string): LoyaltyProgram | undefined {
    return this.all()[k];
  },
  set(k: string, v: LoyaltyProgram) {
    localStorage.setItem(LOYALTY_KEY, JSON.stringify({ ...this.all(), [k]: v }));
  },
};
const loyaltyOf = (c: Ctx, salonId: string): LoyaltyProgram => {
  const kept = demoLoyalty.get(salonId);
  if (kept) return kept;
  const s = c.w.salons.find((x) => x.id === salonId);
  const demo = s?.slug === 'karim-barber-club' || s?.slug === 'nails-by-imene';
  return normalizeLoyalty(
    demo
      ? s!.genderTarget === 'men'
        ? { enabled: true, mode: 'visits', threshold: 5, rewardKind: 'percent', rewardValue: 50, giftMonths: 3 }
        : { enabled: true, mode: 'points', threshold: 100, rewardKind: 'amount', rewardValue: 1000, minSpend: 2000, giftMonths: 3 }
      : null,
  );
};
const loyaltyPublic = (salonId: string, p: LoyaltyProgram) => ({ salonId, mode: p.mode, threshold: p.threshold, rewardKind: p.rewardKind, rewardValue: p.rewardValue, minSpend: p.minSpend, giftMonths: p.giftMonths });
const loyaltyVisits = (c: Ctx, salonId: string, clientId: string) =>
  c.w.bookings.filter((b) => b.salonId === salonId && b.clientId === clientId && b.status === 'completed' && b.source === 'online').map((b) => ({ at: b.startsAt, amount: b.priceDa }));
// Cartes Wallet (11 déc. 2026) : aucune vraie carte en démonstration, le bouton n'apparaît pas.
on('GET', '/wallet/available', () => ok({ apple: false, google: false }));
// Thème de saison : la démonstration suit les dates (automatique).
on('GET', '/theme', () => ok({ theme: themeActif('auto'), mode: 'auto' }));
on('GET', '/pro/wallet', () => ok({ cards: 0, devices: 0, message: null, nextMessageAt: null }));
// Marketing ciblé IA (démonstration : offre Max, chiffres d'exemple fixes).
let demoMarketing = { programme: true, remises: false, remiseMax: 20 };
on('GET', '/pro/marketing', () => ok({ ...demoMarketing, max: true, stats: { jours: 30, relancees: 14, rendezVous: 5, realises: 4, chiffre: 11500, offresEnvoyees: 0, offresUtilisees: 0 } }));
on('PUT', '/pro/marketing', (c) => { demoMarketing = { ...demoMarketing, ...(c.body as typeof demoMarketing) }; return ok(demoMarketing); });
on('GET', '/loyalty/programs', (c) => ok(c.w.salons.map((s) => [s.id, loyaltyOf(c, s.id)] as const).filter(([, p]) => p.enabled).map(([id, p]) => loyaltyPublic(id, p))));
on('GET', '/pro/loyalty', (c) => ok(loyaltyOf(c, ownedSalon(c).id)));
on('PUT', '/pro/loyalty', (c) => {
  const s = ownedSalon(c);
  const before = loyaltyOf(c, s.id);
  const v = normalizeLoyalty({ ...(c.body as object), startedAt: before.startedAt, codeSince: before.codeSince ?? new Date(c.now).toISOString(), announcedAt: before.announcedAt });
  demoLoyalty.set(s.id, v);
  return ok({ ...v, announced: 0 });
});
on('GET', '/pro/loyalty/clients', (c) => {
  const s = ownedSalon(c);
  const p = loyaltyOf(c, s.id);
  if (!p.enabled || p.mode === 'promo') return ok([]);
  const ids = [...new Set(c.w.bookings.filter((b) => b.salonId === s.id && b.clientId && b.status === 'completed' && b.source === 'online').map((b) => b.clientId!))];
  return ok(
    ids
      .map((id) => {
        const last = c.w.bookings.find((b) => b.clientId === id && b.salonId === s.id)!;
        return { ...loyaltyState(p, loyaltyVisits(c, s.id, id), new Date(c.now)), key: last.clientPhone ?? id, name: last.clientName, phone: last.clientPhone ?? null };
      })
      .filter((r) => loyaltyCloseness(r) >= 0.6)
      .sort((a, b) => loyaltyCloseness(b) - loyaltyCloseness(a)),
  );
});
on('GET', '/me/loyalty', (c) => {
  const u = requireUser(c);
  const ids = [...new Set(c.w.bookings.filter((b) => b.clientId === u.id && b.status === 'completed' && b.source === 'online').map((b) => b.salonId))];
  return ok(
    ids
      .map((id) => ({ s: c.w.salons.find((x) => x.id === id), p: loyaltyOf(c, id) }))
      .filter((x) => x.s && x.p.enabled && x.p.mode !== 'promo')
      .map(({ s, p }) => ({
        ...loyaltyState(p, loyaltyVisits(c, s!.id, u.id), new Date(c.now)),
        program: loyaltyPublic(s!.id, p),
        serial: 'DEMACARTE222',
        salon: { id: s!.id, slug: s!.slug, name: s!.name, logoUrl: s!.logoUrl ?? null, coverUrl: s!.coverUrl ?? null, city: s!.city ?? null },
      }))
      .sort((a, b) => loyaltyCloseness(b) - loyaltyCloseness(a)),
  );
});
on('GET', '/me/loyalty/:salonId', (c, p) => {
  const u = requireUser(c);
  const prog = loyaltyOf(c, p.salonId!);
  if (!prog.enabled || prog.mode === 'promo') return ok(null);
  return ok({ program: loyaltyPublic(p.salonId!, prog), ...loyaltyState(prog, loyaltyVisits(c, p.salonId!, u.id), new Date(c.now)) });
});
on('GET', '/me/promo/:salonId', (c, p) => {
  requireUser(c);
  const prog = loyaltyOf(c, p.salonId!);
  const code = (c.query.get('code') ?? '').trim().toUpperCase();
  if (!promoValid(prog, new Date(c.now)) || prog.code !== code) return ok({ valid: false, reason: 'invalid' });
  return ok({ valid: true, program: loyaltyPublic(p.salonId!, prog) });
});
on('GET', '/pro/bookings/:id/loyalty', (c, p) => {
  const b = proBooking(c, p.id!).b;
  const prog = loyaltyOf(c, b.salonId);
  const lines = (b.items?.length ? b.items : [{ serviceId: b.serviceId, priceDa: b.priceDa }]).map((l) => ({ serviceId: l.serviceId ?? null, priceDa: l.priceDa }));
  const pr = promosOf(c, b.salonId);
  const off = promoDiscount(lines, pr, new Date(b.createdAt));
  const promo = off > 0 ? { label: pr[0] ? promoLabel(pr[0]) : null, discount: off } : null;
  if (!prog.enabled || prog.mode === 'promo' || !b.clientId || b.source !== 'online') return ok({ reward: null, discount: 0, promo });
  const st = loyaltyState(prog, loyaltyVisits(c, b.salonId, b.clientId), new Date(c.now), b.startsAt);
  if (!st.giftAvailable || b.priceDa < prog.minSpend) return ok({ reward: null, discount: 0, promo });
  return ok({ reward: loyaltyReward(prog), discount: loyaltyDiscount(prog, b.priceDa), promo });
});
// PROMOTIONS ET CRÉDIT (18 nov. 2026) : une promotion d'office chez le barbier de démonstration (−20 %
// sur la première prestation, 14 jours), crédits gardés le temps de la session.
const demoPromos = new Map<string, ServicePromo[]>();
const promosOf = (c: Ctx, salonId: string): ServicePromo[] => {
  const kept = demoPromos.get(salonId);
  if (kept) return kept;
  const s = c.w.salons.find((x) => x.id === salonId);
  if (s?.slug !== 'karim-barber-club' || !s.services[0]) return [];
  const start = new Date(c.now - 86_400_000).toISOString();
  return [{ id: 'demo-promo', serviceIds: [s.services[0].id], kind: 'percent', value: 20, startsAt: start, endsAt: new Date(c.now + 14 * 86_400_000).toISOString() }];
};
on('GET', '/promos', (c) => ok(c.w.salons.map((s) => ({ salonId: s.id, promos: promosOf(c, s.id).filter((p) => promoActive(p, new Date(c.now))) })).filter((x) => x.promos.length)));
on('GET', '/pro/promos', (c) => ok(promosOf(c, ownedSalon(c).id)));
on('PUT', '/pro/promos', (c) => {
  const list = ((c.body as unknown as ServicePromo[]) ?? []).map((p) => ({ ...p, id: p.id ?? uid() }));
  demoPromos.set(ownedSalon(c).id, list);
  return ok(list);
});
// Gardés dans le navigateur : la liste des crédits doit survivre à un rechargement de page.
const CREDITS_KEY = 'salondz:demo:credits';
const demoCredits = {
  all: (): Record<string, CreditFile> => {
    try {
      return JSON.parse(localStorage.getItem(CREDITS_KEY) ?? '{}') as Record<string, CreditFile>;
    } catch {
      return {};
    }
  },
  get(k: string) {
    return this.all()[k];
  },
  set(k: string, f: CreditFile) {
    localStorage.setItem(CREDITS_KEY, JSON.stringify({ ...this.all(), [k]: f }));
  },
  entries: () => Object.entries(demoCredits.all()),
};
on('GET', '/me/credits', () => ok([]));
on('GET', '/pro/credits', (c) => {
  const sid = ownedSalon(c).id;
  return ok(
    demoCredits.entries()
      .filter(([k]) => k.startsWith(sid + ':'))
      .map(([, f]) => ({ clientKey: f.clientKey, name: f.name, phone: f.phone, balance: creditBalance(f.entries), lastAt: f.entries.at(-1)?.at ?? null }))
      .filter((r) => r.balance !== 0)
      .sort((a, b) => b.balance - a.balance),
  );
});
const creditFileOf = (c: Ctx, key: string): CreditFile => {
  const sid = ownedSalon(c).id;
  const k = `${sid}:${key}`;
  const b = c.w.bookings.find((x) => x.salonId === sid && (x.clientPhone === key || x.clientId === key));
  return demoCredits.get(k) ?? { clientKey: key, clientId: b?.clientId ?? null, name: b?.clientName ?? key, phone: b?.clientPhone ?? null, entries: [] };
};
on('GET', '/pro/clients/:key/credit', (c, p) => ok(creditFileOf(c, decodeURIComponent(p.key!))));
on('POST', '/pro/clients/:key/credit', (c, p) => {
  const key = decodeURIComponent(p.key!);
  const f = creditFileOf(c, key);
  f.entries = [...f.entries, { id: uid(), kind: c.body.kind as 'debt' | 'payment', amount: Number(c.body.amount), note: (c.body.note as string) ?? null, at: new Date(c.now).toISOString() }];
  demoCredits.set(`${ownedSalon(c).id}:${key}`, f);
  return ok(f);
});
on('DELETE', '/pro/clients/:key/credit/:entryId', (c, p) => {
  const key = decodeURIComponent(p.key!);
  const f = creditFileOf(c, key);
  f.entries = f.entries.filter((e) => e.id !== p.entryId);
  demoCredits.set(`${ownedSalon(c).id}:${key}`, f);
  return ok(f);
});
const demoStyles = new Map<string, ReturnType<typeof normalizeLabelStyle>>();
on('GET', '/pro/label-style', (c) => ok(demoStyles.get(ownedSalon(c).id) ?? normalizeLabelStyle(null)));
on('PUT', '/pro/label-style', (c) => {
  const v = normalizeLabelStyle(c.body);
  demoStyles.set(ownedSalon(c).id, v);
  return ok(v);
});
on('PUT', '/pro/salon/photos', (c) => {
  const s = ownedSalon(c);
  const photos = (c.body.photos as { url: string }[]) ?? [];
  s.photos = photos.map((p, i) => ({ id: uid(), salonId: s.id, url: p.url, sortOrder: i, kind: 'cover' as const }));
  s.coverUrl = photos[0]?.url ?? null;
  return ok(touch(c.w, s));
});
on('PUT', '/pro/salon/works', (c) => {
  const s = ownedSalon(c);
  s.works = ((c.body.photos as { url: string }[]) ?? []).map((p, i) => ({ id: uid(), salonId: s.id, url: p.url, sortOrder: i, kind: 'work' as const }));
  return ok(touch(c.w, s));
});
on('PUT', '/pro/salon/hours', (c) => {
  const s = ownedSalon(c);
  const hours = c.body.hours as { dayOfWeek: number; opensAt: string; closesAt: string; isClosed?: boolean }[];
  s.openingHours = hours.map((h) => ({ id: uid(), salonId: s.id, dayOfWeek: h.dayOfWeek as 0, opensAt: h.opensAt, closesAt: h.closesAt, isClosed: !!h.isClosed })).sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.opensAt.localeCompare(b.opensAt));
  const outsideBookings = outsideHours(c.w, s.id, hours.filter((h) => !h.isClosed).map((h) => ({ dayOfWeek: h.dayOfWeek, start: h.opensAt, end: h.closesAt })), undefined, c.now);
  return ok({ ...touch(c.w, s), outsideBookings });
});
on('GET', '/pro/salon/slug-check', (c) => {
  const slug = slugifier(c.query.get('slug') ?? c.query.get('name') ?? '');
  const mine = c.user ? c.w.salons.find((s) => s.ownerId === c.user!.id)?.id : undefined;
  const autre = c.w.salons.find((s) => s.slug === slug);
  const status = slug.length < 3 ? 'invalid' : !isRootSlug(slug) ? 'reserved' : autre ? (autre.id === mine ? 'current' : 'taken') : 'available';
  return ok({ slug, available: status === 'available' || status === 'current', status });
});
// Changer le lien (17 déc. 2026) : retenu le temps de la session de démonstration.
on('PUT', '/pro/salon/slug', (c) => {
  const s = ownedSalon(c);
  const slug = slugifier((c.body as { slug?: string }).slug ?? '');
  if (slug.length < 3) throw bad('SLUG_INVALID', 'Le lien doit compter au moins 3 lettres ou chiffres.');
  if (!isRootSlug(slug)) throw conflict('SLUG_RESERVED', 'Ce lien est réservé par Salon DZ. Choisissez-en un autre.');
  if (c.w.salons.some((x) => x.slug === slug && x.id !== s.id)) throw conflict('SLUG_TAKEN', 'Ce lien est déjà pris par un autre salon.');
  s.slug = slug;
  return ok(touch(c.w, s));
});
on('GET', '/pro/stats', (c) => ok(dashboardStats(c.w, ownedSalon(c).id, c.now)));
on('GET', '/pro/stats/range', (c) => ok(statsRange(c.w, ownedSalon(c).id, c.query.get('from')!, c.query.get('to')!)));
// Visites de la page (démonstration) : des chiffres stables par jour, tirés de la date — la carte
// « Votre page » de l'accueil a quelque chose de vraisemblable à montrer.
on('GET', '/pro/page-stats', (c) => {
  const from = c.query.get('from')!, to = c.query.get('to')!;
  const byDay: { date: string; views: number }[] = [];
  for (let d = from; d <= to; d = addDaysToKey(d, 1)) {
    const seed = [...d].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7) % 997;
    byDay.push({ date: d, views: d > toLocalDateKey() ? 0 : 8 + (seed % 19) });
  }
  const total = byDay.reduce((n, x) => n + x.views, 0);
  const marketplace = Math.round(total * 0.38), instagram = Math.round(total * 0.22), qr = Math.round(total * 0.1), snapchat = Math.round(total * 0.06);
  const bookings = Math.max(1, Math.round(total / 14));
  // Ce que chaque canal rapporte (démonstration) : la place de marché amène la plupart des nouvelles clientes.
  const part = (p: number, prix: number, nouveaux: number) => {
    const n = Math.round(bookings * p);
    return { bookings: n, newClients: Math.round(n * nouveaux), revenueDa: n * prix };
  };
  return ok({
    total,
    byDay,
    bySource: { link: total - marketplace - instagram - qr - snapchat, instagram, snapchat, qr, marketplace, other: 0 },
    bookings,
    origins: {
      marketplace: part(0.45, 2600, 0.8),
      instagram: part(0.25, 2400, 0.5),
      link: part(0.15, 2200, 0.2),
      qr: part(0.1, 2000, 0.1),
      snapchat: part(0.05, 2400, 0.5),
    },
  });
});

// ---------------------------------------------------------------------------------------------
// Espace pro : prestations
// ---------------------------------------------------------------------------------------------
const serviceBooked = (w: World, id: string) => w.bookings.some((b) => b.serviceId === id);
function removeOrArchive(w: World, s: SalonOwnerView, id: string): 'deleted' | 'archived' {
  const svc = s.services.find((x) => x.id === id)!;
  if (serviceBooked(w, id)) {
    Object.assign(svc, { isActive: false, groupName: null, categoryId: null });
    return 'archived';
  }
  s.services = s.services.filter((x) => x.id !== id);
  return 'deleted';
}
const currentGroup = (r: Service) => r.groupName?.trim() || (r.categoryId ? categoryLabel(r.categoryId) : null);

on('POST', '/pro/services/rename-category', (c) => {
  const s = ownedSalon(c);
  const { from, name } = c.body as { from: string; name: string };
  const targets = s.services.filter((r) => currentGroup(r) === from);
  if (!targets.length) throw notFound('Catégorie');
  for (const r of targets) r.groupName = r.categoryId && categoryLabel(r.categoryId) === name ? null : name;
  touch(c.w, s);
  return ok({ renamed: targets.length });
});
on('POST', '/pro/services/delete-category', (c) => {
  const s = ownedSalon(c);
  const { name, mode } = c.body as { name: string; mode: 'with-services' | 'keep-services' };
  const targets = s.services.filter((r) => r.isActive && currentGroup(r) === name);
  if (!targets.length) throw notFound('Catégorie');
  let deleted = 0;
  let archived = 0;
  for (const r of targets) {
    if (mode === 'keep-services') Object.assign(r, { groupName: null, categoryId: null });
    else if (removeOrArchive(c.w, s, r.id) === 'deleted') deleted++;
    else archived++;
  }
  syncCategories(s);
  touch(c.w, s);
  return ok({ deleted, archived, moved: mode === 'keep-services' ? targets.length : 0 });
});
on('POST', '/pro/services', (c) => {
  const s = ownedSalon(c);
  if (s.services.length >= MAX_SERVICES_PER_SALON) throw conflict('LIMIT_REACHED', `Un catalogue compte au plus ${MAX_SERVICES_PER_SALON} prestations.`);
  const b = c.body as Partial<Service>;
  const svc: Service = { id: uid(), salonId: s.id, name: b.name!, description: b.description ?? null, durationMinutes: b.durationMinutes!, priceDa: b.priceDa!, categoryId: b.categoryId ?? null, groupName: b.groupName ?? null, isActive: b.isActive ?? true, sortOrder: s.services.length, photos: [] };
  s.services.push(svc);
  syncCategories(s);
  touch(c.w, s);
  return created(svc);
});
on('PATCH', '/pro/services/:id', (c, p) => {
  const s = ownedSalon(c);
  const svc = s.services.find((x) => x.id === p.id);
  if (!svc) throw notFound('Service');
  for (const [k, v] of Object.entries(c.body)) if (v !== undefined && k in svc && k !== 'id' && k !== 'salonId') (svc as unknown as Record<string, unknown>)[k] = v;
  syncCategories(s);
  touch(c.w, s);
  return ok(svc);
});
on('DELETE', '/pro/services/:id', (c, p) => {
  const s = ownedSalon(c);
  if (!s.services.some((x) => x.id === p.id)) throw notFound('Service');
  const outcome = removeOrArchive(c.w, s, p.id!);
  syncCategories(s);
  touch(c.w, s);
  return ok({ deleted: outcome === 'deleted', deactivated: outcome === 'archived' });
});
on('PUT', '/pro/services/reorder', (c) => {
  const s = ownedSalon(c);
  (c.body.ids as string[]).forEach((id, i) => {
    const svc = s.services.find((x) => x.id === id);
    if (svc) svc.sortOrder = i;
  });
  s.services.sort((a, b) => a.sortOrder - b.sortOrder);
  touch(c.w, s);
  return none();
});
on('PUT', '/pro/services/:id/photos', (c, p) => {
  const s = ownedSalon(c);
  const svc = s.services.find((x) => x.id === p.id);
  if (!svc) throw notFound('Service');
  svc.photos = ((c.body.photos as { url: string }[]) ?? []).map((x, i) => ({ id: uid(), url: x.url, sortOrder: i }));
  touch(c.w, s);
  return none();
});

// ---------------------------------------------------------------------------------------------
// Espace pro : équipe
// ---------------------------------------------------------------------------------------------
on('POST', '/pro/staff', (c) => {
  const s = ownedSalon(c);
  if (s.staff.length >= MAX_STAFF_PER_SALON) throw conflict('LIMIT_REACHED', `Une équipe compte au plus ${MAX_STAFF_PER_SALON} membres.`);
  const b = c.body as Partial<Staff>;
  const all = (b.allServices ?? true) || !b.serviceIds?.length;
  const m: Staff = { id: uid(), salonId: s.id, userId: null, displayName: b.displayName!, phone: b.phone ?? null, avatarUrl: b.avatarUrl ?? null, isActive: true, sortOrder: s.staff.length, allServices: all, serviceIds: all ? [] : (b.serviceIds ?? []) };
  s.staff.push(m);
  touch(c.w, s);
  return created(m);
});
on('PATCH', '/pro/staff/:id', (c, p) => {
  const s = ownedSalon(c);
  const m = s.staff.find((x) => x.id === p.id);
  if (!m) throw notFound('Membre');
  const b = c.body as Partial<Staff>;
  if (b.isActive === false && !s.staff.some((x) => x.isActive && x.id !== m.id)) throw conflict('LAST_STAFF', 'Il faut au moins un membre actif.');
  for (const k of ['displayName', 'phone', 'avatarUrl', 'isActive', 'sortOrder'] as const) if (b[k] !== undefined) (m as unknown as Record<string, unknown>)[k] = b[k];
  if (b.allServices !== undefined || b.serviceIds !== undefined) {
    const all = (b.allServices ?? false) || !b.serviceIds?.length;
    m.allServices = all;
    m.serviceIds = all ? [] : (b.serviceIds ?? []).filter((id) => s.services.some((x) => x.id === id));
  }
  touch(c.w, s);
  return ok(m);
});
on('DELETE', '/pro/staff/:id', (c, p) => {
  const s = ownedSalon(c);
  const m = s.staff.find((x) => x.id === p.id);
  if (!m) throw notFound('Membre');
  if (!s.staff.some((x) => x.isActive && x.id !== m.id)) throw conflict('LAST_STAFF', 'Il faut au moins un membre actif.');
  const avenir = c.w.bookings.filter((b) => b.staffId === m.id && (b.status === 'pending' || b.status === 'confirmed') && Date.parse(b.startsAt) >= Date.now()).length;
  if (avenir) throw conflict('STAFF_HAS_UPCOMING', `Ce membre a encore ${avenir} rendez-vous à venir : confiez-les à quelqu'un d'autre avant de le supprimer.`);
  if (c.w.bookings.some((b) => b.staffId === m.id)) {
    // Historique : marqué supprimé, son nom reste sur ses anciens rendez-vous.
    m.isActive = false;
    (m as { deletedAt?: string }).deletedAt = new Date().toISOString();
    touch(c.w, s);
    return ok({ deleted: true, deactivated: false });
  }
  s.staff = s.staff.filter((x) => x.id !== m.id);
  touch(c.w, s);
  return ok({ deleted: true, deactivated: false });
});
on('GET', '/pro/staff/:id/hours', (c, p) => {
  ownedSalon(c);
  return ok(c.w.staffHours.filter((h) => h.staffId === p.id).sort((a, b) => a.dayOfWeek - b.dayOfWeek));
});
on('PUT', '/pro/staff/:id/hours', (c, p) => {
  const s = ownedSalon(c);
  if (!s.staff.some((x) => x.id === p.id)) throw notFound('Membre');
  const hours = (c.body.hours as { dayOfWeek: number; startsAt: string; endsAt: string }[]) ?? [];
  c.w.staffHours = [...c.w.staffHours.filter((h) => h.staffId !== p.id), ...hours.map((h): StaffHour => ({ id: uid(), staffId: p.id!, dayOfWeek: h.dayOfWeek as 0, startsAt: h.startsAt, endsAt: h.endsAt }))];
  const ranges = hours.length ? hours.map((h) => ({ dayOfWeek: h.dayOfWeek, start: h.startsAt, end: h.endsAt })) : s.openingHours.filter((h) => !h.isClosed).map((h) => ({ dayOfWeek: h.dayOfWeek, start: h.opensAt, end: h.closesAt }));
  saveWorld();
  return ok({ outsideBookings: outsideHours(c.w, s.id, ranges, p.id, c.now) });
});

// ---------------------------------------------------------------------------------------------
// Espace pro : clients
// ---------------------------------------------------------------------------------------------
on('GET', '/pro/clients', (c) => {
  const s = ownedSalon(c);
  const q = c.query.get('q') ? unaccent(c.query.get('q')!) : '';
  const limit = num(c.query.get('limit'), 30);
  const offset = num(c.query.get('cursor'), 0);
  const all = proClients(c.w, s.id, c.now);
  const items = all.filter((x) => !q || unaccent(x.name).includes(q) || (x.phone ?? '').includes(q.replace(/\s/g, '')));
  return ok({ ...page(items, offset, limit), total: items.length, blockedCount: all.filter((x) => x.blocked).length });
});
on('GET', '/pro/clients/:key', (c, p) => {
  const s = ownedSalon(c);
  const one = proClients(c.w, s.id, c.now).find((x) => x.clientKey === decodeURIComponent(p.key!));
  if (!one) throw notFound('Client');
  return ok(one);
});
on('GET', '/pro/clients/:key/history', (c, p) => {
  const s = ownedSalon(c);
  const key = decodeURIComponent(p.key!);
  const status = c.query.get('status');
  const limit = num(c.query.get('limit'), 50);
  const offset = num(c.query.get('cursor'), 0);
  const rows = c.w.bookings
    .filter((b) => b.salonId === s.id && clientKeyOf(c.w, b) === key && (!status || b.status === status))
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
    .map((b) => ({ id: b.id, startsAt: b.startsAt, endsAt: b.endsAt, serviceName: b.serviceName, priceDa: b.priceDa, status: b.status, cancelledBy: b.cancelledBy, staffName: s.staff.find((x) => x.id === b.staffId)?.displayName ?? null }));
  return ok({ ...page(rows, offset, limit), total: rows.length });
});
on('PUT', '/pro/clients/:key/notes', (c, p) => {
  const s = ownedSalon(c);
  c.w.notes[`${s.id}:${decodeURIComponent(p.key!)}`] = c.body.notes as string;
  saveWorld();
  return none();
});
/** Retire tout blocage de cette personne : par identité, par compte, par numéro (comme l'API). */
function clearBlocks(c: Ctx, salonId: string, key: string): { clientId: string | null; phone: string | null } {
  const client = proClients(c.w, salonId, c.now).find((x) => x.clientKey === key);
  if (!client) throw notFound('Client');
  c.w.blocked = c.w.blocked.filter(
    (x) =>
      !(
        x.salonId === salonId &&
        (x.clientKey === key ||
          (client.clientId && x.clientId === client.clientId) ||
          (client.phone && x.phone === client.phone))
      ),
  );
  return { clientId: client.clientId, phone: client.phone };
}

on('GET', '/pro/reviews', (c) => {
  const s = ownedSalon(c);
  const limit = num(c.query.get('limit'), 20);
  const offset = num(c.query.get('cursor'), 0);
  const sansReponse = c.query.get('unanswered') === 'true';
  const rows = c.w.reviews
    .filter((r) => r.salonId === s.id && (!sansReponse || !r.reply))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => {
      const b = c.w.bookings.find((x) => x.id === r.bookingId);
      return {
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt,
        authorName: r.authorName,
        reply: r.reply ?? null,
        repliedAt: r.repliedAt ?? null,
        bookingId: r.bookingId,
        serviceName: b?.serviceName ?? '',
        startsAt: b?.startsAt ?? r.createdAt,
      };
    });
  return ok(page(rows, offset, limit));
});
on('GET', '/pro/reviews/unanswered', (c) => {
  const s = ownedSalon(c);
  return ok({ count: c.w.reviews.filter((r) => r.salonId === s.id && !r.reply).length });
});
on('PUT', '/pro/reviews/:id/reply', (c, p) => {
  const s = ownedSalon(c);
  const r = c.w.reviews.find((x) => x.id === p.id && x.salonId === s.id);
  if (!r) throw notFound('Avis');
  const texte = String((c.body as { reply?: string }).reply ?? '').trim();
  r.reply = texte || null;
  r.repliedAt = texte ? new Date(c.now).toISOString() : null;
  saveWorld();
  return ok({ id: r.id, reply: r.reply, repliedAt: r.repliedAt });
});

on('POST', '/pro/clients/block', (c) => {
  const s = ownedSalon(c);
  const { clientKey, reason } = c.body as { clientKey: string; reason?: string };
  const who = clearBlocks(c, s.id, clientKey);
  if (who.clientId && who.clientId === c.user!.id) throw bad('SELF_BLOCK', 'Vous ne pouvez pas vous bloquer vous-même.');
  c.w.blocked.push({ id: uid(), salonId: s.id, clientKey, clientId: who.clientId, phone: who.phone, reason: reason ?? null });
  saveWorld();
  return none();
});
on('POST', '/pro/clients/unblock', (c) => {
  const s = ownedSalon(c);
  clearBlocks(c, s.id, (c.body as { clientKey: string }).clientKey);
  saveWorld();
  return none();
});

// ---------------------------------------------------------------------------------------------
// Espace pro : fermetures
// ---------------------------------------------------------------------------------------------
on('GET', '/pro/blocks', (c) => {
  const s = ownedSalon(c);
  const from = c.query.get('from') ?? toLocalDateKey(new Date(c.now));
  const to = c.query.get('to') ?? addDaysToKey(from, 30);
  const fromI = localDateTimeToISO(from, '00:00');
  const toI = localDateTimeToISO(addDaysToKey(to, 1), '00:00');
  return ok({ items: c.w.blocks.filter((t) => t.salonId === s.id && t.startsAt < toI && t.endsAt > fromI).sort((a, b) => a.startsAt.localeCompare(b.startsAt)) });
});
on('POST', '/pro/blocks', (c) => {
  const s = ownedSalon(c);
  const b = c.body as { staffId?: string | null; startsAt: string; endsAt: string; reason?: string; cancelBookings?: boolean };
  if (b.staffId && !s.staff.some((x) => x.id === b.staffId)) throw notFound('Membre');
  const hits = c.w.bookings.filter((x) => x.salonId === s.id && (x.status === 'pending' || x.status === 'confirmed') && x.startsAt < b.endsAt && x.endsAt > b.startsAt && (!b.staffId || x.staffId === b.staffId)).sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  if (hits.length && !b.cancelBookings)
    throw conflict('BLOCK_CONFLICT', `${hits.length} rendez-vous ${hits.length > 1 ? 'tombent' : 'tombe'} dans cette période.`, hits.map((x) => ({ id: x.id, clientName: x.clientName, serviceName: x.serviceName, startsAt: x.startsAt })));
  for (const x of hits) setStatus(c.w, x, { status: 'cancelled', cancelledAt: new Date(c.now).toISOString(), cancelledBy: 'salon', cancellationReason: b.reason?.trim() || 'Fermeture du salon' });
  const t: TimeBlock = { id: uid(), salonId: s.id, staffId: b.staffId ?? null, startsAt: new Date(b.startsAt).toISOString(), endsAt: new Date(b.endsAt).toISOString(), reason: b.reason ?? null };
  c.w.blocks.push(t);
  saveWorld();
  return created(t);
});
on('DELETE', '/pro/blocks/:id', (c, p) => {
  const s = ownedSalon(c);
  if (!c.w.blocks.some((t) => t.id === p.id && t.salonId === s.id)) throw notFound('Blocage');
  c.w.blocks = c.w.blocks.filter((t) => t.id !== p.id);
  saveWorld();
  return none();
});

// ---------------------------------------------------------------------------------------------
// Espace pro : réservations
// ---------------------------------------------------------------------------------------------
const TRANSITIONS: Record<string, string[]> = { pending: ['confirmed', 'cancelled'], confirmed: ['completed', 'no_show', 'cancelled'], completed: ['no_show'], cancelled: [], no_show: ['completed'] };
const proBooking = (c: Ctx, id: string) => {
  const s = ownedSalon(c);
  const b = c.w.bookings.find((x) => x.id === id && x.salonId === s.id);
  if (!b) throw notFound('Réservation');
  return { s, b };
};

on('GET', '/pro/bookings', (c) => {
  const s = ownedSalon(c);
  const from = c.query.get('from') ?? toLocalDateKey(new Date(c.now));
  const to = c.query.get('to') ?? addDaysToKey(from, 6);
  const status = c.query.get('status');
  const staffId = c.query.get('staffId');
  const ref = c.w.bookings.find((b) => b.salonId === s.id && b.id === c.query.get('sameClientAs'));
  const limit = num(c.query.get('limit'), 100);
  const offset = num(c.query.get('cursor'), 0);
  const fromI = localDateTimeToISO(from, '00:00');
  const toI = localDateTimeToISO(addDaysToKey(to, 1), '00:00');
  const rows = c.w.bookings
    .filter((b) => b.salonId === s.id && b.startsAt >= fromI && b.startsAt < toI && (!status || b.status === status) && (!staffId || b.staffId === staffId))
    .filter((b) => !ref || (b.clientPhone && ref.clientPhone ? b.clientPhone === ref.clientPhone : b.clientName === ref.clientName))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((b) => withStaff(c.w, b));
  return ok(page(rows, offset, limit));
});
on('GET', '/pro/bookings/pending', (c) => {
  const s = ownedSalon(c);
  const nowI = new Date(c.now).toISOString();
  return ok({ items: c.w.bookings.filter((b) => b.salonId === s.id && b.status === 'pending' && b.startsAt >= nowI).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 100).map((b) => withStaff(c.w, b)), nextCursor: null });
});
// Rendez-vous PAS ENCORE VUS (pastille de l'agenda) : comme l'API, on les lit sur les notifications non
// lues du professionnel qui portent un rendez-vous de ce salon. Déclaré AVANT `/pro/bookings/:id`.
on('GET', '/pro/bookings/unseen', (c) => {
  const u = requireUser(c);
  const s = ownedSalon(c);
  const ids = new Set(c.w.notifications.filter((n) => n.userId === u.id && !n.readAt && n.bookingId).map((n) => n.bookingId as string));
  const rdv = c.w.bookings.filter((b) => b.salonId === s.id && ids.has(b.id));
  const byDate: Record<string, number> = {};
  for (const b of rdv) {
    const jour = toLocalDateKey(new Date(b.startsAt));
    byDate[jour] = (byDate[jour] ?? 0) + 1;
  }
  return ok({ total: rdv.length, byDate, bookingIds: rdv.map((b) => b.id) });
});
// Déclaré AVANT `/pro/bookings/:id/seen` et `/pro/bookings/:id`, comme l'API : seuls les rendez-vous du salon.
on('POST', '/pro/bookings/seen', (c) => {
  const u = requireUser(c);
  const s = ownedSalon(c);
  const ids = new Set(((c.body as { ids?: string[] })?.ids ?? []).filter((id) => c.w.bookings.some((b) => b.id === id && b.salonId === s.id)));
  const now = new Date().toISOString();
  for (const n of c.w.notifications) if (n.userId === u.id && n.bookingId && ids.has(n.bookingId) && !n.readAt) n.readAt = now;
  saveWorld();
  return none();
});
on('POST', '/pro/bookings/:id/seen', (c, p) => {
  const u = requireUser(c);
  const now = new Date().toISOString();
  for (const n of c.w.notifications) if (n.userId === u.id && n.bookingId === p.id && !n.readAt) n.readAt = now;
  saveWorld();
  return none();
});
on('POST', '/pro/bookings', (c) => {
  const s = ownedSalon(c);
  const body = c.body as { serviceId?: string; serviceIds?: string[]; staffId: string; startsAt: string; clientName: string; clientPhone?: string; notes?: string; source?: Booking['source'] };
  // Plusieurs prestations = UN rendez-vous, exactement comme côté client (et comme l'API).
  const ids = body.serviceIds?.length ? body.serviceIds : [body.serviceId!];
  const services = ids.map((id) => s.services.find((x) => x.id === id)).filter((x): x is Service => !!x);
  if (services.length !== ids.length) throw notFound('Service');
  const first = services[0]!;
  const svc = { ...first, name: services.map((x) => x.name).join(' + '), durationMinutes: services.reduce((a, x) => a + x.durationMinutes, 0), priceDa: services.reduce((a, x) => a + x.priceDa, 0) };
  const staff = pickStaffFor(c.w, s, body.startsAt, svc.durationMinutes, body.staffId, undefined, false, undefined, c.now);
  const b = bookingRow(s, svc, staff.id, new Date(body.startsAt).toISOString(), 'confirmed', { id: null, name: body.clientName, phone: body.clientPhone ?? null }, { source: body.source ?? 'walk_in', notes: body.notes ?? null });
  c.w.bookings.push(b);
  onBookingChange(c.w, null, b);
  saveWorld();
  return created(withStaff(c.w, b));
});
on('GET', '/pro/bookings/:id', (c, p) => ok(withStaff(c.w, proBooking(c, p.id!).b)));
on('POST', '/pro/bookings/:id/status', (c, p) => {
  const { b } = proBooking(c, p.id!);
  const status = c.body.status as Booking['status'];
  if (!TRANSITIONS[b.status]?.includes(status)) throw conflict('INVALID_TRANSITION', `Impossible de passer de "${b.status}" à "${status}".`);
  const startMs = new Date(b.startsAt).getTime();
  if (status === 'confirmed' && startMs < c.now) throw conflict('BOOKING_EXPIRED', "L'heure de cette demande est passée : elle ne peut plus être confirmée.");
  if (status === 'no_show' && startMs > c.now) throw conflict('NOT_STARTED', "Le rendez-vous n'a pas encore commencé.");
  setStatus(c.w, b, { status });
  return ok(withStaff(c.w, b));
});
on('POST', '/pro/bookings/:id/cancel', (c, p) => {
  const { b } = proBooking(c, p.id!);
  const body = c.body as { reason?: string; late?: boolean };
  if (!TRANSITIONS[b.status]?.includes('cancelled')) throw conflict('BOOKING_NOT_CANCELLABLE', 'Cette réservation ne peut plus être annulée.');
  if (body.late) {
    if (!isLate(b.startsAt, c.now)) throw conflict('NOT_LATE_YET', `Le retard toléré (${LATE_TOLERANCE_MINUTES} min) n'est pas encore dépassé.`);
  } else if (new Date(b.startsAt).getTime() < c.now) throw conflict('BOOKING_STARTED', 'Ce rendez-vous est passé : marquez-le « Terminé », « Client absent » ou annulez-le pour retard.');
  setStatus(c.w, b, { status: 'cancelled', cancelledAt: new Date(c.now).toISOString(), cancelledBy: 'salon', cancellationReason: body.reason ?? (body.late ? `Retard de plus de ${LATE_TOLERANCE_MINUTES} min` : null), cancellationKind: body.late ? 'late' : null });
  return ok(withStaff(c.w, b));
});
on('POST', '/pro/bookings/:id/reschedule', (c, p) => {
  const { s, b } = proBooking(c, p.id!);
  const startsAt = new Date(c.body.startsAt as string).toISOString();
  const wanted = (c.body.staffId as string | null | undefined) ?? b.staffId;
  if (wanted && !staffPick(s, wanted)) throw notFound('Membre');
  const staff = pickStaffFor(c.w, s, startsAt, b.durationMinutes, wanted, undefined, false, b.id, c.now);
  const before = { ...b };
  Object.assign(b, { startsAt, endsAt: new Date(new Date(startsAt).getTime() + b.durationMinutes * 60_000).toISOString(), staffId: staff.id, updatedAt: new Date().toISOString() });
  onBookingChange(c.w, before, b);
  saveWorld();
  return ok(withStaff(c.w, b));
});

// ---------------------------------------------------------------------------------------------
// Authentification : sans objet en démonstration
// ---------------------------------------------------------------------------------------------
on('POST', '/auth/:any', () => {
  throw bad('DEMO', 'Indisponible en démonstration.');
});

export function dispatch(c: Ctx): Result {
  advance(c.w, c.now);
  for (const r of routes) {
    if (r.m !== c.method) continue;
    const m = r.re.exec(c.path);
    if (!m) continue;
    const params: Record<string, string> = {};
    r.keys.forEach((k, i) => (params[k] = m[i + 1]!));
    return r.h(c, params);
  }
  throw notFound('Ressource');
}

export { getWorld };
