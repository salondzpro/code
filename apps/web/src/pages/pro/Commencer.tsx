/**
 * PORTE PROFESSIONNELLE (10 déc. 2026, demande du propriétaire, d'après ses captures de référence) :
 * une présentation en trois écrans façon application — cartes empilées avec les logos que les
 * Algériennes connaissent (Instagram, WhatsApp, BaridiMob), un titre, une phrase, « Continuer » en
 * pilule noire, les points dessous, « Passer » en haut — puis l'écran d'inscription : grand titre,
 * Google, « Créer mon compte », « J'ai déjà un compte », « Démonstration Test ».
 *
 * Une seule cible : le professionnel. Aucune mention de l'essai offert. Sur le site comme dans
 * l'application (`/pro/bienvenue` y mène). Avec une destination (`?next=`, un compte existant) : droit à
 * l'écran d'inscription. Styles : `.pc-*` dans `styles/portes.css`.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { Bell, Gift, Lock, Percent, QrCode } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { writeAuthFlow } from '@/lib/authFlow';
import { etape } from '@/lib/audience';
import { BackButton, I } from '@/components/ui';
import { DemoPro } from '@/components/DemoPro';
import { OAuthButtons } from '@/components/GoogleButton';
import { InstagramLogo, WhatsAppLogo } from '@/components/BrandIcons';
import { BaridiMobLogo } from '@/components/LogosDZ';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

type Ligne = { ic: ReactNode; titre: string; sous: string };

const ECRANS: { titre: string; texte: string; lignes: Ligne[] }[] = [
  {
    titre: 'Un lien, partout',
    texte: 'Vos clientes réservent sans vous écrire.',
    lignes: [
      { ic: <InstagramLogo size={26} />, titre: 'Dans votre bio Instagram', sous: 'Elles touchent, elles réservent' },
      { ic: <WhatsAppLogo size={26} />, titre: 'Sur WhatsApp', sous: 'Un message au lieu de dix' },
      { ic: <I icon={QrCode} size={24} />, titre: 'En vitrine', sous: 'Un QR code à imprimer' },
    ],
  },
  {
    titre: 'Moins d’absences',
    texte: 'L’acompte et les rappels, sans y penser.',
    lignes: [
      { ic: <BaridiMobLogo size={38} />, titre: 'Acompte sur votre CCP', sous: 'Par BaridiMob, avant le rendez-vous' },
      { ic: <I icon={Bell} size={24} />, titre: 'Rappel automatique', sous: '1 h puis 30 min avant' },
      { ic: <WhatsAppLogo size={26} />, titre: 'Rappel WhatsApp', sous: 'En un geste, message prêt' },
    ],
  },
  {
    titre: 'Elles reviennent',
    texte: 'Fidélité et promotions, à votre façon.',
    lignes: [
      { ic: <I icon={Gift} size={24} />, titre: 'Carte de fidélité', sous: 'Un cadeau après quelques visites' },
      { ic: <I icon={Percent} size={24} />, titre: 'Promotions', sous: 'Une réduction, une semaine' },
      { ic: <I icon={Lock} size={24} />, titre: 'Vos contacts', sous: 'Ils restent à vous' },
    ],
  },
];

const FIN = ECRANS.length;

export function ProCommencer() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/pro';
  const [i, setI] = useState(params.get('next') ? FIN : 0);
  const piste = useRef<HTMLDivElement>(null);

  const sens = () => (piste.current && getComputedStyle(piste.current).direction === 'rtl' ? -1 : 1);
  const aller = (n: number, doux = true) => {
    const el = piste.current;
    setI(n);
    el?.scrollTo({ left: el.clientWidth * n * sens(), behavior: doux ? 'smooth' : ('instant' as ScrollBehavior) });
  };
  useEffect(() => {
    if (i > 0) aller(i, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lire = () => {
    const el = piste.current;
    if (!el || !el.clientWidth) return;
    setI(Math.min(FIN, Math.max(0, Math.round(Math.abs(el.scrollLeft) / el.clientWidth))));
  };

  if (session) return <Navigate to={next} replace />;

  const vers = (creer: boolean) => {
    writeAuthFlow({ role: 'pro', next, identifier: '', channel: 'email' });
    if (creer) etape('professional_cta_click');
    navigate(`/pro/acces${creer ? '/creer' : ''}?next=${encodeURIComponent(next)}`);
  };

  return (
    <div className="pc h-app">
      <div className="pc-top">
        <BackButton to="/" />
        {i < FIN ? (
          <button type="button" className="pc-passer" onClick={() => aller(FIN)}>
            {t('Passer')}
          </button>
        ) : (
          <LangSwitch tone="light" />
        )}
      </div>

      <div className="pc-piste" ref={piste} onScroll={lire}>
        {ECRANS.map((e, n) => (
          <section key={e.titre} className="pc-ecran" aria-label={t(e.titre)} aria-hidden={n !== i}>
            <div className="pc-cartes">
              {e.lignes.map((l, k) => (
                <div key={l.titre} className="pc-carte" style={{ ['--k' as string]: k }}>
                  <span className="pc-ic">{l.ic}</span>
                  <b>{t(l.titre)}</b>
                  <small>{t(l.sous)}</small>
                </div>
              ))}
            </div>
            <div className="pc-txt">
              <h1>{t(e.titre)}</h1>
              <p>{t(e.texte)}</p>
            </div>
          </section>
        ))}

        {/* L'inscription : grand titre aux logos posés dans la phrase, puis les boutons. */}
        <section className="pc-ecran pc-fin" aria-label={t('Créer mon espace')} aria-hidden={i !== FIN}>
          <Wordmark size={1} pro />
          <h1 className="pc-grand">
            <span className="lp-nw">
              {t('Votre salon')}{' '}
              <span className="pc-puce">
                <InstagramLogo size={30} />
              </span>
            </span>{' '}
            <em>{t('réservé en ligne,')}</em>{' '}
            <span className="lp-nw">
              {t('payé')}{' '}
              <span className="pc-puce bm">
                <BaridiMobLogo size={40} />
              </span>
            </span>{' '}
            <em>{t('et')}</em>{' '}
            <span className="lp-nw">
              {t('rappelé')}{' '}
              <span className="pc-puce">
                <WhatsAppLogo size={30} />
              </span>
            </span>
          </h1>
        </section>
      </div>

      <footer className="pc-bas">
        {i < FIN ? (
          <>
            <button type="button" className="pc-btn" onClick={() => aller(i + 1)}>
              {t('Continuer')}
            </button>
            <div className="pc-points" role="tablist">
              {[...ECRANS, null].map((_, n) => (
                <button key={n} type="button" role="tab" aria-selected={n === i} aria-label={t('Écran {n}', { n: n + 1 })} onClick={() => aller(n)} />
              ))}
            </div>
          </>
        ) : (
          <>
            <OAuthButtons role="pro" next={next} />
            <button type="button" className="pc-btn" onClick={() => vers(true)}>
              <I icon={ICONE.creerEspace} size={18} />
              {t('Créer mon compte')}
            </button>
            <button type="button" className="pc-btn g" onClick={() => vers(false)}>
              {t('J’ai déjà un compte')}
            </button>
            <DemoPro />
            <p className="pa-note centre">
              {t('En continuant, vous acceptez les')} <Link to="/cgu">{t('conditions d’utilisation')}</Link> {t('et la')}{' '}
              <Link to="/confidentialite">{t('politique de confidentialité')}</Link>.
            </p>
          </>
        )}
      </footer>
    </div>
  );
}
