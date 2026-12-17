/**
 * ARRIVÉE DES PUBS PROS (17 déc. 2026, demande du propriétaire, maquette B validée).
 *
 * Les pubs pros arrivaient sur l'entrée « Je suis client / Je suis professionnel » : 1 visite sur 27
 * touchait la carte pro (16-17 déc., pub Instagram). Ici, UN écran qui prolonge la pub : titre de ce
 * que la pro gagne, le vrai accueil de l'appli Pro sur lequel tombent trois notifications, une preuve,
 * UN bouton droit vers la création du compte (sans le carrousel de `/pro/commencer`).
 * Lien des pubs : `salondz.com/pro/rejoindre?source=<réseau>&c=<campagne>`.
 */
import { useEffect } from 'react';
import { Link } from 'react-router';
import { BellRing, CalendarCheck, Wallet } from 'lucide-react';
import { SiteCarte, Telephone, TeteVitrine } from '@/components/SiteApp';
import { Wordmark } from '@/components/Wordmark';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { etape as mesurer } from '@/lib/audience';
import { t } from '@/i18n';

export function ProRejoindre() {
  useEffect(() => {
    mesurer('landing_page_view');
  }, []);

  const notifs = [
    { icon: CalendarCheck, titre: t('Nouvelle réservation'), sous: t('Lina · Pose gel · demain 14:00'), quand: t('maintenant') },
    { icon: Wallet, titre: t('Acompte reçu · 1 000 DA'), sous: t('Sara · BaridiMob'), quand: t('2 min') },
    { icon: BellRing, titre: t('Rappel envoyé'), sous: t('Amel · demain 10:30'), quand: t('5 min') },
  ];

  return (
    <div className="vt rj h-app">
      <header className="rj-hd">
        <Wordmark size={1} pro />
        <Link to="/pro/acces" className="rj-lien">
          {t('Se connecter')}
        </Link>
      </header>

      <main className="rj-main">
        <TeteVitrine k={t('Onglerie · Cils · Coiffure · Maquillage')} t1={t('Vos clientes réservent')} t2={t('pendant que vous posez.')} h1 />
        <div className="vt-entree rj-scene">
          <Telephone src="/site/ecrans/p-accueil.webp" />
          <div className="rj-notifs" aria-hidden>
            {notifs.map((n, i) => (
              <div key={n.titre} className="rj-nt" style={{ animationDelay: `${0.5 + i * 0.9}s` }}>
                <span className="rj-nt-i">
                  <I icon={n.icon} size={17} />
                </span>
                <span className="rj-nt-t">
                  <b>{n.titre}</b>
                  <small>{n.sous}</small>
                </span>
                <time>{n.quand}</time>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="rj-bas">
        <p className="rj-preuve">
          <span>
            <b>209</b> {t('salons en ligne')}
          </span>
          <span>
            <b>+670</b> {t('rendez-vous')}
          </span>
        </p>
        {/* Même carte d'action que salondz.com et /professionnels (règle n° 0) */}
        <div className="ch-cards">
          <SiteCarte
            main
            to="/pro/acces/creer"
            onClick={() => mesurer('professional_cta_click')}
            icon={ICONE.creerEspace}
            titre={t('Créer mon espace pro')}
            detail={t('1 minute, depuis votre téléphone')}
          />
        </div>
      </footer>
    </div>
  );
}
