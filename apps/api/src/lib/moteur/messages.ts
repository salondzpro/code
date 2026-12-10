/**
 * Textes des messages du moteur, écrits DIRECTEMENT dans la langue de la personne (fr / ar / en) :
 * `lib/notifI18n.ts` les laisse tels quels (`data.kind = 'moteur'`). Courts, sans emoji ajouté, sans
 * promesse de remise : le moteur ne propose jamais une réduction que le salon n'a pas décidée.
 */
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

  if (politique === 'retour') {
    if (bras === 'creneau' && jour && c.heure)
      return {
        title: { fr: `${c.salon} : ${jour} à ${c.heure}, c’est libre`, ar: `${c.salon}: ${jour} على ${c.heure} متاح`, en: `${c.salon}: ${jour} at ${c.heure} is free` }[l],
        body: visite,
      };
    return { title: { fr: `Envie de revenir chez ${c.salon} ?`, ar: `هل تريد العودة إلى ${c.salon}؟`, en: `Back to ${c.salon}?` }[l], body: visite };
  }

  if (politique === 'favori') {
    const ou = jour && c.heure ? { fr: `${jour} à ${c.heure}`, ar: `${jour} على ${c.heure}`, en: `${jour} at ${c.heure}` }[l] : null;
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
