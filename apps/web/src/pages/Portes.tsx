/**
 * `salondz.com` (10 déc. 2026, demande du propriétaire) — ADRESSE UNIQUE des publicités, minimaliste :
 * le logo, une phrase, DEUX portes. Les professionnels d'abord (bouton noir) : c'est la cible. Les
 * clientes en second (gris) vers la présentation clientes (`/home`).
 *
 * Aucune mention de l'essai offert, aucun paragraphe : droit au but, l'inscription. Les paramètres de
 * campagne (`?source=`, `&c=`) restent dans l'adresse et sont retenus par `lib/acquisition.ts`.
 * `/app` renvoie ici (page autonome `public/app-page.html`).
 */
import { useEffect } from 'react';
import { Link } from 'react-router';
import { CalendarCheck, Eye, Scissors, Sparkles } from 'lucide-react';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { etape } from '@/lib/audience';
import { t } from '@/i18n';

export function Portes() {
  // Vue de l'adresse officielle : la même étape qu'avait `/app`, l'entonnoir de /admin/statistiques suit.
  useEffect(() => etape('landing_page_view'), []);

  return (
    <div className="pa rd h-app pt pt-accueil">
      <div className="pa-top pt-bar">
        <Wordmark size={1.15} />
        <LangSwitch tone="light" />
      </div>

      <main className="pt-haut">
        <div className="pt-tuiles" aria-hidden>
          <span className="pt-c-rose">
            <I icon={Scissors} size={26} />
          </span>
          <span className="pt-c-bleu">
            <I icon={CalendarCheck} size={26} />
          </span>
          <span className="pt-c-orange">
            <I icon={Sparkles} size={26} />
          </span>
          <span className="pt-c-vert">
            <I icon={Eye} size={26} />
          </span>
        </div>
        <h1 className="pt-grand">
          {t('Vos clientes')} <em>{t('réservent seules.')}</em>
        </h1>
      </main>

      <footer className="pt-bas">
        <Link to="/pro/commencer" className="pa-btn" onClick={() => etape('professional_cta_click')}>
          <I icon={ICONE.creerEspace} size={18} />
          {t('Accès professionnels')}
        </Link>
        <Link to="/home" className="pa-btn g pt-clientes" onClick={() => etape('client_cta_click')}>
          <I icon={ICONE.explorer} size={18} />
          {t('Accès clients')}
        </Link>
        <p className="pa-note centre">
          <Link to="/cgu">{t('Conditions d’utilisation')}</Link> · <Link to="/confidentialite">{t('Confidentialité')}</Link>
        </p>
      </footer>
    </div>
  );
}
