/**
 * `salondz.com` — PAGE PRINCIPALE (10 déc. 2026, demande du propriétaire, d'après ses captures de
 * référence : écran d'application minimaliste, grand titre aux pastilles, deux boutons ; offres en cartes
 * empilées). Une seule cible : le PROFESSIONNEL. Différente des concurrents : on vend, on rassure, on
 * montre les logos que tout le monde connaît ici (Instagram, WhatsApp, BaridiMob).
 *
 *   1. premier écran : grand titre avec les logos dans la phrase, « Créer mon espace gratuit »,
 *      « J'ai déjà un compte », « Je suis client » en lien ;
 *   2. « Tout votre salon » : la vitrine animée (`BenefitsStage`) ;
 *   3. « Les demandes arrivent, même la nuit » ;
 *   4. les offres, en cartes (prix DU SERVEUR, « Populaire » sur Pro, aucun essai affiché) ;
 *   5. questions fréquentes (réponses VRAIES), dernier appel, pied de page.
 * Téléphone : barre « Créer mon espace gratuit » sous le pouce dès que le bouton du haut sort de l'écran.
 * Sites vitrines conservés : `/home` (clientes), `/professionnels`. Mesure : `landing_page_view`,
 * `professional_cta_click`, `client_cta_click`. Styles : `site.css` (`.sx-*`) + `portes.css` (`.lp-*`).
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, Check, Link2, Plus, X } from 'lucide-react';
import { formatDA, supportWhatsAppUrl } from '@salondz/constants';
import { BenefitsStage } from '@/components/BenefitsStage';
import { InstagramLogo, WhatsAppLogo } from '@/components/BrandIcons';
import { BaridiMobLogo } from '@/components/LogosDZ';
import { useOffres } from '@/components/Plans';
import { Phone, SiteFooter, SiteNav } from '@/components/SiteKit';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { etape } from '@/lib/audience';
import { useReveal } from '@/lib/reveal';
import { t } from '@/i18n';

// Droit au choix Google / e-mail : la page principale EST la présentation (pas de doublon avec /pro/commencer).
const CREER = '/pro/acces/creer?next=%2Fpro';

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
  useEffect(() => etape('landing_page_view'), []);
  const { plans, promo } = useOffres();

  // Barre du bas sur téléphone : visible quand le bouton du haut ET le dernier appel sont hors écran.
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
  const client = () => etape('client_cta_click');

  return (
    <div className="sx lp">
      <SiteNav
        home="/"
        links={
          <>
            <a href="#gains">{t('Ce que vous gagnez')}</a>
            <a href="#offres">{t('Offres')}</a>
            <a href="#faq">{t('Questions')}</a>
            <Link to="/home" onClick={client}>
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

      {/* ------------------------------------------------------------------ 1. Premier écran */}
      <header className="lp-app">
        <div className="sx-w lp-app-g">
          <div className="lp-app-t">
            <h1 data-reveal className="lp-grand">
              <span className="lp-nw">
                {t('Un lien')}{' '}
                <span className="lp-puce">
                  <InstagramLogo size={34} />
                </span>
              </span>{' '}
              <em>{t('et vos clientes')}</em>{' '}
              <span className="lp-nw">
                {t('réservent')}{' '}
                <span className="lp-puce">
                  <WhatsAppLogo size={34} />
                </span>
              </span>{' '}
              {t('seules.')}
            </h1>
            <p data-reveal style={{ ['--d' as string]: '80ms' }} className="lp-marques">
              <span>
                <BaridiMobLogo size={28} />
                {t('Acompte BaridiMob')}
              </span>
              <span>
                <WhatsAppLogo size={18} />
                {t('Rappels WhatsApp')}
              </span>
              <span>
                <InstagramLogo size={18} />
                {t('Lien Instagram')}
              </span>
            </p>

            <div className="lp-app-b">
              <Link data-reveal style={{ ['--d' as string]: '120ms' }} ref={ctaHaut} to={CREER} className="lp-pill" onClick={pro}>
                <I icon={ICONE.creerEspace} size={18} />
                {t('Créer mon espace gratuit')}
              </Link>
              <Link data-reveal style={{ ['--d' as string]: '180ms' }} to="/pro/acces" className="lp-pill g">
                {t('J’ai déjà un compte')}
              </Link>
              <p data-reveal style={{ ['--d' as string]: '240ms' }} className="lp-app-n">
                {t('Gratuit pour commencer · Sans carte bancaire')}
              </p>
              <Link data-reveal style={{ ['--d' as string]: '280ms' }} to="/home" className="lp-client" onClick={client}>
                {t('Je suis client')}
                <I icon={ArrowRight} size={15} className="rtl:-scale-x-100" />
              </Link>
            </div>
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

      {/* ------------------------------------------------------------------ 2. Tout votre salon */}
      <section id="gains" className="sx-sec soft lp-sec">
        <div className="sx-w lp-esp">
          <div>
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
          </div>
          <div data-reveal style={{ ['--d' as string]: '100ms' }} className="lp-esp-v">
            <BenefitsStage />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ 3. La nuit */}
      <section className="lp-nuit">
        <div className="sx-w lp-nuit-g">
          <div>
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

      {/* ------------------------------------------------------------------ 4. Offres (prix du serveur) */}
      <section id="offres" className="sx-sec lp-sec">
        <div className="sx-w lp-of-w">
          <h2 data-reveal className="sx-h2">
            {t('Choisissez')} <em>{t('votre offre.')}</em>
          </h2>
          <div className="lp-of">
            {plans.map((p, i) => {
              const prix = promo ? p.promo : p.price;
              const pop = p.id === 'pro';
              return (
                <article key={p.id} data-reveal style={{ ['--d' as string]: `${i * 70}ms` }} className={`lp-of-c${pop ? ' on' : ''}`}>
                  <div className="lp-of-h">
                    <b>{t(p.name)}</b>
                    {pop && <span className="lp-of-pop">{t('Populaire')}</span>}
                  </div>
                  <p className="lp-of-p">
                    {p.price === 0 ? (
                      t('Gratuit')
                    ) : (
                      <>
                        <span dir="ltr">{formatDA(prix)}</span> <small>{t('/ mois')}</small>
                        {promo && prix !== p.price && (
                          <s dir="ltr" className="lp-of-s">
                            {formatDA(p.price)}
                          </s>
                        )}
                      </>
                    )}
                  </p>
                  <p className="lp-of-d">{t(p.tagline)}</p>
                </article>
              );
            })}
          </div>
          <Link data-reveal to={CREER} className="lp-pill lp-of-b" onClick={pro}>
            {t('Commencer gratuitement')}
          </Link>
          <p data-reveal className="lp-of-pay">
            <BaridiMobLogo size={22} />
            {t('Paiement par BaridiMob ou CCP. Les clientes ne paient jamais.')}
          </p>
        </div>
      </section>

      {/* ------------------------------------------------------------------ 5. Questions */}
      <section id="faq" className="sx-sec soft lp-sec">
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

      {/* ------------------------------------------------------------------ Dernier appel */}
      <section ref={fin} className="lp-fin">
        <div className="sx-w">
          <h2 data-reveal className="sx-h2">
            {t('Votre lien de réservation')} <em>{t('vous attend.')}</em>
          </h2>
          <p data-reveal style={{ ['--d' as string]: '60ms' }} className="sx-lead">
            {t('Quelques minutes, gratuit, sans carte bancaire.')}
          </p>
          <div data-reveal style={{ ['--d' as string]: '120ms' }} className="lp-cta">
            <Link to={CREER} className="lp-pill w" onClick={pro}>
              <I icon={ICONE.creerEspace} size={18} />
              {t('Créer mon espace gratuit')}
            </Link>
            <a href={supportWhatsAppUrl(t('Bonjour, j’ai une question sur Salon DZ Pro.'))} target="_blank" rel="noopener noreferrer" className="lp-pill line">
              <WhatsAppLogo size={20} />
              {t('Une question ? WhatsApp')}
            </a>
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
                <a href="#offres">{t('Offres')}</a>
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

      <div className={`lp-barre${barre ? ' on' : ''}`} aria-hidden={!barre}>
        <Link to={CREER} className="lp-pill" onClick={pro} tabIndex={barre ? 0 : -1}>
          <I icon={ICONE.creerEspace} size={18} />
          {t('Créer mon espace gratuit')}
        </Link>
      </div>
    </div>
  );
}
