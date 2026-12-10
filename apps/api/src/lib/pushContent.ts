/**
 * Ce qu'une notification POUSSÉE doit porter en plus de son texte : un emoji qui dit le type d'un
 * coup d'œil, la destination exacte dans l'application, et le compteur à poser sur l'icône.
 *
 * POURQUOI ICI ET PAS À LA CRÉATION : les notifications naissent à sept endroits (réservation,
 * annulation, report, rappels, liste d'attente, modération, démonstration). Mettre l'emoji et
 * l'adresse à chacun garantissait qu'un nouveau type sorte un jour sans. `lib/push.ts` est le
 * passage OBLIGÉ de tout ce qui part vers un téléphone : la règle vit donc là, une fois.
 *
 * Le texte en base reste NU (sans emoji) : il s'affiche aussi dans la liste des notifications de
 * l'application, où l'icône de type est déjà présente et où un emoji ferait doublon.
 */

/** Une notification s'adresse au client ou au professionnel — `data.audience` le dit pour les types partagés. */
type Public = 'client' | 'pro';

/**
 * Emoji par type. Les rappels et les mouvements de rendez-vous sont partagés entre les deux
 * publics : seul `booking_created` change de sens (le pro reçoit une DEMANDE, le client une
 * CONFIRMATION de sa réservation).
 */
const EMOJI: Record<string, string | Record<Public, string>> = {
  // Le pro reçoit un NOUVEAU rendez-vous (📅) ; le client, l'accusé de sa DEMANDE (📨).
  booking_created: { pro: '📅', client: '📨' },
  booking_confirmed: '✅',
  booking_cancelled: '❌',
  booking_rescheduled: '🔄',
  booking_reminder: '⏰',
  booking_completed: '⭐',
  // Une absence signalée pèse dans les règles anti-abus : c'est un avertissement, pas une information.
  booking_no_show: '⚠️',
  // Une demande attend encore une réponse : action requise.
  request_pending: '⚠️',
  slot_freed: '✨',
};

export function emojiFor(type: string, audience: Public): string {
  const e = EMOJI[type];
  if (!e) return '🔔';
  return typeof e === 'string' ? e : e[audience];
}

/** Le titre tel qu'il apparaît sur l'écran verrouillé : l'emoji d'abord, il se lit avant les mots. */
export function pushTitle(type: string, audience: Public, titre: string, data?: Record<string, unknown>): string {
  // Nouveautés publiées par l'administration (`lib/proNews.ts`) : leur propre emoji.
  if (data?.kind === 'news') return `📣 ${titre}`;
  // Campagnes de l'administration (`lib/campaigns.ts`) : le titre tel qu'écrit — l'auteur choisit son emoji.
  if (data?.kind === 'campaign') return titre;
  // Moteur de croissance (`lib/moteur`) : le titre seul, sans emoji ajouté.
  if (data?.kind === 'moteur') return titre;
  // Demande expirée sans réponse (`lib/moteur/demandes.ts`) : un avertissement.
  if (data?.kind === 'expire_nudge') return `⚠️ ${titre}`;
  // Bilan marketing du dimanche aux pros (`lib/moteur/marketing.ts`).
  if (data?.kind === 'marketing_pro') return `📈 ${titre}`;
  // Bilan du soir des pros (`lib/dailyRecap.ts`) : son emoji est déjà dans le titre.
  if (data?.kind === 'daily_recap') return titre;
  // Essai offert annoncé (6 déc. 2026) : ses emojis sont déjà dans le titre.
  if (data?.kind === 'plan_trial_gift') return titre;
  // Un salon mis en favori (`lib/favoriteNotif.ts`) : un cœur, pas l'étoile des rendez-vous terminés.
  if (data?.kind === 'favorite') return `❤️ ${titre}`;
  return `${emojiFor(type, audience)} ${titre}`;
}

/**
 * Où mène un appui sur la notification. Une notification qui ouvre l'accueil oblige à retrouver
 * soi-même le rendez-vous dont elle parle — c'est exactement ce qu'elle était censée éviter.
 *
 * `data.url` posée à la création l'emporte (la liste d'attente vise une page de réservation
 * précise) ; sinon on déduit du rendez-vous concerné, côté pro ou côté client.
 */
export function pushUrl(
  n: { data: Record<string, unknown>; booking_id: string | null },
  audience: Public,
): string {
  const id = n.booking_id ?? (typeof n.data?.bookingId === 'string' ? n.data.bookingId : null);
  // Sans rendez-vous : l'accueil de l'espace (pro) ou la liste des notifications (client).
  const parDefaut = id ? (audience === 'pro' ? `/pro/rendez-vous/${id}` : `/rendez-vous/${id}`) : audience === 'pro' ? '/pro' : '/notifications';
  const explicite = n.data?.url;
  // TOUJOURS DANS L'ESPACE DU DESTINATAIRE (2 déc. 2026) : une adresse posée à la création n'est
  // suivie que si elle est du bon côté. Une adresse cliente ouverte dans l'application PRO (qui ne
  // monte pas ces pages) affichait « Page introuvable », et l'inverse renvoyait un client au portail.
  if (typeof explicite === 'string' && explicite.startsWith('/') && !explicite.startsWith('//')) {
    if (estCheminPro(explicite) === (audience === 'pro')) return explicite;
  }
  return parDefaut;
}

/** `/pro`, `/pro/…`, `/pro?…` — jamais `/profil` ni `/professionnels`. */
export function estCheminPro(chemin: string): boolean {
  return /^\/pro(?:[/?#]|$)/.test(chemin);
}

/**
 * Le public visé. Le RÔLE du destinataire fait foi (un compte est client OU pro, jamais les deux) :
 * avant le 2 déc. 2026, seul `data.audience` était lu, et les notifications créées par la base pour
 * le professionnel (nouvelle réservation, annulation, demande expirée) partaient comme « client » —
 * avec l'adresse `/rendez-vous/…`, introuvable dans l'application Pro.
 */
export function audienceOf(data: Record<string, unknown>, role?: string | null): Public {
  if (role === 'pro') return 'pro';
  if (role === 'client') return 'client';
  return data?.audience === 'pro' ? 'pro' : 'client';
}
