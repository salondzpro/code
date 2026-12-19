/**
 * SOUS-PAGES DE L'ESPACE PRO (18 déc. 2026, maquette validée `maquettes/sous-pages-v2/`) : briques communes
 * — en-tête (rond retour + titre Lora + actions en ronds), cartes blanches à trait, lignes à icône dans un rond,
 * onglets soulignés, puces d'un toucher, état vide en une carte. Styles `.spx-*` en fin de `claude.css`.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, ChevronRight, Plus, type LucideIcon } from 'lucide-react';
import { BackButton, I, IconButton, Toggle } from '@/components/ui';

export function Tete({ titre, retour, children }: { titre: ReactNode; retour: string; children?: ReactNode }) {
  return (
    <div className="mpg-hd spx-hd">
      <BackButton to={retour} />
      <h1 className={typeof titre === 'string' && titre.length > 15 ? 'spx-long' : undefined}>{titre}</h1>
      {children}
    </div>
  );
}

/** Le « + » noir de l'en-tête : l'action principale de la page. */
export function RondPlus({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton ink aria-label={label} title={label} onClick={onClick}>
      <I icon={Plus} size={20} />
    </IconButton>
  );
}

/** Pilule d'état de l'en-tête (« Actif ») : la toucher bascule. */
/** État marche / arrêt d'une page = un INTERRUPTEUR (19 déc. 2026, demande du propriétaire : plus de
 *  pastille « Actif / Désactivé »). `label` sert à la lecture d'écran. */
export function PiluleEtat({ on, label, onClick, disabled }: { on: boolean; label: string; offLabel?: string; onClick: () => void; disabled?: boolean }) {
  return <Toggle on={on} onChange={() => onClick()} label={label} disabled={disabled} />;
}

export function Carte({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`spx-c ${className}`}>{children}</div>;
}

export function TitreSection({ children, droite }: { children: ReactNode; droite?: ReactNode }) {
  return (
    <div className="a7-h spx-h">
      <b>{children}</b>
      {droite}
    </div>
  );
}

type LigneProps = {
  icone?: LucideIcon;
  media?: ReactNode;
  titre: ReactNode;
  sous?: ReactNode;
  valeur?: ReactNode;
  droite?: ReactNode;
  ton?: string;
  onClick?: () => void;
  to?: string;
  pale?: boolean;
};

export function Ligne({ icone, media, titre, sous, valeur, droite, ton = '', onClick, to, pale }: LigneProps) {
  const corps = (
    <>
      {media ?? (icone && <span className={`spx-i ${ton}`}><I icon={icone} size={19} /></span>)}
      <span className="spx-tx">
        <b>{titre}</b>
        {sous && <small>{sous}</small>}
      </span>
      {valeur != null && <span className="spx-v">{valeur}</span>}
      {droite ?? ((onClick || to) && <I icon={ChevronRight} size={17} className="spx-chv rtl:-scale-x-100" />)}
    </>
  );
  const cls = `spx-l${pale ? ' pale' : ''}`;
  if (to) return <Link to={to} className={cls}>{corps}</Link>;
  // Une ligne peut porter un autre bouton (WhatsApp, photo) : jamais un <button> dans un <button>.
  if (onClick)
    return (
      <div
        role="button"
        tabIndex={0}
        className={`${cls} cursor-pointer`}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
      >
        {corps}
      </div>
    );
  return <div className={cls}>{corps}</div>;
}

export function Onglets<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; n?: number }[] }) {
  return (
    <div className="rvp-seg spx-seg" role="tablist">
      {items.map((it) => (
        <button key={it.value} type="button" role="tab" aria-selected={value === it.value} className={value === it.value ? 'on' : ''} onClick={() => onChange(it.value)}>
          {it.label}
          {it.n != null && <em>{it.n}</em>}
        </button>
      ))}
    </div>
  );
}

export function Puces<T extends string | number>({ value, onChange, items }: { value: T | null; onChange: (v: T) => void; items: { value: T; label: string }[] }) {
  return (
    <div className="spx-pu">
      {items.map((it) => (
        <button key={String(it.value)} type="button" className={value === it.value ? 'on' : ''} aria-pressed={value === it.value} onClick={() => onChange(it.value)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Vide({ icone, titre, sous, action }: { icone: LucideIcon; titre: string; sous?: string; action?: ReactNode }) {
  return (
    <div className="spx-c spx-vide">
      <span className="spx-i"><I icon={icone} size={22} /></span>
      <b>{titre}</b>
      {sous && <small>{sous}</small>}
      {action}
    </div>
  );
}

/** Capsule de verre foncé collée en bas (Enregistrer). */
export function CapsuleBas({ children, onClick, disabled, icone }: { children: ReactNode; onClick: () => void; disabled?: boolean; icone?: LucideIcon }) {
  return (
    <div className="spx-bas">
      <button type="button" className="spx-cap" onClick={onClick} disabled={disabled}>
        {icone && <I icon={icone} size={18} />}
        {children}
      </button>
    </div>
  );
}
