/**
 * `/` sur le site (et `/home`) — PAGE DE PRÉSENTATION CLIENTES. Refaite le 8 déc. 2026 d'après la
 * maquette validée par le propriétaire (« excellent ») : la recherche d'abord, l'univers des FEMMES
 * en premier et en plus grand (la majorité des clientes en Algérie), l'ONGLERIE en tête des métiers,
 * les hommes à côté. Photos : `public/site/` (vraies photos de photographes, Unsplash, sans marque).
 * Écrans : vraies captures de l'application (`public/home/`, `scripts/make-home-screens.mjs`).
 * Styles : `styles/site.css`. Aucun chiffre ni promesse inventés.
 */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { useReveal } from '@/lib/reveal';
import { Wordmark } from '@/components/Wordmark';
import { StoreBadges } from '@/components/StoreBadges';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { Phone, SiteFooter, SiteNav, photo } from '@/components/SiteKit';
import { t } from '@/i18n';
import { MARCHE } from '@/lib/flavor';
import { etape } from '@/lib/audience';

/** Lien vers la place de marché, côté femmes ou hommes, avec une recherche. */
const marche = (market: 'women' | 'men', q?: string) => `${MARCHE}?market=${market}${q ? `&q=${encodeURIComponent(q)}` : ''}`;

/** Femmes : l'onglerie d'abord (demande du propriétaire, 7 déc. 2026). `q` = mots de la recherche. */
const FEMMES = [
  { nom: 'Ongles', q: 'ongles', photo: 'ongles' },
  { nom: 'Nail art', q: 'nail art', photo: 'nail-art' },
  { nom: 'Coiffure', q: 'coiffure', photo: 'coiffure' },
  { nom: 'Cils', q: 'cils', photo: 'cils' },
  { nom: 'Sourcils', q: 'sourcils', photo: 'sourcils' },
  { nom: 'Soins du visage', q: 'soin visage', photo: 'soin-visage' },
  { nom: 'Maquillage', q: 'maquillage', photo: 'maquillage' },
  { nom: 'Henné', q: 'henné', photo: 'henne' },
];
const HOMMES = [
  { nom: 'Coupe et dégradé', q: 'dégradé', photo: 'hommes-barbe' },
  { nom: 'Barbe', q: 'barbe', photo: 'h-barbe' },
  { nom: 'Barbiers', q: 'barbier', photo: 'h-salon' },
];

const ETAPES = [
  { titre: 'Un salon près de vous', texte: 'Les heures libres du jour, autour de vous.', ecran: 'client-accueil' },
  { titre: 'Une heure, c’est réservé', texte: 'Prix en dinars, sans appeler.', ecran: 'client-quand' },
  { titre: 'Un rappel avant', texte: '1 h puis 30 min avant le rendez-vous.', ecran: 'client-rdv' },
];

