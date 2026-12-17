/**
 * Cartes de rendez-vous de l'espace pro, PARTAGÉES par l'accueil et les réservations (28 oct. 2026).
 *
 * - `RequestCard` : une demande à valider, sur la ligne de Rappels (`rp-*`) : l'heure et le jour
 *   (on lit QUAND avant QUI), puis trois ronds — ✓ confirmer, ✕ refuser, « … » pour reporter ou
 *   ouvrir. Chaque carte a SA PROPRE mutation : confirmer une demande ne met en attente que son
 *   rond, les autres restent utilisables.
 * - `TimelineList` / `TimelineRow` / `TimelineNow` : une journée en frise verticale (heure, point
 *   sur le rail de la couleur de la prestation, client, prix), avec le repère « maintenant ».
 *
 * Styles : préfixes `phr` et `phd` dans `styles/index.css`.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { CalendarClock, Check, Clock, Eye, MoreHorizontal, X } from 'lucide-react';
import { useProBookingMutations } from '@salondz/api-client';
import { formatLocale, formatTimeDZ, toLocalDateKey, formatPrix } from '@salondz/constants';
import type { BookingWithStaff } from '@salondz/types';
import { BottomSheet, Button, Dim, I, StatusBadge } from './ui';
import { DepositChip } from './DepositReview';
import { ErrorMessage } from './ErrorMessage';
import type { RefusedRequest } from './RefuseRequestSheet';
import { t } from '@/i18n';

/** Distance au-delà de laquelle un glissement déclenche l'action (part de la largeur, bornée). */
const swipeSeuil = (w: number) => Math.min(120, Math.max(80, w * 0.3));
const ASTUCE_KEY = 'salondz:demandes:glisser-vu';

