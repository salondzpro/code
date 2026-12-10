/**
 * Textes des messages du moteur, écrits DIRECTEMENT dans la langue de la personne (fr / ar / en) :
 * `lib/notifI18n.ts` les laisse tels quels (`data.kind = 'moteur'`). Courts, sans emoji ajouté, sans
 * promesse de remise : le moteur ne propose jamais une réduction que le salon n'a pas décidée.
 */
import { pctRemise } from '@salondz/constants';
import type { Langue } from '../notifI18n';

export interface Contexte {
  salon: string;
  prestation?: string | null;
  /** Jours depuis la dernière visite. */
  jours?: number;
  /** Créneau proposé : jour (AAAA-MM-JJ, heure d'Alger) et heure (HH:MM). */
  jour?: string | null;
  heure?: string | null;
  /** Nombre de créneaux libres ce jour-là. */
  libres?: number;
  note?: number | null;
  /** Promotion DÉCIDÉE PAR LE PRO en cours sur ce salon (« −20 % »), jamais inventée par le moteur. */
  promo?: string | null;
  /** Salon qui n'a pas pu confirmer (politique `alternative`). */
  origine?: string | null;
  /** Dernier jour (AAAA-MM-JJ, Alger) d'une offre ciblée autorisée par le pro. */
  finOffre?: string | null;
}

const LOCALE: Record<Langue, string> = { fr: 'fr-FR', ar: 'ar-DZ', en: 'en-GB' };

function aujourdhuiAlger(decalage = 0): string {
  return new Date(Date.now() + 3_600_000 + decalage * 86_400_000).toISOString().slice(0, 10);
}

