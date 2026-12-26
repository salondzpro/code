/**
 * salondz.com, « UNE JOURNÉE AU SALON » (25 déc. 2026). REMPLACE l'entrée du SITE (étape « qui » de
 * `SearchLanding site`) et son ancienne suite `SiteSuite`. salondz.com/app y renvoie.
 *
 *   1. ouverture : salon de femmes et barbier côte à côte, chacun avec sa page dans un téléphone ;
 *   2. la journée : quatre tableaux (09:20 → 19:00), l'heure tourne quand le tableau arrive ;
 *   3. composants réels en grand, chiffres remplis par les photos, métiers, appel final.
 *
 * DÉFILEMENT TOUJOURS LIBRE (demande du propriétaire : « on dirait que le site est bloqué ») : aucune scène collée
 * à l'écran, aucune animation pilotée par le doigt ; un bloc apparaît une fois, en arrivant (`useApparitions`).
 * FEMMES ET HOMMES À PARTS ÉGALES : photos, écrans et métiers alternés, textes neutres (« vos clients »).
 *
 * Photos `photo-*.webp` : fournies par le propriétaire (26 déc.).
 * Écrans : `public/site/journee/*.webp` (salon vitrine « Nails by Imene », clientes fictives) et `h-*.webp`
 * (« Karim Barber Club », démonstration du navigateur). À refaire quand ces écrans changent.
 */
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import { Download, Search, Store } from 'lucide-react';
import { supportWhatsAppUrl } from '@salondz/constants';
import { AppleLogo, GooglePlayLogo } from '@/components/BrandIcons';
import { OffresGlissantes } from '@/components/OffresGlissantes';
import { LangSwitch } from '@/components/LangSwitch';
import { I } from '@/components/ui';
import { etape as mesurer } from '@/lib/audience';
import { APP_LINK, APP_STORE_URL, PLAY_STORE_URL, mobileOS, storeUrl } from '@/lib/appLinks';
import { t } from '@/i18n';
import '@/styles/site-jour.css';

const IMG = '/site/journee';
/** Chiffres donnés par le propriétaire (14 déc. 2026). */
const CHIFFRES = { rdv: '670', salons: '209', note: '4,6' };

const heure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Chaque bloc `[data-ap]` apparaît une fois, en entrant dans l'écran (`.vu`). Les blocs ne sont masqués que si
 * l'observateur est en place (`.sj-ap` sur la racine) : sans lui, tout est visible.
 */
function useApparitions() {
  const racine = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = racine.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const obs = new IntersectionObserver(
      (vues) => {
        for (const v of vues) {
          if (!v.isIntersecting) continue;
          v.target.classList.add('vu');
          obs.unobserve(v.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    );
    el.classList.add('sj-ap');
    el.querySelectorAll('[data-ap]').forEach((b) => obs.observe(b));
    return () => obs.disconnect();
  }, []);
  return racine;
}

/** L'heure du tableau : elle tourne depuis l'étape précédente, une seule fois, quand elle arrive à l'écran. */
function Heure({ de, a }: { de: number; a: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const obs = new IntersectionObserver((vues) => {
      if (!vues.some((v) => v.isIntersecting)) return;
      obs.disconnect();
      const debut = performance.now();
      const pas = (t0: number) => {
        const p = Math.min(1, Math.max(0, (t0 - debut) / 900));
        el.textContent = heure(Math.round(de + (a - de) * (1 - Math.pow(1 - p, 4))));
        if (p < 1) raf = requestAnimationFrame(pas);
      };
      raf = requestAnimationFrame(pas);
    });
    obs.observe(el);
    return () => {
      obs.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [de, a]);
  return (
    <div className="sj-h" dir="ltr" ref={ref}>
      {heure(a)}
    </div>
  );
}

function BarreEtat({ children }: { children: string }) {
  return (
    <div className="sj-sb" dir="ltr" aria-hidden>
      <span>{children}</span>
      <i />
    </div>
  );
}

function Telephone({ ecran, nom, h, vite }: { ecran: string; nom: string; h: string; vite?: boolean }) {
  return (
    <div className="sj-ph">
      <BarreEtat>{h}</BarreEtat>
      <div className="sj-ec">
        <img src={`${IMG}/${ecran}.webp`} alt={nom} loading={vite ? undefined : 'lazy'} />
      </div>
    </div>
  );
}

/** Descend à une section de la page (`href="#…"`). */
function descendre(e: MouseEvent<HTMLAnchorElement>) {
  e.preventDefault();
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById(e.currentTarget.hash.slice(1))?.scrollIntoView({ block: 'start', behavior: calme ? 'auto' : 'smooth' });
}

/**
 * TÉLÉCHARGER L'APPLICATION (26 déc. 2026, demande du propriétaire) : l'appareil est reconnu tout seul
 * (`mobileOS`). iPhone et iPad → App Store ; Android → Google Play ; ordinateur → les deux boutiques et un
 * QR code qui mène à celle du téléphone. `court` = bouton de l'ouverture (sur ordinateur, il descend au QR code).
 */
function Telecharger({ court = false }: { court?: boolean }) {
  const os = mobileOS();
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (os || court) return;
    let actif = true;
    void import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(APP_LINK, { margin: 0, width: 360, color: { dark: '#202020', light: '#ffffff' } }))
      .then((x) => actif && setQr(x))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [os, court]);

  if (os) {
    return (
      <a className="sj-btn sj-tl" href={storeUrl(os)} onClick={() => mesurer('app_store_redirect_client')}>
        {os === 'ios' ? <AppleLogo size={20} /> : <GooglePlayLogo size={19} />}
        {court ? t('Télécharger l’application') : os === 'ios' ? t('Télécharger sur l’App Store') : t('Disponible sur Google Play')}
      </a>
    );
  }
  if (court) {
    return (
      <a className="sj-btn sj-tl" href="#application" onClick={descendre}>
        <I icon={Download} size={19} />
        {t('Télécharger l’application')}
      </a>
    );
  }
  return (
    <>
      <a className="sj-btn" href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
        <AppleLogo size={20} />
        App Store
      </a>
      <a className="sj-btn" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer">
        <GooglePlayLogo size={19} />
        Google Play
      </a>
      {qr && (
        <div className="sj-qr">
          <img src={qr} alt={t('QR code de l’application')} />
          {t('Scannez avec votre téléphone')}
        </div>
      )}
    </>
  );
}

