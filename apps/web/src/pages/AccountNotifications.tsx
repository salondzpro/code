/**
 * Notifications (client et pro) : la boîte de réception des faits du moment. Groupées par jour, une icône
 * par type, point tant que non lue, heure courte ; toucher une ligne ouvre le rendez-vous concerné.
 * Tout est marqué lu à l'ouverture : une notification est vue, pas archivée (purge par le cron).
 * La cloche l'ouvre dans une fenêtre qui monte du bas (`NotificationsSheet`) : on ne quitte pas l'écran.
 * L'adresse `/notifications` reste servie pour les liens déjà envoyés.
 */
import { estCheminPro } from '@/lib/portail';
import { cheminNotif } from '@/lib/notifRoute';
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { Megaphone,
  Bell,
  BellOff,
  BellRing,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  Heart,
  Inbox,
  Landmark,
  ReceiptText,
  Star,
  Trash2,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import { pagesItems, useClearNotifications, useMarkNotificationsRead, useNotificationsInfinite } from '@salondz/api-client';
import {
  addDaysToKey,
  formatTimeDZ,
  relativeDayLabelDZ,
  toLocalDateKey,
  type NotificationType,
} from '@salondz/constants';
import type { Notification } from '@salondz/types';
import { LoadMore } from '@/components/LoadMore';
import { ErrorMessage } from '@/components/ErrorMessage';
import { BottomSheet, Button, Dim, EmptyState, I, SectionLabel, Skeleton } from '@/components/ui';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { t } from '@/i18n';

/** Une icône par type : le pro ou la cliente reconnaît la nature de l'événement avant de lire. */
const ANNONCE = { icon: Megaphone, tone: 'bg-fill text-ink' };
/** Un salon mis en favori : le cœur des cartes de la place de marché. */
const FAVORI = { icon: Heart, tone: 'bg-fill text-ink' };
const KIND: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  booking_created: { icon: CalendarPlus, tone: 'bg-fill text-ink' },
  booking_confirmed: { icon: CalendarCheck, tone: 'bg-ok/10 text-ok' },
  booking_cancelled: { icon: CalendarX, tone: 'bg-danger/10 text-danger' },
  booking_rescheduled: { icon: CalendarClock, tone: 'bg-fill text-ink' },
  booking_reminder: { icon: Bell, tone: 'bg-fill text-ink' },
  booking_completed: { icon: Star, tone: 'bg-fill text-ink' },
  booking_no_show: { icon: UserX, tone: 'bg-danger/10 text-danger' },
  slot_freed: { icon: BellRing, tone: 'bg-ok/10 text-ok' },
  request_pending: { icon: Inbox, tone: 'bg-danger/10 text-danger' },
  deposit_submitted: { icon: ReceiptText, tone: 'bg-fill text-ink' },
  deposit_rejected: { icon: Landmark, tone: 'bg-danger/10 text-danger' },
};

export function AccountNotifications() {
  return (
    <Screen bottom={NAV_PAD} gap={16}>
      <NotificationsBody />
    </Screen>
  );
}

/** Fenêtre de la cloche : elle se referme quand on ouvre un rendez-vous. */
export function NotificationsSheet({ onClose }: { onClose: () => void }) {
  return createPortal(
    <>
      <Dim onClose={onClose} className="!z-[45]" />
      <BottomSheet modal className="!z-50 max-h-[85dvh] overflow-y-auto">
        <NotificationsBody onLeave={onClose} />
      </BottomSheet>
    </>,
    document.body,
  );
}

