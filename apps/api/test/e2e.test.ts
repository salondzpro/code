/**
 * Test de bout en bout contre le VRAI projet Supabase (utilise SUPABASE_SECRET_KEY).
 * Crée des utilisateurs jetables, déroule le parcours pro + client, vérifie
 * l'atomicité des réservations concurrentes, puis nettoie tout.
 *
 *   pnpm --filter @salondz/api test
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { addDaysToKey, CANCEL_ABUSE_MAX, localDateTimeToISO, toLocalDateKey } from '@salondz/constants';
import { buildApp, type App } from '../src/app';
import { salonPublicResponse } from '../src/schemas/public';
import { config } from '../src/config';
import { db } from '../src/lib/supabase';
import { issueControlToken } from '../src/lib/control';
import { sessionAal2 } from '../../../scripts/deux-etapes.mjs';

const RUN = Date.now().toString(36);
const PASSWORD = `Test-${RUN}-Aa1!`;

interface TestUser {
  id: string;
  email: string;
  token: string;
}

async function createUser(label: string, role: 'client' | 'pro', fullName: string): Promise<TestUser> {
  const email = `e2e-${label}-${RUN}@salondz.test`;
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: fullName },
  });
  if (error) throw error;
  const res = await fetch(`${config.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: config.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const json = (await res.json()) as { access_token?: string; error_description?: string; msg?: string };
  if (!json.access_token) throw new Error(`login failed: ${JSON.stringify(json)}`);
  return { id: data.user.id, email, token: json.access_token };
}

let app: App;
let pro: TestUser;
let clientA: TestUser;
let clientB: TestUser;
let clientC: TestUser;
let fusion: TestUser;
let clientD: TestUser;
/** Personne concernée et réservatrice d'un rendez-vous pris pour autrui (créées dans leur test). */
let beneficiaire: TestUser;
let reservante: TestUser;
let salonId = '';
let salonSlug = '';
let serviceId = '';
let staffId = '';
let winnerToken = '';
let stalePendingId = '';
const dateKey = addDaysToKey(toLocalDateKey(), 3);
const slotIso = localDateTimeToISO(dateKey, '10:00');

const call = (method: string, url: string, token?: string, body?: unknown, extra: Record<string, string> = {}) =>
  app.inject({
    method: method as 'GET',
    url,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...extra,
    },
    payload: body === undefined ? undefined : JSON.stringify(body),
  });

before(async () => {
  app = await buildApp();
  [pro, clientA, clientB] = await Promise.all([
    createUser('pro', 'pro', 'Karim Barber'),
    createUser('clienta', 'client', 'Amine Test'),
    createUser('clientb', 'client', 'Yasmine Test'),
  ]);
});

after(async () => {
  await app?.close();
  for (const u of [pro, clientA, clientB, clientC, clientD, beneficiaire, reservante, fusion]) {
    if (u?.id) await db.auth.admin.deleteUser(u.id);
  }
});

test('health', async () => {
  const r = await call('GET', '/health');
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().ok, true);
});

test('JWT ES256 accepté : GET /v1/me renvoie le profil créé par trigger', async () => {
  const r = await call('GET', '/v1/me', pro.token);
  assert.equal(r.statusCode, 200, r.body);
  const body = r.json();
  assert.equal(body.profile.id, pro.id);
  assert.equal(body.profile.role, 'pro');
  assert.equal(body.profile.fullName, 'Karim Barber');
  assert.equal(body.salon, null);
});

test('sans token → 401', async () => {
  const r = await call('GET', '/v1/me');
  assert.equal(r.statusCode, 401);
  assert.equal(r.json().error.code, 'UNAUTHORIZED');
});

test('pro : création du salon (slug auto, staff par défaut, horaires par défaut)', async () => {
  const r = await call('POST', '/v1/pro/salon', pro.token, {
    name: `Barber Élégance ${RUN}`,
    wilayaCode: 16,
    city: 'Alger Centre',
    address: '12 rue Didouche Mourad',
    phone: '05 51 23 45 67',
    genderTarget: 'men',
    categoryIds: ['barbier', 'coiffure-homme'],
  });
  assert.equal(r.statusCode, 201, r.body);
  const s = r.json();
  salonId = s.id;
  salonSlug = s.slug;
  assert.match(s.slug, /^barber-elegance-/);
  assert.equal(s.phone, '+213551234567');
  assert.deepEqual(s.categoryIds, ['barbier', 'coiffure-homme']);
  assert.equal(s.staff.length, 1);
  assert.equal(s.staff[0].displayName, 'Karim Barber');
  staffId = s.staff[0].id;
  assert.equal(s.openingHours.length, 7);
  assert.equal(s.isPublished, false);
});

test('pro : impossible de publier sans service', async () => {
  const r = await call('PATCH', '/v1/pro/salon', pro.token, { isPublished: true });
  assert.equal(r.statusCode, 400);
  assert.equal(r.json().error.code, 'CANNOT_PUBLISH');
});

test('pro : ajout service + horaires 7j/7 + publication', async () => {
  const svc = await call('POST', '/v1/pro/services', pro.token, { name: 'Coupe + barbe', durationMinutes: 30, priceDa: 800 });
  assert.equal(svc.statusCode, 201, svc.body);
  serviceId = svc.json().id;

  const hours = await call('PUT', '/v1/pro/salon/hours', pro.token, {
    hours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, opensAt: '09:00', closesAt: '19:00', isClosed: false })),
  });
  assert.equal(hours.statusCode, 200, hours.body);

  const pub = await call('PATCH', '/v1/pro/salon', pro.token, { isPublished: true, slotIntervalMinutes: 30 });
  assert.equal(pub.statusCode, 200, pub.body);
  assert.equal(pub.json().isPublished, true);
});

test('public : recherche (wilaya + catégorie + texte accentué)', async () => {
  const r = await call('GET', `/v1/salons?wilaya=16&category=barbier&q=elegance`);
  assert.equal(r.statusCode, 200, r.body);
  const items = r.json().items as { id: string; minPriceDa: number }[];
  const mine = items.find((s) => s.id === salonId);
  assert.ok(mine, 'salon publié doit apparaître');
  assert.equal(mine.minPriceDa, 800);
  // Schéma de réponse : la carte ne transporte que ces clés (point 8 du plan).
  assert.deepEqual(
    Object.keys(mine).sort(),
    [
      'categoryIds', 'city', 'coverUrl', 'distanceKm', 'genderTarget', 'id', 'isOpenNow', 'lat',
      'lng', 'logoUrl', 'minPriceDa', 'name', 'nextAvailable', 'nextSlots', 'photoUrls',
      'ratingAvg', 'ratingCount', 'slug', 'topServices', 'wilayaCode', 'zone',
    ],
  );
});

test('public : page salon par slug (une requête, services/staff actifs)', async () => {
  const r = await call('GET', `/v1/salons/${salonSlug}`);
  assert.equal(r.statusCode, 200, r.body);
  const s = r.json();
  assert.equal(s.services.length, 1);
  assert.equal(s.staff.length, 1);
  assert.equal(s.openingHours[0].opensAt, '09:00');
  assert.match(r.headers['cache-control'] as string, /public/);
});

/**
 * Point 8 du plan de mise en production : les routes publiques passent par un schéma de réponse,
 * et le contrat est la LISTE DES CLÉS. Une colonne ajoutée demain à `salons`, `services`, `staff`
 * ou au retour d'une fonction SQL ne peut plus sortir sans qu'on l'ait décidé — ce test le dit.
 */
test('public : la fiche salon ne renvoie que les clés prévues', async () => {
  const r = await call('GET', `/v1/salons/${salonSlug}`);
  assert.equal(r.statusCode, 200, r.body);
  const s = r.json();
  assert.deepEqual(
    Object.keys(s).sort(),
    [
      'address', 'allowClientReschedule', 'autoConfirm', 'bookingHorizonDays',
      'bookingLeadTimeMinutes', 'bufferMinutes', 'cancelMinHours', 'categoryIds', 'city',
      'coverUrl', 'createdAt', 'depositMode', 'depositRequired', 'depositScope', 'depositValue', 'description', 'genderTarget', 'homeService',
      'id', 'isPublished', 'lat', 'lng', 'logoUrl', 'name', 'openingHours', 'phone', 'photos',
      'ratingAvg', 'ratingCount', 'services', 'slotIntervalMinutes', 'slotsByDuration', 'slug', 'staff', 'updatedAt',
      'wilayaCode', 'works', 'zone',
    ],
  );
  assert.deepEqual(
    Object.keys(s.services[0]).sort(),
    [
      'categoryId', 'description', 'durationMinutes', 'groupName', 'id', 'isActive', 'name',
      'options', 'photos', 'priceDa', 'priceFrom', 'salonId', 'sortOrder',
    ],
  );
  assert.deepEqual(Object.keys(s.staff[0]).sort(), ['avatarUrl', 'displayName', 'id']);
  assert.deepEqual(
    Object.keys(s.openingHours[0]).sort(),
    ['closesAt', 'dayOfWeek', 'id', 'isClosed', 'opensAt', 'salonId'],
  );

  // Le filtrage lui-même : ce qui n'est pas dans le schéma ne part pas, à tous les niveaux.
  const filtre = salonPublicResponse.parse({
    ...s,
    ownerId: 'compte-du-proprietaire',
    colonneAjouteeDemain: 'secret',
    services: s.services.map((svc: Record<string, unknown>) => ({ ...svc, coutInterne: 1 })),
    staff: s.staff.map((m: Record<string, unknown>) => ({ ...m, userId: 'compte', phone: '+213…' })),
  }) as Record<string, unknown>;
  assert.ok(!('ownerId' in filtre));
  assert.ok(!('colonneAjouteeDemain' in filtre));
  assert.ok(!('coutInterne' in (filtre.services as Record<string, unknown>[])[0]));
  assert.ok(!('userId' in (filtre.staff as Record<string, unknown>[])[0]));
  assert.ok(!('phone' in (filtre.staff as Record<string, unknown>[])[0]));
});

