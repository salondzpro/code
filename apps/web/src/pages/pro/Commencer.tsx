/**
 * PORTE PROFESSIONNELLE (10 déc. 2026, demande du propriétaire : « un carrousel d'inscription et de
 * connexion pour faciliter », minimaliste, droit au but) : deux écrans qui se font glisser — Inscription,
 * Connexion — et UN bouton noir dessous qui suit l'écran affiché. En bas : « Démonstration Test ».
 *
 * Une seule cible : le professionnel. Aucune mention de l'essai offert ici : on s'inscrit, c'est tout.
 * Sur le site comme dans l'application Pro (`/pro/bienvenue` y mène). Un lien qui porte une destination
 * (`?next=`) vient d'un compte existant : on ouvre directement sur « Connexion ».
 */
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { CalendarDays, Link2, Scissors, Users, Bell, CalendarCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { writeAuthFlow } from '@/lib/authFlow';
import { etape } from '@/lib/audience';
import { BackButton, I } from '@/components/ui';
import { DemoPro } from '@/components/DemoPro';
import { OAuthButtons } from '@/components/GoogleButton';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

const ECRANS = [
  {
    cle: 'inscription',
    titre: 'Créez votre salon',
    texte: 'Une minute, gratuit.',
    lignes: [
      { icone: Scissors, couleur: 'rose', titre: 'Vos prestations', sous: 'Déjà remplies' },
      { icone: Link2, couleur: 'bleu', titre: 'Votre lien', sous: 'salondz.com/votre-salon' },
      { icone: CalendarCheck, couleur: 'vert', titre: 'Vos réservations', sous: '24 h sur 24' },
    ],
  },
  {
    cle: 'connexion',
    titre: 'Retrouvez votre agenda',
    texte: 'Connectez-vous à votre espace.',
    lignes: [
      { icone: CalendarDays, couleur: 'bleu', titre: 'Votre agenda', sous: 'Les rendez-vous du jour' },
      { icone: Bell, couleur: 'orange', titre: 'Vos demandes', sous: 'À accepter en un geste' },
      { icone: Users, couleur: 'rose', titre: 'Vos clientes', sous: 'Leur historique' },
    ],
  },
] as const;

export function ProCommencer() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/pro';
  const [i, setI] = useState(params.get('next') ? 1 : 0);
  const piste = useRef<HTMLDivElement>(null);

  // Position de départ (connexion quand on arrive avec une destination), sans animation.
  useEffect(() => {
    const el = piste.current;
    if (el && i > 0) el.scrollTo({ left: el.clientWidth * i * (getComputedStyle(el).direction === 'rtl' ? -1 : 1), behavior: 'instant' as ScrollBehavior });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lire = () => {
    const el = piste.current;
    if (!el || !el.clientWidth) return;
    setI(Math.min(ECRANS.length - 1, Math.max(0, Math.round(Math.abs(el.scrollLeft) / el.clientWidth))));
  };
  const aller = (n: number) => {
    const el = piste.current;
    if (!el) return;
    setI(n);
    el.scrollTo({ left: el.clientWidth * n * (getComputedStyle(el).direction === 'rtl' ? -1 : 1), behavior: 'smooth' });
  };

  if (session) return <Navigate to={next} replace />;

  const suite = () => {
    writeAuthFlow({ role: 'pro', next, identifier: '', channel: 'email' });
    if (i === 0) etape('professional_cta_click');
    navigate(`/pro/acces${i === 0 ? '/creer' : ''}?next=${encodeURIComponent(next)}`);
  };

  return (
    <div className="pa rd h-app pt">
      <div className="pa-top pt-bar">
        <BackButton to="/" />
        <LangSwitch tone="light" />
      </div>

      <main className="pt-main">
        <span className="pt-logo">
          <Wordmark size={1} pro />
        </span>
        <div className="pt-piste" ref={piste} onScroll={lire}>
          {ECRANS.map((e) => (
            <section key={e.cle} className="pt-ecran" aria-label={t(e.titre)}>
              <div className="pt-cartes">
                {e.lignes.map((l) => (
                  <div key={l.titre} className={`pt-carte pt-c-${l.couleur}`}>
                    <span className="pt-pic">
                      <I icon={l.icone} size={20} />
                    </span>
                    <b>{t(l.titre)}</b>
                    <small dir="auto">{t(l.sous)}</small>
                  </div>
                ))}
              </div>
              <div className="pt-txt">
                <h1 className="pt-t">{t(e.titre)}</h1>
                <p className="pt-s">{t(e.texte)}</p>
              </div>
            </section>
          ))}
        </div>
        <div className="pt-points" role="tablist">
          {ECRANS.map((e, n) => (
            <button key={e.cle} type="button" role="tab" aria-selected={i === n} aria-label={t(e.titre)} onClick={() => aller(n)} />
          ))}
        </div>
      </main>

      <footer className="pt-bas">
        <button type="button" className="pa-btn" onClick={suite}>
          <I icon={i === 0 ? ICONE.creerEspace : ICONE.seConnecter} size={18} />
          {i === 0 ? t('Créer mon espace') : t('Me connecter')}
        </button>
        {/* Google : seulement si le fournisseur est activé (même règle que les écrans d'accès). */}
        <OAuthButtons role="pro" next={next} />
        <DemoPro />
        <p className="pa-note centre">
          <Link to="/cgu">{t('Conditions d’utilisation')}</Link> · <Link to="/confidentialite">{t('Confidentialité')}</Link>
        </p>
      </footer>
    </div>
  );
}
