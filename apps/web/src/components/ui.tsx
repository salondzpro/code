/**
 * Primitives UI — reproduction fidèle des classes du design « Salon DZ Hi-Fi »
 * (voir styles/index.css). Aucune couleur ni rayon en dur ici.
 */
import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes, type Ref } from 'react';
import { Link } from 'react-router';
import { useBack } from '@/lib/useBack';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  Info,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { BookingStatus, CancellationKind, CancelledBy } from '@salondz/constants';
import { t } from '@/i18n';

/** Icône aux réglages du design : 22 px, trait 1.6. */
export function I({
  icon: Icon,
  size = 22,
  strokeWidth,
  className = '',
}: {
  icon: LucideIcon;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <Icon
      size={size}
      strokeWidth={strokeWidth ?? (size <= 16 ? 1.7 : 1.6)}
      className={className}
      style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}
      aria-hidden
    />
  );
}

// ---------- Boutons ----------
type Variant = 'ink' | 'g' | 'd' | 'ok' | 'off' | 'soft';
/**
 * ICÔNE D'UN BOUTON (13 nov. 2026, consigne du propriétaire) : chaque bouton porte l'icône de SON
 * action, toujours la même pour la même action (vocabulaire unique : `lib/actionIcons.ts`). Posée
 * avant le libellé, à la taille du bouton ; une flèche ou un chevron se retourne en arabe.
 */
function BtnIcon({ icon, sm }: { icon?: LucideIcon; sm?: boolean }) {
  if (!icon) return null;
  const sens = icon === ArrowRight || icon === ArrowLeft || icon === ChevronRight || icon === ChevronLeft;
  return <I icon={icon} size={sm ? 16 : 18} className={`btn-i${sens ? ' rtl:-scale-x-100' : ''}`} />;
}

export function Button({
  variant = 'ink',
  sm,
  auto,
  loading,
  icon,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  sm?: boolean;
  auto?: boolean;
  /** Icône de l'action (`lib/actionIcons.ts`), avant le libellé. */
  icon?: LucideIcon;
  /**
   * Action en cours : un disque tourne DANS le bouton, qui garde sa taille et son libellé.
   * Remplacer le texte par « Envoi… » faisait sauter la mise en page et perdait l'information
   * de ce qu'on est en train de faire. Le bouton se désactive tout seul : deux envois pour un
   * clic impatient, c'est deux comptes créés ou deux e-mails partis.
   */
  loading?: boolean;
}) {
  const cls = ['btn', variant !== 'ink' ? variant : '', sm ? 'sm' : '', auto ? 'auto' : '', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" {...props} disabled={props.disabled || loading} aria-busy={loading || undefined} className={cls}>
      {loading ? <span className="btn-spin" aria-hidden /> : <BtnIcon icon={icon} sm={sm} />}
      {children}
    </button>
  );
}

