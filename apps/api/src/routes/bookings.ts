import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { attacherOffre } from '../lib/moteur/marketing';
import { z } from 'zod';
import { CANCEL_ABUSE_WINDOW_DAYS, CLIENT_CANCEL_MIN_HOURS, MAX_UPCOMING_BOOKINGS_PER_CLIENT, NO_SHOW_ABUSE_MAX, NO_SHOW_ABUSE_WINDOW_DAYS, SHOW_SALON_CONTACT_TO_CLIENTS, MAX_FOR_OTHER_PER_DAY } from '@salondz/constants';
import {
  cancelBookingSchema,
  createBookingSchema,
  createReviewSchema,
  depositProofSchema,
  depositUploadSchema,
  myBookingsQuerySchema,
  reportReviewSchema,
  referencePhotoSchema,
  referencePhotoUploadSchema,
  rescheduleBookingSchema,
  uuid,
} from '@salondz/validation';
import type { Review } from '@salondz/types';
import { db } from '../lib/supabase';
import { AppError, badRequest, conflict, forbidden, notFound, unwrap } from '../lib/errors';
import { camelize } from '../lib/mappers';
import { BOOKING_WITH_SALON_SELECT, getBookingWithSalon, mapBookingWithSalon } from '../lib/queries';
import { pushAfterBooking } from '../lib/push';
import { applyPromo } from '../lib/loyalty';
import { priceOptionsParams } from '../lib/priceOptions';
import { notifySlotFreed } from '../lib/waitlist';
import { clientFilter, clientStanding, type ClientRef } from '../lib/standing';
import { readBookingGuard, recordAttempt, scoreAttempt, suspendForFraud } from '../lib/fraud';
import { maskSalonPhones } from '../lib/salonContact';
import { REVIEW_EDIT_DAYS, FRAUD_SUSPENSION_REASON, type BookingGuard } from '@salondz/constants';
import { depositDeadline, loadDepositAccount, notifyDepositSubmitted, proofExt } from '../lib/deposit';
import { effacerPhotos, enregistrerPhoto, photosSignees, urlEnvoiPhoto } from '../lib/referencePhoto';
import { STORAGE_BUCKETS } from '@salondz/constants';
import type { BookingDepositInfo } from '@salondz/types';

const REVIEW_COLS = 'id, salon_id, booking_id, client_id, rating, comment, created_at';