test('public : disponibilités du jour J+3 (créneaux de 30 min, 09:00 → 18:30)', async () => {
  const r = await call('GET', `/v1/salons/${salonId}/availability?serviceId=${serviceId}&date=${dateKey}`);
  assert.equal(r.statusCode, 200, r.body);
  const a = r.json();
  assert.equal(a.slots.length, 20);
  assert.equal(a.slots[0].startsAt, new Date(localDateTimeToISO(dateKey, '09:00')).toISOString());
  assert.equal(a.slots.at(-1).startsAt, new Date(localDateTimeToISO(dateKey, '18:30')).toISOString());
  assert.deepEqual(a.slots[0].staffIds, [staffId]);
});

test('client : réservation hors horaires refusée', async () => {
  const r = await call('POST', '/v1/bookings', clientA.token, { salonId, serviceId, startsAt: localDateTimeToISO(dateKey, '20:00') });
  assert.equal(r.statusCode, 400, r.body);
  assert.equal(r.json().error.code, 'OUTSIDE_OPENING_HOURS');
});

test('client : réservation dans le passé refusée', async () => {
  const r = await call('POST', '/v1/bookings', clientA.token, { salonId, serviceId, startsAt: '2020-01-01T10:00:00+01:00' });
  assert.equal(r.statusCode, 400, r.body);
  assert.ok(['IN_PAST', 'TOO_SOON'].includes(r.json().error.code), r.body);
});

test('COURSE : 2 clients, même créneau, en parallèle → exactement 1 succès', async () => {
  const [ra, rb] = await Promise.all([
    call('POST', '/v1/bookings', clientA.token, { salonId, serviceId, startsAt: slotIso, notes: 'A' }),
    call('POST', '/v1/bookings', clientB.token, { salonId, serviceId, startsAt: slotIso, notes: 'B' }),
  ]);
  const codes = [ra.statusCode, rb.statusCode].sort();
  assert.deepEqual(codes, [201, 409], `A=${ra.body} B=${rb.body}`);
  const loser = ra.statusCode === 409 ? ra : rb;
  assert.equal(loser.json().error.code, 'SLOT_TAKEN');
  const winner = ra.statusCode === 201 ? ra : rb;
  winnerToken = ra.statusCode === 201 ? clientA.token : clientB.token;
  const b = winner.json();
  assert.equal(b.status, 'confirmed');
  assert.equal(b.priceDa, 800);
  assert.equal(b.salon.slug, salonSlug);
  assert.equal(b.staff.id, staffId);
});

test('client : doublon du même client sur un horaire qui chevauche → ALREADY_BOOKED', async () => {
  const same = await call('POST', '/v1/bookings', winnerToken, { salonId, serviceId, startsAt: slotIso });
  assert.equal(same.statusCode, 409, same.body);
  assert.equal(same.json().error.code, 'ALREADY_BOOKED');
  const overlap = await call('POST', '/v1/bookings', winnerToken, { salonId, serviceId, startsAt: localDateTimeToISO(dateKey, '10:15') });
  assert.equal(overlap.statusCode, 409, overlap.body);
  assert.equal(overlap.json().error.code, 'ALREADY_BOOKED');
});

test('créneau pris disparaît des disponibilités', async () => {
  const r = await call('GET', `/v1/salons/${salonId}/availability?serviceId=${serviceId}&date=${dateKey}`);
  const starts = (r.json().slots as { startsAt: string }[]).map((s) => s.startsAt);
  assert.ok(!starts.includes(new Date(slotIso).toISOString()));
  assert.equal(starts.length, 19);
});

test('client : rendez-vous POUR QUELQU’UN D’AUTRE → à elle, règles comprises', async () => {
  // Un numéro identifie la personne concernée. On en donne un à clientC pour que son
  // compte soit trouvable par ce numéro, comme dans la vraie vie après vérification OTP.
  const phone = `+21377${String(Date.now()).slice(-7)}`;
  beneficiaire = await createUser('beneficiaire', 'client', 'Personne Concernée');
  reservante = await createUser('reservante', 'client', 'Celle Qui Réserve');
  const up = await db.from('profiles').update({ phone }).eq('id', beneficiaire.id);
  assert.equal(up.error, null);

  const autreJour = addDaysToKey(toLocalDateKey(), 7);
  const startsAt = localDateTimeToISO(autreJour, '14:00');
  const r = await call('POST', '/v1/bookings', reservante.token, {
    salonId,
    serviceId,
    startsAt,
    beneficiary: { fullName: 'Personne Concernée', phone },
  });
  assert.equal(r.statusCode, 201, r.body);
  const b = r.json();
  // Le rendez-vous appartient à la personne concernée, pas à celle qui réserve.
  assert.equal(b.clientId, beneficiaire.id);
  assert.equal(b.clientPhone, phone);
  assert.ok(b.bookedByName, 'qui a réservé doit être conservé');

  // La personne concernée le voit dans ses rendez-vous…
  const sien = await call('GET', '/v1/me/bookings?scope=upcoming&limit=20', beneficiaire.token);
  assert.ok((sien.json().items as { id: string }[]).some((x) => x.id === b.id), sien.body);
  // …et celle qui a réservé aussi : sans cela, une erreur de sa part serait irréparable.
  assert.ok(
    ((await call('GET', '/v1/me/bookings?scope=upcoming&limit=20', reservante.token)).json()
      .items as { id: string }[]).some((x) => x.id === b.id),
  );

  // Sans compte, le numéro seul identifie la personne : pas de compte créé dans son dos.
  const sansCompte = await call('POST', '/v1/bookings', reservante.token, {
    salonId,
    serviceId,
    startsAt: localDateTimeToISO(autreJour, '14:30'),
    beneficiary: { fullName: 'Amina Bensalem', phone: '+213770999888' },
  });
  assert.equal(sansCompte.statusCode, 201, sansCompte.body);
  assert.equal(sansCompte.json().clientId, null);
  assert.equal(sansCompte.json().clientName, 'Amina Bensalem');

  // La règle du doublon porte sur la PERSONNE CONCERNÉE : une autre cliente qui réserve
  // pour elle au même horaire est refusée pour cette raison, pas pour le créneau.
  const dup = await call('POST', '/v1/bookings', clientB.token, {
    salonId,
    serviceId,
    startsAt,
    beneficiary: { fullName: 'Personne Concernée', phone },
  });
  assert.equal(dup.statusCode, 409, dup.body);
  assert.equal(dup.json().error.code, 'ALREADY_BOOKED');

  // L'avis reste à la personne concernée : on ne note pas une visite qu'on n'a pas faite.
  const avis = await call('POST', `/v1/bookings/${b.id}/review`, reservante.token, { rating: 5 });
  assert.ok([403, 404, 409].includes(avis.statusCode), avis.body);

  for (const id of [b.id, sansCompte.json().id as string]) {
    const undo = await call('POST', `/v1/pro/bookings/${id}/cancel`, pro.token, { reason: 'Test' });
    assert.equal(undo.statusCode, 200, undo.body);
  }
});

test('pro : walk-in chevauchant (10:15) refusé, 10:30 accepté', async () => {
  const bad = await call('POST', '/v1/pro/bookings', pro.token, {
    serviceId,
    staffId,
    startsAt: localDateTimeToISO(dateKey, '10:15'),
    clientName: 'Client de passage',
  });
  assert.equal(bad.statusCode, 409, bad.body);
  assert.equal(bad.json().error.code, 'SLOT_TAKEN');

  const ok = await call('POST', '/v1/pro/bookings', pro.token, {
    serviceId,
    staffId,
    startsAt: localDateTimeToISO(dateKey, '10:30'),
    clientName: 'Client de passage',
    clientPhone: '0661234567',
  });
  assert.equal(ok.statusCode, 201, ok.body);
  assert.equal(ok.json().source, 'walk_in');
  assert.equal(ok.json().clientPhone, '+213661234567');
});

test('pro : agenda du jour + stats + notifications côté pro', async () => {
  const r = await call('GET', `/v1/pro/bookings?from=${dateKey}&to=${dateKey}`, pro.token);
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().items.length, 2);

  const stats = await call('GET', '/v1/pro/stats', pro.token);
  assert.equal(stats.statusCode, 200, stats.body);

  const notifs = await call('GET', '/v1/me/notifications', pro.token);
  assert.equal(notifs.statusCode, 200, notifs.body);
  assert.ok(notifs.json().items.some((n: { type: string }) => n.type === 'booking_created'));
});

test('client : mes réservations à venir, déplacement, annulation', async () => {
  const winnerToken = (await call('GET', '/v1/me/bookings?scope=upcoming', clientA.token)).json().items.length ? clientA.token : clientB.token;
  const mine = await call('GET', '/v1/me/bookings?scope=upcoming', winnerToken);
  assert.equal(mine.statusCode, 200, mine.body);
  assert.equal(mine.json().items.length, 1);
  const id = mine.json().items[0].id as string;

  const moved = await call('POST', `/v1/bookings/${id}/reschedule`, winnerToken, { startsAt: localDateTimeToISO(dateKey, '14:00') });
  assert.equal(moved.statusCode, 200, moved.body);
  assert.equal(new Date(moved.json().startsAt).toISOString(), new Date(localDateTimeToISO(dateKey, '14:00')).toISOString());
  assert.equal(moved.json().status, 'confirmed', 'le statut est conservé par le report');

  // Le report est notifié comme « déplacé » : ni annulation ni re-confirmation parasites (trigger).
  const notifs = (await call('GET', '/v1/me/notifications', winnerToken)).json().items as { type: string; bookingId: string | null }[];
  const mine2 = notifs.filter((n) => n.bookingId === id);
  assert.ok(mine2.some((n) => n.type === 'booking_rescheduled'), JSON.stringify(mine2));
  assert.ok(!mine2.some((n) => n.type === 'booking_cancelled'), JSON.stringify(mine2));
  const proNotifs = (await call('GET', '/v1/me/notifications', pro.token)).json().items as { type: string; bookingId: string | null }[];
  assert.ok(proNotifs.some((n) => n.type === 'booking_rescheduled' && n.bookingId === id), 'le pro est prévenu du report');

  // Règles du salon appliquées en SQL : report désactivé, puis délai d'annulation dépassé (168 h > J+3).
  await call('PATCH', '/v1/pro/salon', pro.token, { allowClientReschedule: false });
  const disabled = await call('POST', `/v1/bookings/${id}/reschedule`, winnerToken, { startsAt: localDateTimeToISO(dateKey, '15:00') });
  assert.equal(disabled.statusCode, 409, disabled.body);
  assert.equal(disabled.json().error.code, 'RESCHEDULE_DISABLED');
  await call('PATCH', '/v1/pro/salon', pro.token, { allowClientReschedule: true, cancelMinHours: 168 });
  const tooLate = await call('POST', `/v1/bookings/${id}/reschedule`, winnerToken, { startsAt: localDateTimeToISO(dateKey, '15:00') });
  assert.equal(tooLate.statusCode, 409, tooLate.body);
  assert.equal(tooLate.json().error.code, 'CANCEL_TOO_LATE');
  const cancelTooLate = await call('POST', `/v1/bookings/${id}/cancel`, winnerToken, {});
  assert.equal(cancelTooLate.statusCode, 409, cancelTooLate.body);
  assert.equal(cancelTooLate.json().error.code, 'CANCEL_TOO_LATE');
  await call('PATCH', '/v1/pro/salon', pro.token, { cancelMinHours: 2 });

  const otherToken = winnerToken === clientA.token ? clientB.token : clientA.token;
  const forbidden = await call('POST', `/v1/bookings/${id}/cancel`, otherToken, {});
  assert.equal(forbidden.statusCode, 404);

  const cancelled = await call('POST', `/v1/bookings/${id}/cancel`, winnerToken, { reason: 'Empêchement' });
  assert.equal(cancelled.statusCode, 200, cancelled.body);
  assert.equal(cancelled.json().status, 'cancelled');
  assert.equal(cancelled.json().cancelledBy, 'client');

  const again = await call('POST', `/v1/bookings/${id}/cancel`, winnerToken, {});
  assert.equal(again.statusCode, 409);
});

