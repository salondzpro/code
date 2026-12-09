/**
 * `salondz.com` — PAGE PRINCIPALE (10 déc. 2026, demande du propriétaire : « l'organisation du site
 * principal de mew3id, sans surcharger, avec l'ergonomie et le design de Salon DZ, en expert commercial »).
 *
 * Une seule cible : le PROFESSIONNEL. Ordre des sections (repris de mew3id, organisation seulement) :
 *   1. accroche + « Créer mon espace gratuit » (+ « Je suis client » en second) + trois garanties ;
 *   2. « 01 · votre lien » : Instagram, WhatsApp, QR code en vitrine ;
 *   3. « les demandes arrivent, même la nuit » (vrai écran des Demandes) ;
 *   4. « 02 · pour qui » : les métiers ;
 *   5. « 03 · votre espace » : la vitrine animée des avantages (`BenefitsStage`) ;
 *   6. questions fréquentes (réponses VRAIES, aucune promesse inventée, aucun avis inventé) ;
 *   7. dernier appel, puis le pied de page en colonnes.
 * Sur téléphone, une barre « Créer mon espace gratuit » reste en bas dès que le bouton de l'accroche
 * sort de l'écran (le pouce n'a jamais à remonter). Les sites vitrines restent : `/home` (clientes) et
 * `/professionnels` (offres détaillées). Mesure : `landing_page_view`, `professional_cta_click`,
 * `client_cta_click`. Les paramètres de campagne restent dans l'adresse (`lib/acquisition.ts`).
 * Styles : `styles/site.css` (`.sx-*`) + `styles/portes.css` (`.lp-*`).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check, Instagram, Link2, Plus, QrCode, X } from 'lucide-react';
import { BenefitsStage } from '@/components/BenefitsStage';
import { WhatsAppLogo } from '@/components/BrandIcons';
import { Phone, SiteFooter, SiteNav } from '@/components/SiteKit';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { etape } from '@/lib/audience';
import { useReveal } from '@/lib/reveal';
import { t } from '@/i18n';

const CREER = '/pro/commencer';

const METIERS = ['Onglerie', 'Coiffure', 'Cils et sourcils', 'Esthétique', 'Maquillage', 'Barbier'];

const QUESTIONS: { q: string; r: string }[] = [
  {
    q: 'C’est vraiment gratuit ?',
    r: 'Oui. L’offre Gratuit garde les réservations illimitées, sans carte bancaire. Les offres Pro et Max ajoutent l’acompte, la fidélité, les promotions et l’équipe, quand vous le voulez.',
  },
  {
    q: 'Mes clientes doivent-elles installer une application ?',
    r: 'Non. Elles réservent sur votre lien, depuis leur téléphone. L’application Salon DZ est en plus, pour celles qui la veulent.',
  },
  {
    q: 'Et les clientes qui ne viennent pas ?',
    r: 'Elles reçoivent un rappel automatique 1 h puis 30 min avant. Avec l’offre Pro, vous pouvez aussi demander un acompte par CCP ou BaridiMob, à tout le monde ou seulement aux nouvelles clientes.',
  },
  {
    q: 'J’ai déjà mon carnet et mes habitudes.',
    r: 'Gardez-les. Vous ajoutez vous-même les rendez-vous pris par téléphone : Salon DZ s’ajoute à ce que vous faites déjà, il ne remplace rien.',
  },
  {
    q: 'Je travaille en équipe.',
    r: 'L’offre Max gère jusqu’à 8 personnes, chacune avec son agenda.',
  },
  {
    q: 'Comment commencer ?',
    r: 'Créez votre espace et choisissez votre métier : vos premières prestations sont déjà remplies. Votre lien est prêt en quelques minutes, sur téléphone comme sur ordinateur.',
  },
];

export function Portes() {
  useReveal();
  // Vue de l'adresse officielle : la même étape qu'avait `/app`, l'entonnoir de /admin/statistiques suit.
  useEffect(() => etape('landing_page_view'), []);

  // Barre du bas sur téléphone : visible quand le bouton de l'accroche ET le dernier appel sont hors écran.
  const ctaHaut = useRef<HTMLAnchorElement>(null);
  const fin = useRef<HTMLElement>(null);
  const [barre, setBarre] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const vus = new Map<Element, boolean>();
    const obs = new IntersectionObserver((entrees) => {
      for (const e of entrees) vus.set(e.target, e.isIntersecting);
      setBarre(![...vus.values()].some(Boolean));
    });
    for (const el of [ctaHaut.current, fin.current]) if (el) obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const pro = () => etape('professional_cta_click');

  return (
    <div className="sx lp">
      <SiteNav
        home="/"
        links={
          <>
            <a href="#lien">{t('Comment ça marche')}</a>
            <a href="#metiers">{t('Métiers')}</a>
            <a href="#faq">{t('Questions')}</a>
            <Link to="/home" onClick={() => etape('client_cta_click')}>
              {t('Je suis client')}
            </Link>
          </>
        }
        action={
          <Link to="/pro/acces" className="sx-btn ink sm">
            <I icon={ICONE.seConnecter} size={16} className="rtl:-scale-x-100 lp-nav-i" />
            {t('Connexion')}
          </Link>
        }
      />

      {/* ------------------------------------------------------------------ 1. Accroche */}
      <header className="lp-hero">
        <div className="sx-w lp-hero-g">
          <div className="lp-hero-t">
            <p data-reveal className="lp-k">
              {t('Ongleries · Coiffeuses · Esthéticiennes · Barbiers')}
            </p>
            <h1 data-reveal style={{ ['--d' as string]: '60ms' }} className="sx-h1">
              {t('Vos clientes réservent seules.')} <em>{t('Même la nuit.')}</em>
            </h1>
            <p data-reveal style={{ ['--d' as string]: '120ms' }} className="sx-lead">
              {t('Un lien dans votre bio : elles choisissent l’heure, vous recevez la demande. Sans appels, sans messages.')}
            </p>
            <div data-reveal style={{ ['--d' as string]: '180ms' }} className="lp-cta">
              <Link ref={ctaHaut} to={CREER} className="sx-btn ink lp-big" onClick={pro}>
                <I icon={ICONE.creerEspace} size={18} />
                {t('Créer mon espace gratuit')}
                <I icon={ArrowRight} size={18} className="rtl:-scale-x-100" />
              </Link>
              <Link to="/home" className="sx-btn soft lp-big" onClick={() => etape('client_cta_click')}>
                <I icon={ICONE.explorer} size={18} />
                {t('Je suis client')}
              </Link>
            </div>
            <ul data-reveal style={{ ['--d' as string]: '240ms' }} className="lp-gar">
              {['Gratuit pour commencer', 'Sans carte bancaire', 'Vous gardez vos habitudes'].map((g) => (
                <li key={g}>
                  <I icon={Check} size={15} strokeWidth={2.4} />
                  {t(g)}
                </li>
              ))}
            </ul>
          </div>

          <div data-reveal style={{ ['--d' as string]: '120ms' }} className="lp-hero-v" aria-hidden>
            <Phone src="pro-agenda" />
            <div className="lp-flot lp-flot-1">
              <span className="lp-flot-i ok">
                <I icon={Check} size={14} strokeWidth={2.6} />
              </span>
              <span>
                <b>{t('Nouvelle réservation')}</b>
                <small>{t('Amina · Pose gel · 14:00')}</small>
              </span>
            </div>
            <div className="lp-flot lp-flot-2" dir="ltr">
              <I icon={Link2} size={15} />
              salondz.com/votre-salon
            </div>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------------ 2. Votre lien */}
      <section id="lien" className="sx-sec lp-sec">
        <div className="sx-w">
          <p data-reveal className="lp-n">
            01 · {t('Votre lien')}
          </p>
          <h2 data-reveal className="sx-h2">
            {t('Un lien,')} <em>{t('partout où sont vos clientes.')}</em>
          </h2>
          <div className="lp-3">
            {[
              { ic: <I icon={Instagram} size={22} />, c: 'rose', titre: 'Dans votre bio Instagram', texte: 'Elles touchent le lien et choisissent l’heure. Vous n’avez rien à répondre.' },
              { ic: <WhatsAppLogo size={22} />, c: 'vert', titre: 'Sur WhatsApp', texte: 'Envoyez votre lien au lieu de répondre à chaque « c’est libre quand ? ».' },
              { ic: <I icon={QrCode} size={22} />, c: 'bleu', titre: 'En vitrine', texte: 'Une affiche avec votre QR code, prête à imprimer. Elles scannent, elles réservent.' },
            ].map((x, i) => (
              <article key={x.titre} data-reveal style={{ ['--d' as string]: `${i * 80}ms` }} className={`lp-carte pt-c-${x.c}`}>
                <span className="lp-carte-n" dir="ltr">
                  0{i + 1}
                </span>
                <span className="lp-carte-i">{x.ic}</span>
                <h3 className="sx-h3">{t(x.titre)}</h3>
                <p>{t(x.texte)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ 3. La nuit */}
      <section className="lp-nuit">
        <div className="sx-w lp-nuit-g">
          <div>
            <p data-reveal className="lp-n clair" dir="auto">
              {t('Vendredi · 02:07')}
            </p>
            <h2 data-reveal className="sx-h2">
              {t('Les demandes arrivent,')} <em>{t('même la nuit.')}</em>
            </h2>
            <p data-reveal style={{ ['--d' as string]: '80ms' }} className="sx-lead">
              {t('Vous dormez, votre lien travaille. Le matin, vous acceptez ou refusez d’un geste.')}
            </p>
          </div>
          <div className="lp-notifs" aria-hidden>
            {[
              ['23:48', 'Amina', 'Pose gel · Sam. 14:00'],
              ['01:15', 'Yasmine', 'Brushing · Sam. 10:30'],
              ['02:07', 'Lynda', 'Cils · Dim. 16:00'],
            ].map(([h, nom, quoi], i) => (
              <div key={h} data-reveal style={{ ['--d' as string]: `${120 + i * 140}ms` }} className="lp-notif">
                <span className="lp-notif-h" dir="ltr">
                  {h}
                </span>
                <span className="lp-notif-t">
                  <b>{nom}</b>
                  <small>{t(quoi!)}</small>
                </span>
                <span className="lp-notif-ok">
                  <I icon={Check} size={16} strokeWidth={2.4} />
                </span>
                <span className="lp-notif-no">
                  <I icon={X} size={15} strokeWidth={2.2} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ 4. Pour qui */}
      <section id="metiers" className="sx-sec lp-sec">
        <div className="sx-w">
          <p data-reveal className="lp-n">
            02 · {t('Pour qui ?')}
          </p>
          <h2 data-reveal className="sx-h2">
            {t('Fait pour votre métier,')} <em>{t('seule ou en équipe.')}</em>
          </h2>
          <div data-reveal style={{ ['--d' as string]: '80ms' }} className="lp-chips">
            {METIERS.map((m) => (
              <Link key={m} to={CREER} onClick={pro}>
                {t(m)}
                <I icon={ArrowRight} size={15} className="rtl:-scale-x-100" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ 5. Votre espace */}
      <section className="sx-sec soft lp-sec">
        <div className="sx-w lp-esp">
          <div>
            <p data-reveal className="lp-n">
              03 · {t('Votre espace')}
            </p>
            <h2 data-reveal className="sx-h2">
              {t('Tout votre salon,')} <em>{t('dans votre poche.')}</em>
            </h2>
            <ul data-reveal style={{ ['--d' as string]: '80ms' }} className="lp-liste">
              {['Votre agenda du jour, de la semaine, du mois', 'Les demandes à accepter d’un geste', 'Vos clientes, leur numéro et leur historique', 'Un agenda par personne si vous êtes plusieurs'].map((p) => (
                <li key={p}>
                  <I icon={Check} size={17} strokeWidth={2.2} />
                  {t(p)}
                </li>
              ))}
            </ul>
            <p data-reveal style={{ ['--d' as string]: '120ms' }} className="lp-offres">
              {t('Gratuit pour commencer. Pro et Max quand vous voulez.')} <Link to="/professionnels#offres">{t('Voir les offres')}</Link>
            </p>
          </div>
          <div data-reveal style={{ ['--d' as string]: '100ms' }} className="lp-esp-v">
            <BenefitsStage />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ 6. Questions */}
      <section id="faq" className="sx-sec lp-sec">
        <div className="sx-w lp-faq-w">
          <h2 data-reveal className="sx-h2">
            {t('Questions')} <em>{t('fréquentes.')}</em>
          </h2>
          <div className="lp-faq">
            {QUESTIONS.map((x) => (
              <details key={x.q} data-reveal>
                <summary>
                  {t(x.q)}
                  <I icon={Plus} size={18} />
                </summary>
                <p>{t(x.r)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ 7. Dernier appel */}
      <section ref={fin} className="lp-fin">
        <div className="sx-w">
          <h2 data-reveal className="sx-h2">
            {t('Votre lien de réservation')} <em>{t('vous attend.')}</em>
          </h2>
          <p data-reveal style={{ ['--d' as string]: '60ms' }} className="sx-lead">
            {t('Quelques minutes, gratuit, sans carte bancaire.')}
          </p>
          <div data-reveal style={{ ['--d' as string]: '120ms' }} className="lp-cta">
            <Link to={CREER} className="sx-btn white lp-big" onClick={pro}>
              <I icon={ICONE.creerEspace} size={18} />
              {t('Créer mon espace gratuit')}
              <I icon={ArrowRight} size={18} className="rtl:-scale-x-100" />
            </Link>
            <Link to={CREER} className="sx-btn line lp-big">
              <I icon={ICONE.apercu} size={18} />
              {t('Démonstration Test')}
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter
        colonnes={[
          {
            titre: 'Professionnels',
            liens: (
              <>
                <Link to={CREER}>{t('Créer mon espace')}</Link>
                <Link to="/pro/acces">{t('Se connecter')}</Link>
                <Link to="/professionnels#offres">{t('Offres')}</Link>
                <Link to="/professionnels">{t('Salon DZ Pro')}</Link>
              </>
            ),
          },
          {
            titre: 'Clientes',
            liens: (
              <>
                <Link to="/home">{t('Je suis client')}</Link>
                <Link to="/salons">{t('Trouver un salon')}</Link>
              </>
            ),
          },
          {
            titre: 'Salon DZ',
            liens: (
              <>
                <Link to="/aide">{t('Aide')}</Link>
                <Link to="/cgu">{t('CGU')}</Link>
                <Link to="/confidentialite">{t('Confidentialité')}</Link>
                <Link to="/mentions-legales">{t('Mentions légales')}</Link>
              </>
            ),
          },
        ]}
      />

      {/* Téléphone : le bouton reste sous le pouce. */}
      <div className={`lp-barre${barre ? ' on' : ''}`} aria-hidden={!barre}>
        <Link to={CREER} className="sx-btn ink lp-big" onClick={pro} tabIndex={barre ? 0 : -1}>
          <I icon={ICONE.creerEspace} size={18} />
          {t('Créer mon espace gratuit')}
        </Link>
      </div>
    </div>
  );
}