export function SiteJour({ onPro, onClient }: { onPro: () => void; onClient: () => void }) {
  const racine = useApparitions();
  /** [début du défilé de l'heure, heure, phrase, écran, nom de l'écran] : barbier, onglerie, onglerie, barbier. */
  const journee: [number, number, string, string, string][] = [
    [480, 560, t('Votre journée est prête.'), 'h-accueil', t('Accueil')],
    [560, 770, t('Votre agenda se remplit.'), 'agenda', t('Agenda')],
    [770, 855, t('Rappelez-les d’un toucher.'), 'rappels', t('Rappels')],
    [855, 1140, t('Ils reviendront.'), 'h-fidelite', t('Fidélité')],
  ];
  const metiers: [string, string][] = [
    ['site/ongles', t('Ongles')],
    ['demo/h-defrisage', t('Barbe')],
    ['site/journee/photo-brushing', t('Coiffure')],
    ['site/hommes-barbe', t('Dégradé')],
    ['site/cils', t('Cils')],
    ['demo/h-coupe-lissage', t('Coupe homme')],
    ['site/maquillage', t('Maquillage')],
    ['demo/h-tracage', t('Barbier')],
    ['site/henne', t('Henné')],
  ];

  return (
    <div className="sj" ref={racine}>
      <header>
        <img src="/logo/salondz.svg" alt="Salon DZ" />
        <div className="sj-hd">
          <LangSwitch tone="light" />
          <a className="sj-btn n" href="#offres" onClick={descendre}>
            {t('Tarifs & Gratuit')}
          </a>
        </div>
      </header>

      <main>
        <section className="sj-ouv">
          <h1>{t('Vos clients réservent seuls.')}</h1>
          <div className="sj-act">
            <button type="button" className="sj-btn n" onClick={onPro}>
              <I icon={Store} size={19} />
              {t('Je suis pro')}
            </button>
            <button type="button" className="sj-btn" onClick={onClient}>
              <I icon={Search} size={19} />
              {t('Je suis client')}
            </button>
            <Telecharger court />
          </div>
          <div className="sj-duo">
            <div className="sj-vo">
              <img src={`${IMG}/photo-cils.webp`} alt="" fetchPriority="high" />
              <Telephone ecran="salon" nom="Nails by Imene" h="9:41" vite />
            </div>
            <div className="sj-vo">
              <img src={`${IMG}/photo-barbier.webp`} alt="" fetchPriority="high" />
              <Telephone ecran="h-salon" nom="Karim Barber Club" h="9:41" vite />
            </div>
          </div>
        </section>

        <section className="sj-jour">
          {journee.map(([de, a, phrase, ecran, nom], i) => (
            <article key={ecran} className={`sj-ta sj-ta-${i + 1}`} data-ap>
              <Heure de={de} a={a} />
              <h2>{phrase}</h2>
              <Telephone ecran={ecran} nom={nom} h={heure(a)} />
            </article>
          ))}
        </section>

        <section className="sj-bl">
          <h2>{t('Tout ce qui compte. En grand.')}</h2>
          <div className="sj-gr">
            <article className="sj-tu sj-t-rdv" data-ap>
              <img className="sj-f" src={`${IMG}/mains.webp`} alt="" loading="lazy" />
              <h3>{t('Qui vient, quand, pour quoi.')}</h3>
              <img className="sj-c" src={`${IMG}/c-rdv.webp`} alt="" loading="lazy" />
            </article>
            <article className="sj-tu sj-t-fid" data-ap>
              <h3>{t('La fidélité, sans carton.')}</h3>
              <img className="sj-c" src={`${IMG}/h-c-fid.webp`} alt="" loading="lazy" />
            </article>
            <article className="sj-tu sj-t-ver" data-ap>
              <h3>{t('Un versement pour réserver.')}</h3>
              <b dir="ltr">30%</b>
              <img src="/marques/baridimob.webp" alt="BaridiMob" loading="lazy" />
            </article>
            <article className="sj-tu sj-t-lien" data-ap>
              <h3>{t('Un lien. Partout.')}</h3>
              <div className="sj-url" dir="ltr">
                salondz.com/
                <br />
                {t('votre-salon')}
              </div>
              <div className="sj-res">
                <span>Instagram</span>
                <span>TikTok</span>
                <span>WhatsApp</span>
                <span>{t('QR code')}</span>
              </div>
            </article>
          </div>
        </section>

        <section className="sj-of" id="offres">
          <h2>{t('Offres')}</h2>
          <OffresGlissantes creer="/pro/acces/creer" onCreer={() => mesurer('professional_cta_click')} />
        </section>

        <section className="sj-ch" data-ap>
          <b>{CHIFFRES.rdv}</b>
          <p>{t('rendez-vous pris')}</p>
          <ul>
            <li>
              <strong>{CHIFFRES.salons}</strong>
              {t('salons')}
            </li>
            <li>
              <strong>{CHIFFRES.note}</strong>
              {t('sur 5')}
            </li>
            <li>
              <strong dir="ltr">24/24</strong>
              {t('ouvert')}
            </li>
          </ul>
        </section>

        <section className="sj-me">
          <h2>{t('Et vous, on vous fait quoi ?')}</h2>
          <div className="sj-ru">
            {metiers.map(([f, nom]) => (
              <button key={f} type="button" onClick={onClient}>
                <span>
                  <img src={`/${f}.webp`} alt="" loading="lazy" />
                </span>
                {nom}
              </button>
            ))}
          </div>
          <div className="sj-act">
            <button type="button" className="sj-btn" onClick={onClient}>
              <I icon={Search} size={19} />
              {t('Trouver un salon')}
            </button>
          </div>
        </section>

        <section className="sj-fin" id="application" data-ap>
          <h2>
            {t('Demain, 09:00.')}
            <br />
            {t('Votre salon est prêt ?')}
          </h2>
          <div className="sj-act">
            <button type="button" className="sj-btn n" onClick={onPro}>
              <I icon={Store} size={19} />
              {t('Créer mon espace')}
            </button>
            <Telecharger />
          </div>
          <img className="sj-lg" src="/logo/salondz.svg" alt="" />
        </section>
      </main>

      <footer>
        <Link to="/professionnels">{t('Salon DZ Pro')}</Link>
        <a href={supportWhatsAppUrl(t('Bonjour, j’ai une question sur Salon DZ.'))} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
        <Link to="/aide">{t('Aide')}</Link>
        <Link to="/cgu">{t('CGU')}</Link>
        <Link to="/confidentialite">{t('Confidentialité')}</Link>
        <Link to="/mentions-legales">{t('Mentions légales')}</Link>
        {/* Accès discret au Super Admin (16 déc. 2026, demande du propriétaire). */}
        <small>
          <Link to="/admin">{t('© 2026 Salon DZ · Fait en Algérie')}</Link>
        </small>
      </footer>
    </div>
  );
}
