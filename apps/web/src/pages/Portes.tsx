/**
 * `salondz.com` (10 déc. 2026, demande du propriétaire) — ADRESSE UNIQUE des publicités : professionnels
 * d'abord (bouton noir « Je suis professionnel »), clientes en second (« Je suis client », vers la
 * présentation clientes `/home`).
 *
 * Entre les deux, la vitrine des avantages (`components/BenefitsStage.tsx`) : lien Instagram, versement
 * sur le CCP, carte de fidélité, promotions, clientes et contacts, rappels — dits comme un bon commercial
 * du métier à des professionnelles méfiantes et attachées à leurs habitudes : gratuit, sans carte
 * bancaire, rien à abandonner. Aucune mention de l'essai offert. Les paramètres de campagne (`?source=`,
 * `&c=`) restent dans l'adresse et sont retenus par `lib/acquisition.ts`. `/app` renvoie ici.
 */
import { useEffect } from 'react';
import { Link } from 'react-router';
import { Check } from 'lucide-react';
import { BenefitsStage } from '@/components/BenefitsStage';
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
        <h1 className="pt-grand">
          {t('Vos clientes')} <em>{t('réservent seules.')}</em>
        </h1>
        <BenefitsStage />
        <ul className="pt-gar">
          {['Gratuit pour commencer', 'Sans carte bancaire', 'Vous gardez vos habitudes'].map((g) => (
            <li key={g}>
              <I icon={Check} size={14} strokeWidth={2.4} />
              {t(g)}
            </li>
          ))}
        </ul>
      </main>

      <footer className="pt-bas">
        <Link to="/pro/commencer" className="pa-btn" onClick={() => etape('professional_cta_click')}>
          <I icon={ICONE.creerEspace} size={18} />
          {t('Je suis professionnel')}
        </Link>
        <Link to="/home" className="pa-btn g pt-clientes" onClick={() => etape('client_cta_click')}>
          <I icon={ICONE.explorer} size={18} />
          {t('Je suis client')}
        </Link>
        {/* Les sites vitrines restent sur salondz.com : /professionnels (Salon DZ Pro) et /home (clientes). */}
        <Link to="/professionnels" className="pa-lien centre">
          {t('Découvrir Salon DZ Pro')}
        </Link>
        <p className="pa-note centre">
          <Link to="/cgu">{t('Conditions d’utilisation')}</Link> · <Link to="/confidentialite">{t('Confidentialité')}</Link>
        </p>
      </footer>
    </div>
  );
}