/** « Auj. », « Demain » ou « Sam. 19 » : tient dans la boîte de l'heure. */
function jourCourt(day: string, today: string) {
  if (day === today) return t('Auj.');
  const d = new Date(`${day}T12:00:00Z`);
  if (day === toLocalDateKey(new Date(Date.now() + 864e5))) return t('Demain');
  return new Intl.DateTimeFormat(formatLocale(), { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(d);
}

export function RequestCard({
  b,
  today,
  showStaff = true,
  showDeposit = true,
  hint = false,
  onOpen,
  onRefuse,
}: {
  b: BookingWithStaff;
  today: string;
  showStaff?: boolean;
  /** Pastille de versement sur la ligne (inutile quand la section la dit déjà). */
  showDeposit?: boolean;
  /** Première ligne de la liste : montre une fois le geste (petit aller-retour). */
  hint?: boolean;
  onOpen: (id: string) => void;
  onRefuse: (r: RefusedRequest) => void;
}) {
  const navigate = useNavigate();
  const { setStatus } = useProBookingMutations();
  const [more, setMore] = useState(false);
  const day = toLocalDateKey(new Date(b.startsAt));
  // Un versement à voir : le geste « oui » ouvre la fenêtre au lieu de confirmer à l'aveugle.
  const ouvreFenetre = !!b.depositStatus && b.depositStatus !== 'accepted';
  const okLabel = b.depositStatus === 'submitted' ? t('Vérifier') : ouvreFenetre ? t('Voir') : t('Confirmer');

  // ---- Glisser la ligne : à droite = confirmer (vert), à gauche = refuser (argile).
  const [dx, setDx] = useState(0);
  const [glide, setGlide] = useState(false);
  const [done, setDone] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const width = useRef(320);
  const armedRef = useRef(false);
  const blockClick = useRef(false);
  const busy = setStatus.isPending || done;

  const retour = () => {
    setGlide(true);
    setDx(0);
  };
  const confirmer = () => {
    if (ouvreFenetre) {
      retour();
      onOpen(b.id);
      return;
    }
    setGlide(true);
    setDx(width.current);
    setDone(true);
    setStatus.mutate(
      { id: b.id, status: 'confirmed' },
      {
        onError: () => {
          setDone(false);
          retour();
        },
      },
    );
  };
  const refuser = () => {
    setGlide(true);
    setDx(-width.current);
    window.setTimeout(() => {
      onRefuse({ id: b.id, clientName: b.clientName });
      retour();
    }, 220);
  };

  const onDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
    width.current = e.currentTarget.offsetWidth || 320;
    armedRef.current = false;
  };
  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const mx = e.clientX - d.x;
    if (!d.on) {
      const my = e.clientY - d.y;
      // Le doigt part vers le haut ou le bas : c'est un défilement, la page le garde.
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
        drag.current = null;
        return;
      }
      if (Math.abs(mx) < 10) return;
      d.on = true;
      d.x = e.clientX - Math.sign(mx) * 10; // pas de saut au démarrage
      setGlide(false);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* rien */
      }
    }
    const delta = e.clientX - d.x;
    const seuil = swipeSeuil(width.current);
    // Au-delà du seuil, la ligne résiste un peu (élastique).
    const v = Math.abs(delta) > seuil ? Math.sign(delta) * (seuil + (Math.abs(delta) - seuil) * 0.45) : delta;
    const armed = Math.abs(delta) >= seuil;
    if (armed !== armedRef.current) {
      armedRef.current = armed;
      if (armed) navigator.vibrate?.(8);
    }
    setDx(v);
  };
  const onUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.on) return;
    blockClick.current = true;
    window.setTimeout(() => (blockClick.current = false), 80);
    const delta = e.clientX - d.x;
    if (delta >= swipeSeuil(width.current)) confirmer();
    else if (delta <= -swipeSeuil(width.current)) refuser();
    else retour();
  };
  const onCancel = () => {
    if (drag.current?.on) retour();
    drag.current = null;
  };

  // Le geste se montre UNE fois sur l'appareil : la première ligne s'entrouvre puis revient.
  useEffect(() => {
    if (!hint) return;
    try {
      if (localStorage.getItem(ASTUCE_KEY)) return;
      localStorage.setItem(ASTUCE_KEY, '1');
    } catch {
      return;
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const a = window.setTimeout(() => {
      setGlide(true);
      setDx(-72);
    }, 700);
    const z = window.setTimeout(() => {
      setGlide(true);
      setDx(0);
    }, 1500);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(z);
    };
  }, [hint]);

  const seuil = swipeSeuil(width.current);
  const armed = Math.abs(dx) >= seuil - 1;
  const cote = dx > 0 ? ' ok' : dx < 0 ? ' no' : '';

  return (
    <>
      {/* Même ligne que Rappels (11 nov. 2026) : QUAND, QUI, puis ✓ ✕ « … ». La ligne se GLISSE
          aussi (2 déc. 2026, demande du propriétaire) : vers la droite pour confirmer, vers la
          gauche pour refuser — le fond vert ou argile se dévoile sous le doigt. Sens physique,
          le même en arabe. */}
      <div className={`rq-sw${cote}${armed ? ' armed' : ''}${done ? ' done' : ''}`}>
        <span className="rq-sw-bg" aria-hidden dir="ltr">
          <span className="rq-sw-l">
            <I icon={ouvreFenetre && !done ? Eye : Check} size={22} strokeWidth={2.4} />
            <span>{done ? t('Confirmé') : okLabel}</span>
          </span>
          <span className="rq-sw-r">
            <span>{t('Refuser')}</span>
            <I icon={X} size={22} strokeWidth={2.4} />
          </span>
        </span>
        {/* CARTE DE L'ACCUEIL (17 déc. 2026, maquette validée `maquettes/demandes/`) : état et prix en
            haut, l'heure dans sa boîte, le nom en Lora, puis Refuser / Confirmer en grands boutons. */}
        <article
          className="dmx-c"
          style={{
            transform: dx ? `translate3d(${dx}px,0,0)` : undefined,
            transition: glide ? 'transform 240ms cubic-bezier(.2,.8,.2,1)' : 'none',
          }}
          onTransitionEnd={() => setGlide(false)}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          onClickCapture={(e) => {
            if (blockClick.current) {
              e.stopPropagation();
              e.preventDefault();
            }
          }}
        >
          <span className="dmx-top">
            <span className={`dmx-st ${b.depositStatus === 'submitted' ? 'v' : 'p'}`}>
              <I icon={b.depositStatus === 'submitted' ? Eye : Clock} size={14} strokeWidth={2.2} />
              {b.depositStatus === 'submitted'
                ? t('Reçu à vérifier')
                : b.depositStatus === 'awaiting' || b.depositStatus === 'rejected'
                  ? t('Versement attendu')
                  : t('Nouvelle demande')}
            </span>
            <b className="dmx-pr" dir="ltr">
              {formatPrix(b.priceDa, b.priceFrom)}
            </b>
          </span>
          <button type="button" className="dmx-m" onClick={() => onOpen(b.id)}>
            <span className="dmx-tb" dir="ltr">
              <b>{formatTimeDZ(b.startsAt)}</b>
              <small>{jourCourt(day, today)}</small>
            </span>
            <span className="min-w-0 flex-1">
              <span className="dmx-n">{b.clientName}</span>
              <span className="dmx-s">
                {b.serviceName}
                {showStaff && b.staff?.displayName ? ` · ${b.staff.displayName}` : ''}
              </span>
              {showDeposit && <DepositChip booking={b} />}
            </span>
          </button>
          <span className="dmx-f">
            {b.depositStatus !== 'submitted' && (
              <button
                type="button"
                className="dmx-b no"
                disabled={busy}
                onClick={() => onRefuse({ id: b.id, clientName: b.clientName })}
              >
                <I icon={X} size={17} strokeWidth={2.4} />
                {t('Refuser')}
              </button>
            )}
            <button
              type="button"
              className={`dmx-b ${ouvreFenetre ? 'dk' : 'ok'}`}
              disabled={busy}
              aria-busy={setStatus.isPending || undefined}
              onClick={() => (ouvreFenetre ? onOpen(b.id) : setStatus.mutate({ id: b.id, status: 'confirmed' }))}
            >
              {setStatus.isPending ? (
                <span className="btn-spin" aria-hidden />
              ) : (
                <I icon={ouvreFenetre ? Eye : Check} size={17} strokeWidth={2.6} />
              )}
              {b.depositStatus === 'submitted' ? t('Vérifier le reçu') : okLabel}
            </button>
            <button type="button" className="dmx-i" aria-label={t('Autres actions')} title={t('Autres actions')} onClick={() => setMore(true)}>
              <I icon={MoreHorizontal} size={19} />
            </button>
          </span>
        </article>
      </div>
      <ErrorMessage error={setStatus.error} />
      {more && (
        <>
          <Dim onClose={() => setMore(false)} />
          <BottomSheet modal>
            <div className="h2 !text-[1.286rem]">{b.clientName}</div>
            <Button
              variant="g"
              onClick={() => {
                setMore(false);
                navigate(`/pro/rendez-vous/${b.id}/reporter`);
              }}
            >
              <I icon={CalendarClock} size={18} /> {t('Reporter')}
            </Button>
            <Button
              variant="g"
              onClick={() => {
                setMore(false);
                onOpen(b.id);
              }}
            >
              <I icon={Eye} size={18} /> {t('Voir le rendez-vous')}
            </Button>
          </BottomSheet>
        </>
      )}
    </>
  );
}

