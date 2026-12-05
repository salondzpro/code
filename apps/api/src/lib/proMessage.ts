/**
 * MESSAGE DE L'ÉQUIPE À UN PROFESSIONNEL (5 déc. 2026, demande du propriétaire) — depuis la fiche d'un
 * salon dans l'administration : un message prédéfini (`PRO_MESSAGES`) part par E-MAIL et/ou par
 * NOTIFICATION sur son téléphone (application Salon DZ Pro, via la file habituelle `dispatchPendingPush`).
 *
 * E-mail : l'adresse de connexion du pro ; une adresse INTERNE (`@alias…`, compte né par WhatsApp ou à
 * côté d'un compte client) n'a pas de boîte : l'e-mail est alors signalé « sans adresse ».
 * Notification : une ligne `notifications` (type `booking_completed`, `data.kind = 'admin_message'`,
 * `data.url` = l'écran visé) ; elle s'affiche aussi dans la cloche de son application.
 */
import type { FastifyBaseLogger } from 'fastify';
import { PRO_MESSAGES, fillProMessage, isAliasEmail, supportWhatsAppUrl } from '@salondz/constants';
import { config } from '../config';
import { db } from './supabase';
import { notFound } from './errors';
import { proMessageMail, sendMail } from './email';
import { dispatchPendingPush } from './push';

export interface ProMessageResult {
  email: 'sent' | 'no_address' | 'skipped';
  push: 'queued' | 'no_device' | 'skipped';
  /** Téléphones de l'application Pro inscrits pour ce compte. */
  devices: number;
}

export async function sendProMessage(
  log: FastifyBaseLogger,
  p: { salonId: string; messageId: string; email: boolean; push: boolean },
): Promise<ProMessageResult> {
  const m = PRO_MESSAGES.find((x) => x.id === p.messageId);
  if (!m) throw notFound('Message');
  const s = await db.from('salons').select('id, name, owner_id').eq('id', p.salonId).maybeSingle();
  if (s.error) throw s.error;
  if (!s.data) throw notFound('Salon');
  const ownerId = s.data.owner_id as string;
  const prof = await db.from('profiles').select('full_name').eq('id', ownerId).maybeSingle();
  const prenom = ((prof.data?.full_name as string | null) ?? '').trim().split(/\s+/)[0] || null;
  const v = { prenom, salon: s.data.name as string };
  const url = `${config.webUrl.replace(/\/$/, '')}${m.path}`;
  const result: ProMessageResult = { email: 'skipped', push: 'skipped', devices: 0 };

  if (p.email) {
    const compte = await db.auth.admin.getUserById(ownerId).catch(() => null);
    const adresse = compte?.data.user?.email ?? null;
    if (!adresse || isAliasEmail(adresse)) result.email = 'no_address';
    else {
      await sendMail(log, {
        to: adresse,
        ...proMessageMail({
          prenom,
          subject: fillProMessage(m.subject, v),
          paragraphs: m.paragraphs.map((x) => fillProMessage(x, v)),
          steps: m.steps?.map((st) => ({ title: fillProMessage(st.title, v), text: fillProMessage(st.text, v) })),
          cta: m.cta,
          url,
          whatsapp: supportWhatsAppUrl(),
        }),
      });
      result.email = 'sent';
    }
  }

  if (p.push) {
    const appareils = await db.from('push_tokens').select('token', { count: 'exact', head: true }).eq('user_id', ownerId).eq('app_id', 'pro.salondz.app');
    result.devices = appareils.count ?? 0;
    const ins = await db.from('notifications').insert({
      user_id: ownerId,
      type: 'booking_completed',
      title: fillProMessage(m.pushTitle, v),
      body: fillProMessage(m.pushBody, v),
      data: { kind: 'admin_message', messageId: m.id, audience: 'pro', url: m.path },
      booking_id: null,
    });
    if (ins.error) throw ins.error;
    result.push = result.devices > 0 ? 'queued' : 'no_device';
    void dispatchPendingPush(log).catch((err) => log.error({ err }, 'message pro : envoi poussé'));
  }
  return result;
}