test(`anti-abus : ${CANCEL_ABUSE_MAX} annulations tolérées en 30 jours, la suivante suspend (BOOKING_SUSPENDED)`, async () => {
  // Client dédié : le compteur d'annulations est propre, sans dépendre des tests précédents.
  clientD = await createUser('clientd', 'client', 'Nadia Test');
  const times = ['09:00', '09:30', '11:30', '12:00', '12:30', '13:00', '13:30', '15:00', '15:30', '16:30'];
  assert.ok(times.length > CANCEL_ABUSE_MAX, 'il faut un créneau libre de plus que le seuil toléré');
  for (const hm of times.slice(0, CANCEL_ABUSE_MAX)) {
    const r = await call('POST', '/v1/bookings', clientD.token, { salonId, serviceId, startsAt: localDateTimeToISO(dateKey, hm) });
    assert.equal(r.statusCode, 201, r.body);
    const c = await call('POST', `/v1/bookings/${r.json().id}/cancel`, clientD.token, { reason: 'Test' });
    assert.equal(c.statusCode, 200, c.body);
  }

  // Le seuil est une tolérance : à CANCEL_ABUSE_MAX annulations, rien n'est suspendu et le client réserve encore.
  const tolerated = await call('GET', '/v1/me', clientD.token);
  assert.equal(tolerated.json().standing.cancellations, CANCEL_ABUSE_MAX, tolerated.body);
  assert.equal(tolerated.json().standing.suspendedUntil, null, tolerated.body);
  const again = await call('POST', '/v1/bookings', clientD.token, { salonId, serviceId, startsAt: localDateTimeToISO(dateKey, times[CANCEL_ABUSE_MAX]!) });
  assert.equal(again.statusCode, 201, again.body);

  // L'annulation suivante (au-delà du seuil) déclenche la suspension.
  const overLimit = await call('POST', `/v1/bookings/${again.json().id}/cancel`, clientD.token, { reason: 'Test' });
  assert.equal(overLimit.statusCode, 200, overLimit.body);
  const me = await call('GET', '/v1/me', clientD.token);
  assert.equal(me.json().standing.cancellations, CANCEL_ABUSE_MAX + 1, me.body);
  assert.ok(me.json().standing.suspendedUntil, 'suspension active');
  const blocked = await call('POST', '/v1/bookings', clientD.token, { salonId, serviceId, startsAt: localDateTimeToISO(dateKey, times[CANCEL_ABUSE_MAX + 1]!) });
  assert.equal(blocked.statusCode, 409, blocked.body);
  assert.equal(blocked.json().error.code, 'BOOKING_SUSPENDED');

  // Les autres clients ne sont pas concernés.
  const other = await call('GET', '/v1/me', clientA.token);
  assert.equal(other.json().standing.suspendedUntil, null, other.body);
});

test('sécurité : fiche publique sans propriétaire, lien définitif, téléphone vérifié immuable', async () => {
  const pub = await call('GET', `/v1/salons/${salonSlug}`);
  assert.equal(pub.statusCode, 200, pub.body);
  assert.ok(!('ownerId' in pub.json()), "l'identifiant du propriétaire ne doit pas être exposé");
  assert.ok(pub.json().staff.every((s: Record<string, unknown>) => !('userId' in s)), 'les comptes des membres ne sont pas exposés');

  // Le champ `slug` n'est pas accepté par le schéma : il est ignoré, le lien reste définitif.
  const slug = await call('PATCH', '/v1/pro/salon', pro.token, { slug: 'autre-lien' });
  assert.equal(slug.statusCode, 200, slug.body);
  assert.equal(slug.json().slug, salonSlug, 'le lien est inchangé');
  assert.equal((await call('GET', `/v1/salons/${salonSlug}`)).statusCode, 200);
  assert.equal((await call('GET', '/v1/salons/autre-lien')).statusCode, 404);
});

