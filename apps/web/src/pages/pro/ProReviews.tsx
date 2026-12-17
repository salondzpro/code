/**
 * Espace pro — Avis : les lire, et y répondre publiquement.
 *
 * Un avis engage la réputation du salon, et le professionnel n'avait aucun endroit pour le lire
 * ni y répondre : il devait ouvrir sa propre page publique. Une réponse posée vaut mieux qu'un
 * avis laissé seul, et c'est aussi ce que lisent les futurs clients.
 *
 * L'écran met en avant ce qui ATTEND : les avis sans réponse d'abord, comptés en haut. Le
 * professionnel répond ; il ne corrige ni la note ni le texte, qui ne lui sont pas modifiables —
 * l'écran ne propose donc rien de tel.
 */
import { ICONE } from '@/lib/actionIcons';
import { useState } from 'react';
import { Check, Clock, Pencil, Reply, Star } from 'lucide-react';
import {
  pagesItems,
  useProReviewsInfinite,
  useProReviewMutations,
  useProReviewsUnanswered,
  useProSalon,
  type ProReviewItem,
} from '@salondz/api-client';
import { formatDateShortDZ } from '@salondz/constants';
import { LoadMore } from '@/components/LoadMore';
import { errorText } from '@/components/ErrorMessage';
import { ErrorMessage } from '@/components/ErrorMessage';
import { BackButton, BottomSheet, Button, Dim, I, Skeleton, Textarea } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { ReportReviewButton } from '@/components/ReportReview';
import { ReviewSummary } from '@/components/ReviewExtras';
import { PageLoading } from '@/components/PageLoading';
import { formatLocale } from '@salondz/constants';
import { t } from '@/i18n';

const MAX = 600;

