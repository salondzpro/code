/**
 * `/professionnels` — PAGE D'ACCUEIL DU SITE PROFESSIONNEL. Refaite le 8 déc. 2026 d'après la
 * maquette validée par le propriétaire : ouverture sombre sur une vraie pose french (photo floutée
 * en fond, nette dessus), slogan des ongleristes, offre d'essai en CARTE (« 3 mois de Max
 * offerts » n'est plus une simple étiquette), métiers avec l'onglerie en tête, quatre gestes avec
 * de vrais écrans, offres aux prix DU SERVEUR (réglés dans l'administration, `useOffres`).
 *
 * Sur le WEB, la porte pro (`/pro/bienvenue`) mène ici ; dans l'APPLICATION, l'ouverture pro reste
 * `pages/pro/Welcome.tsx`. Styles : `styles/site.css`.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Check } from 'lucide-react';
import { DEMO_ACCOUNTS, formatDA, supportWhatsAppUrl } from '@salondz/constants';
import { useAuth } from '@/lib/auth';
import { writeAuthFlow } from '@/lib/authFlow';
import { useReveal } from '@/lib/reveal';
import { StoreBadges } from '@/components/StoreBadges';
import { WhatsAppLogo } from '@/components/BrandIcons';
import { SupportWhatsApp, useOffres } from '@/components/Plans';
import { Phone, SiteFooter, SiteNav, photo } from '@/components/SiteKit';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { MARCHE } from '@/lib/flavor';
import { t } from '@/i18n';

const METIERS = [
  { nom: 'Ongleries', texte: 'Gel, semi-permanent, nail art', photo: 'pro-ongleries' },
  { nom: 'Coiffeuses', texte: 'Coupe, couleur, coiffure de mariée', photo: 'pro-coiffeuses' },
  { nom: 'Esthéticiennes', texte: 'Soins, épilation, cils, sourcils', photo: 'pro-estheticiennes' },
  { nom: 'Barbiers', texte: 'Coupe, dégradé, barbe', photo: 'hommes-barbe' },
];

/** Quatre gestes du quotidien, chacun montré par un vrai écran de l'espace pro. */
const GESTES = [
  { titre: 'Les réservations arrivent seules', points: ['Une notification à chaque demande', 'Accepter ou refuser d’un geste', 'Versement à la réservation par CCP'], ecran: 'pro-demandes' },
  { titre: 'Votre journée d’un coup d’œil', points: ['Jour, semaine, mois', 'Chaque statut dans sa couleur', 'Seule ou en équipe'], ecran: 'pro-agenda' },
  { titre: 'Votre lien sur Instagram', points: ['Votre lien de réservation dans votre bio', 'QR code et affiche à imprimer', 'D’où viennent vos clientes'], ecran: 'pro-mapage' },
  { titre: 'Moins de rendez-vous manqués', points: ['Rappel automatique 1 h et 30 min avant', 'WhatsApp, SMS ou appel en un geste', 'Fichier clientes avec l’historique'], ecran: 'pro-accueil' },
];