const bookingRoutes: FastifyPluginAsyncZod = async (app) => {
  /**
   * Routes du CLIENT (réserver, voir, annuler, reporter, noter, verser) : jamais un compte pro
   * (16 nov. 2026, séparation stricte des deux applications). Seul le signalement d'un avis reste
   * ouvert à tous — le professionnel visé est le premier à pouvoir signaler un avis mensonger.
   */
  app.addHook('preHandler', async (req, reply) => {
    if (req.routeOptions.url?.endsWith('/reviews/:id/report')) return app.requireProfile(req, reply);
    return app.requireClientRole(req, reply);
  });

  /**
   * Signaler un avis (migration 0047). Ouvert à toute personne connectée SAUF son auteur — le professionnel
   * visé compris : c'est le premier à qui un avis mensonger fait du tort. Un signalement est unique par
   * personne et par avis, ne masque rien à lui seul (un opérateur décide, avec un motif, dans
   * `/v1/admin/reports`) et ne dit jamais à l'auteur de l'avis qu'on l'a signalé. Répondre 204 dans tous les
   * cas où l'avis existe : refaire le geste n'est pas une erreur.
   */
  app.post(
    '/reviews/:id/report',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
      schema: { params: z.object({ id: uuid }), body: reportReviewSchema },
    },
    async (req, reply) => {
      const review = await db.from('reviews').select('id, client_id, hidden_at').eq('id', req.params.id).maybeSingle();
      if (review.error) throw review.error;
      const r = review.data as { id: string; client_id: string; hidden_at: string | null } | null;
      if (!r || r.hidden_at) throw notFound('Avis');
      if (r.client_id === req.user!.id) throw badRequest('OWN_REVIEW', "C'est votre propre avis : vous pouvez le modifier, pas le signaler.");
      const ins = await db
        .from('review_reports')
        .upsert(
          { review_id: r.id, reporter_id: req.user!.id, reason: req.body.reason, message: req.body.message ?? null },
          { onConflict: 'review_id,reporter_id', ignoreDuplicates: true },
        );
      if (ins.error) throw ins.error;
      reply.status(204);
      return null;
    },
  );

  /** Réservation en ligne (atomique côté DB via create_booking). */
  app.post('/bookings', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { body: createBookingSchema } }, async (req, reply) => {
    const profile = req.profile!;
    const body = req.body;
    const forOther = !!body.beneficiary && body.beneficiary.phone !== profile.phone;

    // Demande reprise à un serveur arrêté : si le rendez-vous a été pris, le voici (0091).
    if (req.idempotencyReprise) {
      const pris = await db.from('booking_requests').select('booking_id').eq('request_key', req.idempotencyKey!).eq('user_id', profile.id).maybeSingle();
      if (pris.error) throw pris.error;
      if (pris.data) {
        const id = pris.data.booking_id as string;
        pushAfterBooking(req.log, id);
        reply.status(201);
        return getBookingWithSalon(id);
      }
    }

    /**
     * POUR QUELQU'UN D'AUTRE : le rendez-vous appartient à la personne concernée. Son
     * numéro l'identifie ; s'il correspond à un compte, le rendez-vous s'y rattache et
     * apparaît dans son application comme si elle l'avait pris elle-même. Sinon
     * `client_id` reste nul et le numéro seul l'identifie, comme un client de passage.
     *
     * Un numéro identique à celui du compte connecté n'est PAS une autre personne : on
     * réserve pour soi, sans créer une seconde identité fantôme.
     */
    let clientId: string | null = profile.id;
    let clientName = body.clientName ?? profile.fullName;
    // Pour SOI, le numéro est celui du PROFIL dès qu'il existe : un numéro libre dans le corps
    // permettait de réserver puis d'annuler « au nom » d'un autre numéro, et de faire suspendre
    // son titulaire (les règles anti-abus se lisent par numéro). Le corps ne sert qu'à compléter
    // un profil qui n'en a pas encore.
    let clientPhone = profile.phone ?? body.clientPhone ?? null;
    if (forOther) {
      const who = body.beneficiary!;
      const found = await db.from('profiles').select('id, full_name').eq('phone', who.phone).limit(1);
      if (found.error) throw found.error;
      const account = found.data?.[0] as { id: string; full_name: string | null } | undefined;
      clientId = account?.id ?? null;
      // Toujours le nom saisi par la personne qui réserve : renvoyer le nom du titulaire du numéro
      // ferait de cette route un annuaire inversé (numéro → identité).
      clientName = who.fullName;
      clientPhone = who.phone;
      const recent = await db
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('booked_by', profile.id)
        .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
      if (recent.error) throw recent.error;
      if ((recent.count ?? 0) >= MAX_FOR_OTHER_PER_DAY)
        throw badRequest('TOO_MANY_FOR_OTHER', 'Vous avez déjà réservé pour plusieurs personnes aujourd’hui. Réessayez demain.');
    }
    if (!clientName) throw badRequest('NAME_REQUIRED', 'Indiquez votre nom pour réserver.');

    // Complète le profil au passage (première réservation) — jamais avec les coordonnées
    // de quelqu'un d'autre.
    if (!forOther) {
      const patch: Record<string, string> = {};
      if (!profile.fullName && body.clientName) patch.full_name = body.clientName;
      if (!profile.phone && body.clientPhone) patch.phone = body.clientPhone;
      if (Object.keys(patch).length) await db.from('profiles').update(patch).eq('id', profile.id);
    }

    const serviceIds = body.serviceIds?.length ? body.serviceIds : [body.serviceId!];

    /**
     * BOUCLIER DE RÉSERVATION (26 nov. 2026, `lib/fraud.ts`). Le score se calcule sur le COMPTE qui
     * réserve ; les limites du salon et les chevauchements, sur la PERSONNE CONCERNÉE. Chaque tentative
     * est inscrite au journal, refusée ou non : c'est ce qui mesure la vitesse de la suivante.
     */
    // Lectures indépendantes, lancées ENSEMBLE ; les refus se décident ensuite, dans le même ordre qu'avant.
    const lireGarde = readBookingGuard(body.salonId);
    const autorisee = assertClientCanBook({ id: clientId, phone: clientPhone }, body.salonId, serviceIds, body.startsAt, forOther, lireGarde).then(
      () => null,
      (err: unknown) => ({ err }),
    );
    const prixPromis = priceOptionsParams(body.salonId, serviceIds, body.optionIds);
    prixPromis.catch(() => {}); // relue plus bas : un refus entre-temps ne doit pas laisser une promesse orpheline
    const [risque, guard] = await Promise.all([
      scoreAttempt({ userId: profile.id, ip: req.ip ?? null, accountCreatedAt: profile.createdAt ?? null }),
      lireGarde,
    ]);
    let issue: 'ok' | 'refused' | 'blocked' = 'ok';
    let inscrite: Promise<void> = Promise.resolve();
    try {
      if (risque.verdict === 'block') {
        issue = 'blocked';
        throw new AppError(403, 'CLIENT_SUSPENDED', FRAUD_SUSPENSION_REASON);
      }
      if (risque.verdict === 'refuse') {
        issue = 'refused';
        throw new AppError(429, 'BOOKING_TOO_FAST', 'Trop de tentatives de réservation en peu de temps. Réessayez dans un moment.');
      }
      if (serviceIds.length > guard.maxServices)
        throw badRequest(
          'TOO_MANY_SERVICES',
          guard.maxServices === 1
            ? 'Ce salon accepte une prestation par rendez-vous.'
            : `Ce salon accepte au plus ${guard.maxServices} prestations par rendez-vous.`,
        );
      // Les règles se lisent sur la PERSONNE CONCERNÉE, par compte et par numéro.
      const refus = await autorisee;
      if (refus) throw refus.err;
    } catch (err) {
      if (issue === 'ok') issue = 'refused';
      throw err;
    } finally {
      inscrite = recordAttempt(req.log, { userId: profile.id, salonId: body.salonId, ip: req.ip ?? null, outcome: issue, score: risque.score, reasons: risque.reasons });
      // Un refus attend son inscription (la rafale suivante la lit) ; une réservation acceptée l'écrit pendant sa création.
      if (issue !== 'ok') await inscrite;
      if (issue === 'blocked') await suspendForFraud(req.log, profile.id, risque).catch((err) => req.log.error({ err }, 'fraude : suspension'));
    }

    // Prix « à partir de », suppléments, « qui a réservé » et provenance : écrits avec le rendez-vous,
    // dans la même transaction, sous la clé de la demande (0091).
    const [res] = await Promise.all([db.rpc('create_booking_full', {
      ...(await prixPromis),
      p_request_key: req.idempotencyKey ?? null,
      p_request_user: profile.id,
      p_booked_by: forOther ? profile.id : null,
      p_booked_by_name: forOther ? (profile.fullName ?? null) : null,
      p_origin: body.origin ?? null,
      p_salon_id: body.salonId,
      p_service_ids: serviceIds,
      p_staff_id: body.staffId ?? null,
      p_starts_at: body.startsAt,
      p_client_id: clientId,
      p_client_name: clientName,
      p_client_phone: clientPhone,
      p_notes: body.notes ?? null,
      p_source: 'online',
      p_enforce_rules: true,
    }), inscrite]);
    const created = unwrap(res) as { id: string };
    pushAfterBooking(req.log, created.id);
    // Offre ciblée de la cliente chez ce salon (marketing ciblé) : rattachée au rendez-vous, jamais bloquant.
    const offre = attacherOffre({ id: created.id, salonId: body.salonId, userId: profile.id, startsAt: body.startsAt }).catch((err) =>
      req.log.warn({ err }, 'offre ciblée non rattachée'),
    );
    // Code promo : retenu pour ce rendez-vous si valable (jamais bloquant).
    if (body.promoCode) {
      const full = await getBookingWithSalon(created.id);
      await applyPromo(req.log, { id: full.id, salonId: full.salonId, clientId: full.clientId, priceDa: full.priceDa }, body.promoCode);
    }
    const [rendu] = await Promise.all([getBookingWithSalon(created.id), offre]);
    reply.status(201);
    return rendu;
  });

  /**
   * VERSEMENT (migration 0057) — ce que la cliente voit pour verser : montant, compte du salon, état,
   * heure limite. Le compte n'est rendu que tant que le versement reste à faire (attendu ou refusé) :
   * une fois le justificatif envoyé ou accepté, il n'a plus à circuler.
   */
  app.get('/bookings/:id/deposit', { schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    const b = await getBookingWithSalon(req.params.id);
    if (!mine(b, req.user!.id) || !b.depositAmount || !b.depositStatus) throw notFound('Versement');
    const open = b.status === 'pending' && (b.depositStatus === 'awaiting' || b.depositStatus === 'rejected');
    const info: BookingDepositInfo = {
      amount: b.depositAmount,
      status: b.depositStatus,
      account: open ? await loadDepositAccount(b.salonId) : null,
      rejectReason: b.depositRejectReason ?? null,
      submittedAt: b.depositSubmittedAt ?? null,
      deadline: depositDeadline(b.createdAt, b.startsAt),
    };
    reply.header('Cache-Control', 'private, no-store');
    return info;
  });

  /** Adresse d'envoi SIGNÉE du justificatif (image ou PDF, 8 Mo), dans le seau privé, sous le rendez-vous. */
  app.post(
    '/bookings/:id/deposit/upload-url',
    { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } }, schema: { params: z.object({ id: uuid }), body: depositUploadSchema } },
    async (req) => {
      const b = await getBookingWithSalon(req.params.id);
      if (!mine(b, req.user!.id) || !b.depositStatus) throw notFound('Versement');
      if (b.status !== 'pending' || !['awaiting', 'rejected', 'submitted'].includes(b.depositStatus))
        throw conflict('DEPOSIT_CLOSED', 'Ce versement n’attend plus de justificatif.');
      const path = `${b.id}/${crypto.randomUUID()}.${proofExt(req.body.contentType)}`;
      const r = await db.storage.from(STORAGE_BUCKETS.deposits).createSignedUploadUrl(path);
      if (r.error) throw r.error;
      return { path, token: r.data.token, signedUrl: r.data.signedUrl };
    },
  );

  /** Justificatif déposé : le rendez-vous passe « à vérifier » et le salon est prévenu. Renvoyer en remplace un précédent. */
  app.post(
    '/bookings/:id/deposit/proof',
    { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } }, schema: { params: z.object({ id: uuid }), body: depositProofSchema } },
    async (req) => {
      const b = await getBookingWithSalon(req.params.id);
      if (!mine(b, req.user!.id) || !b.depositStatus) throw notFound('Versement');
      if (b.status !== 'pending' || !['awaiting', 'rejected', 'submitted'].includes(b.depositStatus))
        throw conflict('DEPOSIT_CLOSED', 'Ce versement n’attend plus de justificatif.');
      const { path } = req.body;
      if (!path.startsWith(`${b.id}/`) || path.includes('..')) throw badRequest('BAD_PROOF', 'Justificatif introuvable : renvoyez le fichier.');
      const name = path.slice(b.id.length + 1);
      const listed = await db.storage.from(STORAGE_BUCKETS.deposits).list(b.id, { search: name, limit: 1 });
      if (listed.error) throw listed.error;
      const obj = listed.data?.find((o) => o.name === name);
      if (!obj) throw badRequest('BAD_PROOF', 'Le fichier n’est pas arrivé : renvoyez-le.');
      const type = (obj.metadata as { mimetype?: string } | null)?.mimetype ?? null;
      const previous = await db.from('bookings').select('deposit_proof_path').eq('id', b.id).single();
      const up = await db
        .from('bookings')
        .update({
          deposit_status: 'submitted',
          deposit_proof_path: path,
          deposit_proof_type: type,
          deposit_submitted_at: new Date().toISOString(),
          deposit_reject_reason: null,
        })
        .eq('id', b.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();
      if (!unwrap(up)) throw conflict('DEPOSIT_CLOSED', 'Ce versement n’attend plus de justificatif.');
      // L'ancien justificatif (renvoi après refus) ne sert plus : on ne garde pas de pièces inutiles.
      const old = (previous.data as { deposit_proof_path: string | null } | null)?.deposit_proof_path;
      if (old && old !== path) await db.storage.from(STORAGE_BUCKETS.deposits).remove([old]);
      void notifyDepositSubmitted(req.log, { id: b.id, salonId: b.salonId, clientName: b.clientName, startsAt: b.startsAt, depositAmount: b.depositAmount ?? null });
      return getBookingWithSalon(b.id);
    },
  );

  /**
   * PHOTO D'EXEMPLE (22 déc. 2026, migration 0086) : la cliente montre ce qu'elle veut. Seulement si le
   * salon l'accepte (Règles de réservation) et tant que le rendez-vous est à venir.
   */
  const pourPhoto = async (id: string, uid: string) => {
    const b = await getBookingWithSalon(id);
    if (!mine(b, uid)) throw notFound('Réservation');
    if (!['pending', 'confirmed'].includes(b.status) || new Date(b.endsAt).getTime() < Date.now())
      throw conflict('PHOTO_CLOSED', 'Ce rendez-vous n’accepte plus de photo.');
    if (!(await readBookingGuard(b.salonId)).clientPhotos) throw forbidden('Ce salon n’accepte pas les photos d’exemple.');
    return b;
  };
  app.post(
    '/bookings/:id/photo/upload-url',
    { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } }, schema: { params: z.object({ id: uuid }), body: referencePhotoUploadSchema } },
    async (req) => urlEnvoiPhoto((await pourPhoto(req.params.id, req.user!.id)).id, req.body.contentType),
  );
  app.post(
    '/bookings/:id/photo',
    { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } }, schema: { params: z.object({ id: uuid }), body: referencePhotoSchema } },
    async (req) => {
      const b = await pourPhoto(req.params.id, req.user!.id);
      // Une deuxième photo sans première prend la première place.
      const place = req.body.place === 2 && b.referencePhotoPath ? 2 : 1;
      const ancienne = place === 2 ? b.secondReferencePhotoPath : b.referencePhotoPath;
      await enregistrerPhoto(b.id, req.body.path, place);
      // Une photo remplacée ne sert plus : on ne la garde pas.
      if (ancienne && ancienne !== req.body.path)
        await effacerPhotos([ancienne]).catch((err) => req.log.warn({ err }, 'ancienne photo d’exemple'));
      return getBookingWithSalon(b.id);
    },
  );
  app.get('/bookings/:id/photo', { schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    const b = await getBookingWithSalon(req.params.id);
    if (!mine(b, req.user!.id)) throw notFound('Photo');
    reply.header('Cache-Control', 'private, no-store');
    return photosSignees(b);
  });

  app.get('/me/bookings', { schema: { querystring: myBookingsQuerySchema } }, async (req, reply) => {
    const { scope, cursor, limit } = req.query;
    const offset = Number(cursor ?? 0) || 0;
    const nowIso = new Date().toISOString();
    // Les miens ET ceux que j'ai pris pour quelqu'un d'autre : sinon un rendez-vous pris
    // pour sa mère disparaît de son application dès l'écran de confirmation.
    // L'onglet « passés » ajoute son propre `.or()` : PostgREST combine deux `or=` par ET,
    // donc l'identité reste appliquée (vérifié en production, aucune fuite entre comptes).
    let q = db
      .from('bookings')
      .select(BOOKING_WITH_SALON_SELECT)
      .or(`client_id.eq.${req.user!.id},booked_by.eq.${req.user!.id}`);
    q =
      scope === 'upcoming'
        ? q.gte('ends_at', nowIso).in('status', ['pending', 'confirmed']).order('starts_at', { ascending: true })
        : scope === 'cancelled'
          ? q.eq('status', 'cancelled').order('cancelled_at', { ascending: false, nullsFirst: false })
          : q.neq('status', 'cancelled').or(`ends_at.lt.${nowIso},status.in.(completed,no_show)`).order('starts_at', { ascending: false });
    const rows = unwrap(await q.range(offset, offset + limit - 1)) as Record<string, unknown>[];
    const items = await maskSalonPhones(rows.map(mapBookingWithSalon));
    reply.header('Cache-Control', 'private, no-store');
    return { items, nextCursor: items.length === limit ? String(offset + limit) : null };
  });

  app.get('/bookings/:id', { schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    const b = await getBookingWithSalon(req.params.id);
    if (!mine(b, req.user!.id)) throw notFound('Réservation');
    reply.header('Cache-Control', 'private, no-store');
    return b;
  });

  app.post('/bookings/:id/cancel', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { params: z.object({ id: uuid }), body: cancelBookingSchema } }, async (req) => {
    const b = await getBookingWithSalon(req.params.id);
    if (!mine(b, req.user!.id)) throw notFound('Réservation');
    if (b.status !== 'pending' && b.status !== 'confirmed') {
      throw conflict('BOOKING_NOT_CANCELLABLE', 'Cette réservation ne peut plus être annulée.');
    }
    const hoursBefore = (new Date(b.startsAt).getTime() - Date.now()) / 3_600_000;
    const minHours = b.salon.cancelMinHours ?? CLIENT_CANCEL_MIN_HOURS;
    if (hoursBefore < minHours) {
      throw conflict('CANCEL_TOO_LATE', `Annulation en ligne impossible à moins de ${minHours} h. Contactez le salon.`);
    }
    const res = await db
      .from('bookings')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancelled_by: 'client',
        cancellation_reason: req.body.reason ?? null,
      })
      .eq('id', b.id)
      .in('status', ['pending', 'confirmed'])
      .select('id')
      .maybeSingle();
    if (!unwrap(res)) throw conflict('BOOKING_NOT_CANCELLABLE', 'Cette réservation ne peut plus être annulée.');
    pushAfterBooking(req.log, b.id);
    // Le créneau se libère : liste d'attente et clients ayant rendez-vous plus tard.
    void notifySlotFreed(req.log, { salonId: b.salonId, staffId: b.staffId, startsAt: b.startsAt, endsAt: b.endsAt, serviceId: b.serviceId, excludeBookingId: b.id });
    return getBookingWithSalon(b.id);
  });

  app.post('/bookings/:id/reschedule', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { params: z.object({ id: uuid }), body: rescheduleBookingSchema } }, async (req) => {
    const b = await getBookingWithSalon(req.params.id);
    if (!mine(b, req.user!.id)) throw notFound('Réservation');
    // Les règles (report autorisé, délai, délai minimum, horizon, créneau libre) sont appliquées en SQL.
    const res = await db.rpc('reschedule_booking', {
      p_booking_id: b.id,
      p_starts_at: req.body.startsAt,
      p_staff_id: req.body.staffId ?? null,
      p_enforce_rules: true,
    });
    const moved = unwrap(res) as { starts_at: string };
    // L'ancien créneau se libère.
    void notifySlotFreed(req.log, { salonId: b.salonId, staffId: b.staffId, startsAt: b.startsAt, endsAt: b.endsAt, serviceId: b.serviceId, excludeBookingId: b.id });
    // Le trigger prévient le client ; le professionnel doit aussi voir le nouveau créneau.
    const owner = await db.from('salons').select('owner_id').eq('id', b.salonId).single();
    if (!owner.error && owner.data) {
      await db.from('notifications').insert({
        user_id: owner.data.owner_id,
        type: 'booking_rescheduled',
        title: 'Rendez-vous déplacé',
        body: `${b.clientName} · ${b.serviceName} · ${fmtWhen(moved.starts_at)}`,
        data: { bookingId: b.id, salonId: b.salonId, status: b.status },
        booking_id: b.id,
      });
    }
    pushAfterBooking(req.log, b.id);
    return getBookingWithSalon(b.id);
  });

  app.post('/bookings/:id/review', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, schema: { params: z.object({ id: uuid }), body: createReviewSchema.omit({ bookingId: true }) } }, async (req, reply) => {
    const b = await getBookingWithSalon(req.params.id);
    if (b.clientId !== req.user!.id) throw forbidden();
    if (b.status !== 'completed') throw conflict('BOOKING_NOT_COMPLETED', 'Vous pourrez laisser un avis après le rendez-vous.');
    if (b.reviewRating != null) throw conflict('ALREADY_REVIEWED', 'Vous avez déjà noté ce rendez-vous.');
    const res = await db
      .from('reviews')
      .insert({ salon_id: b.salonId, booking_id: b.id, client_id: req.user!.id, rating: req.body.rating, comment: req.body.comment ?? null })
      .select('id, salon_id, booking_id, client_id, rating, comment, created_at')
      .single();
    if (res.error?.code === '23505') throw conflict('ALREADY_REVIEWED', 'Vous avez déjà noté ce rendez-vous.');
    reply.status(201);
    return camelize<Review>(unwrap(res));
  });

  /** Son propre avis, pour le relire ou le modifier. */
  app.get('/bookings/:id/review', { schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const res = await db.from('reviews').select(REVIEW_COLS).eq('booking_id', req.params.id).eq('client_id', req.user!.id).maybeSingle();
    if (res.error) throw res.error;
    if (!res.data) throw notFound('Avis');
    return camelize<Review>(res.data);
  });

  /**
   * Modifier son avis pendant REVIEW_EDIT_DAYS jours, puis plus jamais (27 déc. 2026). Le délai est dans
   * la requête d'écriture elle-même et part de la PREMIÈRE publication : modifier ne le prolonge pas.
   */
  app.patch('/bookings/:id/review', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, schema: { params: z.object({ id: uuid }), body: createReviewSchema.omit({ bookingId: true }) } }, async (req) => {
    const res = await db
      .from('reviews')
      .update({ rating: req.body.rating, comment: req.body.comment ?? null })
      .eq('booking_id', req.params.id)
      .eq('client_id', req.user!.id)
      .gt('created_at', new Date(Date.now() - REVIEW_EDIT_DAYS * 86_400_000).toISOString())
      .select(REVIEW_COLS)
      .maybeSingle();
    if (res.error) throw res.error;
    if (res.data) return camelize<Review>(res.data);
    const mien = await db.from('reviews').select('id').eq('booking_id', req.params.id).eq('client_id', req.user!.id).maybeSingle();
    if (mien.error) throw mien.error;
    if (!mien.data) throw notFound('Avis');
    throw conflict('REVIEW_LOCKED', 'Votre avis est définitif : il ne peut plus être modifié.');
  });
};