test('sécurité : les fonctions réservées à l\'API ne sont pas appelables via PostgREST par un compte', async () => {
  const asClient = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${clientB.token}` } },
  });
  const stats = await asClient.rpc('pro_stats', { p_salon_id: salonId, p_from: dateKey, p_to: dateKey });
  assert.ok(stats.error, 'pro_stats doit être refusée');
  assert.equal(stats.error?.code, '42501', JSON.stringify(stats.error));
  const forged = await asClient.rpc('create_booking_multi', {
    p_salon_id: salonId,
    p_service_ids: [serviceId],
    p_staff_id: staffId,
    p_starts_at: localDateTimeToISO(dateKey, '16:00'),
    p_client_id: clientA.id,
    p_client_name: 'Usurpateur',
    p_enforce_rules: false,
  });
  assert.ok(forged.error, 'create_booking_multi doit être refusée');
  assert.equal(forged.error?.code, '42501', JSON.stringify(forged.error));
  const direct = await asClient.rpc('reschedule_booking', { p_booking_id: '00000000-0000-0000-0000-000000000000', p_starts_at: localDateTimeToISO(dateKey, '16:00'), p_enforce_rules: false });
  assert.equal(direct.error?.code, '42501', JSON.stringify(direct.error));
  // Les fonctions publiques (lecture) restent accessibles.
  const slots = await asClient.rpc('get_available_slots_for', { p_salon_id: salonId, p_duration_minutes: 30, p_date: dateKey });
  assert.equal(slots.error, null, JSON.stringify(slots.error));
});

test('realtime : le pro abonné (RLS) reçoit l\'événement quand un client réserve', async (t) => {
  const asPro = createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${pro.token}` } },
  });
  try {
    await asPro.realtime.setAuth(pro.token);
    let onInsert: (row: { id: string }) => void = () => undefined;
    const received = new Promise<{ id: string } | null>((resolve) => {
      onInsert = resolve;
      // La réplication Realtime peut être en retard : on n'échoue pas si rien n'arrive (résultat null).
      setTimeout(() => resolve(null), 30_000).unref();
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('abonnement realtime sans réponse en 15 s')), 15_000);
      timer.unref();
      asPro
        .channel(`e2e-salon:${salonId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bookings', filter: `salon_id=eq.${salonId}` }, (payload) => onInsert(payload.new as { id: string }))
        .subscribe((status, err) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timer);
            resolve();
          }
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            clearTimeout(timer);
            reject(err ?? new Error(status));
          }
        });
    });
    // Laisse le filtre postgres_changes s'enregistrer côté serveur avant l'écriture.
    await new Promise((r) => setTimeout(r, 1500));
    const r = await call('POST', '/v1/bookings', clientA.token, { salonId, serviceId, startsAt: localDateTimeToISO(dateKey, '17:30') });
    assert.equal(r.statusCode, 201, r.body);
    const evt = await received;
    // Correctness vérifiée quand l'événement arrive ; sinon on ne bloque pas la CI (dépendance externe).
    if (evt) assert.equal(evt.id, r.json().id);
    else t.diagnostic('realtime : aucun événement reçu dans le délai (réplication en retard) — test non bloquant');
  } finally {
    // Toujours fermer la socket : sinon le processus de test ne se termine jamais.
    await asPro.removeAllChannels();
    asPro.realtime.disconnect();
  }
});

test('connexion de démonstration : adresse → vraie session ; ancien numéro + code fixe ; inconnu → 401', async () => {
  const bad = await call('POST', '/v1/auth/dev-login', undefined, { phone: '0603044618', code: '0000' });
  assert.equal(bad.statusCode, 401, bad.body);
  const unknown = await call('POST', '/v1/auth/dev-login', undefined, { email: 'inconnu@salondz.com' });
  assert.equal(unknown.statusCode, 401, unknown.body);
  // Seul le code officiel « 1111 » passe pour l'ancien chemin par numéro.
  const five = await call('POST', '/v1/auth/dev-login', undefined, { phone: '0603044618', code: '11111' });
  assert.equal(five.statusCode, 401, five.body);

  const cli = await call('POST', '/v1/auth/dev-login', undefined, { email: 'client@salondz.com' });
  assert.equal(cli.statusCode, 200, cli.body);
  assert.equal(cli.json().role, 'client');
  assert.ok(cli.json().accessToken && cli.json().refreshToken, cli.body);
  const me = await call('GET', '/v1/me', cli.json().accessToken);
  assert.equal(me.statusCode, 200, me.body);
  assert.equal(me.json().profile.role, 'client');
  assert.equal(me.json().profile.market, 'men');
  assert.equal(me.json().profile.phone, '+213550100003');
  // Le client de démonstration a un historique : rendez-vous passés et à venir.
  const mine = await call('GET', '/v1/me/bookings?scope=upcoming', cli.json().accessToken);
  assert.equal(mine.statusCode, 200, mine.body);
  assert.ok((mine.json().items ?? mine.json()).length >= 1, 'au moins un rendez-vous à venir');

  // Ancien numéro (application mobile) → même compte.
  const alias = await call('POST', '/v1/auth/dev-login', undefined, { phone: '0603044618', code: '1111' });
  assert.equal(alias.statusCode, 200, alias.body);
  assert.equal(alias.json().email, 'client@salondz.com');

  for (const [email, min] of [
    ['pro-homme@salondz.com', 13],
    ['pro-femme@salondz.com', 20],
  ] as const) {
    const pro = await call('POST', '/v1/auth/dev-login', undefined, { email });
    assert.equal(pro.statusCode, 200, pro.body);
    assert.equal(pro.json().role, 'pro');
    const proSalon = await call('GET', '/v1/pro/salon', pro.json().accessToken);
    assert.equal(proSalon.statusCode, 200, proSalon.body);
    assert.ok(proSalon.json().salon, 'le salon de démonstration doit exister');
    assert.equal(proSalon.json().salon.isPublished, true);
    assert.ok(proSalon.json().salon.services.length >= min, `au moins ${min} prestations`);
    assert.ok(proSalon.json().salon.services.every((s: { photos?: unknown[] }) => (s.photos ?? []).length >= 1), 'une photo par prestation');
  }

  // Idempotent : une seconde connexion réussit sur le même compte. (La cliente « femme » n'est plus
  // un compte de connexion — `login: false` dans DEMO_ACCOUNTS — : elle doit être refusée.)
  const again = await call('POST', '/v1/auth/dev-login', undefined, { email: 'client@salondz.com' });
  assert.equal(again.statusCode, 200, again.body);
  const noLogin = await call('POST', '/v1/auth/dev-login', undefined, { email: 'clientfemme@salondz.internal' });
  assert.equal(noLogin.statusCode, 401, noLogin.body);

  // La démonstration réelle vit dans le navigateur : ces comptes de test ne doivent rien laisser en base
  // (leurs salons seraient publiés sur la marketplace).
  for (const email of ['pro-homme@salondz.com', 'pro-femme@salondz.com', 'client@salondz.com', 'clientfemme@salondz.internal']) {
    const found = await db.rpc('auth_user_by_email', { p_email: email });
    const id = (found.data as { id: string }[] | null)?.[0]?.id;
    if (id) await db.auth.admin.deleteUser(id);
  }
});

test('salon dépublié → page publique 404 pour un anonyme, visible pour le propriétaire', async () => {
  await call('PATCH', '/v1/pro/salon', pro.token, { isPublished: false });
  const anon = await call('GET', `/v1/salons/${salonSlug}`);
  assert.equal(anon.statusCode, 404);
  const owner = await call('GET', `/v1/salons/${salonSlug}`, pro.token);
  assert.equal(owner.statusCode, 200);
});

test('pro : une demande dont l\'heure est passée ne se confirme plus ; « absent » impossible avant l\'heure', async () => {
  // Demande (validation manuelle) d'hier jamais traitée, insérée directement en base.
  const yesterday = addDaysToKey(toLocalDateKey(), -1);
  const ins = await db
    .from('bookings')
    .insert({
      salon_id: salonId,
      client_id: clientB.id,
      staff_id: staffId,
      service_id: serviceId,
      service_name: 'Coupe homme',
      duration_minutes: 30,
      price_da: 800,
      starts_at: localDateTimeToISO(yesterday, '10:00'),
      ends_at: localDateTimeToISO(yesterday, '10:30'),
      status: 'pending',
      source: 'online',
      client_name: 'Client B',
    })
    .select('id')
    .single();
  assert.ifError(ins.error);
  stalePendingId = ins.data!.id;

  const confirm = await call('POST', `/v1/pro/bookings/${stalePendingId}/status`, pro.token, { status: 'confirmed' });
  assert.equal(confirm.statusCode, 409, confirm.body);
  assert.equal(confirm.json().error.code, 'BOOKING_EXPIRED');

  const agenda = await call('GET', `/v1/pro/bookings?from=${dateKey}&to=${dateKey}`, pro.token);
  const future = (agenda.json().items as { id: string; status: string }[]).find((b) => b.status === 'confirmed');
  assert.ok(future, agenda.body);
  const noShow = await call('POST', `/v1/pro/bookings/${future!.id}/status`, pro.token, { status: 'no_show' });
  assert.equal(noShow.statusCode, 409, noShow.body);
  assert.equal(noShow.json().error.code, 'NOT_STARTED');
});

test('concurrence : 2 membres → agendas séparés ; triple clic du même client → 1 seul rendez-vous', async () => {
  clientC = await createUser('clientC', 'client', 'Client C');
  // Le salon avait été dépublié par un test précédent.
  assert.equal((await call('PATCH', '/v1/pro/salon', pro.token, { isPublished: true })).statusCode, 200);
  // Sarah rejoint l'équipe : deux agendas indépendants dans le salon.
  const sarah = await call('POST', '/v1/pro/staff', pro.token, { displayName: 'Sarah' });
  assert.equal(sarah.statusCode, 201, sarah.body);
  const sarahId = sarah.json().id as string;
  const day = addDaysToKey(toLocalDateKey(), 5);
  const at = localDateTimeToISO(day, '14:00');

  // Ahmed (membre par défaut) réservé à 14:00 → Ahmed indisponible, Sarah toujours disponible à 14:00.
  const a = await call('POST', '/v1/pro/bookings', pro.token, { serviceId, staffId, startsAt: at, clientName: 'Client de passage' });
  assert.equal(a.statusCode, 201, a.body);
  const avail = await call('GET', `/v1/salons/${salonId}/availability?serviceId=${serviceId}&date=${day}`);
  const slot14 = (avail.json().slots as { startsAt: string; staffIds: string[] }[]).find((s) => new Date(s.startsAt).toISOString() === new Date(at).toISOString());
  assert.ok(slot14, '14:00 reste proposé grâce à Sarah');
  assert.deepEqual(slot14!.staffIds, [sarahId]);

  // Triple clic simultané du client C sur 14:00 (sans membre imposé) : une seule réservation, chez Sarah,
  // même si la pré-vérification de l'API est contournée par la concurrence (contrainte d'exclusion client).
  const clicks = await Promise.all([1, 2, 3].map(() => call('POST', '/v1/bookings', clientC.token, { salonId, serviceId, startsAt: at })));
  const created = clicks.filter((r) => r.statusCode === 201);
  assert.equal(created.length, 1, clicks.map((r) => r.body).join(' | '));
  assert.equal(created[0]!.json().staff.id, sarahId);
  for (const r of clicks.filter((r) => r.statusCode !== 201)) {
    assert.equal(r.statusCode, 409, r.body);
    assert.ok(['ALREADY_BOOKED', 'SLOT_TAKEN'].includes(r.json().error.code), r.body);
  }
  const mine = await call('GET', '/v1/me/bookings?scope=upcoming', clientC.token);
  assert.equal(mine.json().items.length, 1);

  // Plus personne n'est libre à 14:00 : même un rendez-vous de passage saisi par le pro chez Sarah est refusé, avec l'erreur claire.
  const full = await call('POST', '/v1/pro/bookings', pro.token, { serviceId, staffId: sarahId, startsAt: at, clientName: 'Client de passage' });
  assert.equal(full.statusCode, 409, full.body);
  assert.equal(full.json().error.code, 'SLOT_TAKEN');
  assert.match(full.json().error.message, /vient d'être réservé/);
});

test('règle de retard : annulation « pour retard » après 10 min, refusée avant ; comptée comme absence', async () => {
  // Rendez-vous confirmé de clientC commencé il y a 30 min (inséré directement), jamais honoré.
  const started = new Date(Date.now() - 30 * 60_000);
  const ins = await db
    .from('bookings')
    .insert({
      salon_id: salonId,
      client_id: clientC.id,
      staff_id: staffId,
      service_id: serviceId,
      service_name: 'Coupe homme',
      duration_minutes: 30,
      price_da: 800,
      starts_at: started.toISOString(),
      ends_at: new Date(started.getTime() + 30 * 60_000).toISOString(),
      status: 'confirmed',
      source: 'online',
      client_name: 'Client C',
    })
    .select('id')
    .single();
  assert.ifError(ins.error);
  const lateId = ins.data!.id as string;

  // Le rendez-vous futur de clientC (14:00 dans 5 jours) ne peut pas être annulé pour retard.
  const upcoming = (await call('GET', '/v1/me/bookings?scope=upcoming', clientC.token)).json().items as { id: string }[];
  assert.equal(upcoming.length, 1);
  const tooEarly = await call('POST', `/v1/pro/bookings/${upcoming[0]!.id}/cancel`, pro.token, { late: true });
  assert.equal(tooEarly.statusCode, 409, tooEarly.body);
  assert.equal(tooEarly.json().error.code, 'NOT_LATE_YET');

  // Une annulation normale d'un rendez-vous commencé reste refusée (Terminé / Client absent / retard).
  const normal = await call('POST', `/v1/pro/bookings/${lateId}/cancel`, pro.token, {});
  assert.equal(normal.statusCode, 409, normal.body);
  assert.equal(normal.json().error.code, 'BOOKING_STARTED');

  const late = await call('POST', `/v1/pro/bookings/${lateId}/cancel`, pro.token, { late: true });
  assert.equal(late.statusCode, 200, late.body);
  assert.equal(late.json().status, 'cancelled');
  assert.equal(late.json().cancelledBy, 'salon');
  assert.equal(late.json().cancellationKind, 'late');
  assert.match(late.json().cancellationReason, /Retard/);

  // Côté client : statut distinct exposé ; anti-abus : compte comme une absence.
  const seen = await call('GET', `/v1/bookings/${lateId}`, clientC.token);
  assert.equal(seen.json().cancellationKind, 'late');
  const me = await call('GET', '/v1/me', clientC.token);
  assert.equal(me.json().standing.noShows, 1, me.body);
});

test('un seul report en ligne par rendez-vous (RESCHEDULE_LIMIT au second)', async () => {
  const upcoming = (await call('GET', '/v1/me/bookings?scope=upcoming', clientC.token)).json().items as { id: string; startsAt: string; clientReschedules: number }[];
  assert.equal(upcoming.length, 1);
  const id = upcoming[0]!.id;
  assert.equal(upcoming[0]!.clientReschedules, 0);
  const day = addDaysToKey(toLocalDateKey(), 5);
  const first = await call('POST', `/v1/bookings/${id}/reschedule`, clientC.token, { startsAt: localDateTimeToISO(day, '15:00') });
  assert.equal(first.statusCode, 200, first.body);
  assert.equal(first.json().clientReschedules, 1);
  const second = await call('POST', `/v1/bookings/${id}/reschedule`, clientC.token, { startsAt: localDateTimeToISO(day, '16:00') });
  assert.equal(second.statusCode, 409, second.body);
  assert.equal(second.json().error.code, 'RESCHEDULE_LIMIT');
  // Le report par le pro reste possible et ne compte pas.
  const byPro = await call('POST', `/v1/pro/bookings/${id}/reschedule`, pro.token, { startsAt: localDateTimeToISO(day, '16:00') });
  assert.equal(byPro.statusCode, 200, byPro.body);
  assert.equal(byPro.json().clientReschedules, 1);
});

test('cron interne : jeton requis ; expire les demandes non traitées', async () => {
  const no = await call('POST', '/internal/cron/tick');
  assert.equal(no.statusCode, 401);
  const ok = await call('POST', '/internal/cron/tick', config.INTERNAL_CRON_TOKEN);
  assert.equal(ok.statusCode, 200, ok.body);
  // Deux rappels client depuis la migration 0050 (1 h, 30 min) : les clés ont suivi.
  assert.ok('reminders1h' in ok.json() && 'reminders30m' in ok.json(), ok.body);
  assert.ok(ok.json().expired >= 1, ok.body);
  const stale = await call('GET', `/v1/pro/bookings/${stalePendingId}`, pro.token);
  assert.equal(stale.statusCode, 200, stale.body);
  assert.equal(stale.json().status, 'cancelled');
  assert.equal(stale.json().cancelledBy, 'system');
});

test("suppression d'une catégorie : prestation réservée archivée, historique financier intact", async () => {
  // Une prestation dans sa propre catégorie, réservée par un client : elle porte du chiffre d'affaires.
  const svc = await call('POST', '/v1/pro/services', pro.token, {
    name: 'Soin compta',
    durationMinutes: 30,
    priceDa: 1500,
    groupName: 'Compta',
  });
  assert.equal(svc.statusCode, 201, svc.body);
  const svcId = svc.json().id;
  const booked = await call('POST', '/v1/pro/bookings', pro.token, {
    serviceId: svcId,
    staffId,
    startsAt: localDateTimeToISO(addDaysToKey(dateKey, 1), '11:00'),
    clientName: 'Compta Test',
    source: 'walk_in',
  });
  assert.equal(booked.statusCode, 201, booked.body);
  const bookingId = booked.json().id;

  // Une prestation jamais réservée dans la même catégorie : celle-là peut vraiment disparaître.
  const spare = await call('POST', '/v1/pro/services', pro.token, {
    name: 'Soin jamais réservé',
    durationMinutes: 15,
    priceDa: 300,
    groupName: 'Compta',
  });
  assert.equal(spare.statusCode, 201, spare.body);
  const spareId = spare.json().id;

  const del = await call('POST', '/v1/pro/services/delete-category', pro.token, {
    name: 'Compta',
    mode: 'with-services',
  });
  assert.equal(del.statusCode, 200, del.body);
  assert.equal(del.json().deleted, 1, del.body);
  assert.equal(del.json().archived, 1, del.body);

  const salon = (await call('GET', '/v1/pro/salon', pro.token)).json().salon;
  const kept = salon.services.find((s) => s.id === svcId);
  assert.ok(kept, 'la prestation réservée reste en base (archivée)');
  assert.equal(kept.isActive, false);
  assert.equal(salon.services.some((s) => s.id === spareId), false, 'la prestation libre est supprimée');

  // Le rendez-vous et son montant sont inchangés : le chiffre d'affaires ne bouge pas.
  const b = await call('GET', `/v1/pro/bookings/${bookingId}`, pro.token);
  assert.equal(b.statusCode, 200, b.body);
  assert.equal(b.json().priceDa, 1500);
  assert.equal(b.json().serviceName, 'Soin compta');
});

test("suppression d'une catégorie seule : les prestations restent réservables, sans catégorie", async () => {
  const svc = await call('POST', '/v1/pro/services', pro.token, {
    name: 'Soin sans catégorie',
    durationMinutes: 20,
    priceDa: 700,
    groupName: 'À ranger',
  });
  assert.equal(svc.statusCode, 201, svc.body);
  const svcId = svc.json().id;

  const del = await call('POST', '/v1/pro/services/delete-category', pro.token, {
    name: 'À ranger',
    mode: 'keep-services',
  });
  assert.equal(del.statusCode, 200, del.body);
  assert.equal(del.json().moved, 1, del.body);

  const salon = (await call('GET', '/v1/pro/salon', pro.token)).json().salon;
  const kept = salon.services.find((s) => s.id === svcId);
  assert.ok(kept);
  assert.equal(kept.isActive, true);
  assert.equal(kept.groupName, null);
  assert.equal(kept.categoryId, null);
});


/**
 * Point 10 du plan : l'identité d'un client chez un salon (migration 0042). Le NUMÉRO fait foi, de
 * sorte qu'une personne reçue d'abord de passage puis revenue avec un compte ne fasse pas deux
 * fiches — deux historiques, deux totaux, deux blocs de notes, et un anti-abus qui ne voit qu'une
 * moitié de son comportement.
 */
test('clientèle : de passage puis avec un compte = UNE seule fiche, blocage par identité', async () => {
  const jour = addDaysToKey(toLocalDateKey(), 10);
  const numero = '+213770112233';
  fusion = await createUser('fusion', 'client', 'Nadia Merzouk');
  assert.equal((await db.from('profiles').update({ phone: numero }).eq('id', fusion.id)).error, null);

  // 1) Le salon la reçoit DE PASSAGE : il saisit un nom et un numéro, sans savoir qu'elle a un compte.
  const passage = await call('POST', '/v1/pro/bookings', pro.token, {
    serviceId,
    staffId,
    startsAt: localDateTimeToISO(jour, '15:00'),
    clientName: 'Nadia M.',
    clientPhone: numero,
  });
  assert.equal(passage.statusCode, 201, passage.body);

  // 2) Elle revient, cette fois par l'application, avec son compte.
  const enLigne = await call('POST', '/v1/bookings', fusion.token, { salonId, serviceId, startsAt: localDateTimeToISO(jour, '15:30') });
  assert.equal(enLigne.statusCode, 201, enLigne.body);
  assert.equal(enLigne.json().clientPhone, numero);

  // 3) UNE fiche, les deux rendez-vous : c'est tout l'objet de l'identité par numéro.
  const liste = await call('GET', `/v1/pro/clients?q=${encodeURIComponent(numero)}`, pro.token);
  assert.equal(liste.statusCode, 200, liste.body);
  const fiches = (liste.json().items as { clientKey: string; clientId: string | null; phone: string | null; bookingsCount: number }[]).filter((c) => c.phone === numero);
  assert.equal(fiches.length, 1, 'un client de passage devenu titulaire d\u2019un compte reste UNE fiche');
  const fiche = fiches[0]!;
  assert.equal(fiche.clientKey, numero);
  assert.equal(fiche.clientId, fusion.id, 'la fiche porte le compte trouvé sur l\u2019un des rendez-vous');
  assert.equal(fiche.bookingsCount, 2);
  const hist = await call('GET', `/v1/pro/clients/${encodeURIComponent(fiche.clientKey)}/history`, pro.token);
  assert.equal(hist.json().total, 2, hist.body);

  // 4) Les notes suivent l'identité, pas le rendez-vous.
  assert.equal((await call('PUT', `/v1/pro/clients/${encodeURIComponent(fiche.clientKey)}/notes`, pro.token, { notes: 'Cheveux fins' })).statusCode, 204);
  assert.equal((await call('GET', `/v1/pro/clients/${encodeURIComponent(fiche.clientKey)}`, pro.token)).json().notes, 'Cheveux fins');

  // 5) Blocage par identité : plus de réservation en ligne chez CE salon.
  const bloc = await call('POST', '/v1/pro/clients/block', pro.token, { clientKey: fiche.clientKey, reason: 'Absences répétées' });
  assert.equal(bloc.statusCode, 204, bloc.body);
  const refus = await call('POST', '/v1/bookings', fusion.token, { salonId, serviceId, startsAt: localDateTimeToISO(jour, '16:00') });
  assert.equal(refus.json().error.code, 'CLIENT_BLOCKED', refus.body);
  const apres = await call('GET', `/v1/pro/clients/${encodeURIComponent(fiche.clientKey)}`, pro.token);
  assert.equal(apres.json().blocked, true);
  assert.equal(apres.json().blockedReason, 'Absences répétées');

  // 6) Déblocage : elle réserve de nouveau.
  assert.equal((await call('POST', '/v1/pro/clients/unblock', pro.token, { clientKey: fiche.clientKey })).statusCode, 204);
  const reprise = await call('POST', '/v1/bookings', fusion.token, { salonId, serviceId, startsAt: localDateTimeToISO(jour, '16:00') });
  assert.equal(reprise.statusCode, 201, reprise.body);
});

test('clientèle : un client de passage sans numéro est blocable (repère du salon, sans effet en ligne)', async () => {
  const jour = addDaysToKey(toLocalDateKey(), 11);
  const nom = `Passage Sans Numero ${RUN}`;
  const rdv = await call('POST', '/v1/pro/bookings', pro.token, { serviceId, staffId, startsAt: localDateTimeToISO(jour, '15:00'), clientName: nom });
  assert.equal(rdv.statusCode, 201, rdv.body);

  // Sans compte ni numéro, l'identité est le nom : avant, aucun blocage n'était possible.
  const key = nom.toLowerCase();
  const fiche = await call('GET', `/v1/pro/clients/${encodeURIComponent(key)}`, pro.token);
  assert.equal(fiche.statusCode, 200, fiche.body);
  assert.equal(fiche.json().clientId, null);
  assert.equal(fiche.json().phone, null);
  assert.equal((await call('POST', '/v1/pro/clients/block', pro.token, { clientKey: key })).statusCode, 204);
  assert.equal((await call('GET', `/v1/pro/clients/${encodeURIComponent(key)}`, pro.token)).json().blocked, true);
  assert.equal((await call('GET', '/v1/pro/clients', pro.token)).json().blockedCount, 1);
});


/**
 * Point 16 du plan : le professionnel peut enchaîner plusieurs prestations dans UN rendez-vous,
 * comme le client. L'écran le permettait déjà, mais créait autant de rendez-vous à la suite :
 * trois blocs dans l'agenda pour une seule venue, trois lignes dans l'historique du client, et
 * un rendez-vous coupé en deux si la deuxième création échouait.
 */
test('pro : plusieurs prestations dans UN rendez-vous (lignes, durée et prix cumulés)', async () => {
  const jour = addDaysToKey(toLocalDateKey(), 12);
  const deuxieme = await call('POST', '/v1/pro/services', pro.token, {
    name: 'Shampoing',
    durationMinutes: 10,
    priceDa: 200,
  });
  assert.equal(deuxieme.statusCode, 201, deuxieme.body);
  const shampoingId = deuxieme.json().id as string;

  const r = await call('POST', '/v1/pro/bookings', pro.token, {
    serviceIds: [serviceId, shampoingId],
    staffId,
    startsAt: localDateTimeToISO(jour, '10:00'),
    clientName: 'Nadir Cumul',
    clientPhone: '0661778899',
  });
  assert.equal(r.statusCode, 201, r.body);
  const b = r.json();
  assert.equal(b.durationMinutes, 40, 'durée cumulée (30 + 10)');
  assert.equal(b.priceDa, 1000, 'prix cumulé (800 + 200)');
  assert.equal(b.items.length, 2, 'une ligne par prestation');
  assert.deepEqual(
    (b.items as { serviceName: string; sortOrder: number }[]).map((x) => x.serviceName),
    ['Coupe + barbe', 'Shampoing'],
    'les lignes gardent l’ordre de réalisation',
  );
  assert.equal(new Date(b.endsAt).getTime() - new Date(b.startsAt).getTime(), 40 * 60_000);

  // UN seul rendez-vous dans l'agenda de ce jour, pas deux.
  const agenda = await call('GET', `/v1/pro/bookings?from=${jour}&to=${jour}`, pro.token);
  assert.equal(agenda.statusCode, 200, agenda.body);
  const duJour = (agenda.json().items as { id: string }[]).filter((x) => x.id === b.id);
  assert.equal(duJour.length, 1);
  assert.equal((agenda.json().items as unknown[]).length, 1, 'une venue = un bloc');
});


/**
 * Point 19 du plan : le professionnel lit ses avis et y répond publiquement. Un avis engage la
 * réputation d'un salon ; jusqu'ici il ne pouvait rien en dire, et devait ouvrir sa propre page
 * publique pour seulement les lire. Il RÉPOND : ni la note ni le texte de l'avis ne lui sont
 * modifiables.
 */
test('pro : lire ses avis et y répondre (la réponse est publique, jamais l’avis)', async () => {
  const jour = addDaysToKey(toLocalDateKey(), 13);
  // Un rendez-vous terminé, seule porte d'entrée d'un avis.
  const rdv = await call('POST', '/v1/pro/bookings', pro.token, {
    serviceId,
    staffId,
    startsAt: localDateTimeToISO(jour, '11:00'),
    clientName: 'Noteur Test',
  });
  assert.equal(rdv.statusCode, 201, rdv.body);
  const bookingId = rdv.json().id as string;
  // On rattache le rendez-vous au compte client et on le place dans le passé : un avis ne se
  // donne qu'après la visite.
  const hier = new Date(Date.now() - 26 * 3_600_000).toISOString();
  const maj = await db
    .from('bookings')
    .update({ client_id: clientB.id, status: 'completed', starts_at: hier, ends_at: new Date(Date.now() - 25 * 3_600_000).toISOString() })
    .eq('id', bookingId);
  assert.equal(maj.error, null);

  const note = await call('POST', `/v1/bookings/${bookingId}/review`, clientB.token, { rating: 4, comment: 'Correct, un peu d’attente.' });
  assert.equal(note.statusCode, 201, note.body);

  // Le pro voit l'avis, sans réponse, et le compteur le signale.
  const liste = await call('GET', '/v1/pro/reviews', pro.token);
  assert.equal(liste.statusCode, 200, liste.body);
  const mien = (liste.json().items as { id: string; rating: number; reply: string | null; serviceName: string; authorName: string }[]).find((x) => x.rating === 4);
  assert.ok(mien, 'l’avis doit apparaître dans l’espace pro');
  assert.equal(mien.reply, null);
  assert.ok(mien.serviceName.length > 0, 'la prestation notée est rappelée');
  assert.ok(!mien.authorName.includes('Test'), 'l’auteur n’est jamais signé en entier');
  assert.ok(((await call('GET', '/v1/pro/reviews/unanswered', pro.token)).json().count as number) >= 1);

  // Il répond : la réponse devient publique, l'avis lui-même ne bouge pas.
  const rep = await call('PUT', `/v1/pro/reviews/${mien.id}/reply`, pro.token, { reply: 'Merci, nous avons ajusté nos créneaux depuis.' });
  assert.equal(rep.statusCode, 200, rep.body);
  assert.equal(rep.json().reply, 'Merci, nous avons ajusté nos créneaux depuis.');
  assert.ok(rep.json().repliedAt);

  const publics = await call('GET', `/v1/salons/${salonId}/reviews?sort=recent`);
  assert.equal(publics.statusCode, 200, publics.body);
  const vu = (publics.json().items as { id: string; rating: number; comment: string; reply: string | null }[]).find((x) => x.id === mien.id);
  assert.ok(vu, 'l’avis est public');
  assert.equal(vu.reply, 'Merci, nous avons ajusté nos créneaux depuis.');
  assert.equal(vu.rating, 4, 'la note n’est pas touchée');
  assert.equal(vu.comment, 'Correct, un peu d’attente.', 'le texte de l’avis n’est pas touché');
  // La prestation notée accompagne l'avis public (lien discret vers sa réservation).
  const vuSvc = vu as unknown as { serviceId: string | null; serviceName: string | null };
  assert.equal(vuSvc.serviceName, mien.serviceName, 'l’avis public nomme la prestation');
  assert.ok(vuSvc.serviceId, 'et la relie au catalogue');

  // Une réponse vide l'efface.
  assert.equal((await call('PUT', `/v1/pro/reviews/${mien.id}/reply`, pro.token, { reply: '  ' })).json().reply, null);

  // Un autre salon ne répond pas à cet avis, même en connaissant son identifiant.
  const autrePro = await createUser('proavis', 'pro', 'Autre Pro');
  await call('POST', '/v1/pro/salon', autrePro.token, {
    name: `Autre Salon ${RUN}`,
    wilayaCode: 16,
    city: 'Alger',
    genderTarget: 'men',
    categoryIds: ['barbier'],
  });
  const vol = await call('PUT', `/v1/pro/reviews/${mien.id}/reply`, autrePro.token, { reply: 'Pas à moi.' });
  assert.equal(vol.statusCode, 404, vol.body);
  await db.auth.admin.deleteUser(autrePro.id);
});


/**
 * Espace d'administration, lot 1 (`docs/ADMIN.md`). Deux choses comptent ici : que la porte soit
 * VRAIMENT fermée — un client, un pro, un compte sans accès ne doivent rien obtenir, quelle que
 * soit l'adresse devinée — et que la consultation d'une fiche nominative laisse une trace.
 */
test("administration : la porte est fermée, et l'ouverture laisse une trace", async () => {
  // 1) Personne n'est administrateur : même le pro et le client du scénario sont refoulés.
  for (const [qui, jeton] of [['anonyme', undefined], ['client', clientA.token], ['pro', pro.token]] as const) {
    const r = await call('GET', '/v1/admin/overview', jeton);
    assert.ok([401, 403].includes(r.statusCode), `${qui} ne doit pas entrer (${r.statusCode})`);
  }

  // 2) On donne l'accès au compte du pro : c'est un compte ordinaire, l'accès vit à côté.
  const donne = await db.from('platform_admins').insert({ user_id: pro.id, level: 'owner' });
  assert.equal(donne.error, null);
  // Double authentification (14 déc. 2026) : sans le code, tout sauf /admin/me est refusé.
  assert.equal((await call('GET', '/v1/admin/overview', pro.token)).json().error?.code, 'ADMIN_MFA');
  pro.token = await sessionAal2(pro.token);
  try {
    const moi = await call('GET', '/v1/admin/me', pro.token);
    assert.equal(moi.statusCode, 200, moi.body);
    assert.equal(moi.json().level, 'owner');

    // 3) Le tableau de bord répond en une requête, avec ses quatre blocs.
    const vue = await call('GET', '/v1/admin/overview', pro.token);
    assert.equal(vue.statusCode, 200, vue.body);
    const o = vue.json();
    for (const bloc of ['today', 'last30', 'marketplace', 'health']) assert.ok(o[bloc], `bloc ${bloc}`);
    assert.ok(o.marketplace.salons >= 1, 'au moins le salon du scénario');

    // 4) La liste des professionnels retrouve le salon par son nom, avec son activité.
    const liste = await call('GET', `/v1/admin/salons?q=${encodeURIComponent('Barber')}`, pro.token);
    assert.equal(liste.statusCode, 200, liste.body);
    const mien = (liste.json().items as { id: string; ownerEmail: string | null; servicesCount: number }[]).find((x) => x.id === salonId);
    assert.ok(mien, 'le salon du scénario doit apparaître');
    assert.equal(mien.ownerEmail, pro.email, "l'e-mail du propriétaire est celui qu'on demande au téléphone");
    assert.ok(mien.servicesCount >= 1);

    // 5) La fiche donne la vue COMPLÈTE du pro — c'est tout l'intérêt quand il appelle.
    const fiche = await call('GET', `/v1/admin/salons/${salonId}`, pro.token);
    assert.equal(fiche.statusCode, 200, fiche.body);
    assert.ok(fiche.json().salon.services.length >= 1, 'le catalogue');
    assert.ok(fiche.json().salon.openingHours.length >= 1, 'les horaires');
    assert.equal(fiche.json().ownerEmail, pro.email);

    // 6) …et cette consultation est tracée.
    const journal = await call('GET', '/v1/admin/audit', pro.token);
    assert.equal(journal.statusCode, 200, journal.body);
    const trace = (journal.json().items as { action: string; targetId: string }[]).find(
      (x) => x.action === 'view_salon' && x.targetId === salonId,
    );
    assert.ok(trace, 'la consultation d’une fiche doit laisser une trace');

    // 7) Comptes et rendez-vous : la recherche globale du litige.
    const comptes = await call('GET', `/v1/admin/profiles?q=${encodeURIComponent('Amine')}`, pro.token);
    assert.equal(comptes.statusCode, 200, comptes.body);
    assert.ok((comptes.json().items as unknown[]).length >= 1);
    const rdv = await call('GET', '/v1/admin/bookings?limit=5', pro.token);
    assert.equal(rdv.statusCode, 200, rdv.body);
    assert.ok((rdv.json().items as { salonName: string }[]).every((x) => typeof x.salonName === 'string'));

    // 8) Un accès RETIRÉ ne vaut plus, mais sa ligne reste pour expliquer le journal.
    assert.equal((await db.from('platform_admins').update({ disabled_at: new Date().toISOString() }).eq('user_id', pro.id)).error, null);
    assert.equal((await call('GET', '/v1/admin/overview', pro.token)).statusCode, 403);
  } finally {
    await db.from('admin_audit').delete().eq('admin_id', pro.id);
    await db.from('platform_admins').delete().eq('user_id', pro.id);
  }
});

/**
 * Administration, lot 2 : ENTRER dans l'espace d'un professionnel avec un jeton daté, et le BLOQUER.
 *
 * Le pilotage n'avait aucun test, et c'est ainsi que `GET /pro/salon` a pu ignorer le jeton
 * (l'administrateur aurait été renvoyé vers l'inscription d'un salon) et que `SALON_SUSPENDED` a pu
 * sortir en 500 « Erreur base de données ». Ce test fixe les deux, et surtout que le jeton est
 * PERSONNEL (lié à son administrateur), DATÉ, et que rien de ce qu'il fait n'échappe au journal.
 */
test('administration : piloter l’espace d’un professionnel avec un jeton, et le bloquer', async () => {
  const admin = clientB; // un compte ordinaire, sans salon : c'est le salon du pro qu'il pilote
  const autreAdmin = pro; // administrateur aussi, pour prouver que le jeton n'est pas transférable
  const cliente = await createUser('cliente-gel', 'client', 'Cliente Gel');
  const trace = async (action: string) => {
    // Le journal des écritures part APRÈS la réponse (crochet onResponse) : on lui laisse un instant.
    for (let i = 0; i < 30; i++) {
      const r = await db.from('admin_audit').select('id').eq('admin_id', admin.id).eq('action', action).eq('target_id', salonId).limit(1);
      if ((r.data ?? []).length) return true;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return false;
  };

  // 1) Sans accès d'administrateur, aucun jeton ne se délivre.
  assert.equal((await call('POST', `/v1/admin/salons/${salonId}/control`, admin.token)).statusCode, 403);

  const donne = await db.from('platform_admins').insert([
    { user_id: admin.id, level: 'support' },
    { user_id: autreAdmin.id, level: 'support' },
  ]);
  assert.equal(donne.error, null);
  admin.token = await sessionAal2(admin.token);
  autreAdmin.token = await sessionAal2(autreAdmin.token);
  try {
    // 2) Délivrance : un jeton, son échéance (deux heures), le salon désigné.
    const ouvre = await call('POST', `/v1/admin/salons/${salonId}/control`, admin.token);
    assert.equal(ouvre.statusCode, 200, ouvre.body);
    const { token: jeton, expiresAt, salon } = ouvre.json() as { token: string; expiresAt: string; salon: { id: string } };
    assert.equal(salon.id, salonId);
    const reste = new Date(expiresAt).getTime() - Date.now();
    assert.ok(reste > 100 * 60_000 && reste <= 120 * 60_000, `l'accès dure deux heures, pas ${Math.round(reste / 60_000)} min`);
    const avec = { 'x-admin-control': jeton };

    // 3) LE point qui manquait : `GET /pro/salon` décide si l'espace pro s'ouvre. Sans le jeton,
    //    l'administrateur n'a pas de salon ; avec, il a celui du pro — et l'identité du pro.
    assert.equal((await call('GET', '/v1/pro/salon', admin.token)).json().salon, null);
    const vue = await call('GET', '/v1/pro/salon', admin.token, undefined, avec);
    assert.equal(vue.statusCode, 200, vue.body);
    assert.equal(vue.json().salon.id, salonId);
    assert.equal(vue.json().owner.id, pro.id);
    assert.equal(vue.json().owner.email, pro.email);
    // Le vrai propriétaire, lui, ne reçoit pas ce bloc : il n'y a personne à « représenter ».
    assert.equal((await call('GET', '/v1/pro/salon', pro.token)).json().owner, undefined);

    // 4) Les autres routes /pro suivent le même salon.
    assert.equal((await call('GET', '/v1/pro/stats', admin.token, undefined, avec)).statusCode, 200);

    // 5) Écrire à sa place : appliqué chez le pro, et tracé.
    const description = `Corrigé avec le support ${RUN}`;
    const ecrit = await call('PATCH', '/v1/pro/salon', admin.token, { description }, avec);
    assert.equal(ecrit.statusCode, 200, ecrit.body);
    assert.equal((await call('GET', '/v1/pro/salon', pro.token)).json().salon.description, description);
    assert.ok(await trace('salon_control_start'), "l'entrée laisse une trace");
    assert.ok(await trace('acted_as_salon'), 'chaque écriture faite à sa place laisse une trace');

    // 6) Jamais de salon créé au nom de l'administrateur.
    const cree = await call('POST', '/v1/pro/salon', admin.token, {
      name: `Ne doit pas exister ${RUN}`, wilayaCode: 16, city: 'Alger Centre', address: '1 rue Test',
      phone: '05 51 23 45 67', genderTarget: 'men', categoryIds: ['barbier'],
    }, avec);
    assert.equal(cree.statusCode, 409, cree.body);
    assert.equal(cree.json().error.code, 'SALON_EXISTS');

    // 7) Le jeton est PERSONNEL : un autre administrateur, ou un simple client, ne s'en sert pas.
    const vole = await call('GET', '/v1/pro/salon', autreAdmin.token, undefined, avec);
    assert.equal(vole.statusCode, 403, vole.body);
    assert.equal(vole.json().error.code, 'CONTROL_INVALID');
    assert.equal((await call('GET', '/v1/pro/salon', clientA.token, undefined, avec)).statusCode, 403);

    // 8) Daté : expiré → CONTROL_EXPIRED (un 403, jamais un 401 qui déconnecterait l'administrateur).
    const perime = await call('GET', '/v1/pro/salon', admin.token, undefined, {
      'x-admin-control': (await issueControlToken(admin.id, salonId, -60)).token,
    });
    assert.equal(perime.statusCode, 403, perime.body);
    assert.equal(perime.json().error.code, 'CONTROL_EXPIRED');
    const bidon = await call('GET', '/v1/pro/salon', admin.token, undefined, { 'x-admin-control': 'pas.un.jeton' });
    assert.equal(bidon.statusCode, 403);
    assert.equal(bidon.json().error.code, 'CONTROL_INVALID');

    // 9) BLOQUER le professionnel. Le motif est exigé (8 caractères), puis la mesure prend effet.
    const suspend = `/v1/admin/salons/${salonId}/suspend`;
    assert.equal((await call('POST', suspend, admin.token, { level: 'frozen', reason: 'court' })).statusCode, 400);
    const motif = `Litige en cours ${RUN}`;
    const gele = await call('POST', suspend, admin.token, { level: 'frozen', reason: motif });
    assert.equal(gele.statusCode, 200, gele.body);

    //    Gelé : la page reste en ligne, mais plus personne ne réserve — avec un vrai message, pas un 500.
    assert.equal((await call('GET', `/v1/salons/${salonSlug}`)).statusCode, 200);
    const refus = await call('POST', '/v1/bookings', cliente.token, {
      salonId, serviceId, startsAt: localDateTimeToISO(addDaysToKey(toLocalDateKey(), 5), '11:00'),
    });
    assert.equal(refus.statusCode, 409, refus.body);
    assert.equal(refus.json().error.code, 'SALON_SUSPENDED');
    //    Le professionnel lit la mesure ET son motif, et son intention de publier n'a pas été réécrite.
    const moiPro = (await call('GET', '/v1/me', pro.token)).json();
    assert.equal(moiPro.salon.suspensionLevel, 'frozen');
    assert.equal(moiPro.salon.suspendedReason, motif);
    assert.equal((await call('GET', '/v1/pro/salon', pro.token)).json().salon.isPublished, true);

    //    Masqué : le salon disparaît de la recherche et sa page ne s'ouvre plus.
    assert.equal((await call('POST', suspend, admin.token, { level: 'hidden', reason: motif })).statusCode, 200);
    assert.equal((await call('GET', `/v1/salons/${salonSlug}`)).statusCode, 404);
    const cherche = await call('GET', '/v1/salons?wilaya=16&category=barbier&q=elegance');
    assert.ok(!(cherche.json().items as { id: string }[]).some((s) => s.id === salonId), 'un salon masqué sort de la recherche');

    //    Levée : tout redevient comme avant.
    assert.equal((await call('POST', `/v1/admin/salons/${salonId}/unsuspend`, admin.token, {})).statusCode, 200);
    assert.equal((await call('GET', `/v1/salons/${salonSlug}`)).statusCode, 200);

    //    Même vocabulaire pour un CLIENT suspendu : plus de réservation en ligne, avec un vrai message.
    const dateRdv = localDateTimeToISO(addDaysToKey(toLocalDateKey(), 6), '11:00');
    assert.equal((await call('POST', `/v1/admin/profiles/${cliente.id}/suspend`, admin.token, { reason: motif })).statusCode, 200);
    const clientRefuse = await call('POST', '/v1/bookings', cliente.token, { salonId, serviceId, startsAt: dateRdv });
    assert.equal(clientRefuse.statusCode, 403, clientRefuse.body);
    assert.equal(clientRefuse.json().error.code, 'CLIENT_SUSPENDED');
    assert.equal((await call('POST', `/v1/admin/profiles/${cliente.id}/unsuspend`, admin.token, {})).statusCode, 200);

    // 10) Retirer l'accès de l'administrateur coupe aussi ses jetons en cours : rien à révoquer.
    assert.equal((await db.from('platform_admins').update({ disabled_at: new Date().toISOString() }).eq('user_id', admin.id)).error, null);
    assert.equal((await call('GET', '/v1/pro/salon', admin.token, undefined, avec)).statusCode, 403);
  } finally {
    await db.from('salons').update({ suspended_at: null, suspension_level: null, suspended_reason: null, suspended_by: null }).eq('id', salonId);
    await db.from('admin_audit').delete().in('admin_id', [admin.id, autreAdmin.id]);
    await db.from('platform_admins').delete().in('user_id', [admin.id, autreAdmin.id]);
    await db.auth.admin.deleteUser(cliente.id);
  }
});

