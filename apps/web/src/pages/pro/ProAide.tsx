/**
 * AIDE DE L'ESPACE PRO (19 déc. 2026, demande du propriétaire : « WhatsApp, contactez-nous directement,
 * e-mail, FAQ en liste, et c'est tout »). Briques des sous-pages (`SousPage.tsx`).
 */
import { useState } from 'react';
import { ChevronDown, Mail } from 'lucide-react';
import { supportWhatsAppUrl } from '@salondz/constants';
import { WhatsAppLogo } from '@/components/BrandIcons';
import { Carte, Ligne, Tete, TitreSection } from '@/components/SousPage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { I } from '@/components/ui';
import { openExternal } from '@/lib/openExternal';
import { SUPPORT } from '@/pages/legal/commun';
import { t } from '@/i18n';

const FAQ: [string, string][] = [
  ['Ma page n’apparaît pas aux clientes', 'Mon salon → Page publiée. Il faut aussi au moins une prestation et des horaires.'],
  ['Je ne reçois pas les nouvelles demandes', 'Mon compte → Notifications : activez-les sur ce téléphone.'],
  ['Confirmer ou refuser une demande', 'Demandes → Confirmer ou Refuser. Vous pouvez aussi glisser la carte.'],
  ['Ajouter un rendez-vous pris par téléphone', 'Agenda → le rond « + ».'],
  ['Fermer le salon quelques heures', 'Paramètres → Pause.'],
  ['Changer mes horaires ou mes fermetures', 'Mon salon → Horaires d’ouverture ou Fermetures.'],
  ['Partager mon lien de réservation', 'Accueil → Votre lien de réservation : WhatsApp, Instagram ou affiche QR.'],
  ['Changer d’offre', 'Paramètres → Abonnement.'],
  ['Supprimer mon compte', 'Mon compte → Supprimer mon compte, tout en bas.'],
];

export function ProAide() {
  const [ouverte, setOuverte] = useState<number | null>(null);
  return (
    <Screen bottom={NAV_PAD} gap={12} className="spx rfx">
      <Tete titre={t('Aide')} retour="/pro/parametres" />

      <TitreSection>{t('Contactez-nous')}</TitreSection>
      <Carte>
        <Ligne
          media={
            <span className="spx-i wa-blanc !border-0 !bg-[#25d366] !text-white">
              <WhatsAppLogo size={19} />
            </span>
          }
          titre={t('WhatsApp')}
          sous={t('Réponse rapide')}
          onClick={() => void openExternal(supportWhatsAppUrl(t('Bonjour, j’ai besoin d’aide pour mon salon.')))}
        />
        <Ligne icone={Mail} titre={t('E-mail')} sous={<span dir="ltr">{SUPPORT}</span>} onClick={() => { window.location.href = `mailto:${SUPPORT}`; }} />
      </Carte>

      <TitreSection>{t('Questions fréquentes')}</TitreSection>
      <Carte className="aide-faq">
        {FAQ.map(([q, r], i) => (
          <Ligne
            key={q}
            titre={t(q)}
            sous={ouverte === i ? t(r) : undefined}
            onClick={() => setOuverte(ouverte === i ? null : i)}
            droite={<I icon={ChevronDown} size={17} className={`spx-chv transition-transform ${ouverte === i ? 'rotate-180' : ''}`} />}
          />
        ))}
      </Carte>
    </Screen>
  );
}
