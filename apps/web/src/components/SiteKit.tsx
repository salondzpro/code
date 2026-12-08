/**
 * Pièces COMMUNES du site de présentation (refonte du 8 déc. 2026) : `pages/Home.tsx` (clientes)
 * et `pages/ProSite.tsx` (professionnels). Barre du haut, pied de page, téléphone avec un VRAI
 * écran de l'application. Styles : `styles/site.css` (tout sous `.sx`).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Wordmark } from '@/components/Wordmark';
import { LangSwitch } from '@/components/LangSwitch';
import { getLocale, t } from '@/i18n';
import '@/styles/site.css';

/** Photo du site (`public/site/`). */
export const photo = (cle: string) => `/site/${cle}.webp`;

/** L'écran de l'application DANS LA LANGUE du visiteur (`scripts/make-home-screens.mjs`). */
const ecran = (cle: string) => (getLocale() === 'fr' ? `/home/${cle}.webp` : `/home/${getLocale()}/${cle}.webp`);

/** Un téléphone avec un vrai écran de l'application dedans. */
export function Phone({ src }: { src: string }) {
  return (
    <span className="sx-ph" aria-hidden>
      <img src={ecran(src)} alt="" width={585} height={1266} loading="lazy" decoding="async" draggable={false} />
    </span>
  );
}

/** La barre prend son filet dès qu'on a défilé. */
function useDefile() {
  const [sc, setSc] = useState(false);
  useEffect(() => {
    const maj = () => setSc(window.scrollY > 8);
    maj();
    window.addEventListener('scroll', maj, { passive: true });
    return () => window.removeEventListener('scroll', maj);
  }, []);
  return sc;
}

export function SiteNav({ pro = false, home, links, action }: { pro?: boolean; home: string; links: ReactNode; action: ReactNode }) {
  const sc = useDefile();
  return (
    <nav className={`sx-nav${sc ? ' sc' : ''}`} aria-label={t('Navigation')}>
      <div className="sx-w">
        <Link to={home} aria-label={pro ? 'Salon DZ Pro' : 'Salon DZ'}>
          <Wordmark size={pro ? 0.8 : 1.15} pro={pro} />
        </Link>
        <div className="sx-nav-l">{links}</div>
        <div className="sx-nav-r">
          <LangSwitch tone={pro ? 'dark' : 'light'} />
          {action}
        </div>
      </div>
    </nav>
  );
}

export function SiteFooter({ pro = false, colonnes }: { pro?: boolean; colonnes: { titre: string; liens: ReactNode }[] }) {
  return (
    <footer className="sx-foot">
      <div className="sx-w">
        <div>
          <Wordmark size={pro ? 0.7 : 1} pro={pro} />
          <p className="c">
            © {new Date().getFullYear()} {t('Salon DZ · Fait en Algérie')}
          </p>
        </div>
        {colonnes.map((c) => (
          <div key={c.titre}>
            <h4>{t(c.titre)}</h4>
            <nav>{c.liens}</nav>
          </div>
        ))}
      </div>
    </footer>
  );
}
