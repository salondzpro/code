/**
 * VERSEMENT, CÔTÉ CLIENTE (14 nov. 2026, migration 0057).
 *
 * Une seule carte, à la confirmation de la réservation ET sur la fiche du rendez-vous :
 * - versement à faire (ou justificatif refusé) : le montant en grand, l'heure limite, le compte du salon
 *   en lignes blanches (numéro CCP et montant à copier d'un toucher), deux étapes, et « Joindre le
 *   justificatif » (image ou PDF) ;
 * - justificatif envoyé : le suivi, étape par étape, jusqu'à la validation du salon ;
 * - versement validé : une ligne, verte.
 * Le compte n'est jamais affiché une fois le justificatif envoyé : l'API ne le rend plus.
 */
import { useRef, useState } from 'react';
import { AlertCircle, BadgeCheck, Check, Clock3, Copy } from 'lucide-react';
import { useApi, useBookingDeposit } from '@salondz/api-client';
import { formatDA } from '@salondz/constants';
import type { BookingWithSalon } from '@salondz/types';
import { useQueryClient } from '@tanstack/react-query';
import { Button, I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { ProofError, formatDeadline, formatWhen, sendDepositProof } from '@/lib/deposit';
import { t } from '@/i18n';

function CopyChip({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`dp-copy${done ? ' on' : ''}`}
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1600);
        });
      }}
    >
      <I icon={done ? Check : Copy} size={15} />
      {done ? t('Copié') : t('Copier')}
    </button>
  );
}

/** Le suivi, étape par étape — ce qui est fait est coché, l'étape en cours est cerclée. */
export function DepositTrace({ steps }: { steps: { label: string; when?: string | null; state: 'done' | 'now' | 'todo' | 'bad'; note?: string | null }[] }) {
  return (
    <ol className="dp-trace">
      {steps.map((s, i) => (
        <li key={i} className={s.state}>
          <span className="dp-dot" aria-hidden>
            {s.state === 'done' && <I icon={Check} size={12} strokeWidth={2.4} />}
            {s.state === 'bad' && <I icon={AlertCircle} size={12} strokeWidth={2.2} />}
          </span>
          <span className="dp-tl">
            <b>{s.label}</b>
            {s.when && <small dir="auto">{s.when}</small>}
            {s.note && <em>« {s.note} »</em>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function DepositCard({ booking: b }: { booking: BookingWithSalon }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const status = b.depositStatus ?? null;
  const live = b.status === 'pending';
  const info = useBookingDeposit(b.id, !!b.depositAmount && live);
  const input = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!b.depositAmount || !status) return null;
  const amount = formatDA(b.depositAmount);

  // Versement validé : une ligne suffit.
  if (status === 'accepted')
    return (
      <div className="dp-ok">
        <I icon={BadgeCheck} size={20} />
        <span>
          <b>{t('Versement de {montant} validé', { montant: amount })}</b>
          {b.depositReviewedAt && <small>{formatWhen(b.depositReviewedAt)}</small>}
        </span>
      </div>
    );
  // Demande close sans versement validé (annulée, expirée) : rien à faire.
  if (!live) return null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSending(true);
    try {
      await sendDepositProof(api, b.id, file);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['booking', b.id] }),
        qc.invalidateQueries({ queryKey: ['me', 'bookings'] }),
      ]);
    } catch (e) {
      setError(e instanceof ProofError ? e.message : t('L’envoi a échoué. Vérifiez votre connexion et réessayez.'));
    } finally {
      setSending(false);
      if (input.current) input.current.value = '';
    }
  };
  const fileInput = (
    <input
      ref={input}
      type="file"
      accept="image/*,application/pdf"
      className="hidden"
      onChange={(e) => void pick(e.target.files?.[0])}
    />
  );

  const d = info.data;
  const deadline = d?.deadline ? formatDeadline(d.deadline) : null;
  const acc = d?.account ?? null;

  // SIMPLIFIÉ (2 déc. 2026, demande du propriétaire : « trop d'information, pas bien encadré ») :
  // UNE carte encadrée qui dit quoi faire, en deux étapes numérotées, et UN bouton.
  // Plus de barre de progression ni d'étape intermédiaire « J'ai versé ».
  if (status === 'submitted')
    return (
      <section className="dpx">
        <div className="dpx-wait">
          <span className="dpx-wait-ic" aria-hidden>
            <I icon={Clock3} size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <b>{t('Reçu envoyé')}</b>
            <small>{t('Le salon vérifie et confirme votre rendez-vous.')}</small>
          </span>
        </div>
        {fileInput}
        <button type="button" className="dpx-link" disabled={sending} onClick={() => input.current?.click()}>
          {sending ? t('Envoi…') : t('Changer le reçu')}
        </button>
        {error && <p className="dp-err" role="alert">{error}</p>}
      </section>
    );

  return (
    <section className="dpx">
      {status === 'rejected' && (
        <div className="dp-bad" role="alert">
          <I icon={AlertCircle} size={18} />
          <span>
            <b>{t('Reçu refusé')}</b>
            {b.depositRejectReason && <span>« {b.depositRejectReason} »</span>}
          </span>
        </div>
      )}
      <div className="dpx-hd">
        <span>{t('Pour confirmer, versez')}</span>
        <strong dir="ltr">{amount}</strong>
        {deadline && <small>{t('avant {quand}', { quand: deadline })}</small>}
      </div>
      <ol className="dpx-steps">
        <li>
          <span className="dpx-n" aria-hidden>1</span>
          <div className="min-w-0 flex-1">
            <b>{t('Versez sur ce CCP')}</b>
            {info.isPending ? (
              <div className="dpx-acc sk" aria-hidden />
            ) : acc?.account ? (
              <div className="dpx-acc">
                <span className="min-w-0">
                  <b className="mono" dir="ltr">{acc.account}</b>
                  <small dir="auto">{acc.holder || b.salon.name}</small>
                </span>
                <CopyChip value={acc.account.replace(/\s/g, '')} label={t('Copier le numéro CCP')} />
              </div>
            ) : (
              <small className="dpx-sub">{t('Le salon n’a pas encore indiqué son compte.')}</small>
            )}
          </div>
        </li>
        <li>
          <span className="dpx-n" aria-hidden>2</span>
          <div className="min-w-0 flex-1">
            <b>{t('Envoyez la capture du reçu')}</b>
          </div>
        </li>
      </ol>
      {fileInput}
      <Button icon={ICONE.joindreJustificatif} loading={sending} onClick={() => input.current?.click()}>
        {t('Envoyer le reçu')}
      </Button>
      {error && <p className="dp-err" role="alert">{error}</p>}
    </section>
  );
}
