/**
 * SUITE DE LA PAGE salondz.com (14 déc. 2026, demande du propriétaire : « complète le site en bas, affiche +670 RDV
 * pris et + de clients, les fonctionnalités avec interface, ultra moderne, animations au maximum » — maquette
 * validée « Continue », ex-/maquettes/site-bas/).
 *
 * Sous l'entrée du SITE seulement (`SearchLanding site`, étape « qui ») : chiffres, fonctionnalités pro sur les
 * VRAIS écrans (`public/site/ecrans/*`), parcours cliente en trois téléphones, photos des métiers, automatismes
 * en mini-écrans animés, « en ligne en 3 minutes », appel final, pied, barre collante sur téléphone.
 * Styles `.ss-*` dans `styles/site-suite.css` (chargée avec ce composant). Tout s'arrête sous
 * `prefers-reduced-motion`. Les boutons reprennent les gestes de l'entrée (`onPro`, `onClient`).
 */
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Gift,
  House,
  Inbox,
  Link2,
  Pointer,
  QrCode,
  Search,
  Star,
  Store,
  TrendingUp,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Telephone } from '@/components/SiteApp';
import { I } from '@/components/ui';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';
import '@/styles/site-suite.css';

/** Chiffres affichés (14 déc. 2026). `rdv` et `salons` : chiffres donnés par le propriétaire. */
const CHIFFRES = { rdv: 670, salons: 209, note: 4.6 };

const calme = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const v = (o: Record<string, string | number>) => o as CSSProperties;

/** Titre en deux tons dont les mots montent un à un quand la section paraît. */
function Mots({ texte, depart = 0 }: { texte: string; depart?: number }) {
  return (
    <>
      {texte.split(' ').map((m, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="ss-w">
            <b style={v({ '--i': i + depart })}>{m}</b>
          </span>
        </Fragment>
      ))}
    </>
  );
}
function Tete({ k, t1, t2, debut = false }: { k: string; t1: string; t2: string; debut?: boolean }) {
  return (
    <div className={`ss-tete${debut ? ' debut' : ''}`} data-r>
      <span className="vt-k">{k}</span>
      <h2 className="ss-t">
        <span>
          <Mots texte={t1} />
        </span>
        <span className="g">
          <Mots texte={t2} depart={t1.split(' ').length} />
        </span>
      </h2>
    </div>
  );
}

/** Nombre qui roule de 0 à `fin` quand il paraît. */
function Compteur({ fin, dec = 0 }: { fin: number; dec?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = (x: number) => (dec ? x.toFixed(dec).replace('.', ',') : Math.round(x).toLocaleString('fr-FR').replace(/\s/g, ' '));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (calme()) {
      el.textContent = fmt(fin);
      return;
    }
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const pas = (now: number) => {
        const p = Math.min(1, (now - t0) / 2200);
        el.textContent = fmt(fin * (1 - Math.pow(1 - p, 4)));
        if (p < 1) raf = requestAnimationFrame(pas);
      };
      raf = requestAnimationFrame(pas);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [fin]);
  return <span ref={ref}>0</span>;
}

/** Notification façon iPhone (icône Salon DZ, titre, ligne, heure). */
function Notif({ titre, ligne, heure, className = '', style }: { titre: string; ligne: string; heure: string; className?: string; style?: CSSProperties }) {
  return (
    <div className={`ss-notif ${className}`} style={style}>
      <span className="ss-ap">
        <img src="/favicon.svg" alt="" />
      </span>
      <span className="ss-nt">
        <b>{titre}</b>
        <small>{ligne}</small>
      </span>
      <em>{heure}</em>
    </div>
  );
}

type Fonction = { ic: LucideIcon; nom: string; t1: string; t2: string; s: string; ecran: string; p: string[]; n?: [string, string] };
const DUREE = 5200;