/**
 * Garde-fous anti-abus avant la création (la fonction SQL reste la seule source de vérité du créneau) :
 * plafond de rendez-vous à venir par client, et pas de doublon du même client sur un horaire
 * qui chevauche un rendez-vous déjà pris dans ce salon (double clic, réessai réseau).
 */
async function assertClientCanBook(
  who: ClientRef,
  salonId: string,
  serviceIds: string[],
  startsAt: string,
  forOther = false,
  garde?: Promise<BookingGuard>,
): Promise<void> {
  const nowIso = new Date().toISOString();
  const mine = clientFilter(who);
  if (!mine) throw badRequest('NAME_REQUIRED', 'Indiquez le numéro de la personne concernée.');
  const [upcoming, total, standing] = await Promise.all([
    db.from('bookings').select('id', { count: 'exact', head: true }).or(mine).in('status', ACTIVE_STATUSES).gte('ends_at', nowIso),
    db.rpc('services_total', { p_salon_id: salonId, p_service_ids: serviceIds }).single(),
    clientStanding(who),
  ]);
  if (upcoming.error) throw upcoming.error;
  // Anti-abus : trop d'annulations ou d'absences récentes → réservation en ligne suspendue quelques jours.
  if (standing.suspendedUntil) {
    const why = standing.noShows >= NO_SHOW_ABUSE_MAX ? `${standing.noShows} absences signalées en ${NO_SHOW_ABUSE_WINDOW_DAYS} jours` : `${standing.cancellations} annulations en ${CANCEL_ABUSE_WINDOW_DAYS} jours`;
    throw conflict('BOOKING_SUSPENDED', `${forOther ? 'Réservation en ligne suspendue pour cette personne' : 'Réservation en ligne suspendue'} jusqu'au ${fmtWhen(standing.suspendedUntil)} (${why}).${!forOther && SHOW_SALON_CONTACT_TO_CLIENTS ? ' Vous pouvez appeler le salon.' : ''}`);
  }
  if ((upcoming.count ?? 0) >= MAX_UPCOMING_BOOKINGS_PER_CLIENT) {
    throw conflict(
      'TOO_MANY_BOOKINGS',
      forOther
        ? `Cette personne a déjà ${MAX_UPCOMING_BOOKINGS_PER_CLIENT} rendez-vous à venir.`
        : `Vous avez déjà ${MAX_UPCOMING_BOOKINGS_PER_CLIENT} rendez-vous à venir. Annulez-en un pour réserver.`,
    );
  }
  const t = unwrap(total) as { duration_minutes: number; n: number };
  if (t.n !== serviceIds.length) return; // la fonction SQL renverra SERVICE_INACTIVE
  const startIso = new Date(startsAt).toISOString();
  const endIso = new Date(new Date(startsAt).getTime() + t.duration_minutes * 60_000).toISOString();
  // Limite par salon : le COMPTE compte toujours ; le NUMÉRO seul ne compte que pour une réservation
  // EN LIGNE (c'est la fraude visée : plusieurs comptes, un même numéro). Un rendez-vous saisi au
  // comptoir par le salon avec le numéro de quelqu'un n'est ni le sien ni ouvrable par son compte :
  // il le bloquait devant un « Voir mon rendez-vous » qui répondait « Introuvable » (1er déc. 2026).
  const limite = [who.id ? `client_id.eq.${who.id}` : null, who.phone ? `and(client_phone.eq.${who.phone},source.eq.online)` : null]
    .filter(Boolean)
    .join(',');
  const [dup, ailleurs, chezLui] = await Promise.all([
    db.from('bookings').select('id', { count: 'exact' }).or(mine).eq('salon_id', salonId).in('status', ACTIVE_STATUSES).lt('starts_at', endIso).gt('ends_at', startIso),
    db.from('bookings').select('id', { count: 'exact', head: true }).or(mine).neq('salon_id', salonId).in('status', ACTIVE_STATUSES).lt('starts_at', endIso).gt('ends_at', startIso),
    db.from('bookings').select('id, client_id, booked_by', { count: 'exact' }).or(limite || mine).eq('salon_id', salonId).in('status', ACTIVE_STATUSES).gte('ends_at', nowIso).order('starts_at').limit(1),
  ]);
  if (dup.error) throw dup.error;
  if (dup.count)
    throw new AppError(
      409,
      'ALREADY_BOOKED',
      forOther
        ? 'Cette personne a déjà un rendez-vous dans ce salon à cet horaire.'
        : 'Vous avez déjà un rendez-vous dans ce salon à cet horaire.',
      // Pour soi : le rendez-vous en question, que l'écran propose d'ouvrir (26 nov. 2026).
      !forOther && dup.data?.[0] ? { bookingId: (dup.data[0] as { id: string }).id } : undefined,
    );
  const guard = await garde;
  if (!guard) return;
  /**
   * Limites FERMES du bouclier (26 nov. 2026) : on ne peut pas être dans deux salons à la fois, et un
   * client ne garde chez un salon que le nombre de rendez-vous à venir que ce salon accepte (1 par
   * défaut, réglable par le pro) — sinon une seule personne remplit la journée d'un professionnel.
   */
  if (ailleurs.error) throw ailleurs.error;
  if (chezLui.error) throw chezLui.error;
  if (ailleurs.count)
    throw conflict(
      'ALREADY_BOOKED_ELSEWHERE',
      forOther ? 'Cette personne a déjà un rendez-vous à cette heure dans un autre salon.' : 'Vous avez déjà un rendez-vous à cette heure dans un autre salon.',
    );
  if ((chezLui.count ?? 0) >= guard.maxUpcoming)
    throw new AppError(
      409,
      'SALON_BOOKING_LIMIT',
      guard.maxUpcoming === 1
        ? forOther
          ? 'Cette personne a déjà un rendez-vous à venir dans ce salon.'
          : 'Vous avez déjà un rendez-vous à venir dans ce salon. Modifiez-le ou annulez-le pour en prendre un autre.'
        : `${forOther ? 'Cette personne a' : 'Vous avez'} déjà ${guard.maxUpcoming} rendez-vous à venir dans ce salon.`,
      // Pour soi : le prochain rendez-vous chez ce salon, que l'écran propose d'ouvrir (26 nov. 2026)
      // — seulement s'il est ouvrable par CE compte (concerné ou celui qui l'a pris, comme `GET
      // /bookings/:id`), sinon la fiche répondrait « Introuvable ».
      !forOther && who.id && ouvrable(chezLui.data?.[0], who.id) ? { bookingId: (chezLui.data![0] as { id: string }).id } : undefined,
    );
}

const ACTIVE_STATUSES = ['pending', 'confirmed'];

/** Même règle que `mine`, sur une ligne brute (snake_case) : la fiche s'ouvre-t-elle pour ce compte ? */
function ouvrable(row: unknown, uid: string): boolean {
  const r = row as { client_id?: string | null; booked_by?: string | null } | undefined;
  return !!r && (r.client_id === uid || r.booked_by === uid);
}

/**
 * Un rendez-vous m'appartient si j'en suis la personne concernée, OU si c'est moi qui l'ai
 * pris pour quelqu'un d'autre : consulter, annuler et reporter restent alors possibles.
 * L'AVIS, lui, reste réservé à la personne concernée : on ne note pas une visite qu'on n'a
 * pas faite.
 */
function mine(b: { clientId: string | null; bookedBy: string | null }, uid: string): boolean {
  return b.clientId === uid || b.bookedBy === uid;
}

function fmtWhen(iso: string): string {
  return new Intl.DateTimeFormat('fr-DZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' }).format(new Date(iso));
}

export default bookingRoutes;