// ---------------------------------------------------------------------------------------------
// Notifications : compteurs exacts, lecture par rendez-vous, envoi poussé sans doublon, jeton mort
// (10 oct. 2026). Rendez-vous dédié à J+8 : aucun autre test ne touche à ce jour.
// ---------------------------------------------------------------------------------------------

test("export des données : 200, favoris compris (la colonne s'appelle user_id)", async () => {
  assert.equal((await call('PUT', `/v1/me/favorites/${salonId}`, clientA.token)).statusCode, 204);
  const r = await call('GET', '/v1/me/export', clientA.token);
  assert.equal(r.statusCode, 200, r.body);
  const json = r.json() as { favorites: { salonId: string }[]; bookings: unknown[]; profile: { id: string } };
  assert.equal(json.profile.id, clientA.id);
  assert.ok(json.favorites.some((f) => f.salonId === salonId), 'le favori est dans l’export');
  assert.equal((await call('DELETE', `/v1/me/favorites/${salonId}`, clientA.token)).statusCode, 204);
});

let notifBookingId = '';

test('notifications : pastilles exactes (non-lues, agenda « pas vus »), lecture par rendez-vous', async () => {
  const jour = addDaysToKey(toLocalDateKey(), 8);
  const avantPro = (await call('GET', '/v1/me/notifications', pro.token)).json().unreadCount as number;
  const avantClient = (await call('GET', '/v1/me/notifications', clientA.token)).json().unreadCount as number;

  const created = await call('POST', '/v1/bookings', clientA.token, {
    salonId,
    serviceId,
    startsAt: localDateTimeToISO(jour, '16:00'),
    clientName: 'Amine Test',
    clientPhone: '0661000099',
  });
  assert.equal(created.statusCode, 201, created.body);
  notifBookingId = created.json().id as string;

  // Le pro : une non-lue de plus, et le rendez-vous compte dans « pas encore vus » à sa date.
  const proNotifs = await call('GET', '/v1/me/notifications', pro.token);
  assert.equal(proNotifs.json().unreadCount, avantPro + 1, 'le pro a UNE notification de plus, pas deux');
  const unseen = await call('GET', '/v1/pro/bookings/unseen', pro.token);
  assert.equal(unseen.statusCode, 200, unseen.body);
  assert.ok((unseen.json().bookingIds as string[]).includes(notifBookingId));
  assert.equal(unseen.json().byDate[jour], 1);

  // Le client : sa confirmation (salon en confirmation automatique) est une non-lue de plus.
  const clientNotifs = await call('GET', '/v1/me/notifications', clientA.token);
  assert.equal(clientNotifs.json().unreadCount, avantClient + 1);

  // Lire CE rendez-vous ne touche pas aux autres : le compteur redescend d'exactement un.
  assert.equal((await call('POST', '/v1/me/notifications/read', clientA.token, { bookingId: notifBookingId })).statusCode, 204);
  assert.equal((await call('GET', '/v1/me/notifications', clientA.token)).json().unreadCount, avantClient);
  // Idempotent : relire ne change rien.
  assert.equal((await call('POST', '/v1/me/notifications/read', clientA.token, { bookingId: notifBookingId })).statusCode, 204);
  assert.equal((await call('GET', '/v1/me/notifications', clientA.token)).json().unreadCount, avantClient);

  // Côté pro, « vu » (ouverture de la fiche) sort le rendez-vous du compteur de l'agenda ET des non-lues.
  assert.equal((await call('POST', `/v1/pro/bookings/${notifBookingId}/seen`, pro.token, {})).statusCode, 204);
  assert.ok(!((await call('GET', '/v1/pro/bookings/unseen', pro.token)).json().bookingIds as string[]).includes(notifBookingId));
  assert.equal((await call('GET', '/v1/me/notifications', pro.token)).json().unreadCount, avantPro);
  // Un rendez-vous confirmé d'office n'est pas « à valider » : lire n'a rien changé à son état.
  assert.equal((await call('GET', `/v1/pro/bookings/${notifBookingId}`, pro.token)).json().status, 'confirmed');
});

