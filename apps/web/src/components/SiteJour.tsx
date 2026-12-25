/**
 * salondz.com, « UNE JOURNÉE AU SALON » (25 déc. 2026, demande du propriétaire : moins encombré, couleurs plus
 * claires, premium et créatif ; maquette validée « applique la meilleure »). REMPLACE l'entrée du SITE (étape
 * « qui » de `SearchLanding site`) et son ancienne suite `SiteSuite`. salondz.com/app y renvoie.
 *
 *   1. la photo du salon rétrécit au défilement et devient la couverture de sa page, dans le téléphone ;
 *   2. l'heure avance (09:20 → 19:00) : fond, phrase et vrai écran du moment changent ;
 *   3. composants réels en grand, chiffres remplis par la photo, métiers, appel final.
 *
 * Écrans : salon vitrine « Nails by Imene » (clientes fictives), `public/site/journee/*.webp`. À refaire quand ces
 * écrans changent. Styles `.sj-*` (`styles/site-jour.css`). `prefers-reduced-motion` : étapes sans transition.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Search, Store } from 'lucide-react';
import { supportWhatsAppUrl } from '@salondz/constants';
import { LangSwitch } from '@/components/LangSwitch';
import { I } from '@/components/ui';
import { APP_STORE_URL, PLAY_STORE_URL } from '@/lib/appLinks';
import { t } from '@/i18n';
import '@/styles/site-jour.css';

const IMG = '/site/journee';
/** Chiffres donnés par le propriétaire (14 déc. 2026). */
const CHIFFRES = { rdv: '670', salons: '209', note: '4,6' };

/** Heure de chaque étape, en minutes, et lumière du moment (du matin au soir). */
const HEURES = [560, 770, 855, 1140] as const;
const LUMIERES = [
  [251, 241, 232],
  [246, 248, 244],
  [238, 242, 251],
  [236, 232, 244],
] as const;

const borne = (x: number) => Math.max(0, Math.min(1, x));
const entre = (p: number, a: number, b: number) => borne((p - a) / (b - a));
const doux = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const heure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function BarreEtat({ children }: { children: string }) {
  return (
    <div className="sj-sb" dir="ltr" aria-hidden>
      <span>{children}</span>
      <i />
    </div>
  );
}

/** Avancée (0 → 1) d'une section haute dont la scène reste collée à l'écran. */
function avancee(section: HTMLElement, scene: HTMLElement) {
  const r = section.getBoundingClientRect();
  return borne(-r.top / Math.max(1, r.height - scene.clientHeight));
}

