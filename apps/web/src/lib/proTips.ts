/**
 * « CONSEIL » de l'accueil pro — TROIS conseils au plus, personnels, très courts (refonte du 7 déc.
 * 2026, demande du propriétaire : « maximum 3, bien animé, très résumé, personnalisé à leur compte
 * uniquement, intelligent »).
 *
 * Tout est lu sur le compte du pro, rien de générique tant qu'il reste quelque chose à lui dire :
 * (1) l'URGENT (demandes à valider, essai Max qui se termine, avis sans réponse) ; (2) ce qui bloque
 * SES outils (pas d'Instagram pour « Ma pub », trop peu de prestations, page sans photo ni
 * réalisations ni présentation) ; (3) le levier de SON offre (3 mois de Max à ouvrir, fidélité,
 * promotions, versement, offre supérieure) ; (4) seulement ensuite, ses gestes du quotidien avec SON
 * lien. Un titre de quelques mots, une phrase, un bouton. Un conseil réglé n'apparaît jamais ;
 * aucun chiffre de résultat promis.
 */
import { BadgePercent, CalendarClock, Camera, CircleAlert, Gift, Link2, MapPin, MessageSquareReply, Images, ListPlus, PenLine, Phone, Crown, Video, Wallet, type LucideIcon } from 'lucide-react';
import { PLANS, planPromoActive, formatDA, toLocalDateKey } from '@salondz/constants';
import type { SalonOwnerView } from '@salondz/types';
import { t } from '@/i18n';

export type ProTip = {
  id: string;
  title: string;
  body: string;
  to?: string;
  action?: string;
  /** Pastille au-dessus du titre (« À faire », « Offre Pro · 790 DA / mois »…). */
  tag?: string;
  /** Mise en avant (offre) : pastille dorée. */
  upsell?: boolean;
  /** Geste du quotidien qui complète la liste (lien en bio, Ma pub) : pas un vrai conseil à suivre. */
  quotidien?: boolean;
  /** L'icône du conseil, en grand. */
  icon?: LucideIcon;
  /** Urgent : l'icône passe en orange. */
  urgent?: boolean;
};

/** Ce que l'écran sait du salon (chaque valeur peut manquer : réseau, ancienne version). */
export type ProTipsContext = {
  salon: SalonOwnerView;
  pending: number;
  dayIndex: number;
  question: string;
  plan?: 'free' | 'pro' | 'salon';
  /** Échéance de l'offre (essai compris) et essai en cours / encore possible. */
  planUntil?: string | null;
  trial?: boolean;
  trialAvailable?: boolean;
  loyaltyOn?: boolean;
  promosOn?: boolean;
  depositOn?: boolean;
  unansweredReviews?: number;
  showPhone?: boolean;
  /** Compte Instagram enregistré (null = aucun, undefined = pas encore lu). */
  instagram?: string | null;
  /** Le lien court du salon (salondz.com/<lien>). */
  link?: string;
};

export const MAX_TIPS = 3;

/** « 690 DA / mois » (tarif de lancement tant qu'il court, sinon le prix normal). */
/** Le levier Max (11 déc. 2026) : l'IA qui remplit l'agenda, pour un compte Gratuit ou Pro. */
const UPSELL_MAX = (): ProTip => ({
  id: 'upsell-max',
  upsell: true,
  icon: Crown,
  tag: `${t('Offre Max')} · ${prix('salon')}`,
  title: t('L’IA remplit votre agenda'),
  body: t('Elle relance chaque cliente au bon moment.'),
  to: '/pro/abonnement',
  action: t('Voir l’offre Max'),
});

function prix(id: 'pro' | 'salon'): string {
  const p = PLANS.find((x) => x.id === id)!;
  return t('{prix} / mois', { prix: formatDA(planPromoActive(toLocalDateKey()) ? p.promo : p.price) });
}

const joursRestants = (iso: string | null | undefined) => (iso ? Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000) : null);