/** Feuille de réponse : un seul texte, qu'on écrit, corrige, ou efface. */
function ReplySheet({
  review,
  onClose,
}: {
  review: ProReviewItem;
  onClose: () => void;
}) {
  const [texte, setTexte] = useState(review.reply ?? '');
  const [error, setError] = useState<string | null>(null);
  const { reply } = useProReviewMutations();
  const envoyer = async () => {
    setError(null);
    try {
      await reply.mutateAsync({ id: review.id, reply: texte.trim() });
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <>
      <Dim onClose={onClose} className="!z-[45]" />
      <BottomSheet modal className="!z-50">
        <div className="h2 text-center !text-[1.143rem]">
          {review.reply ? t('Modifier la réponse') : t('Répondre à cet avis')}
        </div>
        <Textarea
          value={texte}
          onChange={(e) => setTexte(e.target.value.slice(0, MAX))}
          maxLength={MAX}
          aria-label={t('Réponse du salon')}
          placeholder={t('Merci pour votre retour. Nous avons…')}
        />
        <span className="text-[0.857rem] text-muted">
          {t('{n} caractères sur {max}', { n: texte.trim().length, max: MAX })}
        </span>
        {error && (
          <p className="text-[1rem] text-danger" role="alert">
            {error}
          </p>
        )}
        <Button icon={review.reply && !texte.trim() ? ICONE.supprimer : ICONE.envoyer} onClick={() => void envoyer()} loading={reply.isPending}>
          {review.reply && !texte.trim()
            ? t('Retirer ma réponse')
            : review.reply
              ? t('Enregistrer')
              : t('Publier ma réponse')}
        </Button>
      </BottomSheet>
    </>
  );
}

export function ProReviews() {
  const salon = useProSalon().data?.salon ?? null;
  const [onlyWaiting, setOnlyWaiting] = useState(false);
  const [open, setOpen] = useState<ProReviewItem | null>(null);
  const reviews = useProReviewsInfinite(onlyWaiting, !!salon);
  const items = pagesItems(reviews.data);
  // Compteur dédié : charger tous les avis pour compter ceux sans réponse serait du gaspillage.
  const waiting = useProReviewsUnanswered(!!salon).data?.count ?? 0;

  if (!salon) return <PageLoading />;
  const note = new Intl.NumberFormat(formatLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(salon.ratingAvg);
  const repondus = Math.max(0, salon.ratingCount - waiting);

  return (
    // Maquette validée `maquettes/ca-avis/` (17 déc. 2026) : note en grand, onglets soulignés, avis en cartes.
    <Screen bottom={NAV_PAD} gap={0} className="rfx">
      <div className="mpg-hd">
        <BackButton to="/pro" />
        <h1>{t('Avis')}</h1>
      </div>

      {salon.ratingCount > 0 && (
        <section className="mpg-card mpg-gain" aria-label={t('{a} sur 5 · {n} avis', { a: note, n: salon.ratingCount })}>
          <div className="rvp-note">
            <b className="mpg-v" dir="ltr">
              {note}
            </b>
            <span>
              <Etoiles n={salon.ratingAvg} size={20} />
              <small>{t(salon.ratingCount === 1 ? '{n} avis' : '{n} avis', { n: salon.ratingCount })}</small>
            </span>
          </div>
          <span className="mpg-pills">
            {waiting > 0 && (
              <span className="no">
                <I icon={Clock} size={15} />
                {t('{n} sans réponse', { n: waiting })}
              </span>
            )}
            {repondus > 0 && (
              <span>
                <I icon={Check} size={15} />
                {t(repondus === 1 ? '{n} répondu' : '{n} répondus', { n: repondus })}
              </span>
            )}
          </span>
        </section>
      )}

      {salon.ratingCount > 0 && (
        <div className="mt-3">
          <ReviewSummary salon={salon} />
        </div>
      )}

      {waiting > 0 && (
        <div className="rvp-seg" role="tablist" aria-label={t('Filtrer les avis')}>
          <button type="button" role="tab" aria-selected={!onlyWaiting} className={onlyWaiting ? '' : 'on'} onClick={() => setOnlyWaiting(false)}>
            {t('Tous')}
          </button>
          <button type="button" role="tab" aria-selected={onlyWaiting} className={onlyWaiting ? 'on' : ''} onClick={() => setOnlyWaiting(true)}>
            {t('Sans réponse')}
            <em>{waiting}</em>
          </button>
        </div>
      )}

      {reviews.isError ? (
        <ErrorMessage error={reviews.error} retry={() => void reviews.refetch()} />
      ) : reviews.isPending ? (
        <>
          <Skeleton className="mt-3 h-[8rem] w-full !rounded-[14px]" />
          <Skeleton className="mt-3 h-[8rem] w-full !rounded-[14px]" />
        </>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 pt-8 text-center">
          <span className="flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-full bg-fill text-muted">
            <I icon={Star} size={30} />
          </span>
          <div className="font-serif text-[1.286rem] font-medium">
            {onlyWaiting ? t('Tous vos avis ont une réponse') : t('Aucun avis pour le moment')}
          </div>
        </div>
      ) : (
        items.map((r) => (
          <section key={r.id} className="mpg-card rvp">
            <div className="rvp-t">
              <span className="rvp-av" aria-hidden>
                {(r.authorName || '?').trim().charAt(0).toUpperCase()}
              </span>
              <span className="c">
                <b>{r.authorName}</b>
                <small>
                  {r.serviceName ? `${r.serviceName} · ` : ''}
                  {formatDateShortDZ(r.createdAt)}
                </small>
              </span>
              {/* Un avis mensonger fait d'abord du tort au professionnel : c'est lui qui le voit en premier. */}
              <ReportReviewButton reviewId={r.id} rond />
            </div>
            <span aria-label={t('{n} sur 5', { n: r.rating })}>
              <Etoiles n={r.rating} size={15} />
            </span>
            {r.comment && <p className="rvp-p">{r.comment}</p>}

            {r.reply ? (
              <div className="rvp-rep">
                <span className="l">
                  {t('Votre réponse')}
                  <button type="button" onClick={() => setOpen(r)}>
                    <I icon={Pencil} size={13} />
                    {t('Modifier')}
                  </button>
                </span>
                <p>{r.reply}</p>
              </div>
            ) : (
              <button type="button" className="rvp-go" onClick={() => setOpen(r)}>
                <I icon={Reply} size={17} />
                {t('Répondre')}
              </button>
            )}
          </section>
        ))
      )}

      <div className="mt-3">
        <LoadMore
          hasMore={reviews.hasNextPage}
          loading={reviews.isFetchingNextPage}
          onMore={() => void reviews.fetchNextPage()}
          label={t("Voir plus d'avis")}
        />
      </div>

      {open && <ReplySheet review={open} onClose={() => setOpen(null)} />}
    </Screen>
  );
}

/** Étoiles pleines dessinées (encre), les manquantes en gris clair. */
function Etoiles({ n, size }: { n: number; size: number }) {
  return (
    <span className="rvp-st" aria-hidden>
      {[1, 2, 3, 4, 5].map((k) => (
        <Star key={k} size={size} strokeWidth={0} fill="currentColor" className={k <= Math.round(n) ? '' : 'off'} />
      ))}
    </span>
  );
}