export function SiteJour({ onPro, onClient }: { onPro: () => void; onClient: () => void }) {
  const ouv = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const titre = useRef<HTMLDivElement>(null);
  const suite = useRef<HTMLDivElement>(null);
  const tel = useRef<HTMLDivElement>(null);
  const cadre = useRef<HTMLSpanElement>(null);
  const photo = useRef<HTMLDivElement>(null);
  const jour = useRef<HTMLElement>(null);
  const sceneJour = useRef<HTMLDivElement>(null);
  const [etape, setEtape] = useState(0);
  const [minutes, setMinutes] = useState<number>(HEURES[0]);

  useEffect(() => {
    const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;

    const ouverture = () => {
      const s = scene.current;
      if (!ouv.current || !s || !titre.current || !suite.current || !tel.current || !cadre.current || !photo.current) return;
      let p = avancee(ouv.current, s);
      if (calme) p = p < 0.3 ? 0 : 1;
      const W = s.clientWidth;
      const H = s.clientHeight;
      const marge = W < 820 ? 12 : 24;
      const haut = titre.current.offsetHeight + (W < 820 ? 30 : 44);
      const cs = s.getBoundingClientRect();
      const cv = cadre.current.getBoundingClientRect();
      const k = doux(entre(p, 0.08, 0.72));
      const de = [marge, haut, W - 2 * marge, Math.max(H - haut + 30, H * 0.4)];
      const vers = [cv.left - cs.left, cv.top - cs.top, cv.width, cv.height];
      const [x, y, l, h] = de.map((a, i) => `${a + (vers[i]! - a) * k}px`);
      Object.assign(photo.current.style, { left: x, top: y, width: l, height: h, borderRadius: `${28 * (1 - k)}px`, opacity: String(1 - entre(p, 0.76, 0.84)) });
      const part = entre(p, 0.06, 0.28);
      Object.assign(titre.current.style, { opacity: String(1 - part), transform: `translateY(${-60 * part}px)`, visibility: part === 1 ? 'hidden' : 'visible' });
      tel.current.style.opacity = String(entre(p, 0.24, 0.46));
      suite.current.style.opacity = String(entre(p, 0.36, 0.54));
    };

    const journee = () => {
      if (!jour.current || !sceneJour.current) return;
      const p = avancee(jour.current, sceneJour.current) * 4.2 - 0.35;
      const f = Math.max(0, Math.min(2.999, p - 0.35));
      let a = Math.floor(f);
      let q = doux(entre(f - a, 0.15, 0.85));
      if (calme) {
        a = Math.max(0, Math.min(3, Math.floor(p + 0.15)));
        q = 0;
      }
      const suivante = Math.min(3, a + 1);
      setMinutes(Math.round(HEURES[a]! + (HEURES[suivante]! - HEURES[a]!) * q));
      setEtape(q > 0.5 ? suivante : a);
      const l = LUMIERES[a]!;
      const n = LUMIERES[suivante]!;
      jour.current.style.backgroundColor = `rgb(${l.map((z, i) => Math.round(z + (n[i]! - z) * q)).join(' ')})`;
    };

    const maj = () => {
      raf = 0;
      ouverture();
      journee();
    };
    const demander = () => {
      if (!raf) raf = requestAnimationFrame(maj);
    };
    maj();
    window.addEventListener('scroll', demander, { passive: true });
    // Polices, rotation, barre d'adresse : la hauteur du titre et de la scène change.
    const ro = new ResizeObserver(demander);
    if (scene.current) ro.observe(scene.current);
    if (titre.current) ro.observe(titre.current);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', demander);
      ro.disconnect();
    };
  }, []);

  const phrases = [t('Votre journée est prête.'), t('Votre agenda se remplit.'), t('Rappelez-les d’un toucher.'), t('Elles reviendront.')];
  const ecrans: [string, string][] = [
    ['accueil', t('Accueil')],
    ['agenda', t('Agenda')],
    ['rappels', t('Rappels')],
    ['fidelite', t('Fidélité')],
  ];
  const metiers: [string, string][] = [
    ['ongles', t('Ongles')],
    ['coiffure', t('Coiffure')],
    ['cils', t('Cils')],
    ['henne', t('Henné')],
    ['maquillage', t('Maquillage')],
    ['hommes-barbe', t('Barbier')],
  ];

  return (
    <div className="sj">
      <header>
        <img src="/logo/salondz.svg" alt="Salon DZ" />
        <div className="sj-hd">
          <LangSwitch tone="light" />
          <button type="button" className="sj-btn n" onClick={onPro}>
            {t('Commencer')}
          </button>
        </div>
      </header>

      <main>
        <section className="sj-ouv" ref={ouv}>
          <div className="sj-sc" ref={scene}>
            <div className="sj-o-t" ref={titre}>
              <h1>{t('Vos clientes réservent seules.')}</h1>
              <div className="sj-act">
                <button type="button" className="sj-btn n" onClick={onPro}>
                  <I icon={Store} size={19} />
                  {t('Je suis pro')}
                </button>
                <button type="button" className="sj-btn" onClick={onClient}>
                  <I icon={Search} size={19} />
                  {t('Je suis client')}
                </button>
              </div>
            </div>
            <div className="sj-o-f" ref={suite}>
              <h2>{t('Votre salon, dans leur téléphone.')}</h2>
            </div>
            <div className="sj-ph sj-o-ph" ref={tel}>
              <BarreEtat>9:41</BarreEtat>
              <div className="sj-ec">
                <img src={`${IMG}/salon.webp`} alt="" />
                <span className="sj-cv" ref={cadre} />
              </div>
            </div>
            <div className="sj-o-img" ref={photo}>
              <img src={`${IMG}/salon-photo.webp`} alt="" fetchPriority="high" />
            </div>
          </div>
        </section>

        <section className="sj-jour" ref={jour}>
          <div className="sj-sc" ref={sceneJour}>
            <div className="sj-j-g">
              <div className="sj-j-t">
                <div className="sj-h" dir="ltr" aria-hidden>
                  {heure(minutes)}
                </div>
                <div className="sj-mots">
                  {phrases.map((p, i) => (
                    <h2 key={p} className={i === etape ? 'on' : ''}>
                      {p}
                    </h2>
                  ))}
                </div>
              </div>
              <div className="sj-ph sj-j-p">
                <BarreEtat>{heure(minutes)}</BarreEtat>
                <div className="sj-ec">
                  {ecrans.map(([f, nom], i) => (
                    <img key={f} src={`${IMG}/${f}.webp`} alt={nom} className={i === etape ? 'on' : i < etape ? 'av' : ''} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="sj-bl">
          <h2>{t('Tout ce qui compte. En grand.')}</h2>
          <div className="sj-gr">
            <article className="sj-tu sj-t-rdv">
              <img className="sj-f" src={`${IMG}/mains.webp`} alt="" loading="lazy" />
              <h3>{t('Qui vient, quand, pour quoi.')}</h3>
              <img className="sj-c" src={`${IMG}/c-rdv.webp`} alt="" loading="lazy" />
            </article>
            <article className="sj-tu sj-t-fid">
              <h3>{t('La fidélité, sans carton.')}</h3>
              <img className="sj-c" src={`${IMG}/c-fid.webp`} alt="" loading="lazy" />
            </article>
            <article className="sj-tu sj-t-ver">
              <h3>{t('Un versement pour réserver.')}</h3>
              <b dir="ltr">30%</b>
              <img src="/marques/baridimob.webp" alt="BaridiMob" loading="lazy" />
            </article>
            <article className="sj-tu sj-t-lien">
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

        <section className="sj-ch">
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
                  <img src={`/site/${f}.webp`} alt="" loading="lazy" />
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

        <section className="sj-fin">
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
            <a className="sj-btn" href={APP_STORE_URL}>
              App Store
            </a>
            <a className="sj-btn" href={PLAY_STORE_URL}>
              Google Play
            </a>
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