export function proTips(c: ProTipsContext): ProTip[] {
  const { salon } = c;
  const out: ProTip[] = [];
  const add = (tip: ProTip | false | null | undefined) => {
    if (tip && !out.some((x) => x.id === tip.id)) out.push(tip);
  };
  const plan = c.plan;
  const payant = plan === 'pro' || plan === 'salon';
  const equipe = salon.staff.length > 1;
  const actives = salon.services.filter((s) => s.isActive).length;

  /* 1 · L'urgent. */
  add(
    c.pending > 0 && {
      id: 'pending',
      urgent: true,
      icon: CircleAlert,
      tag: t('À faire'),
      title: c.pending > 1 ? t('{n} demandes en attente', { n: c.pending }) : t('1 demande en attente'),
      body: t('Le créneau reste bloqué tant que vous ne répondez pas.'),
      to: '/pro/reservations',
      action: t('Répondre'),
    },
  );
  const fin = joursRestants(c.planUntil);
  add(
    !!c.trial &&
      fin !== null &&
      fin <= 10 &&
      fin >= 0 && {
        id: 'trial-end',
        urgent: true,
        icon: CalendarClock,
        tag: t('Essai Max'),
        title: fin <= 1 ? t('Votre essai Max finit demain') : t('Votre essai Max finit dans {n} jours', { n: fin }),
        // 11 déc. 2026 : l'argument qui fait payer = l'IA qui s'arrête (Max), sinon les outils Pro.
        body: c.plan === 'salon' ? t('Sans Max, l’IA arrête de relancer vos clientes.') : t('Gardez la fidélité, les promotions et le versement.'),
        to: '/pro/abonnement',
        action: c.plan === 'salon' ? t('Garder Max') : t('Garder mon offre'),
      },
  );
  add(
    (c.unansweredReviews ?? 0) > 0 && {
      id: 'reviews',
      urgent: true,
      icon: MessageSquareReply,
      tag: t('À faire'),
      title: (c.unansweredReviews ?? 0) > 1 ? t('{n} avis sans réponse', { n: c.unansweredReviews ?? 0 }) : t('1 avis sans réponse'),
      body: t('Une réponse courte rassure les prochaines clientes.'),
      to: '/pro/avis',
      action: t('Répondre'),
    },
  );

  /* 2 · Ce qui bloque ses outils et sa page. */
  add(
    c.instagram === null && {
      id: 'instagram',
      icon: Video,
      tag: t('Ma pub'),
      title: t('Ajoutez votre Instagram'),
      body: t('Votre vidéo « Ma pub » affichera votre vrai compte.'),
      to: '/pro/qr',
      action: t('Ajouter mon Instagram'),
    },
  );
  add(
    actives < 3 && {
      id: 'services',
      icon: ListPlus,
      tag: t('Votre page'),
      title: actives === 0 ? t('Ajoutez vos prestations') : t('Seulement {n} prestation(s)', { n: actives }),
      body: t('Plus de choix, plus de réservations possibles.'),
      to: '/pro/catalogue',
      action: t('Ajouter'),
    },
  );
  // Salon placé au centre de sa commune à l'inscription (9 déc. 2026, plus de carte à régler) : l'adresse
  // vaut encore le nom de la commune tant que la pro ne l'a pas précisée.
  add(
    !!salon.address && salon.address.trim() === salon.city.trim() && {
      id: 'carte',
      icon: MapPin,
      tag: t('Votre page'),
      title: t('Placez votre salon sur la carte'),
      body: t('Vos clientes trouvent l’entrée sans appeler.'),
      to: '/pro/salon',
      action: t('Placer'),
    },
  );
  add(!salon.coverUrl && { id: 'cover', icon: Camera, tag: t('Votre page'), title: t('Ajoutez une photo'), body: t('C’est la première chose qu’on voit.'), to: '/pro/photos', action: t('Ajouter une photo') });
  add(
    (salon.works?.length ?? 0) < 3 && {
      id: 'works',
      icon: Images,
      tag: t('Votre page'),
      title: t('Montrez vos réalisations'),
      body: t('Trois photos de votre travail suffisent.'),
      to: '/pro/photos?onglet=realisations',
      action: t('Ajouter'),
    },
  );
  add(!salon.description?.trim() && { id: 'description', icon: PenLine, tag: t('Votre page'), title: t('Présentez votre salon'), body: t('Deux phrases : votre spécialité, votre ambiance.'), to: '/pro/mon-salon', action: t('Écrire') });

  /* 3 · Le levier de son offre. */
  if (plan === 'free' && c.trialAvailable) {
    add({
      id: 'trial',
      upsell: true,
      icon: Gift,
      tag: t('Offert'),
      title: t('3 mois de Max offerts'),
      body: t('L’IA relance vos clientes, plus fidélité et promotions, sans payer.'),
      to: '/pro/abonnement',
      action: t('Activer mon essai'),
    });
  } else if (plan === 'free') {
    // 11 déc. 2026 (demande du propriétaire : pousser Max) : on propose Max directement, argument IA.
    add(UPSELL_MAX());
  }
  if (payant) {
    const leviers: ProTip[] = [];
    if (c.depositOn === false) leviers.push({ id: 'deposit', icon: Wallet, tag: t('Inclus dans votre offre'), title: t('Fini les rendez-vous oubliés'), body: t('Un petit versement CCP pour réserver.'), to: '/pro/profil/versement', action: t('Régler') });
    if (c.loyaltyOn === false) leviers.push({ id: 'loyalty', icon: Gift, tag: t('Inclus dans votre offre'), title: t('Lancez votre fidélité'), body: t('Un cadeau après quelques visites.'), to: '/pro/profil/fidelite', action: t('Créer') });
    if (c.promosOn === false) leviers.push({ id: 'promos', icon: BadgePercent, tag: t('Inclus dans votre offre'), title: t('Remplissez vos heures creuses'), body: t('Une promotion, affichée avec le prix barré.'), to: '/pro/promotions', action: t('Créer') });
    // Un levier par jour, en tournant : la même idée ne revient pas chaque matin.
    if (leviers.length) add(leviers[c.dayIndex % leviers.length]);
    if (plan === 'pro')
      add(
        equipe
          ? { id: 'upsell-max', upsell: true, icon: Crown, tag: `${t('Offre Max')} · ${prix('salon')}`, title: t('Toute votre équipe en ligne'), body: t('Un agenda par personne, jusqu’à 8, et l’IA qui relance vos clientes.'), to: '/pro/abonnement', action: t('Voir l’offre Max') }
          : UPSELL_MAX(),
      );
  }
  add(c.showPhone === false && { id: 'phone', icon: Phone, tag: t('Votre page'), title: t('Affichez votre numéro'), body: t('Vos clientes vous appellent en un toucher.'), to: '/pro/profil/regles', action: t('Afficher') });

  /* 4 · Ses gestes du quotidien, avec SON lien. */
  const quotidien: ProTip[] = [
    {
      id: 'bio',
      quotidien: true,
      icon: Link2,
      title: t('Votre lien dans votre bio'),
      body: c.link ? t('{lien} : fini « {question} » en message.', { lien: c.link, question: c.question }) : t('Fini « {question} » en message.', { question: c.question }),
      to: '/pro/lien',
      action: t('Copier mon lien'),
    },
    { id: 'video', quotidien: true, icon: Video, title: t('Postez « Ma pub » en story'), body: t('Votre vidéo est prête, avec vos prestations.') },
  ];
  quotidien.forEach((_, n) => {
    if (out.length < MAX_TIPS) add(quotidien[(n + c.dayIndex) % quotidien.length]);
  });

  return out.slice(0, MAX_TIPS);
}
