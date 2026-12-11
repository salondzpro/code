/**
 * `/professionnels` — SITE DES PROFESSIONNELS, DANS L'ERGONOMIE DE L'APPLICATION (10 déc. 2026, demande du
 * propriétaire : « uniformise, inspire-toi de Salon DZ applicative »). Remplace l'ouverture sombre du 8 déc.
 *
 * Même colonne et mêmes briques que l'entrée de l'application (`SiteApp.tsx`, `.ch-*`) : photo du métier
 * avec la pastille de verre, titre Lora, carte encre « Créer mon espace gratuit », carte blanche
 * « J'ai déjà un compte », « Démonstration Test ». Puis ce que le pro gagne (les écrans de la porte pro
 * de l'application, `ECRANS` de `pro/Commencer.tsx` — un seul endroit), les offres dessinées comme dans
 * « Mon abonnement » (`OffreCarte`, prix DU SERVEUR), les questions fréquentes et un dernier appel.
 */
import { formatDA, supportWhatsAppUrl } from '@salondz/constants';
import { useAuth } from '@/lib/auth';
import { etape } from '@/lib/audience';
import { ICONE } from '@/lib/actionIcons';
import { DemoPro } from '@/components/DemoPro';
import { WhatsAppLogo } from '@/components/BrandIcons';
import { OffreCarte, SupportWhatsApp, useOffres } from '@/components/Plans';
import { SiteCarte, SiteEcran, SiteLignes, SiteTitre, Volets } from '@/components/SiteApp';
import { LinkButton } from '@/components/ui';
import { ECRANS } from '@/pages/pro/Commencer';
import { t } from '@/i18n';

/** Les visuels de la fiche App Store de Salon DZ Pro (`scripts/make-store-visuals.mjs`), sur de vrais écrans. */
const VOLETS = [
  { k: 'Salon DZ Pro', t1: 'Votre salon', t2: 'se remplit seul.', s: 'Vos clientes réservent seules, jour et nuit.', ecran: 'p-accueil' },
  { k: 'Agenda d’équipe', t1: 'Votre journée,', t2: 'heure par heure.', s: 'Chaque membre dans sa colonne, chaque statut dans sa couleur.', ecran: 'p-agenda' },
  { k: 'Demandes', t1: 'Acceptez', t2: 'd’un geste.', s: 'Les réservations arrivent seules, jour et nuit.', ecran: 'p-demandes' },
  { k: 'Ma page', t1: 'D’où viennent', t2: 'vos clientes.', s: 'Et ce que Salon DZ vous rapporte.', ecran: 'p-mapage' },
  { k: 'Fichier clientes', t1: 'Toutes vos clientes,', t2: 'au même endroit.', s: 'Historique, notes, fidélité.', ecran: 'p-clients' },
];

/** Réponses VRAIES (reprises de l'ancienne page principale du 10 déc. 2026). */
const QUESTIONS: { q: string; r: string }[] = [
  {
    q: 'C’est vraiment gratuit ?',
    r: 'Oui. L’offre Gratuit garde les réservations illimitées, sans carte bancaire. Les offres Pro et Max ajoutent l’acompte, la fidélité, les promotions et l’équipe, quand vous le voulez.',
  },
  {
    q: 'Mes clientes doivent-elles installer une application ?',
    r: 'Non. Elles réservent sur votre lien, depuis leur téléphone. L’application Salon DZ est en plus, pour celles qui la veulent.',
  },
  {
    q: 'Et les clientes qui ne viennent pas ?',
    r: 'Elles reçoivent un rappel automatique 1 h puis 30 min avant. Avec l’offre Pro, vous pouvez aussi demander un acompte par CCP ou BaridiMob, à tout le monde ou seulement aux nouvelles clientes.',
  },
  {
    q: 'J’ai déjà mon carnet et mes habitudes.',
    r: 'Gardez-les. Vous ajoutez vous-même les rendez-vous pris par téléphone : Salon DZ s’ajoute à ce que vous faites déjà, il ne remplace rien.',
  },
  {
    q: 'Je travaille en équipe.',
    r: 'L’offre Max gère jusqu’à 8 personnes, chacune avec son agenda.',
  },
  {
    q: 'Comment commencer ?',
    r: 'Créez votre espace et choisissez votre métier : vos premières prestations sont déjà remplies. Votre lien est prêt en quelques minutes, sur téléphone comme sur ordinateur.',
  },
];

export function ProSite() {
  const { session } = useAuth();
  const { plans, promo, trialMonths } = useOffres();

  const creer = session ? '/pro' : '/pro/acces/creer?next=%2Fpro';
  const entrer = session ? '/pro' : '/pro/acces';
  const clic = () => !session && etape('professional_cta_click');

  const actions = (
    <div className="ch-cards">
      <SiteCarte
        main
        to={creer}
        onClick={clic}
        icon={ICONE.creerEspace}
        titre={session ? t('Ouvrir mon espace') : t('Créer mon espace gratuit')}
        detail={session ? undefined : t('Sans carte bancaire')}
      />
      {!session && <SiteCarte to={entrer} icon={ICONE.seConnecter} titre={t('J’ai déjà un compte')} />}
    </div>
  );

  return (
    <SiteEcran pro connexion={entrer}>
      <Volets
        liste={VOLETS.map((v) => ({ k: t(v.k), t1: t(v.t1), t2: t(v.t2), s: v.s && t(v.s), ecran: `/site/ecrans/${v.ecran}.webp` }))}
      />
      {actions}
      {!session && <DemoPro />}

      {ECRANS.map((e) => (
        <section key={e.titre} className="sa-sec">
          <SiteTitre>{t(e.titre)}</SiteTitre>
          <SiteLignes lignes={e.lignes} />
        </section>
      ))}

      <section className="sa-sec" id="offres">
        <SiteTitre>{t('Offres')}</SiteTitre>
        <div className="ab-list">
          {plans.map((p) => (
            <OffreCarte key={p.id} plan={p} promo={promo} conseil={p.id === 'salon'} cadeau={trialMonths}>
              {p.id === 'free' ? (
                <LinkButton to={creer} variant="g" icon={ICONE.creerEspace}>
                  {t('Commencer gratuitement')}
                </LinkButton>
              ) : (
                <a
                  className="btn g"
                  href={supportWhatsAppUrl(t('Bonjour, je veux l’offre {offre} à {prix} par mois{salon}.', { offre: t(p.name), prix: formatDA(promo ? p.promo : p.price), salon: '' }))}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppLogo size={18} />
                  {t('Choisir {offre}', { offre: t(p.name) })}
                </a>
              )}
            </OffreCarte>
          ))}
        </div>
        <p className="ab-note">{t('Paiement par BaridiMob ou CCP. Les clientes ne paient jamais.')}</p>
      </section>

      <section className="sa-sec">
        <SiteTitre>{t('Questions fréquentes')}</SiteTitre>
        <div className="sa-faq">
          {QUESTIONS.map((x) => (
            <details key={x.q}>
              <summary>{t(x.q)}</summary>
              <p>{t(x.r)}</p>
            </details>
          ))}
        </div>
        <SupportWhatsApp />
      </section>

      <section className="sa-sec">{actions}</section>
    </SiteEcran>
  );
}
