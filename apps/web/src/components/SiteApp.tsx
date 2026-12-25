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
import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronRight, UserRound, type LucideIcon } from 'lucide-react';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { I, IconButton } from '@/components/ui';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';
import { supportWhatsAppUrl } from '@salondz/constants';
import { WhatsAppLogo } from '@/components/BrandIcons';

/** Cadre d'une page du site : en-tête de l'application, colonne de l'application, pied discret. */
export function SiteEcran({ pro = false, connexion, children }: { pro?: boolean; connexion: string; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="ch sa vt h-app">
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
        <small>
          {/* Accès discret au Super Admin (16 déc. 2026, demande du propriétaire) : la connexion et la double authentification restent la barrière. */}
          <Link to="/admin" className="text-inherit no-underline">{t('© 2026 Salon DZ · Fait en Algérie')}</Link>
        </small>
      </footer>
    </div>
  );
}

/**
 * Un iPhone dessiné (cadre, Dynamic Island, barre d'état) autour d'un VRAI écran de l'application.
 * `ecrans` + `actif` : plusieurs écrans empilés, l'actif en fondu (place de marché) ; `children` : par-dessus l'écran.
 */
export function Telephone({ src, ecrans, actif = 0, children }: { src: string; ecrans?: string[]; actif?: number; children?: ReactNode }) {
  return (
    <div className="vt-ph" aria-hidden>
      {ecrans ? (
        <span className="vt-ecrans">
          {ecrans.map((e, i) => (
            <img key={e} src={e} alt="" loading="lazy" className={i === actif ? 'on' : ''} />
          ))}
        </span>
      ) : (
        <img src={src} alt="" loading="lazy" />
      )}
      {children}
      <span className="vt-sb">
        <b>9:41</b>
        <i>
          <svg viewBox="0 0 18 12">
            <rect x="0" y="8" width="3" height="4" rx="1" />
            <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
            <rect x="10" y="3" width="3" height="9" rx="1" />
            <rect x="15" y="0" width="3" height="12" rx="1" />
          </svg>
          <svg viewBox="0 0 16 12">
            <path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0zM3.3 6.7a6.6 6.6 0 0 1 9.4 0l-1.6 1.6a4.4 4.4 0 0 0-6.2 0zM1 4.4a9.9 9.9 0 0 1 14 0l-1.6 1.6a7.6 7.6 0 0 0-10.8 0z" />
          </svg>
          <span className="vt-bat" />
        </i>
      </span>
      <span className="vt-di" />
    </div>
  );
}

/** Surtitre gris, titre en deux tons (noir puis gris), phrase grise — la tête des visuels des boutiques. */
export function TeteVitrine({ k, t1, t2, s, h1 = false }: { k: string; t1: string; t2: string; s?: string; h1?: boolean }) {
  const Titre = h1 ? 'h1' : 'h2';
  return (
    <div className="vt-tete">
      {k && <span className="vt-k">{k}</span>}
      <Titre className="vt-t">
        <span>{t1}</span>
        {t2 && <span className="g">{t2}</span>}
      </Titre>
      {s && <p className="vt-s">{s}</p>}
    </div>
  );
}

export type Volet = { k: string; t1: string; t2: string; s?: string; ecran: string };

/**
 * Les volets qui défilent, comme les visuels d'une fiche App Store : une carte presque pleine largeur,
 * les voisines qui dépassent, arrêt net sur chacune, points dessous. Le premier titre est le `h1` de la page.
 */
export function Volets({ liste }: { liste: Volet[] }) {
  const piste = useRef<HTMLDivElement>(null);
  const [vue, setVue] = useState(0);
  const lire = () => {
    const el = piste.current;
    if (!el) return;
    const milieu = el.scrollLeft + el.clientWidth / 2;
    let i = 0;
    [...el.children].forEach((c, k) => {
      const e = c as HTMLElement;
      const d = (x: HTMLElement) => Math.abs(x.offsetLeft + x.clientWidth / 2 - milieu);
      if (d(e) < d(el.children[i] as HTMLElement)) i = k;
    });
    setVue(i);
  };
  const aller = (i: number) => {
    const el = piste.current;
    const c = el?.children[i] as HTMLElement | undefined;
    if (el && c) el.scrollTo({ left: c.offsetLeft - (el.clientWidth - c.clientWidth) / 2, behavior: 'smooth' });
  };
  return (
    <>
      <div className="vt-volets" ref={piste} onScroll={lire}>
        {liste.map((v, n) => (
          <section key={v.ecran} className="vt-volet" aria-label={`${v.t1} ${v.t2}`}>
            <TeteVitrine k={v.k} t1={v.t1} t2={v.t2} s={v.s} h1={n === 0} />
            <Telephone src={v.ecran} />
          </section>
        ))}
      </div>
      <div className="vt-points" role="tablist">
        {liste.map((v, n) => (
          <button key={v.ecran} type="button" role="tab" aria-selected={n === vue} aria-label={`${v.t1} ${v.t2}`} onClick={() => aller(n)} />
        ))}
      </div>
    </>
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

/** « Contactez-nous sur WhatsApp » (17 déc. 2026, demande du propriétaire) : même carte que les autres actions du site. */
export function SiteWhatsApp({ texte }: { texte?: string }) {
  return (
    <SiteCarte
      href={supportWhatsAppUrl(texte ?? t('Bonjour, j’ai une question sur Salon DZ.'))}
      titre={t('Contactez-nous')}
      detail={t('Sur WhatsApp')}
      visuel={
        <span className="ch-ic">
          <WhatsAppLogo size={24} />
        </span>
      }
    />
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