/** Le cadre de la frise : une carte, une liste ordonnée. */
export function TimelineList({ children }: { children: ReactNode }) {
  return <ol className="phd">{children}</ol>;
}

export type TimelineState = 'done' | 'live' | 'next';

/** Une ligne de la frise : heure, point sur le rail, client et prestation, prix. */
export function TimelineRow({
  b,
  state = 'next',
  tone,
  showStaff = true,
  onOpen,
}: {
  b: BookingWithStaff;
  state?: TimelineState;
  tone: string;
  showStaff?: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={`phd-r ${state}`}
        style={{ ['--tone' as string]: tone }}
        onClick={() => onOpen(b.id)}
      >
        <span className="phd-h mono" dir="ltr">
          {formatTimeDZ(b.startsAt)}
          <span>{formatTimeDZ(b.endsAt)}</span>
        </span>
        <span className="phd-p" aria-hidden />
        <span className="phd-c">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[1rem] font-semibold">{b.clientName}</span>
            <span className="block truncate text-[0.857rem] text-muted">
              {b.serviceName}
              {showStaff && b.staff?.displayName ? ` · ${b.staff.displayName}` : ''}
            </span>
          </span>
          <span className="flex flex-none flex-col items-end gap-1">
            <span className="text-[1rem] font-semibold">{formatPrix(b.priceDa, b.priceFrom)}</span>
            {(b.status !== 'confirmed' || state === 'done') && <StatusBadge status={b.status} />}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Le repère du moment, entre ce qui est fait et ce qui vient. */
export function TimelineNow({ time }: { time: string }) {
  return (
    <li className="phd-now" aria-label={t('Maintenant')}>
      <span className="mono" dir="ltr">
        {time}
      </span>
    </li>
  );
}

