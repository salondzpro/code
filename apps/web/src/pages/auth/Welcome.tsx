/**
 * OUVERTURE DE L'ESPACE CLIENT (14 nov. 2026) : le premier écran de l'application Salon DZ après
 * l'installation, et la porte du site pour une visiteuse. Même famille que l'ouverture pro
 * (`pages/pro/Welcome.tsx`, thème « minimal éditorial ») : photo très floutée qui dérive, halos de
 * lumière, « Bienvenue sur / Salon DZ », une phrase, UN bouton.
 *
 * Le libre accès (4 nov. 2026) reste : « Découvrir les salons » ouvre la place de marché sans
 * compte (aucune démonstration côté client), la connexion ne se demande qu'à la validation d'un créneau. Le professionnel a sa porte à
 * lui, un lien en bas. L'animation d'entrée (titre mot à mot, bouton qui monte, reflet) vit dans
 * les classes `.pwo-*` d'`index.css` et s'arrête sous `prefers-reduced-motion`.
 */
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '@/lib/auth';
import { writeAuthFlow } from '@/lib/authFlow';
import { HOME, PRO_ONLY, MARCHE } from '@/lib/flavor';
import { isNative } from '@/lib/native';
import { APP_STORE_PRO_URL, PLAY_STORE_PRO_URL, mobileOS } from '@/lib/appLinks';
import { openExternal } from '@/lib/openExternal';
import { HERO_MIXTE, HeroSlides } from '@/components/HeroSlides';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

export function ClientWelcome() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? HOME;

  // L'application professionnelle n'a pas d'espace client : sa porte est la sienne.
  if (PRO_ONLY) return <Navigate to="/pro/bienvenue" replace />;
  // SUR LE WEB (14 nov. 2026, demande du propriétaire) : pas d'écran d'ouverture d'application.
  // Une destination à atteindre → directement l'adresse e-mail ; sinon → le site clients (`/home`).
  // Dans l'application, l'ouverture reste telle quelle, sans redirection.
  if (!isNative()) return <Navigate to={params.get('next') ? `/acces?next=${encodeURIComponent(next)}` : session ? next : '/'} replace />;

  // Accès professionnels (10 déc. 2026, demande du propriétaire) : l'application Salon DZ Pro, ouverte
  // dans sa fiche de boutique (« Ouvrir » si elle est installée). Les deux applications restent séparées
  // (règle n° 4) : le serveur refuse toujours un compte de l'autre type.
  const accesPro = () => void openExternal(mobileOS() === 'ios' ? APP_STORE_PRO_URL : PLAY_STORE_PRO_URL);

  const commencer = () => {
    if (session) return navigate(next);
    writeAuthFlow({ role: 'client', next, identifier: '', channel: 'email' });
    navigate(`/acces?next=${encodeURIComponent(next)}`);
  };


  return (
    <div className="pwo pwo-anim h-app">
      <div className="pwo-ph" aria-hidden>
        <HeroSlides photos={HERO_MIXTE} intervalle={6000} />
      </div>
      <span className="pwo-aura" aria-hidden>
        <i />
        <i />
        <i />
      </span>
      <span className="pwo-voile" aria-hidden />

      <header className="pwo-bar">
        <Wordmark size={1.143} light />
        <LangSwitch />
      </header>

      <main className="pwo-copy">
        <p className="pwo-k">{t('Bienvenue sur')}</p>
        {/* Le titre EST le logo (26 nov. 2026, identité unique) : mêmes lettres que l'icône, mot à mot. */}
        <h1 className="pwo-t" aria-label="Salon DZ">
          <span className="pwo-mot" style={{ animationDelay: '0.25s' }}>
            <Wordmark size={1.9} />
          </span>
        </h1>
        <p className="pwo-s">{t('Les meilleurs salons près de chez vous, réservés en quelques secondes.')}</p>
      </main>

      <footer className="pwo-bas">
        {!session && (
          <button type="button" className="pa-btn pwo-cta" onClick={accesPro}>
            <I icon={ICONE.creerEspace} size={18} />
            {t('Accès professionnels')}
          </button>
        )}
        <button type="button" className={`pa-btn${session ? ' pwo-cta' : ' g pwo-sec'}`} onClick={commencer}>
          <I icon={session ? ICONE.continuer : ICONE.explorer} size={18} className={session ? 'rtl:-scale-x-100' : undefined} />
          {session ? t('Ouvrir mon espace') : t('Accès clients')}
        </button>
        {!session && (
          <Link to={MARCHE} className="pa-lien centre">
            {t('Découvrir les salons')}
          </Link>
        )}
        {/* Plus de porte vers l'espace pro dans l'application client (séparation stricte, 16 nov. 2026). */}
        <p className="pa-note centre">
          {t('En continuant, vous acceptez les')} <Link to="/cgu">{t('conditions d’utilisation')}</Link> {t('et la')}{' '}
          <Link to="/confidentialite">{t('politique de confidentialité')}</Link>.
        </p>
      </footer>
    </div>
  );
}
