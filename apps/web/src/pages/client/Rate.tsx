/**
 * C-F 20 — Votre visite / Mon avis (27 déc. 2026, maquette /maquettes/avis validée) : toucher une étoile,
 * commentaire facultatif, envoyer. Aucune étoile présélectionnée : la note vient de la personne. L'avis
 * donné se relit ici et se modifie pendant REVIEW_EDIT_DAYS jours ; le serveur refuse ensuite.
 */
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Check, Clock, Star } from 'lucide-react';
import { useBooking, useCreateReview, useMe, useMyReview } from '@salondz/api-client';
import { formatLocale, reviewEditDaysLeft } from '@salondz/constants';
import { Avatar, BottomSheet, Button, Field, I, Textarea, TopBar } from '@/components/ui';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

function dayMonth(iso: string): string {
  return new Intl.DateTimeFormat(formatLocale(), { day: 'numeric', month: 'long', timeZone: 'Africa/Algiers' }).format(new Date(iso));
}

export function Rate() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const booking = useBooking(id);
  const me = useMe();
  const review = useCreateReview();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [modifie, setModifie] = useState(false);
  const note = booking.data?.reviewRating != null;
  const mien = useMyReview(id, note);
  // AVIS PRIS EN COMPTE (26 nov. 2026, demande du propriétaire) : coche animée + étoiles, puis retour
  // tout seul aux rendez-vous passés. Affiché AVANT la relecture de l'avis, que l'envoi rend possible.
  const [envoye, setEnvoye] = useState(false);
  useEffect(() => {
    if (!envoye) return;
    try {
      navigator.vibrate?.([18, 60, 18]);
    } catch {
      /* pas de vibreur */
    }
    const id = window.setTimeout(() => navigate('/rendez-vous?scope=past', { replace: true }), 2400);
    return () => window.clearTimeout(id);
  }, [envoye, navigate]);

  if (envoye)
    return (
      <Screen gap={16}>
        <div className="cf ok rv-merci" role="status">
          <span className="cf-badge" aria-hidden>
            <i className="cf-wave" />
            <i className="cf-wave w2" />
            <svg viewBox="0 0 24 24" width="30" height="30">
              <path className="cf-draw" d="M5 12.5l4.2 4.2L19 7" pathLength={24} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <h1 className="cf-t">{t('Merci pour votre avis')}</h1>
          <span className="rv-etoiles" aria-label={t('{n} sur 5', { n: rating })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} size={22} strokeWidth={1.6} className={n <= rating ? 'text-ink' : 'text-disabled'} fill={n <= rating ? 'currentColor' : 'none'} style={{ animationDelay: `${0.5 + n * 0.08}s` }} />
            ))}
          </span>
        </div>
      </Screen>
    );


  if (booking.isPending || (note && mien.isPending)) return <PageLoading />;
  if (booking.isError) return <ErrorMessage error={booking.error} retry={() => booking.refetch()} />;
  if (note && mien.isError) return <ErrorMessage error={mien.error} retry={() => mien.refetch()} />;
  const b = booking.data;
  // Un avis seulement après un rendez-vous terminé (règle API BOOKING_NOT_COMPLETED).
  if (b.status !== 'completed') return <Navigate to="/rendez-vous?scope=past" replace />;
  const mots = (me.data?.profile.fullName ?? '').trim().split(/\s+/);
  const signature = [mots[0], mots[1] ? `${mots[1].charAt(0)}.` : ''].filter(Boolean).join(' ');

  const visite = (
    <div className="crd !flex-row items-center gap-3.5">
      <Avatar src={b.salon.logoUrl ?? b.salon.coverUrl} name={b.salon.name} size={58} />
      <span className="min-w-0">
        <span className="block text-[1.071rem] font-semibold">{b.salon.name}</span>
        <span className="block text-[0.929rem] text-muted">
          {b.serviceName} · {dayMonth(b.startsAt)}
        </span>
      </span>
    </div>
  );

  if (mien.data && !modifie) {
    const r = mien.data;
    const jours = reviewEditDaysLeft(r.createdAt);
    return (
      <Screen gap={12}>
        <TopBar backTo="/rendez-vous?scope=past" title={t('Mon avis')} />
        {visite}
        <div className="crd !gap-2">
          <span className="flex gap-1" role="img" aria-label={t('{n} sur 5', { n: r.rating })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} size={20} strokeWidth={1.6} className={n <= r.rating ? 'text-ink' : 'text-disabled'} fill="currentColor" />
            ))}
          </span>
          {r.comment && <p className="p" dir="auto">{r.comment}</p>}
          <span className={`av-etat${jours ? ' ouvert' : ''}`}>
            <I icon={jours ? Clock : Check} size={14} />
            {!jours ? t('Avis définitif') : jours === 1 ? t('Modifiable encore 1 jour') : t('Modifiable encore {n} jours', { n: jours })}
          </span>
        </div>
        {jours > 0 && (
          <Button
            variant="g"
            icon={ICONE.modifier}
            onClick={() => {
              setRating(r.rating);
              setComment(r.comment ?? '');
              setModifie(true);
            }}
          >
            {t('Modifier mon avis')}
          </Button>
        )}
      </Screen>
    );
  }

  const send = async () => {
    try {
      await review.mutateAsync({ bookingId: b.id, rating, comment: comment.trim() || undefined, edit: modifie });
      setEnvoye(true);
    } catch {
      /* affiché par `review.error` sous le formulaire */
    }
  };

  return (
    <Screen bottom={SHEET_PAD} gap={16}>
      <TopBar backTo="/rendez-vous?scope=past" title={modifie ? t('Mon avis') : t('Votre visite')} />
      {visite}
      <div className="flex justify-center gap-2 py-2" role="radiogroup" aria-label={t('Note')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className="p-1" role="radio" aria-checked={rating === n} aria-label={t('{n} sur 5', { n })} onClick={() => setRating(n)}>
            <Star size={44} strokeWidth={1.6} className={n <= rating ? 'text-ink' : 'text-disabled'} fill={n <= rating ? 'currentColor' : 'none'} />
          </button>
        ))}
      </div>
      <Field label={t('Commentaire (optionnel)')} htmlFor="rv-comment">
        <Textarea id="rv-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={600} />
      </Field>
      {/* Un avis est public et toujours signé prénom + initiale : on le dit, en une ligne. */}
      {signature && <p className="t3">{t('Publié sous le nom {nom}', { nom: signature })}</p>}
      <ErrorMessage error={review.error} />
      <BottomSheet>
        <Button icon={ICONE.envoyer} disabled={!rating || review.isPending} onClick={() => void send()}>
          {review.isPending ? t('Envoi…') : t('Envoyer mon avis')}
        </Button>
      </BottomSheet>
    </Screen>
  );
}