export function LinkButton({
  to,
  variant = 'ink',
  sm,
  auto,
  icon,
  className = '',
  children,
  ...props
}: {
  to: string;
  icon?: LucideIcon;
  variant?: Variant;
  sm?: boolean;
  auto?: boolean;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  const cls = [
    'btn',
    variant !== 'ink' ? variant : '',
    sm ? 'sm' : '',
    auto ? 'auto' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Link to={to} className={cls} {...props}>
      <BtnIcon icon={icon} sm={sm} />
      {children}
    </Link>
  );
}

export function IconButton({
  ink,
  lg,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { ink?: boolean; lg?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={['ib', ink ? 'ink' : '', lg ? 'lg' : '', className].filter(Boolean).join(' ')}
    />
  );
}

/** `to` = écran parent de secours (lien direct, nouvel onglet) ; sinon on remonte l'historique réel. */
export function BackButton({ to, close, label }: { to?: string; close?: boolean; label?: string }) {
  const back = useBack(to ?? '/');
  return (
    <IconButton lg aria-label={label ?? (close ? 'Fermer' : 'Retour')} onClick={back}>
      {/* En arabe, « retour » pointe vers la droite : la flèche suit le sens de lecture. */}
      <I icon={close ? X : ChevronLeft} className={close ? '' : 'rtl:-scale-x-100'} />
    </IconButton>
  );
}

/** En-tête d'écran : bouton rond à gauche, texte ou nœud à droite (« Étape 1 sur 3 »). */
export function TopBar({
  backTo,
  close,
  right,
  noBack,
  title,
}: {
  backTo?: string;
  close?: boolean;
  right?: ReactNode;
  noBack?: boolean;
  /** Titre de la page, sur la ligne du bouton retour : une rangée de gagnée sur chaque écran. */
  title?: ReactNode;
}) {
  return (
    // `tb` : dans l'espace pro, barre blanche façon Planity Pro (flèche à gauche, titre centré,
    // `styles/planity.css`) ; trois emplacements toujours présents pour garder le titre au centre.
    <div className={`tb flex items-center justify-between gap-3${title ? ' tb-titre' : ''}`}>
      {noBack ? <span className="tb-vide" aria-hidden /> : <BackButton to={backTo} close={close} />}
      {title && <h1 className={`h1 tb-t${typeof title === 'string' && title.length > 17 ? ' long' : ''}`}>{title}</h1>}
      {typeof right === 'string' ? (
        <span className="text-[1rem] text-muted">{right}</span>
      ) : (
        (right ?? <span className="tb-vide" aria-hidden />)
      )}
    </div>
  );
}

// ---------- Pastilles / badges / créneaux ----------
export function Pill({
  on,
  lg,
  soft,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean; lg?: boolean; soft?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={['pill', on ? 'on' : '', lg ? 'lg' : '', soft ? 'soft' : '', className]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

export type BadgeTone = 'ok' | 'pd' | 'cn' | 'nu' | 'cf' | 'dk';
export function Badge({
  tone,
  dot = true,
  md,
  lg,
  children,
}: {
  tone: BadgeTone;
  dot?: boolean;
  md?: boolean;
  lg?: boolean;
  children: ReactNode;
}) {
  return (
    // Plus de pastille ronde devant le libellé (5 déc. 2026, demande du propriétaire) : la couleur de
    // l'étiquette suffit. `dot` reste accepté pour ne rien casser chez les appelants.
    <span className={`badge b-${tone}${lg ? ' lg' : md ? ' md' : ''}`}>
      {children}
    </span>
  );
}

const STATUS: Record<BookingStatus, { tone: BadgeTone; label: string; dot: boolean }> = {
  confirmed: { tone: 'cf', label: 'Confirmé', dot: true },
  pending: { tone: 'pd', label: 'En attente', dot: true },
  cancelled: { tone: 'cn', label: 'Annulé', dot: true },
  completed: { tone: 'ok', label: 'Terminé', dot: true },
  no_show: { tone: 'dk', label: 'Client absent', dot: true },
};
/** Libellé d'une annulation selon qui l'a faite et qui regarde (client ou salon). */
export function cancelledLabel(
  cancelledBy: CancelledBy | null | undefined,
  viewer: 'client' | 'pro' = 'client',
  kind?: CancellationKind | null,
): string {
  if (kind === 'late') return t('Annulé pour retard');
  if (cancelledBy === 'client')
    return viewer === 'client' ? t('Annulé par vous') : t('Annulé par le client');
  if (cancelledBy === 'salon')
    return viewer === 'client' ? t('Annulé par le salon') : t('Annulé par vous');
  if (cancelledBy === 'system') return t('Demande expirée');
  return t('Annulé');
}

export function StatusBadge({
  status,
  md,
  lg,
  cancelledBy,
  viewer = 'client',
  kind,
}: {
  status: BookingStatus;
  md?: boolean;
  lg?: boolean;
  cancelledBy?: CancelledBy | null;
  viewer?: 'client' | 'pro';
  kind?: CancellationKind | null;
}) {
  const s = STATUS[status];
  return (
    <Badge tone={s.tone} dot={s.dot} md={md} lg={lg}>
      {status === 'cancelled' && cancelledBy !== undefined
        ? cancelledLabel(cancelledBy, viewer, kind)
        : t(s.label)}
    </Badge>
  );
}

export function Slot({
  on,
  off,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean; off?: boolean }) {
  return (
    <button
      type="button"
      disabled={off}
      {...props}
      className={['slot', on ? 'on' : '', off ? 'off' : '', className].filter(Boolean).join(' ')}
    />
  );
}

// ---------- Champs ----------
export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { err?: boolean; lg?: boolean }
>(function Input({ err, lg, className = '', ...props }, ref) {
  return (
    <input
      ref={ref}
      {...props}
      className={['inp', err ? 'err' : '', lg ? 'lg' : '', className].filter(Boolean).join(' ')}
    />
  );
});

export function Textarea({
  err,
  elRef,
  className = '',
  value,
  defaultValue,
  style,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  err?: boolean;
  /** Rappel recevant l'élément (mise au point, mesure) — la primitive ne transmet pas `ref`. */
  elRef?: (el: HTMLTextAreaElement | null) => void;
}) {
  // CHAMP NON PILOTÉ PAR REACT (26 nov. 2026, demande du propriétaire : « l'application s'actualise
  // à chaque caractère » en écrivant un avis). Avec `value`, React réécrit le TEXTE INTÉRIEUR de la
  // zone à chaque frappe (nœud remplacé) : dans l'application, le clavier et ses suggestions
  // repartaient à chaque lettre. On ne touche plus au champ pendant la saisie ; une valeur imposée
  // de l'extérieur (remise à zéro, brouillon chargé) est recopiée seulement si elle diffère.
  const el = useRef<HTMLTextAreaElement | null>(null);
  const [initiale] = useState(() => (value ?? defaultValue ?? '') as string);
  useLayoutEffect(() => {
    const n = el.current;
    if (n && value != null && n.value !== String(value)) n.value = String(value);
  }, [value]);
  return (
    <textarea
      {...props}
      defaultValue={initiale}
      ref={(n) => {
        el.current = n;
        elRef?.(n);
      }}
      className={['inp', err ? 'err' : '', className].filter(Boolean).join(' ')}
      style={{ resize: 'none', minHeight: '6rem', ...style }}
    />
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  action,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  htmlFor?: string;
  /**
   * Action secondaire posée SUR la ligne de l'étiquette (« Mot de passe oublié ? »). Elle y tient
   * sans coûter une rangée de plus, ce qui compte sur un écran d'authentification : chaque ligne
   * gagnée est une ligne que l'on n'a pas à aller chercher en défilant.
   */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      {action ? (
        <div className="flex items-baseline justify-between gap-3">
          <label className="lbl" htmlFor={htmlFor}>
            {label}
          </label>
          {action}
        </div>
      ) : (
        <label className="lbl" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p className="mt-1.5 text-[0.857rem] text-danger">{error}</p>
      ) : hint ? (
        <p className="t3 mt-1.5">{hint}</p>
      ) : null}
    </div>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onSubmit?: () => void;
}) {
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </form>
  );
}

export function Toggle({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  /** Pendant une écriture en cours : un second appui inverserait l'état enregistré. */
  disabled?: boolean;
}) {
  const last = useRef(0);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={`sw${on ? ' on' : ''}${disabled ? ' opacity-60' : ''}`}
      onClick={() => {
        // Deux appuis en moins de 400 ms (réseau lent, doigt qui rebondit) = un seul.
        const now = Date.now();
        if (disabled || now - last.current < 400) return;
        last.current = now;
        onChange(!on);
      }}
    />
  );
}

export function Checkbox({
  on,
  onChange,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      className={`chk${on ? ' on' : ''}`}
      onClick={() => onChange(!on)}
    >
      {on && <I icon={Check} size={16} />}
    </button>
  );
}

/**
 * Onglets d'une fiche : soulignement de l'onglet actif, collés sous l'en-tête.
 * À préférer au `Segmented` quand les onglets commandent toute la page et non un
 * simple filtre : ils restent à leur place, on sait toujours où l'on est.
 */
export function Tabs<T extends string>({
  options,
  value,
  onChange,
  label,
  className = '',
}: {
  /** `count` : un compteur à côté du libellé (« À valider 2 ») ; absent ou 0, rien ne s'affiche. */
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`tabs ${className}`} role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
          {!!o.count && <span className="tabs-n">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Section repliable. Une liste de prestations tout ouverte oblige à défiler longtemps
 * avant de trouver sa catégorie : replié, le client voit d'abord la carte du salon,
 * et n'ouvre que ce qui l'intéresse.
 */
export function Accordion({
  title,
  hint,
  open,
  onToggle,
  children,
}: {
  title: string;
  hint?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className="crd !gap-0 !py-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 py-3.5 text-start"
      >
        <span className="min-w-0">
          <span className="block text-[1.143rem] font-semibold tracking-[-0.3px]">{title}</span>
          {hint && <span className="block text-[1rem] text-muted">{hint}</span>}
        </span>
        <I
          icon={ChevronDown}
          size={20}
          className={`flex-none text-muted transition-transform duration-150${open ? ' rotate-180' : ''}`}
        />
      </button>
      {open && <div className="border-t border-line-soft pb-1">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  sm,
  className = '',
}: {
  options: { value: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  /** Compact (agenda) : la vue se change d'un geste, pas besoin d'une rangée de 44 px. */
  sm?: boolean;
  className?: string;
}) {
  return (
    <div
      className={['seg', sm ? 'sm' : '', className].filter(Boolean).join(' ')}
      role="tablist"
      aria-label={label}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          className={o.value === value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.icon && (
            <I icon={o.icon} size={16} className="me-1.5 inline-block align-[-0.1875rem]" />
          )}
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Surfaces ----------
export function Card({
  sm,
  sel,
  className = '',
  onClick,
  children,
  as: As = 'div',
}: {
  sm?: boolean;
  sel?: boolean;
  className?: string;
  onClick?: () => void;
  children: ReactNode;
  as?: 'div' | 'button' | 'article' | 'section';
}) {
  const cls = [
    'crd',
    sm ? 'sm' : '',
    sel ? 'sel' : '',
    onClick ? 'cursor-pointer text-start' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <As className={cls} onClick={onClick} {...(As === 'button' ? { type: 'button' } : {})}>
      {children}
    </As>
  );
}

/**
 * En-tête de page de la librairie (1er nov. 2026, ergonomie mew3id) : un grand titre Outfit et UNE
 * phrase grise, une action ronde à droite au besoin. Pas de barre d'en-tête au-dessus.
 */
export function PageHead({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    // Dans l'espace pro, `pgh` devient la barre blanche à titre centré de Planity Pro (`styles/planity.css`).
    <div className="pgh">
      <span className="pgh-g" aria-hidden />
      <div className="min-w-0 flex-1">
        <h1 className="h1">{title}</h1>
        {sub && <p className="pgh-s">{sub}</p>}
      </div>
      {action ?? <span className="pgh-g" aria-hidden />}
    </div>
  );
}

/**
 * Ligne d'une carte de réglages (librairie) : icône dans une tuile pâle, titre, sous-titre, puis
 * chevron, valeur ou interrupteur. Les lignes se rangent dans `<div className="lst">`.
 */
export function SettingRow({
  to,
  onClick,
  icon,
  title,
  sub,
  right,
  danger,
  className = '',
}: {
  to?: string;
  onClick?: () => void;
  className?: string;
  icon: LucideIcon;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  danger?: boolean;
}) {
  const inner = (
    <>
      <span className={`ico${danger ? ' dg' : ''}`} aria-hidden>
        <I icon={icon} size={18} strokeWidth={2} />
      </span>
      <span className="lst-t">
        <span className={danger ? 'text-danger' : ''}>{title}</span>
        {sub && <small>{sub}</small>}
      </span>
      {right ?? ((to || onClick) && <I icon={ChevronRight} size={18} className="shrink-0 text-disabled rtl:rotate-180" />)}
    </>
  );
  if (to)
    return (
      <Link to={to} className={`lst-r ${className}`}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={`lst-r w-full text-start ${className}`}>
        {inner}
      </button>
    );
  return <div className={`lst-r ${className}`}>{inner}</div>;
}

/** Encadré d'information gris avec l'icône ⓘ (design .sf). */
export function InfoBox({ children }: { children: ReactNode }) {
  return (
    <div className="sf flex items-start gap-3 text-[1rem] leading-[1.45] text-muted">
      <I icon={Info} size={18} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="sl-h flex items-center justify-between">
      <span className="h3">{children}</span>
      {right}
    </div>
  );
}

/** Ligne de liste avec chevron (design .li). */
export function ListRow({
  to,
  onClick,
  children,
  right,
  chevron = true,
}: {
  to?: string;
  onClick?: () => void;
  children: ReactNode;
  right?: ReactNode;
  chevron?: boolean;
}) {
  const inner = (
    <>
      <div className="min-w-0 flex-1">{children}</div>
      {right}
      {chevron && <I icon={ChevronRight} size={18} className="shrink-0 text-disabled" />}
    </>
  );
  if (to)
    return (
      <Link to={to} className="li">
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className="li w-full text-start">
        {inner}
      </button>
    );
  return <div className="li">{inner}</div>;
}

export function Avatar({
  src,
  name,
  size = 44,
}: {
  src?: string | null;
  name: string;
  size?: number;
}) {
  return (
    <div
      className="av"
      style={{
        width: `${size / 16}rem`,
        height: `${size / 16}rem`,
        fontSize: `${Math.round(size / 2.6) / 16}rem`,
      }}
      aria-hidden
    >
      {src ? <img src={src} alt="" /> : name.trim().charAt(0).toUpperCase()}
    </div>
  );
}

export function Img({
  src,
  alt = '',
  className = '',
  style,
}: {
  src?: string | null;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`imgp ${className}`} style={style}>
      {src ? <img src={src} alt={alt} loading="lazy" decoding="async" /> : null}
    </div>
  );
}

// ---------- Overlays ----------
/**
 * Voile d'une feuille modale : un tap dessus ferme, la touche Échap aussi (clavier, lecteurs d'écran,
 * navigateur de bureau). Toute feuille qui se ferme doit passer par lui plutôt que par un `div.dim` nu.
 */
export function Dim({ onClose, className = '' }: { onClose: () => void; className?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className={`dim ${className}`} onClick={onClose} aria-hidden="true" />;
}

export function BottomSheet({
  children,
  grab = true,
  modal = false,
  className = '',
  sheetRef,
}: {
  children: ReactNode;
  grab?: boolean;
  /**
   * Feuille MODALE (toujours accompagnée d'un `Dim`) : elle interrompt, on y répond, elle se
   * ferme. Sans ce drapeau, la feuille est la BARRE D'ACTION d'un écran, posée en bas en
   * permanence. La différence ne se voit qu'à partir de 768 px, où une modale devient une
   * fenêtre centrée tandis qu'une barre d'action reste en bas : sur téléphone, les deux sont
   * la même feuille basse qu'avant.
   */
  modal?: boolean;
  className?: string;
  /** Pour mesurer la hauteur réelle de la feuille (espace inférieur du contenu). */
  sheetRef?: Ref<HTMLDivElement>;
}) {
  // La feuille est fixe : sa hauteur réelle (un ou deux boutons, texte d'aide) est publiée dans
  // `--sheet-h`, et `Screen` réserve au moins cette place sous le contenu. Aucun écran ne peut
  // plus cacher sa dernière ligne derrière la feuille.
  const own = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = own.current;
    // Seule la BARRE D'ACTION d'un écran réserve sa place sous le contenu. Une fenêtre (modale) qui
    // publiait sa hauteur l'EFFAÇAIT en se fermant : la dernière ligne de la page repassait alors
    // derrière la barre d'action (18 nov. 2026).
    if (!el || modal) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty('--sheet-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--sheet-h');
    };
  }, [modal]);
  const setRef = (node: HTMLDivElement | null) => {
    own.current = node;
    if (typeof sheetRef === 'function') sheetRef(node);
    else if (sheetRef && 'current' in sheetRef) (sheetRef as { current: HTMLDivElement | null }).current = node;
  };
  return (
    <div ref={setRef} className={`sheet${modal ? ' modal' : ''} ${className}`}>
      {grab && <div className="grab" />}
      {children}
    </div>
  );
}

export function Toast({ children, icon: Icon }: { children: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="toast" role="status">
      {Icon && <I icon={Icon} size={18} />}
      {children}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`sk ${className}`} aria-hidden />;
}

/** État vide : une icône dans un disque neutre, un titre, une phrase, au plus une action. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-5 py-6 text-center">
      {Icon && (
        <span className="mb-1 flex h-[3.714rem] w-[3.714rem] items-center justify-center rounded-full bg-accent-soft text-accent-strong">
          <Icon size={24} strokeWidth={1.9} />
        </span>
      )}
      <div className="h2">{title}</div>
      {description && <p className="p">{description}</p>}
      {action && <div className="mt-3 w-full">{action}</div>}
    </div>
  );
}