/** « aujourd'hui » / « demain » / « jeudi 12 ». */
export function libelleJour(jour: string, l: Langue): string {
  if (jour === aujourdhuiAlger()) return { fr: 'aujourd’hui', ar: 'اليوم', en: 'today' }[l];
  if (jour === aujourdhuiAlger(1)) return { fr: 'demain', ar: 'غدًا', en: 'tomorrow' }[l];
  return new Intl.DateTimeFormat(LOCALE[l], { weekday: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${jour}T12:00:00Z`));
}

function duree(jours: number, l: Langue): string {
  if (jours < 14) return { fr: `${jours} jours`, ar: `${jours} يومًا`, en: `${jours} days` }[l];
  const s = Math.round(jours / 7);
  if (s < 9) return { fr: `${s} semaines`, ar: `${s} أسابيع`, en: `${s} weeks` }[l];
  const m = Math.round(jours / 30);
  return { fr: `${m} mois`, ar: `${m} أشهر`, en: `${m} months` }[l];
}

export interface Texte {
  title: string;
  body: string;
}

export function texteMoteur(politique: string, bras: string, l: Langue, c: Contexte): Texte {
  const jour = c.jour ? libelleJour(c.jour, l) : null;
  const visite =
    c.jours != null
      ? {
          fr: `Votre dernière visite${c.prestation ? ` (${c.prestation})` : ''} date de ${duree(c.jours, l)}. Réservez en un toucher.`,
          ar: `آخر زيارة لك${c.prestation ? ` (${c.prestation})` : ''} كانت قبل ${duree(c.jours, l)}. احجز بلمسة واحدة.`,
          en: `Your last visit${c.prestation ? ` (${c.prestation})` : ''} was ${duree(c.jours, l)} ago. Book in one tap.`,
        }[l]
      : { fr: 'Réservez en un toucher.', ar: 'احجز بلمسة واحدة.', en: 'Book in one tap.' }[l];

  // OFFRE CIBLÉE (autorisée par le pro) : la réduction, sa date limite, et qu'elle se déduit au salon.
  const pct = pctRemise(bras);
  if (pct && c.finOffre) {
    const fin = libelleJour(c.finOffre, l);
    const pour = { fr: `${c.salon} : −${pct} % pour vous`, ar: `${c.salon}: خصم ${pct}% لك`, en: `${c.salon}: ${pct}% off for you` }[l];
    const valable = { fr: `Offre valable jusqu’à ${fin}, déduite au salon.`, ar: `العرض صالح حتى ${fin}، يُخصم في الصالون.`, en: `Valid until ${fin}, deducted at the salon.` }[l];
    const ou = jour && c.heure ? { fr: `${jour} à ${c.heure}`, ar: `${jour} على ${c.heure}`, en: `${jour} at ${c.heure}` }[l] : null;
    if (politique === 'panier')
      return {
        title: { fr: `−${pct} % pour finir votre réservation`, ar: `خصم ${pct}% لإتمام حجزك`, en: `${pct}% off to finish your booking` }[l],
        body: { fr: `Chez ${c.salon}, jusqu’à ${fin}, déduits au salon.`, ar: `عند ${c.salon}، حتى ${fin}، يُخصم في الصالون.`, en: `At ${c.salon}, until ${fin}, deducted at the salon.` }[l],
      };
    if (politique === 'retour' && c.jours != null)
      return { title: pour, body: `${visite.replace(/ Réservez en un toucher\.| احجز بلمسة واحدة\.| Book in one tap\./, '')} ${valable}` };
    if (ou)
      return {
        title: pour,
        body: `${{ fr: `Place libre ${ou}.`, ar: `مكان متاح ${ou}.`, en: `Free slot ${ou}.` }[l]} ${valable}`,
      };
    return { title: pour, body: valable };
  }

  if (politique === 'remplissage') {
    if (jour && c.heure)
      return {
        title: { fr: `${c.salon} : ${jour} à ${c.heure}, c’est libre`, ar: `${c.salon}: ${jour} على ${c.heure} متاح`, en: `${c.salon}: ${jour} at ${c.heure} is free` }[l],
        body: c.prestation
          ? { fr: `Votre prochaine ${c.prestation} approche. Réservez en un toucher.`, ar: `موعد ${c.prestation} القادم يقترب. احجز بلمسة واحدة.`, en: `Your next ${c.prestation} is coming up. Book in one tap.` }[l]
          : visite,
      };
    return { title: { fr: `Envie de revenir chez ${c.salon} ?`, ar: `هل تريد العودة إلى ${c.salon}؟`, en: `Back to ${c.salon}?` }[l], body: visite };
  }

  if (politique === 'retour') {
    if (bras === 'promo' && c.promo)
      return {
        title: { fr: `${c.salon} : ${c.promo}${c.prestation ? ` sur ${c.prestation}` : ''}`, ar: `${c.salon}: ${c.promo}${c.prestation ? ` على ${c.prestation}` : ''}`, en: `${c.salon}: ${c.promo}${c.prestation ? ` on ${c.prestation}` : ''}` }[l],
        body: visite,
      };
    if (bras === 'creneau' && jour && c.heure)
      return {
        title: { fr: `${c.salon} : ${jour} à ${c.heure}, c’est libre`, ar: `${c.salon}: ${jour} على ${c.heure} متاح`, en: `${c.salon}: ${jour} at ${c.heure} is free` }[l],
        body: visite,
      };
    return { title: { fr: `Envie de revenir chez ${c.salon} ?`, ar: `هل تريد العودة إلى ${c.salon}؟`, en: `Back to ${c.salon}?` }[l], body: visite };
  }

  if (politique === 'favori') {
    const ou = jour && c.heure ? { fr: `${jour} à ${c.heure}`, ar: `${jour} على ${c.heure}`, en: `${jour} at ${c.heure}` }[l] : null;
    if (bras === 'promo' && c.promo && ou)
      return {
        title: { fr: `${c.salon} : ${c.promo} en ce moment`, ar: `${c.salon}: ${c.promo} حاليًا`, en: `${c.salon}: ${c.promo} right now` }[l],
        body: { fr: `Votre salon favori a de la place ${ou}.`, ar: `صالونك المفضل متاح ${ou}.`, en: `Your favourite salon has a slot ${ou}.` }[l],
      };
    if (bras === 'avis' && c.note && ou)
      return {
        title: { fr: `${c.salon}, noté ${c.note.toFixed(1).replace('.', ',')}/5`, ar: `${c.salon}، تقييم ${c.note.toFixed(1)}/5`, en: `${c.salon}, rated ${c.note.toFixed(1)}/5` }[l],
        body: { fr: `Votre salon favori a de la place ${ou}.`, ar: `صالونك المفضل متاح ${ou}.`, en: `Your favourite salon has a slot ${ou}.` }[l],
      };
    return {
      title: { fr: `${c.salon} a de la place${jour ? ` ${jour}` : ''}`, ar: `${c.salon} متاح${jour ? ` ${jour}` : ''}`, en: `${c.salon} has a slot${jour ? ` ${jour}` : ''}` }[l],
      body: c.heure
        ? { fr: `Premier créneau libre : ${c.heure}. Réservez en un toucher.`, ar: `أول موعد متاح: ${c.heure}. احجز بلمسة واحدة.`, en: `First free slot: ${c.heure}. Book in one tap.` }[l]
        : visite,
    };
  }

  if (politique === 'alternative') {
    const ou = jour && c.heure ? { fr: `${jour} à ${c.heure}`, ar: `${jour} على ${c.heure}`, en: `${jour} at ${c.heure}` }[l] : null;
    const refus = c.origine
      ? { fr: `${c.origine} n’a pas pu confirmer votre demande.`, ar: `لم يتمكن ${c.origine} من تأكيد طلبك.`, en: `${c.origine} couldn’t confirm your request.` }[l]
      : { fr: 'Votre demande n’a pas pu être confirmée.', ar: 'لم يتم تأكيد طلبك.', en: 'Your request couldn’t be confirmed.' }[l];
    if (bras === 'avis' && c.note && ou)
      return {
        title: { fr: `${c.salon}, noté ${c.note.toFixed(1).replace('.', ',')}/5, libre ${ou}`, ar: `${c.salon}، تقييم ${c.note.toFixed(1)}/5، متاح ${ou}`, en: `${c.salon}, rated ${c.note.toFixed(1)}/5, free ${ou}` }[l],
        body: refus,
      };
    return {
      title: ou
        ? { fr: `${c.salon} a de la place ${ou}`, ar: `${c.salon} متاح ${ou}`, en: `${c.salon} has a slot ${ou}` }[l]
        : { fr: `${c.salon} a de la place`, ar: `${c.salon} متاح`, en: `${c.salon} has availability` }[l],
      body: `${refus} ${{ fr: 'Réservez en un toucher.', ar: 'احجز بلمسة واحدة.', en: 'Book in one tap.' }[l]}`,
    };
  }

  // panier
  if (bras === 'rarete' && jour && c.libres && c.libres <= 3)
    return {
      title: { fr: `${c.salon} : plus que ${c.libres} créneau${c.libres > 1 ? 'x' : ''} ${jour}`, ar: `${c.salon}: لم يبقَ إلا ${c.libres} مواعيد ${jour}`, en: `${c.salon}: only ${c.libres} slot${c.libres > 1 ? 's' : ''} left ${jour}` }[l],
      body: { fr: 'Votre réservation n’est pas terminée : il ne reste qu’à confirmer.', ar: 'حجزك لم يكتمل: لم يبقَ إلا التأكيد.', en: 'Your booking isn’t finished: just confirm it.' }[l],
    };
  return {
    title: { fr: `Votre réservation chez ${c.salon} n’est pas terminée`, ar: `حجزك عند ${c.salon} لم يكتمل`, en: `Your booking at ${c.salon} isn’t finished` }[l],
    body: { fr: 'Reprenez où vous en étiez : il ne reste qu’à confirmer.', ar: 'تابع من حيث توقفت: لم يبقَ إلا التأكيد.', en: 'Pick up where you left off: just confirm it.' }[l],
  };
}