test('push : deux envois en parallèle se partagent le lot, aucune notification ne part deux fois', async () => {
  const { claimPendingPush } = await import('../src/lib/push');
  assert.ok(notifBookingId);
  // L'envoi lancé par la réservation a déjà réservé ses lignes : on attend qu'il ait fini.
  await new Promise((r) => setTimeout(r, 1500));
  const rows = [1, 2, 3].map((i) => ({
    user_id: clientA.id,
    type: 'booking_reminder',
    title: `Test lot ${i}`,
    body: 'Rappel de test',
    data: { bookingId: notifBookingId },
    booking_id: notifBookingId,
  }));
  const ins = await db.from('notifications').insert(rows).select('id');
  assert.equal(ins.error, null, JSON.stringify(ins.error));
  const inserted = new Set((ins.data ?? []).map((n) => n.id as string));

  const [a, b] = await Promise.all([claimPendingPush(notifBookingId), claimPendingPush(notifBookingId)]);
  const idsA = a.map((n) => n.id);
  const idsB = b.map((n) => n.id);
  assert.equal(idsA.length + idsB.length, 3, `3 lignes au total, pas ${idsA.length + idsB.length}`);
  assert.ok(idsA.every((id) => !idsB.includes(id)), 'aucune ligne rendue aux deux');
  assert.ok([...idsA, ...idsB].every((id) => inserted.has(id)));
  // Rien ne reste à réserver.
  assert.equal((await claimPendingPush(notifBookingId)).length, 0);
  // Les lignes réservées portent leur date : un troisième envoi ne les reverra pas.
  const apres = await db.from('notifications').select('id, pushed_at').in('id', [...inserted]);
  assert.ok((apres.data ?? []).every((n) => n.pushed_at), 'pushed_at posé par la réservation');
});

