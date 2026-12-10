/**
 * LE SITE = L'APPLICATION (10 déc. 2026, demande du propriétaire : « uniformise, inspire-toi de Salon DZ
 * applicative » — salondz.com, /home et /professionnels avaient trois identités différentes).
 *
 * Toutes les pages du site prennent la même ergonomie que l'écran d'entrée de l'application
 * (`pages/client/SearchLanding.tsx`, classes `.ch-*`) : fond blanc, logo encre + langue, photo du métier
 * en carte arrondie avec la pastille de verre, titre Lora, cartes blanches à trait fin, carte encre
 * pour l'action principale. Ce fichier ne porte que le cadre (en-tête, colonne, pied) et deux briques
 * (titre de section, ligne d'information) ; les cartes, la photo et la pastille sont celles de l'entrée.
 * Styles : `.sa-*` en fin de `claude.css`.
 */
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Check, ChevronRight, UserRound, type LucideIcon } from 'lucide-react';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { I, IconButton } from '@/components/ui';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';

/** Cadre d'une page du site : en-tête de l'application, colonne de l'application, pied discret. */
export function SiteEcran({ pro = false, connexion, children }: { pro?: boolean; connexion: string; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="ch sa h-app">
      <header className="ch-hd sa-hd">
        <Link to="/" aria-label="Salon DZ" className="sa-logo">
          <Wordmark size={1} pro={pro} />
        </Link>
        <span className="sa-hd-d">
          <LangSwitch tone="light" />
          <IconButton ink aria-label={t('Connexion')} onClick={() => navigate(connexion)}>
            <I icon={UserRound} size={20} />
          </IconButton>
        </span>
      </header>
      <main className="ch-main sa-main">{children}</main>
      <footer className="sa-bas">
        <nav>
          <Link to="/professionnels">{t('Salon DZ Pro')}</Link>
          <Link to={MARCHE}>{t('Trouver un salon')}</Link>
          <Link to="/aide">{t('Aide')}</Link>
          <Link to="/cgu">{t('CGU')}</Link>
          <Link to="/confidentialite">{t('Confidentialité')}</Link>
          <Link to="/mentions-legales">{t('Mentions légales')}</Link>
        </nav>
        <small>{t('© 2026 Salon DZ · Fait en Algérie')}</small>
      </footer>
    </div>
  );
}

/** Photo du métier en carte arrondie, pastille de verre posée dessus (celle de l'entrée). */
export function SitePhoto({ photo, titre, detail }: { photo: string; titre: string; detail: string }) {
  return (
    <div className="ch-hero" style={{ ['--ch-photo' as string]: `url("${photo}")` }}>
      <div className="ch-notif" aria-hidden>
        <span className="ch-notif-i">
          <I icon={Check} size={15} strokeWidth={2.6} />
        </span>
        <span className="min-w-0">
          <b>{titre}</b>
          <small dir="auto">{detail}</small>
        </span>
      </div>
    </div>
  );
}

/** Carte d'action (même dessin que « Je suis client / professionnel »). `main` = aplat encre. */
export function SiteCarte({
  to,
  href,
  main = false,
  icon,
  visuel,
  titre,
  detail,
  badge,
  onClick,
}: {
  to?: string;
  href?: string;
  main?: boolean;
  icon?: LucideIcon;
  visuel?: ReactNode;
  titre: string;
  detail?: string;
  badge?: string;
  onClick?: () => void;
}) {
  const corps = (
    <>
      {badge && <span className="ch-free">{badge}</span>}
      {visuel ?? (icon && (
        <span className="ch-ic">
          <I icon={icon} size={22} />
        </span>
      ))}
      <span className="ch-txt">
        <b>{titre}</b>
        {detail && <small>{detail}</small>}
      </span>
      <I icon={ChevronRight} size={20} className="ch-chev rtl:-scale-x-100" />
    </>
  );
  const cls = `ch-card${main ? ' main' : ''}`;
  if (href)
    return (
      <a className={cls} href={href} onClick={onClick}>
        {corps}
      </a>
    );
  return (
    <Link className={cls} to={to ?? '/'} onClick={onClick}>
      {corps}
    </Link>
  );
}

/** Titre de section, en Lora comme les titres de l'application. */
export function SiteTitre({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="sa-h2">
      {children}
    </h2>
  );
}

/** Ligne d'information (icône ou logo dans un rond gris, titre, une ligne) dans une carte blanche. */
export function SiteLignes({ lignes }: { lignes: { ic: ReactNode; titre: string; sous: string }[] }) {
  return (
    <div className="sa-liste">
      {lignes.map((l) => (
        <div key={l.titre} className="sa-ligne">
          <span className="ch-ic">{l.ic}</span>
          <span className="ch-txt">
            <b>{t(l.titre)}</b>
            <small>{t(l.sous)}</small>
          </span>
        </div>
      ))}
    </div>
  );
}
