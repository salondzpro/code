/**
 * PORTE PROFESSIONNELLE (10 déc. 2026, demande du propriétaire, d'après ses captures de référence) :
 * une présentation en trois écrans façon application — cartes empilées avec les logos que les
 * Algériennes connaissent (Instagram, WhatsApp, BaridiMob), un titre, une phrase, « Continuer » en
 * pilule noire, les points dessous, « Passer » en haut. Le dernier écran dit « Créer mon compte » et
 * mène au choix Google / e-mail (`/pro/acces/creer`) — PAS d'écran d'inscription en double ici (10 déc.
 * 2026). « J'ai déjà un compte » en lien, « Démonstration Test » sur le dernier écran.
 *
 * Une seule cible : le professionnel. Aucune mention de l'essai offert. Surtout pour l'APPLICATION
 * (`/pro/bienvenue` y mène) : sur le site, salondz.com fait déjà la présentation et va droit au choix.
 * Avec une destination (`?next=`, un compte existant) : droit à la connexion. Styles : `.pc-*`.
 */
import { useRef, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Bell, Gift, Lock, Percent, QrCode } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { writeAuthFlow } from '@/lib/authFlow';
import { etape } from '@/lib/audience';
import { BackButton, I } from '@/components/ui';
import { DemoPro } from '@/components/DemoPro';
import { InstagramLogo, WhatsAppLogo } from '@/components/BrandIcons';
import { BaridiMobLogo } from '@/components/LogosDZ';
import { t } from '@/i18n';

type Ligne = { ic: ReactNode; titre: string; sous: string };

export const ECRANS: { titre: string; texte: string; lignes: Ligne[] }[] = [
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

const DERNIER = ECRANS.length - 1;

export function ProCommencer() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/pro';
  const [i, setI] = useState(0);
  const piste = useRef<HTMLDivElement>(null);

  const sens = () => (piste.current && getComputedStyle(piste.current).direction === 'rtl' ? -1 : 1);
  const aller = (n: number) => {
    const el = piste.current;
    setI(n);
    el?.scrollTo({ left: el.clientWidth * n * sens(), behavior: 'smooth' });
  };
  const lire = () => {
    const el = piste.current;
    if (!el || !el.clientWidth) return;
    setI(Math.min(DERNIER, Math.max(0, Math.round(Math.abs(el.scrollLeft) / el.clientWidth))));
  };

  if (session) return <Navigate to={next} replace />;
  // Une destination (lien, notification) = un compte existant : droit à la connexion, sans présentation.
  if (params.get('next')) return <Navigate to={`/pro/acces?next=${encodeURIComponent(next)}`} replace />;

  // ZÉRO DOUBLON (10 déc. 2026, demande du propriétaire) : pas d'écran d'inscription ici — la fin de la
  // présentation mène au MÊME choix que salondz.com (Google ou e-mail, `/pro/acces/creer`).
  const vers = (creer: boolean) => {
    writeAuthFlow({ role: 'pro', next, identifier: '', channel: 'email' });
    if (creer) etape('professional_cta_click');
    navigate(`/pro/acces${creer ? '/creer' : ''}?next=${encodeURIComponent(next)}`);
  };

  return (
    <div className="pc vt h-app">
      <div className="pc-top">
        <BackButton to="/" />
        <button type="button" className="pc-passer" onClick={() => vers(true)}>
          {t('Passer')}
        </button>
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
      </div>

      <footer className="pc-bas">
        <button type="button" className="pc-btn" onClick={() => (i < DERNIER ? aller(i + 1) : vers(true))}>
          {i < DERNIER ? t('Continuer') : t('Créer mon compte')}
        </button>
        <div className="pc-points" role="tablist">
          {ECRANS.map((e, n) => (
            <button key={e.titre} type="button" role="tab" aria-selected={n === i} aria-label={t(e.titre)} onClick={() => aller(n)} />
          ))}
        </div>
        <button type="button" className="pa-lien centre" onClick={() => vers(false)}>
          {t('J’ai déjà un compte')}
        </button>
        {i === DERNIER && <DemoPro />}
      </footer>
    </div>
  );
}