test('push : un jeton mobile invalide est retiré, et l’issue est tracée sur la notification', async (t) => {
  const { dispatchPendingPush } = await import('../src/lib/push');
  const { fcmEnabled } = await import('../src/lib/fcm');
  const bogus = `salondz-test-bogus-${RUN}-${Math.random().toString(36).slice(2)}`;
  assert.equal((await call('POST', '/v1/me/push-tokens', clientA.token, { token: bogus, platform: 'android', appId: 'dz.salondz.app' })).statusCode, 204);
  const stored = await db.from('push_tokens').select('token, app_id').eq('token', bogus).maybeSingle();
  assert.equal(stored.data?.app_id, 'dz.salondz.app');

  const ins = await db
    .from('notifications')
    .insert({ user_id: clientA.id, type: 'booking_reminder', title: 'Test jeton', body: 'Rappel de test', data: { bookingId: notifBookingId }, booking_id: notifBookingId })
    .select('id')
    .single();
  assert.equal(ins.error, null, JSON.stringify(ins.error));
  await dispatchPendingPush(app.log, notifBookingId);

  const after = await db.from('notifications').select('pushed_at, push_outcome, push_attempts').eq('id', ins.data!.id).single();
  assert.ok(after.data?.pushed_at, 'la notification est passée');
  assert.equal(after.data?.push_attempts, 1);
  if (!fcmEnabled) {
    t.diagnostic('FCM_SERVICE_ACCOUNT absent : le jeton ne peut pas être éprouvé auprès de Firebase ici');
    assert.equal(after.data?.push_outcome, 'no_device');
    await db.from('push_tokens').delete().eq('token', bogus);
    return;
  }
  // Firebase refuse le jeton (INVALID_ARGUMENT) : il est retiré, et sans appareil joignable l'issue est « no_device ».
  const gone = await db.from('push_tokens').select('token').eq('token', bogus).maybeSingle();
  assert.equal(gone.data, null, 'le jeton invalide a été retiré');
  assert.equal(after.data?.push_outcome, 'no_device');
});