/** Lecteur des fonctionnalités pro : onglets à barre de temps, vrai écran qui change, notification qui tombe. */
function Lecteur() {
  const F: Fonction[] = [
    { ic: House, nom: t('Accueil'), t1: t('Votre journée,'), t2: t("d'un coup d'œil."), s: t('Prochain rendez-vous, demandes et chiffre du jour sur un seul écran.'), ecran: '/site/ecrans/p-accueil.webp', p: [t('Prochain rendez-vous'), t('Chiffre du jour')] },
    { ic: Inbox, nom: t('Demandes'), t1: t('Une demande ?'), t2: t('Un toucher.'), s: t('Acceptez ou refusez. La cliente est prévenue tout de suite.'), ecran: '/site/ecrans/p-demandes.webp', p: [t('Notification immédiate'), t('Validation manuelle')], n: [t('Nouvelle demande'), t('Pose gel · demain 14:30')] },
    { ic: CalendarDays, nom: t('Agenda'), t1: t('Votre agenda,'), t2: t('toujours à jour.'), s: t('Réservations en ligne et rendez-vous de passage au même endroit.'), ecran: '/site/ecrans/p-agenda.webp', p: [t('Jour, semaine, mois'), t('Zéro double réservation')], n: [t('Rendez-vous confirmé'), t('Brushing · samedi 10:00')] },
    { ic: Link2, nom: t('Ma page'), t1: t('Votre vitrine,'), t2: t('ouverte 24h/24.'), s: t('Photos, prestations, prix et avis. Un lien court à mettre en bio.'), ecran: '/site/ecrans/p-mapage.webp', p: ['salondz.com/votre-salon', t('Avis vérifiés')] },
    { ic: Users, nom: t('Clientes'), t1: t('Vos clientes,'), t2: t('fidèles.'), s: t('Historique, notes, fidélité et crédit pour chaque cliente.'), ecran: '/site/ecrans/p-clients.webp', p: [t('Fiche cliente'), t('Carte fidélité')], n: [t('Cadeau débloqué'), t('Une cliente a gagné −20 %')] },
  ];
  const [cur, setCur] = useState(0);
  const [vu, setVu] = useState(false);
  const boite = useRef<HTMLDivElement>(null);
  const onglets = useRef<HTMLDivElement>(null);
  const x0 = useRef<number | null>(null);
  const aller = (i: number) => setCur((i + F.length) % F.length);

  useEffect(() => {
    const el = boite.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVu(!!e?.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const o = onglets.current;
    const b = o?.children[cur] as HTMLElement | undefined;
    if (o && b && vu) o.scrollTo({ left: b.offsetLeft - (o.clientWidth - b.clientWidth) / 2, behavior: calme() ? 'auto' : 'smooth' });
  }, [cur, vu]);

  const f = F[cur] ?? F[0]!;
  return (
    <div className={`ss-lect${vu ? '' : ' pause'}`} ref={boite}>
      <div className="ss-onglets" ref={onglets} role="tablist">
        {F.map((x, i) => (
          <button
            key={x.ecran}
            type="button"
            role="tab"
            aria-selected={i === cur}
            className={`ss-og${i === cur ? ' on' : ''}`}
            style={v({ '--dur': `${DUREE}ms` })}
            onClick={() => aller(i)}
          >
            <I icon={x.ic} size={16} />
            {x.nom}
            <span className="ss-bar" onAnimationEnd={() => i === cur && vu && aller(cur + 1)} />
          </button>
        ))}
      </div>
      <div
        className="ss-scene"
        onPointerDown={(e) => (x0.current = e.clientX)}
        onPointerUp={(e) => {
          if (x0.current === null) return;
          const dx = e.clientX - x0.current;
          x0.current = null;
          if (Math.abs(dx) > 40) aller(cur + (dx < 0 ? 1 : -1) * (document.dir === 'rtl' ? -1 : 1));
        }}
      >
        <div className="ss-ph" data-tilt>
          <Telephone src={f.ecran} ecrans={F.map((x) => x.ecran)} actif={cur}>
            {f.n && <Notif key={cur} className="ss-tombe" titre={f.n[0]} ligne={f.n[1]} heure={t('maintenant')} />}
          </Telephone>
        </div>
        <span className="ss-ombre" />
      </div>
      <div>
        <div className="ss-txt" key={cur}>
          <span className="vt-k">{f.nom}</span>
          <h3 className="ss-t">
            <span>
              <Mots texte={f.t1} />
            </span>
            <span className="g">
              <Mots texte={f.t2} depart={2} />
            </span>
          </h3>
          <p className="ss-s">{f.s}</p>
          <div className="ss-puces">
            {f.p.map((p, k) => (
              <span key={p} className="ss-puce" style={v({ '--i': k })}>
                <I icon={Check} size={14} />
                {p}
              </span>
            ))}
          </div>
        </div>
        <div className="ss-fleches">
          <button type="button" aria-label={t('Précédent')} onClick={() => aller(cur - 1)}>
            <I icon={ChevronLeft} size={20} className="rtl:-scale-x-100" />
          </button>
          <button type="button" aria-label={t('Suivant')} onClick={() => aller(cur + 1)}>
            <I icon={ChevronRight} size={20} className="rtl:-scale-x-100" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Mini-écran qui avance d'une étape à intervalle régulier tant qu'il est visible. */
function useEtapes(n: number, ms: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || calme()) {
      setK(n - 1);
      return;
    }
    let id = 0;
    const io = new IntersectionObserver(([e]) => {
      window.clearInterval(id);
      if (e?.isIntersecting) id = window.setInterval(() => setK((x) => (x + 1) % n), ms);
    }, { threshold: 0.3 });
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearInterval(id);
    };
  }, [n, ms]);
  return [ref, k] as const;
}