export function ProSite() {
  useReveal();
  const navigate = useNavigate();
  const { session, demoLogin } = useAuth();
  const { plans, promo, trialMonths } = useOffres();
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const demos = DEMO_ACCOUNTS.filter((a) => a.role === 'pro' && a.login);

  const ouvrirDemo = async (email: string) => {
    setBusy(email);
    try {
      writeAuthFlow({ role: 'pro', next: '/pro', identifier: email, channel: 'email' });
      await demoLogin(email);
      navigate('/connexion/retour?next=%2Fpro', { replace: true });
    } finally {
      setBusy(null);
    }
  };

  const entrer = session ? '/pro' : '/pro/acces';
  // « Créer mon espace » mène au FORMULAIRE d'inscription, pas à la connexion (audit du 22 nov. 2026).
  const creer = session ? '/pro' : '/pro/acces/creer';
  const creerLibelle = session ? t('Ouvrir mon espace') : t('Créer mon espace');

  return (
    <div className="sx sx-dark">
      <SiteNav
        pro
        home="/professionnels"
        links={
          <>
            <a href="#metiers">{t('Métiers')}</a>
            <a href="#outil">{t('L’outil')}</a>
            <a href="#offres">{t('Offres')}</a>
            <Link to="/">{t('Pour les clientes')}</Link>
          </>
        }
        action={
          <Link to={entrer} className="sx-btn white sm">
            <I icon={ICONE.seConnecter} size={16} className="rtl:-scale-x-100" />
            {session ? t('Mon espace') : t('Connexion')}
          </Link>
        }
      />

      {/* ------------------------------------------------------------------ Ouverture */}
      <header className="sx-phero">
        <img className="flou" src={photo('pro-french-flou')} alt="" aria-hidden />
        <div className="sx-w">
          <div>
            <h1 data-reveal className="sx-h1">
              {t('Vos clientes réservent seules.')}
              <br />
              <em>{t('Vous, vous posez.')}</em>
            </h1>
            <p data-reveal style={{ ['--d' as string]: '80ms' }} className="sx-lead">
              {t('Fini les messages pour un créneau : votre agenda se remplit en ligne, rappels compris.')}
            </p>
            <div data-reveal style={{ ['--d' as string]: '160ms' }} className="row">
              <Link to={creer} className="sx-btn white">
                <I icon={ICONE.creerEspace} size={18} />
                {creerLibelle}
              </Link>
              {!session && (
                <button type="button" className="sx-btn line" onClick={() => setDemo((v) => !v)} aria-expanded={demo}>
                  <I icon={ICONE.apercu} size={18} />
                  {t('Voir une démonstration')}
                </button>
              )}
            </div>
            {demo && !session && (
              <div className="sx-demos">
                {demos.map((a) => (
                  <button key={a.key} type="button" className="sx-btn line sm" disabled={busy !== null} onClick={() => void ouvrirDemo(a.email)}>
                    <I icon={ICONE.apercu} size={16} />
                    {busy === a.email ? t('Ouverture…') : a.key === 'hommes' ? t('Démonstration · Barbier') : t('Démonstration · Salon de beauté')}
                  </button>
                ))}
              </div>
            )}
            <p data-reveal style={{ ['--d' as string]: '240ms' }} className="sx-trades">
              <span>{t('Ongleries')}</span>
              <span>{t('Coiffeuses')}</span>
              <span>{t('Esthéticiennes')}</span>
              <span>{t('Cils et sourcils')}</span>
              <span>{t('Instituts')}</span>
              <span>{t('Barbiers')}</span>
            </p>
          </div>

          {/* La pose french, et l'essai offert posé dessus comme une carte. */}
          <div data-reveal style={{ ['--d' as string]: '120ms' }} className="sx-visu">
            <img src={photo('pro-french')} alt={t('Pose french')} fetchPriority="high" decoding="async" />
            <div className="sx-gift">
              <span className="nb" dir="ltr">
                {trialMonths}
              </span>
              <b>{t('mois de Max offerts')}</b>
              <small>{t('À l’inscription. Sans paiement, sans engagement.')}</small>
              <a href="#offres">
                {t('Voir les offres')}
                <I icon={ICONE.continuer} size={16} className="rtl:-scale-x-100" />
              </a>
            </div>
          </div>
        </div>
      </header>

      <main style={{ background: '#fff' }}>
        {/* ---------------------------------------------------------------- Métiers : l'onglerie d'abord */}
        <section id="metiers" className="sx-sec">
          <div className="sx-w">
            <div className="sx-hd">
              <h2 data-reveal className="sx-h2">
                {t('Fait pour')} <em>{t('votre métier.')}</em>
              </h2>
            </div>
            <div className="sx-for">
              {METIERS.map((m, i) => (
                <Link key={m.nom} data-reveal style={{ ['--d' as string]: `${i * 70}ms` }} to={creer}>
                  <img src={photo(m.photo)} alt="" loading="lazy" decoding="async" />
                  <b>{t(m.nom)}</b>
                  <small>{t(m.texte)}</small>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- L'outil, geste par geste */}
        <section id="outil" className="sx-sec" style={{ paddingTop: 0 }}>
          <div className="sx-w">
            <div className="sx-hd">
              <h2 data-reveal className="sx-h2">
                {t('Tout votre salon,')}
                <br />
                <em>{t('dans votre poche.')}</em>
              </h2>
            </div>
            {GESTES.map((g, i) => (
              <div key={g.ecran} className={`sx-feat${i % 2 ? ' inv' : ''}`}>
                <div data-reveal className="vis">
                  <Phone src={g.ecran} />
                </div>
                <div data-reveal style={{ ['--d' as string]: '80ms' }}>
                  <h3>{t(g.titre)}</h3>
                  <ul>
                    {g.points.map((p) => (
                      <li key={p}>
                        <I icon={Check} size={18} strokeWidth={2} />
                        {t(p)}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------------------------------------------------------- Offres : prix du serveur */}
        <section id="offres" className="sx-sec soft">
          <div className="sx-w">
            <div className="sx-hd">
              <h2 data-reveal className="sx-h2">
                {t('Gratuit pour démarrer.')}
                <br />
                <em>{t('Max offert {n} mois.', { n: trialMonths })}</em>
              </h2>
            </div>
            <div className="sx-plans">
              {plans.map((p, i) => {
                const prix = promo ? p.promo : p.price;
                const max = p.id === 'salon';
                const msg = t('Bonjour, je veux l’offre {offre} à {prix} par mois{salon}.', { offre: t(p.name), prix: formatDA(prix), salon: '' });
                return (
                  <article key={p.id} data-reveal style={{ ['--d' as string]: `${i * 80}ms` }} className={`sx-plan${max ? ' top' : ''}`}>
                    {max && (
                      <div className="bande">
                        <I icon={ICONE.essaiOffert} size={16} />
                        {t('{n} mois offerts à l’inscription', { n: trialMonths })}
                      </div>
                    )}
                    <h3>{t(p.name)}</h3>
                    <p className="for">{t(p.tagline)}</p>
                    <p className="pr">
                      <b dir="ltr">{formatDA(p.price === 0 ? 0 : prix)}</b>
                      <span>{t('/ mois')}</span>
                      {p.price > 0 && promo && <s dir="ltr">{formatDA(p.price)}</s>}
                    </p>
                    <ul>
                      {p.features.map((f) => (
                        <li key={f}>
                          <I icon={Check} size={16} strokeWidth={2.2} />
                          {t(f)}
                        </li>
                      ))}
                    </ul>
                    {p.id === 'free' ? (
                      <Link to={creer} className="sx-btn soft">
                        <I icon={ICONE.creerEspace} size={18} />
                        {t('Commencer gratuitement')}
                      </Link>
                    ) : max ? (
                      <Link to={creer} className="sx-btn white">
                        <I icon={ICONE.essaiOffert} size={18} />
                        {t('Essayer {n} mois', { n: trialMonths })}
                      </Link>
                    ) : (
                      <a href={supportWhatsAppUrl(msg)} target="_blank" rel="noopener noreferrer" className="sx-btn ink">
                        <WhatsAppLogo size={18} />
                        {t('Choisir {offre}', { offre: t(p.name) })}
                      </a>
                    )}
                  </article>
                );
              })}
            </div>
            <p className="sx-pay">{t('Paiement par BaridiMob ou CCP. Les clientes ne paient jamais.')}</p>
            <div className="sx-wa">
              <SupportWhatsApp />
            </div>
          </div>
        </section>
      </main>

      {/* ------------------------------------------------------------------ Fin */}
      <section className="sx-sec sx-end sx-pend">
        <div className="sx-w">
          <h2 data-reveal className="sx-h2">
            {t('Ouvrez votre espace')} <em>{t('en quelques minutes.')}</em>
          </h2>
          <div data-reveal style={{ ['--d' as string]: '80ms' }} className="row">
            <Link to={creer} className="sx-btn white">
              <I icon={ICONE.creerEspace} size={18} />
              {creerLibelle}
            </Link>
            <StoreBadges pro tone="light" />
          </div>
        </div>
      </section>

      <SiteFooter
        pro
        colonnes={[
          {
            titre: 'Professionnels',
            liens: (
              <>
                <Link to={creer}>{t('Créer mon espace')}</Link>
                <a href="#offres">{t('Offres')}</a>
                <a href={supportWhatsAppUrl()} target="_blank" rel="noopener noreferrer">
                  {t('WhatsApp')}
                </a>
              </>
            ),
          },
          {
            titre: 'Clientes',
            liens: (
              <>
                <Link to={MARCHE}>{t('Trouver un salon')}</Link>
                <Link to="/">{t('Salon DZ')}</Link>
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
    </div>
  );
}