export function Home() {
  useReveal();
  const navigate = useNavigate();
  const [univers, setUnivers] = useState<'f' | 'h'>('f');
  const [quoi, setQuoi] = useState('');
  const [ou, setOu] = useState('');

  const chercher = (e: FormEvent) => {
    e.preventDefault();
    // La recherche comprend le lieu tapé dans la saisie (« ongles oran ») : un seul champ suffit.
    const q = `${quoi} ${ou}`.trim();
    etape('recherche');
    navigate(q ? `${MARCHE}?q=${encodeURIComponent(q)}` : MARCHE);
  };
  const metiers = univers === 'f' ? FEMMES : HOMMES;

  return (
    <div className="sx">
      <SiteNav
        home="/"
        links={
          <>
            <Link to={MARCHE}>{t('Salons')}</Link>
            <Link to={marche('women')}>{t('Femmes')}</Link>
            <Link to={marche('men')}>{t('Hommes')}</Link>
            <Link to="/professionnels">{t('Professionnels')}</Link>
          </>
        }
        action={
          <Link to="/acces" className="sx-btn ink sm">
            <I icon={ICONE.seConnecter} size={16} className="rtl:-scale-x-100" />
            {t('Connexion')}
          </Link>
        }
      />

      {/* ------------------------------------------------------------------ Ouverture */}
      <header className="sx-hero">
        <div className="sx-w">
          <div>
            <h1 data-reveal className="sx-h1">
              {t('Votre beauté,')}
              <br />
              <em>{t('réservée en 3 taps.')}</em>
            </h1>
            <p data-reveal style={{ ['--d' as string]: '80ms' }} className="sx-lead">
              {t('Ongleries, coiffeuses, esthéticiennes et barbiers. Partout en Algérie, sans appeler.')}
            </p>
            <form data-reveal style={{ ['--d' as string]: '160ms' }} className="sx-search" onSubmit={chercher} role="search">
              <label>
                <I icon={Search} size={18} />
                <span>
                  <b>{t('Prestation')}</b>
                  <input value={quoi} onChange={(e) => setQuoi(e.target.value)} placeholder={t('Ongles, coiffure, cils…')} enterKeyHint="search" />
                </span>
              </label>
              <label>
                <I icon={MapPin} size={18} />
                <span>
                  <b>{t('Où')}</b>
                  <input value={ou} onChange={(e) => setOu(e.target.value)} placeholder={t('Alger, Oran, Béjaïa…')} enterKeyHint="search" />
                </span>
              </label>
              <button type="submit" className="sx-btn ink">
                <I icon={ICONE.explorer} size={18} />
                {t('Rechercher')}
              </button>
            </form>
            <div data-reveal style={{ ['--d' as string]: '240ms' }}>
              <StoreBadges />
            </div>
            {/* Accès pro dès l'ouverture (8 déc. 2026, demande du propriétaire). */}
            <Link data-reveal style={{ ['--d' as string]: '300ms' }} to="/professionnels" className="sx-pro-lien">
              <I icon={ICONE.creerEspace} size={18} />
              <span>
                {t('Vous êtes professionnel de la beauté ?')} <b>{t('Découvrir Salon DZ Pro')}</b>
              </span>
              <I icon={ArrowRight} size={16} className="rtl:-scale-x-100" />
            </Link>
          </div>
          <div data-reveal style={{ ['--d' as string]: '120ms' }} className="sx-mosaic">
            <figure>
              <img src={photo('ongles-salon')} alt="" fetchPriority="high" decoding="async" />
              <figcaption>{t('Ongles')}</figcaption>
            </figure>
            <figure>
              <img src={photo('coiffure-ciseaux')} alt="" decoding="async" />
              <figcaption>{t('Coiffure')}</figcaption>
            </figure>
            <figure>
              <img src={photo('cils')} alt="" decoding="async" />
              <figcaption>{t('Cils')}</figcaption>
            </figure>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------------------------ Deux univers, les femmes en grand */}
      <section className="sx-sec" style={{ paddingTop: 0 }}>
        <div className="sx-w">
          <div className="sx-hd">
            <h2 data-reveal className="sx-h2">
              {t('Pour elle,')} <em>{t('pour lui.')}</em>
            </h2>
          </div>
          <div className="sx-doors">
            <Link data-reveal to={marche('women')} className="sx-door">
              <img src={photo('femmes-brushing')} alt="" loading="lazy" decoding="async" />
              <div>
                <div>
                  <h3>{t('Femmes')}</h3>
                  <p>{t('Ongles, coiffure, cils, sourcils, soins')}</p>
                </div>
                <span className="go">
                  <I icon={ArrowRight} size={18} className="rtl:-scale-x-100" />
                </span>
              </div>
            </Link>
            <Link data-reveal style={{ ['--d' as string]: '90ms' }} to={marche('men')} className="sx-door">
              <img src={photo('hommes-barbe')} alt="" loading="lazy" decoding="async" />
              <div>
                <div>
                  <h3>{t('Hommes')}</h3>
                  <p>{t('Coupe, barbe, soins')}</p>
                </div>
                <span className="go">
                  <I icon={ArrowRight} size={18} className="rtl:-scale-x-100" />
                </span>
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ Les soins, par univers */}
      <section className="sx-sec soft">
        <div className="sx-w">
          <div className="sx-hd">
            <h2 data-reveal className="sx-h2">
              {t('Tous les soins,')}
              <br />
              <em>{t('au même endroit.')}</em>
            </h2>
            <div className="sx-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={univers === 'f'} onClick={() => setUnivers('f')}>
                {t('Femmes')}
              </button>
              <button type="button" role="tab" aria-selected={univers === 'h'} onClick={() => setUnivers('h')}>
                {t('Hommes')}
              </button>
            </div>
          </div>
          <div className={`sx-grid${univers === 'h' ? ' trois' : ''}`}>
            {metiers.map((m) => (
              <Link key={m.nom} to={marche(univers === 'f' ? 'women' : 'men', m.q)} className="sx-met">
                <img src={photo(m.photo)} alt="" loading="lazy" decoding="async" />
                <b>{t(m.nom)}</b>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ Trois gestes, trois vrais écrans */}
      <section className="sx-sec">
        <div className="sx-w">
          <div className="sx-hd">
            <h2 data-reveal className="sx-h2">
              {t('Trouvez. Réservez.')}
              <br />
              <em>{t('C’est fait.')}</em>
            </h2>
          </div>
          <div className="sx-steps">
            {ETAPES.map((e, i) => (
              <article key={e.ecran} data-reveal style={{ ['--d' as string]: `${i * 80}ms` }} className="sx-step">
                <span className="n" dir="ltr">
                  0{i + 1}
                </span>
                <h3 className="sx-h3">{t(e.titre)}</h3>
                <p>{t(e.texte)}</p>
                <Phone src={e.ecran} />
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ Les professionnels */}
      <section className="sx-sec" style={{ paddingTop: 0 }}>
        <div className="sx-w">
          <div data-reveal className="sx-band">
            <div className="t">
              <Wordmark size={0.8} pro />
              <h2 className="sx-h2">{t('Vous êtes du métier ?')}</h2>
              <p className="sx-lead">{t('Vos clientes réservent seules, même pendant que vous travaillez.')}</p>
              <p className="sx-who">
                <span>{t('Ongleries')}</span>
                <span>{t('Coiffeuses')}</span>
                <span>{t('Esthéticiennes')}</span>
                <span>{t('Instituts')}</span>
                <span>{t('Barbiers')}</span>
              </p>
              <Link to="/professionnels" className="sx-btn white">
                <I icon={ICONE.creerEspace} size={18} />
                {t('Découvrir Salon DZ Pro')}
              </Link>
            </div>
            <div className="ph">
              <img src={photo('salon-arches')} alt="" loading="lazy" decoding="async" />
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ Fin : un geste */}
      <section className="sx-sec sx-end" style={{ paddingTop: 'clamp(32px, 5vw, 64px)' }}>
        <div className="sx-w">
          <h2 data-reveal className="sx-h2">
            {t('Votre prochain rendez-vous')} <em>{t('commence ici.')}</em>
          </h2>
          <div data-reveal style={{ ['--d' as string]: '80ms' }} className="row">
            <Link to={MARCHE} className="sx-btn ink">
              <I icon={ICONE.explorer} size={18} />
              {t('Trouver un salon')}
            </Link>
            <StoreBadges />
          </div>
        </div>
      </section>

      <SiteFooter
        colonnes={[
          {
            titre: 'Clientes',
            liens: (
              <>
                <Link to={MARCHE}>{t('Trouver un salon')}</Link>
                <Link to={marche('women')}>{t('Femmes')}</Link>
                <Link to={marche('men')}>{t('Hommes')}</Link>
                <a href="/app?audience=client">{t('Application')}</a>
              </>
            ),
          },
          {
            titre: 'Professionnels',
            liens: (
              <>
                <Link to="/professionnels">{t('Salon DZ Pro')}</Link>
                <Link to="/professionnels#offres">{t('Offres')}</Link>
                <Link to="/pro/acces/creer">{t('Créer mon espace')}</Link>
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