function Versement() {
  const [ref, k] = useEtapes(5, 1100);
  const pas = [t('Versé'), t('Reçu'), t('Confirmé')];
  return (
    <div className="ss-vers" ref={ref}>
      <div className="ss-vers-m">
        <b dir="ltr">900 DA</b>
        <small>{t('30 % à la réservation')}</small>
      </div>
      <div className="ss-ccp">
        <span>{t('Numéro CCP du salon')}</span>
        <img src="/marques/baridimob.webp" alt="BaridiMob" />
      </div>
      <div className="ss-pas">
        {pas.map((p, i) => (
          <span key={p} className="ss-pas-g">
            {i > 0 && <span className={`ss-li${k > i ? ' ok' : ''}`} />}
            <span className={`ss-pa${k > i ? ' ok' : ''}`}>
              <i>
                <I icon={Check} size={14} strokeWidth={3} />
              </i>
              {p}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Fidelite() {
  const [ref, k] = useEtapes(8, 900);
  const faits = Math.min(k, 5);
  const reste = 5 - faits;
  return (
    <div className="ss-fid" ref={ref}>
      <div className="ss-fid-h">
        <b>{t('Carte fidélité')}</b>
        <span>{t('{n} visites', { n: 5 })}</span>
      </div>
      <div className="ss-tamp">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`ss-tp${n === 5 ? ' cad' : ''}${n <= faits ? ' ok' : ''}`}>
            {n === 5 ? n <= faits ? null : <I icon={Gift} size={16} className="ss-tp-g" /> : n <= faits ? null : n}
            <I icon={Check} size={16} strokeWidth={3} className="ss-tp-c" />
          </span>
        ))}
      </div>
      <div className="ss-fid-l">
        <I icon={Gift} size={15} />
        <span>{reste > 1 ? t('Plus que {n} visites pour −20 %', { n: reste }) : reste === 1 ? t('Plus qu’une visite pour −20 %') : t('Cadeau débloqué : −20 %')}</span>
      </div>
    </div>
  );
}

const LIENS = ['votre-salon', 'onglerie-du-centre', 'studio-cils'];
function Lien() {
  const ref = useRef<HTMLDivElement>(null);
  const [txt, setTxt] = useState(LIENS[0]);
  useEffect(() => {
    const el = ref.current;
    if (!el || calme()) return;
    let to = 0;
    let m = 0;
    let i = 0;
    let eff = false;
    const tic = () => {
      const w = LIENS[m] ?? '';
      if (!eff) {
        i += 1;
        setTxt(w.slice(0, i));
        if (i === w.length) {
          eff = true;
          to = window.setTimeout(tic, 1600);
          return;
        }
      } else {
        i -= 1;
        setTxt(w.slice(0, i));
        if (i === 0) {
          eff = false;
          m = (m + 1) % LIENS.length;
        }
      }
      to = window.setTimeout(tic, eff ? 35 : 75);
    };
    const io = new IntersectionObserver(([e]) => {
      window.clearTimeout(to);
      if (e?.isIntersecting) {
        i = 0;
        eff = false;
        tic();
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(to);
    };
  }, []);
  return (
    <div className="ss-lien" ref={ref}>
      <div className="ss-url" dir="ltr">
        <I icon={Link2} size={16} />
        <span>
          salondz.com/{txt}
          <i className="ss-curs" />
        </span>
      </div>
      <div className="ss-reseaux">
        <span style={v({ '--i': 0 })}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="2" y="2" width="20" height="20" rx="6" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="17.5" cy="6.5" r="1.3" fill="currentColor" />
          </svg>
          Instagram
        </span>
        <span style={v({ '--i': 1 })}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path fill="currentColor" d="M16.6 5.8A4.3 4.3 0 0 1 15.6 3h-3.2v12.4a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.6a5.8 5.8 0 1 0 5 5.8V9a7.3 7.3 0 0 0 4.3 1.4V7.2a4.3 4.3 0 0 1-3.3-1.4" />
          </svg>
          TikTok
        </span>
        <span style={v({ '--i': 2 })}>
          <I icon={QrCode} size={15} />
          {t('QR code')}
        </span>
      </div>
    </div>
  );
}

function Bx({ cls = '', d = 0, titre, gris, children }: { cls?: string; d?: number; titre: string; gris: string; children: ReactNode }) {
  return (
    <article className={`ss-bx ${cls}`} data-r data-bx style={v({ '--d': `${d}ms` })}>
      <h3>
        {titre}
        <br />
        <span>{gris}</span>
      </h3>
      <div className="ss-vue">{children}</div>
    </article>
  );
}

const METIERS_1: [string, string][] = [['ongles', 'Onglerie'], ['cils', 'Cils'], ['coiffure', 'Coiffure'], ['henne', 'Henné'], ['maquillage', 'Maquillage'], ['sourcils', 'Sourcils']];
const METIERS_2: [string, string][] = [['nail-art', 'Nail art'], ['soin-visage', 'Soin du visage'], ['femmes-brushing', 'Brushing'], ['hommes-barbe', 'Barbier'], ['h-salon', 'Coiffure homme'], ['coiffure-ciseaux', 'Coupe']];
function Rail({ liste, inv = false }: { liste: [string, string][]; inv?: boolean }) {
  const deux = [...liste, ...liste];
  return (
    <div className={`ss-rail${inv ? ' inv' : ''}`}>
      {deux.map(([f, n], i) => (
        <div key={i} className="ss-met" aria-hidden={i >= liste.length}>
          <img src={`/site/${f}.webp`} alt="" loading="lazy" />
          <span>{t(n)}</span>
        </div>
      ))}
    </div>
  );
}

export function SiteSuite({ onPro, onClient }: { onPro: () => void; onClient: () => void }) {
  const racine = useRef<HTMLDivElement>(null);
  const [collant, setCollant] = useState(false);

  // Apparitions, parallaxe, fil du parcours, inclinaison 3D, barre collante.
  useEffect(() => {
    const el = racine.current;
    if (!el) return;
    const reduit = calme();
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')),
      { threshold: 0.18, rootMargin: '0px 0px -6% 0px' },
    );
    el.querySelectorAll('[data-r]').forEach((x) => (reduit ? x.classList.add('in') : io.observe(x)));

    const prog = el.querySelector<HTMLElement>('.ss-prog');
    const trio = el.querySelector<HTMLElement>('.ss-trio');
    const fil = el.querySelector<HTMLElement>('.ss-fil');
    const pan = el.querySelector<HTMLElement>('.ss-panneau');
    const fph = el.querySelector<HTMLElement>('.ss-fphoto');
    let tk = false;
    const surDefile = () => {
      tk = false;
      const y = window.scrollY;
      const H = window.innerHeight;
      const max = document.documentElement.scrollHeight - H;
      const debut = el.getBoundingClientRect().top + y;
      setCollant(y > debut - H * 0.4 && y < max - 260);
      if (prog) prog.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
      if (reduit) return;
      if (trio && fil) {
        const r = trio.getBoundingClientRect();
        fil.style.setProperty('--p', String(Math.max(0, Math.min(1, (H - r.top) / (r.height + H * 0.4)))));
      }
      if (pan) pan.style.setProperty('--py', `${(pan.getBoundingClientRect().top - H / 2) * -0.06}px`);
      if (fph) fph.style.transform = `scale(1.15) translateY(${(fph.getBoundingClientRect().top - H / 2) * -0.08}px)`;
    };
    const onScroll = () => {
      if (!tk) {
        tk = true;
        requestAnimationFrame(surDefile);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    surDefile();

    const nettoyer: (() => void)[] = [];
    if (!reduit) {
      el.querySelectorAll<HTMLElement>('[data-tilt]').forEach((ph) => {
        const zone = (ph.closest('.ss-scene, .ss-slot') as HTMLElement) ?? ph;
        const bouge = (e: PointerEvent) => {
          if (e.pointerType === 'touch') return;
          const r = ph.getBoundingClientRect();
          const dx = (e.clientX - r.left) / r.width - 0.5;
          const dy = (e.clientY - r.top) / r.height - 0.5;
          ph.style.transform = `perspective(1200px) rotateY(${dx * 14}deg) rotateX(${dy * -10}deg)`;
        };
        const sort = () => (ph.style.transform = '');
        zone.addEventListener('pointermove', bouge);
        zone.addEventListener('pointerleave', sort);
        nettoyer.push(() => {
          zone.removeEventListener('pointermove', bouge);
          zone.removeEventListener('pointerleave', sort);
        });
      });
      if (matchMedia('(hover: hover)').matches)
        el.querySelectorAll<HTMLElement>('[data-bx], [data-mag]').forEach((b) => {
          const mag = b.hasAttribute('data-mag');
          const bouge = (e: PointerEvent) => {
            const r = b.getBoundingClientRect();
            const dx = (e.clientX - r.left) / r.width - 0.5;
            const dy = (e.clientY - r.top) / r.height - 0.5;
            b.style.transform = mag
              ? `translate(${dx * r.width * 0.12}px, ${dy * r.height * 0.25}px)`
              : `perspective(1000px) rotateY(${dx * 6}deg) rotateX(${dy * -6}deg) translateY(-4px)`;
          };
          const sort = () => (b.style.transform = '');
          b.addEventListener('pointermove', bouge);
          b.addEventListener('pointerleave', sort);
          nettoyer.push(() => {
            b.removeEventListener('pointermove', bouge);
            b.removeEventListener('pointerleave', sort);
          });
        });
    }
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      nettoyer.forEach((f) => f());
    };
  }, []);

  return (
    <div className="ss" ref={racine}>
      <div className="ss-prog" aria-hidden />

      {/* CHIFFRES */}
      <section className="ss-b" id="chiffres">
        <div className="ss-panneau" data-r>
          <Tete k={t('Salon DZ en chiffres')} t1={t('Ça réserve.')} t2={t('Tous les jours.')} debut />
          <div className="ss-grille">
            <div className="ss-n big">
              <span className="ss-n-ic">
                <I icon={CalendarDays} size={17} />
              </span>
              <span className="ss-v" dir="ltr">
                <sup>+</sup>
                <Compteur fin={CHIFFRES.rdv} />
              </span>
              <span className="ss-l">{t('rendez-vous pris sur Salon DZ')}</span>
              <span className="ss-fl">
                <I icon={TrendingUp} size={14} />
                {t('En hausse chaque semaine')}
              </span>
            </div>
            <div className="ss-n">
              <span className="ss-n-ic">
                <I icon={Users} size={17} />
              </span>
              <div className="ss-monte" aria-hidden>
                {[22, 30, 38, 52, 66, 100].map((h, i) => (
                  <i key={i} style={v({ '--i': i, '--h': `${h}%` })} />
                ))}
              </div>
              <span className="ss-l">{t('+ de clientes chaque semaine')}</span>
            </div>
            <div className="ss-n">
              <span className="ss-n-ic">
                <I icon={Store} size={17} />
              </span>
              <span className="ss-v">
                <Compteur fin={CHIFFRES.salons} />
              </span>
              <span className="ss-l">{t('salons en ligne')}</span>
            </div>
            <div className="ss-n">
              <span className="ss-n-ic">
                <I icon={Star} size={17} />
              </span>
              <span className="ss-v" dir="ltr">
                <Compteur fin={CHIFFRES.note} dec={1} />
                <sup className="bas">/5</sup>
              </span>
              <span className="ss-etoiles" aria-label={t('Note moyenne')}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <svg key={i} viewBox="0 0 24 24" style={v({ '--i': i })} aria-hidden>
                    <path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z" />
                  </svg>
                ))}
              </span>
            </div>
            <div className="ss-n">
              <span className="ss-n-ic">
                <I icon={Clock} size={17} />
              </span>
              <span className="ss-v" dir="ltr">
                24<sup className="bas">h/24</sup>
              </span>
              <span className="ss-l">{t('réservations, même salon fermé')}</span>
            </div>
          </div>
        </div>
      </section>

      {/* FONCTIONNALITÉS PRO */}
      <section className="ss-b">
        <Tete k="Salon DZ Pro" t1={t('Tout votre salon,')} t2={t('dans la poche.')} />
        <Lecteur />
      </section>

      {/* PARCOURS CLIENTE */}
      <section className="ss-b">
        <Tete k={t('Côté clientes')} t1={t('Réserver en')} t2={t('trois touchers.')} />
        <div className="ss-trio" data-r>
          {(
            [
              ['/site/ecrans/c-salons.webp', t('Trouver')],
              ['/site/ecrans/c-salon.webp', t('Choisir')],
              ['/site/ecrans/c-quand.webp', t('Réserver')],
            ] as const
          ).map(([src, nom], i) => (
            <div key={src} className="ss-slot">
              <span className="ss-etape">
                <i>{i + 1}</i>
                {nom}
              </span>
              <div className="ss-ph" data-tilt>
                <Telephone src={src} />
              </div>
            </div>
          ))}
        </div>
        <div className="ss-fil" />
        <div className="ss-fil-t">
          <span>
            <I icon={Search} size={14} />
            {t('Salon')}
          </span>
          <span>
            <I icon={Clock} size={14} />
            {t('Heure')}
          </span>
          <span className="ok">
            <I icon={Check} size={14} />
            {t('Confirmé')}
          </span>
        </div>
      </section>

      {/* MÉTIERS */}
      <section className="ss-b plein">
        <Tete k={t('Tous les métiers de la beauté')} t1={t('Ongles, cils, coiffure,')} t2={t('henné, barbe…')} />
        <div className="ss-bande" data-r>
          <Rail liste={METIERS_1} />
          <Rail liste={METIERS_2} inv />
        </div>
      </section>

      {/* AUTOMATISMES */}
      <section className="ss-b">
        <Tete k={t('Ce qui tourne pour vous')} t1={t('Automatique.')} t2={t('Sans y penser.')} />
        <div className="ss-bento">
          <Bx cls="l" titre={t('Rappels envoyés')} gris={t('à votre place.')}>
            <div className="ss-lock">
              <div className="ss-heure" dir="ltr">
                13:30
              </div>
              <Notif className="ss-boucle" style={v({ '--d': '0s' })} titre={t('Rappel')} ligne={t('Votre rendez-vous est dans 1 h.')} heure="13:30" />
              <Notif className="ss-boucle" style={v({ '--d': '.5s' })} titre={t('Rappel')} ligne={t('Votre rendez-vous est dans 30 min.')} heure="14:00" />
            </div>
          </Bx>
          <Bx cls="l" d={100} titre={t('Jamais deux clientes')} gris={t('sur le même créneau.')}>
            <div className="ss-cren-b">
              <div className="ss-cren" dir="ltr">
                {['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30', '15:00'].map((h, i) => (
                  <span key={h} className={`ss-cr${[0, 2, 3, 7].includes(i) ? ' pris' : ''}${i === 5 ? ' vise' : ''}`}>
                    {h}
                    {i === 5 && <I icon={Pointer} size={26} className="ss-doigt" />}
                  </span>
                ))}
              </div>
              <span className="ss-dbl">
                <I icon={Check} size={14} />
                {t('Créneau bloqué pour les autres')}
              </span>
            </div>
          </Bx>
          <Bx titre={t('Versement')} gris="BaridiMob.">
            <Versement />
          </Bx>
          <Bx d={100} titre={t('Fidélité')} gris={t('qui fait revenir.')}>
            <Fidelite />
          </Bx>
          <Bx d={200} titre={t('Dans Apple')} gris="Wallet.">
            <div className="ss-wal" aria-hidden>
              <div className="ss-wc c2">
                <img src="/logo/salondz-blanc.svg" alt="" />
              </div>
              <div className="ss-wc c1">
                <div className="ss-wc-h">
                  <img src="/logo/salondz.svg" alt="" />
                  <small>{t('Carte fidélité')}</small>
                </div>
                <b>
                  {t('Votre salon')} <span dir="ltr">−20 %</span>
                </b>
                <div className="ss-wc-t">
                  {[1, 1, 1, 0, 0].map((x, i) => (
                    <i key={i} className={x ? '' : 'v'}>
                      {x ? <I icon={Check} size={11} strokeWidth={3} /> : null}
                    </i>
                  ))}
                </div>
              </div>
              <div className="ss-poche" />
            </div>
          </Bx>
          <Bx cls="xl encre" titre={t('Le bilan de votre journée,')} gris={t('chaque soir.')}>
            <div className="ss-bil">
              <Notif titre={t('Félicitations pour votre journée')} ligne={t('Vos rendez-vous du jour, dont ceux réservés sur Salon DZ.')} heure="20:30" />
              <div className="ss-barres" aria-hidden>
                {[34, 48, 40, 62, 55, 78, 96].map((h, i) => (
                  <i key={i} style={v({ '--i': i, '--h': `${h}%` })} />
                ))}
              </div>
              <div className="ss-jours" aria-hidden>
                {['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'].map((j) => (
                  <span key={j}>{t(j)}</span>
                ))}
              </div>
            </div>
          </Bx>
          <Bx d={100} titre={t('Votre lien,')} gris={t('partout.')}>
            <Lien />
          </Bx>
        </div>
      </section>

      {/* EN 3 MINUTES */}
      <section className="ss-b">
        <Tete k={t('Pour les professionnels')} t1={t('En ligne')} t2={t('en 3 minutes.')} />
        <div className="ss-trois">
          {(
            [
              [t('Créez votre espace'), t('Nom, numéro, e-mail.'), Clock, t('30 s')],
              [t('Choisissez votre métier'), t('Prestations déjà remplies, prix modifiables.'), Clock, t('1 min')],
              [t('Partagez votre lien'), t('Les clientes réservent seules, 24h/24.'), Zap, t('Tout de suite')],
            ] as const
          ).map(([titre, sous, ic, temps], i) => (
            <div key={titre} className="ss-tr" data-r style={v({ '--d': `${i * 120}ms` })}>
              <span className="ss-num">{i + 1}</span>
              <div>
                <b>{titre}</b>
                <small>{sous}</small>
              </div>
              <span className="ss-temps">
                <I icon={ic} size={14} />
                {temps}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* APPEL FINAL */}
      <section className="ss-b haut">
        <div className="ss-final" data-r>
          <div className="ss-fphoto" />
          <div className="ss-voile" />
          <span className="vt-k">Salon DZ Pro</span>
          <h2 className="ss-t grand">
            <span>{t('Vos clientes réservent seules.')}</span>
            <span className="g">{t('Vous, vous posez.')}</span>
          </h2>
          <div className="ss-boutons">
            <button type="button" className="ss-btn blanc" data-mag onClick={onPro}>
              <I icon={Store} size={19} />
              {t('Créer mon espace gratuit')}
            </button>
            <button type="button" className="ss-btn verre" data-mag onClick={onClient}>
              <I icon={Search} size={19} />
              {t('Trouver un salon')}
            </button>
          </div>
          <span className="ss-cadeau">
            <I icon={Gift} size={16} />
            {t('3 mois de Max offerts')}
          </span>
        </div>
      </section>

      <footer className="ss-pied">
        <img src="/logo/salondz.svg" alt="Salon DZ" />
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

      <nav className={`ss-collant${collant ? ' on' : ''}`} aria-hidden={!collant}>
        <button type="button" className="p" onClick={onPro} tabIndex={collant ? 0 : -1}>
          <I icon={Store} size={17} />
          {t('Je suis pro')}
        </button>
        <button type="button" className="c" onClick={onClient} tabIndex={collant ? 0 : -1}>
          <I icon={Search} size={17} />
          {t('Réserver')}
        </button>
      </nav>
    </div>
  );
}