function NotificationsBody({ onLeave }: { onLeave?: () => void }) {
  const navigate = useNavigate();
  const isPro = estCheminPro(useLocation().pathname);
  const notifs = useNotificationsInfinite();
  const items = pagesItems(notifs.data);
  const markRead = useMarkNotificationsRead();

  // Les points « non lu » restent visibles le temps de la visite, même une fois tout marqué lu.
  const unseen = useRef<Set<string> | null>(null);
  if (unseen.current === null && notifs.data) {
    unseen.current = new Set(items.filter((n) => !n.readAt).map((n) => n.id));
  }

  /**
   * Lues = CELLES QU'ON A SOUS LES YEUX, pas « toutes ». Marquer tout lu à l'ouverture faisait
   * tomber la pastille à zéro alors que des notifications plus anciennes, jamais affichées, restaient
   * derrière le bouton « Voir plus » ; et une notification arrivée pendant la visite restait non lue
   * sans que personne la marque. Ici, chaque page affichée est marquée à son arrivée, et chaque
   * nouvelle ligne poussée en temps réel l'est aussi. Un rendez-vous qui attend une réponse garde
   * son propre état (« à valider ») : lire, ce n'est pas traiter.
   */
  const marques = useRef(new Set<string>());
  useEffect(() => {
    const aMarquer = items.filter((n) => !n.readAt && !marques.current.has(n.id)).map((n) => n.id);
    if (!aMarquer.length) return;
    for (const id of aMarquer) marques.current.add(id);
    markRead.mutate({ ids: aMarquer });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map((n) => `${n.id}:${n.readAt ? 1 : 0}`).join(',')]);

  const [vider, setVider] = useState(false);
  const today = toLocalDateKey();
  const days: [string, Notification[]][] = [];
  for (const n of items) {
    const key = toLocalDateKey(new Date(n.createdAt));
    const last = days[days.length - 1];
    if (last && last[0] === key) last[1].push(n);
    else days.push([key, [n]]);
  }
  const open = (n: Notification) => {
    // Créneau libéré : vers la réservation du salon, le jour concerné.
    const url = typeof n.data?.url === 'string' && n.data.url.startsWith('/') ? n.data.url : null;
    if (!url && !n.bookingId) return;
    onLeave?.();
    // Toujours dans l'espace affiché (pro ou client) : voir `lib/notifRoute.ts`.
    navigate(cheminNotif(url, n.bookingId, isPro));
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="h1">{t("Notifications")}</h1>
        {/* Vider : on repart d'une liste propre (les notifications déjà vues encombrent). */}
        {items.length > 0 && (
          <button type="button" className="ntf-vider" onClick={() => setVider(true)}>
            <I icon={Trash2} size={17} /> {t('Vider')}
          </button>
        )}
      </div>
      {vider && <ViderSheet onClose={() => setVider(false)} />}

      {notifs.isPending && (
        <>
          <Skeleton className="h-[4.5rem] w-full !rounded-[var(--radius-card)]" />
          <Skeleton className="h-[4.5rem] w-full !rounded-[var(--radius-card)]" />
          <Skeleton className="h-[4.5rem] w-full !rounded-[var(--radius-card)]" />
        </>
      )}
      {notifs.isError && <ErrorMessage error={notifs.error} retry={() => notifs.refetch()} />}

      {notifs.data && items.length === 0 && (
        <EmptyState
          icon={BellOff}
          title={t("Rien pour le moment")}
          description={
            isPro
              ? t("Les demandes, confirmations et annulations de vos clients apparaîtront ici.")
              : t("Vos confirmations et rappels apparaîtront ici.")
          }
        />
      )}

      {days.map(([key, list]) => (
        <div key={key} className="flex flex-col gap-3">
          <SectionLabel>{key === addDaysToKey(today, -1) ? t("Hier") : relativeDayLabelDZ(key, today)}</SectionLabel>
          <div className="crd !gap-0 !py-1">
            {list.map((n) => {
              // Campagnes et nouveautés de la plateforme : le porte-voix, pas l'étoile de « terminé ».
              const k = n.data?.kind === 'campaign' || n.data?.kind === 'news' ? ANNONCE : n.data?.kind === 'favorite' ? FAVORI : KIND[n.type] ?? KIND.booking_reminder;
              const fresh = !n.readAt || unseen.current?.has(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  className="li w-full text-start"
                  onClick={() => open(n)}
                  disabled={!n.bookingId && !(typeof n.data?.url === 'string' && n.data.url.startsWith('/'))}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={`relative flex h-11 w-11 flex-none items-center justify-center rounded-full ${k.tone}`}>
                      <I icon={k.icon} size={20} />
                      {fresh && (
                        <span className="absolute -end-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-danger" aria-label={t("Non lue")} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[1rem] ${fresh ? 'font-semibold' : 'font-medium'}`}>{n.title}</span>
                      <span className="block truncate text-[0.857rem] text-muted">{n.body}</span>
                    </span>
                  </span>
                  <time className="flex-none text-[0.857rem] text-subtle" dateTime={n.createdAt}>
                    {formatTimeDZ(n.createdAt)}
                  </time>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <LoadMore
        hasMore={notifs.hasNextPage}
        loading={notifs.isFetchingNextPage}
        onMore={() => void notifs.fetchNextPage()}
        label={t("Voir plus de notifications")}
      />
    </>
  );
}

/**
 * Vider la boîte : effacer les notifications DÉJÀ LUES (les nouvelles restent), ou TOUT. Chaque
 * bouton a son propre état d'envoi ; l'erreur s'affiche dans la feuille, sous les boutons.
 */
function ViderSheet({ onClose }: { onClose: () => void }) {
  const lues = useClearNotifications();
  const tout = useClearNotifications();
  const go = (m: typeof lues, scope: 'read' | 'all') => m.mutate(scope, { onSuccess: onClose });
  const erreur = lues.error ?? tout.error;
  return (
    <>
      <Dim onClose={onClose} className="!z-[55]" />
      <BottomSheet modal className="!z-[60]">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="ntf-vider-i" aria-hidden>
            <I icon={Trash2} size={22} />
          </span>
          <div className="h1 !text-[1.429rem]">{t('Vider les notifications')}</div>
          <p className="p">{t('Elles disparaissent de la liste. Vos rendez-vous ne changent pas.')}</p>
        </div>
        <Button icon={ICONE.supprimer} variant="g" loading={lues.isPending} disabled={lues.isPending || tout.isPending} onClick={() => go(lues, 'read')}>
          {t('Effacer celles déjà lues')}
        </Button>
        <Button icon={ICONE.supprimer} variant="d" loading={tout.isPending} disabled={lues.isPending || tout.isPending} onClick={() => go(tout, 'all')}>
          {t('Tout effacer')}
        </Button>
        {erreur && <ErrorMessage error={erreur} />}
        <button type="button" className="auth-lien discret" onClick={onClose}>
          {t('Annuler')}
        </button>
      </BottomSheet>
    </>
  );
}