test('push : changer de compte sur le même téléphone réattribue le jeton, se déconnecter le retire', async () => {
  const token = `salondz-test-shared-${RUN}-${Math.random().toString(36).slice(2)}`;
  assert.equal((await call('POST', '/v1/me/push-tokens', clientA.token, { token, platform: 'android' })).statusCode, 204);
  assert.equal((await call('POST', '/v1/me/push-tokens', clientB.token, { token, platform: 'android' })).statusCode, 204);
  const row = await db.from('push_tokens').select('user_id').eq('token', token).maybeSingle();
  assert.equal(row.data?.user_id, clientB.id, 'le jeton appartient au dernier compte connecté');
  // L'ancien compte ne peut pas retirer un jeton qui n'est plus le sien ; le nouveau, si.
  assert.equal((await call('DELETE', `/v1/me/push-tokens/${encodeURIComponent(token)}`, clientA.token)).statusCode, 204);
  assert.equal((await db.from('push_tokens').select('user_id').eq('token', token).maybeSingle()).data?.user_id, clientB.id);
  assert.equal((await call('DELETE', `/v1/me/push-tokens/${encodeURIComponent(token)}`, clientB.token)).statusCode, 204);
  assert.equal((await db.from('push_tokens').select('user_id').eq('token', token).maybeSingle()).data, null);
});

test('notifications (nettoyage) : le rendez-vous de test est annulé par le salon', async () => {
  const r = await call('POST', `/v1/pro/bookings/${notifBookingId}/cancel`, pro.token, { reason: 'Test automatisé' });
  assert.equal(r.statusCode, 200, r.body);
});
