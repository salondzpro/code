/**
 * RECOMMANDATIONS AUTOMATIQUES du pilotage (11 déc. 2026) : ce qu'il faut faire en premier, déduit des
 * chiffres réels, classé par impact commercial × confiance ÷ coût. Pur calcul (testable seul) ; chaque
 * recommandation dit sur quels chiffres elle repose. Aucune n'agit d'elle-même.
 */

export type Cout = 'faible' | 'moyen' | 'eleve';
export type Categorie = 'conversion' | 'liquidite' | 'acquisition' | 'fidelisation' | 'pros' | 'algorithme';

export interface Recommandation {
  id: string;
  categorie: Categorie;
  titre: string;
  detail: string;
  /** 1 (faible) à 5 (fort) : effet attendu sur les rendez-vous réalisés et le chiffre. */
  impact: number;
  cout: Cout;
  /** 0 à 1 : solidité des chiffres sur lesquels elle repose. */
  confiance: number;
  score: number;
  lien?: string;
}

export interface EntreeRecommandations {
  salons: { id: string; nom: string; enLigne90: number; refus90: number }[];
  trafic: { src: string; sessions: number; moins2s: number; salon: number; quand: number; reserve: number; inscriptionPro: number; proEnLigne: number; entree: string | null }[];
  depenses: Record<string, number>;
  liquidite: { wilaya: number; cote: string; salons: number; score: number; manques: string[]; enLigne30: number; favoris: number; vues30: number }[];
  pros: { etape: string; nom: string }[];
  segments: Record<string, number>;
  requetes: { reponseMedianeMin: number | null; expirees: number; aValider: number };
  politiques: { politique: string; mode: string; ombre: { decisions: number }; live: { closes: number }; effet: { probPositif: number } | null }[];
  notifications: { comptes: number; joignables: number };
  nomWilaya: (code: number) => string;
  nomPolitique: (p: string) => string;
}

const PAYANTES = new Set(['tiktok', 'facebook', 'instagram', 'snapchat', 'google']);
const confiance = (n: number) => Math.max(0.2, Math.min(0.95, n / (n + 10)));
const pct = (x: number) => `${Math.round(x * 100)} %`;
const FACTEUR: Record<Cout, number> = { faible: 1, moyen: 1.6, eleve: 2.5 };

export function recommander(e: EntreeRecommandations): Recommandation[] {
  const r: Omit<Recommandation, 'score'>[] = [];

  // 1. Demandes perdues chez un salon : la cliente était là, prête à venir.
  for (const s of e.salons) {
    if (s.enLigne90 < 4) continue;
    const taux = s.refus90 / s.enLigne90;
    if (taux < 0.2) continue;
    r.push({
      id: `auto-confirm:${s.id}`,
      categorie: 'conversion',
      titre: `Confirmation automatique chez ${s.nom}`,
      detail: `${pct(taux)} des demandes en ligne perdues sur 90 jours (${s.refus90} sur ${s.enLigne90}, refus ou expiration). Chaque demande perdue est une cliente qui part ailleurs.`,
      impact: 5,
      cout: 'faible',
      confiance: confiance(s.enLigne90),
      lien: `/admin/salons/${s.id}`,
    });
  }

  // 2. Trafic payant qui n'atteint jamais un salon.
  for (const t of e.trafic) {
    if (!PAYANTES.has(t.src) || t.sessions < 300) continue;
    const depense = Object.entries(e.depenses)
      .filter(([k]) => k.split('|')[0] === t.src)
      .reduce((s, [, v]) => s + v, 0);
    if (t.reserve === 0 && t.salon < t.sessions * 0.02) {
      const page = t.entree === '/telecharger' || t.entree === '/app' ? ` Les visites arrivent sur ${t.entree}, une page de téléchargement sans chemin de réservation.` : '';
      r.push({
        id: `trafic:${t.src}`,
        categorie: 'acquisition',
        titre: `Couper ou réorienter ${t.src}`,
        detail: `${t.sessions.toLocaleString('fr-FR')} visites, ${pct(t.moins2s / t.sessions)} repartent en moins de 2 s, ${t.salon} voient un salon, ${t.reserve} réservation.${page}${depense ? ` Dépense : ${Math.round(depense)} €.` : ''} Une pub cliente doit mener à une page de salon ou à la place de marché de SA wilaya.`,
        impact: 4,
        cout: 'faible',
        confiance: confiance(t.sessions / 30),
        lien: '/admin/marketing',
      });
    }
  }

  // 3. Canal qui convertit : y mettre l'effort.
  const meilleurs = e.trafic.filter((t) => t.sessions >= 20 && t.reserve > 0).sort((a, b) => b.reserve / b.sessions - a.reserve / a.sessions);
  if (meilleurs[0]) {
    const t = meilleurs[0];
    r.push({
      id: `canal:${t.src}`,
      categorie: 'acquisition',
      titre: `Le canal qui réserve : ${t.src}`,
      detail: `${pct(t.salon / t.sessions)} des visites voient un salon, ${pct(t.reserve / t.sessions)} réservent (${t.reserve} sur ${t.sessions}). Pousser les pros à partager leur lien et leur QR sur ce canal.`,
      impact: 3,
      cout: 'faible',
      confiance: confiance(t.sessions / 5),
    });
  }

  // 4. Liquidité : densité locale avant étendue.
  const zones = [...e.liquidite].sort((a, b) => b.enLigne30 + b.favoris + b.vues30 / 10 - (a.enLigne30 + a.favoris + a.vues30 / 10));
  if (zones.length && !zones.some((z) => z.salons >= 10)) {
    const z = zones[0]!;
    r.push({
      id: `densite:${z.wilaya}:${z.cote}`,
      categorie: 'liquidite',
      titre: `Concentrer le recrutement des pros sur ${e.nomWilaya(z.wilaya)} (${z.cote === 'women' ? 'femmes' : 'hommes'})`,
      detail: `Liquidité ${z.score}/100 : ${z.salons} salon${z.salons > 1 ? 's' : ''} réservable${z.salons > 1 ? 's' : ''}, métiers absents : ${z.manques.slice(0, 3).join(', ') || 'aucun'}. Aucune zone n'atteint 10 salons ; une cliente qui ne trouve rien près d'elle ne revient pas.`,
      impact: 5,
      cout: 'moyen',
      confiance: 0.7,
    });
  }

  // 5. Pros inscrits pas encore en ligne, puis en ligne sans aucune demande.
  const horsLigne = e.pros.filter((p) => p.etape === 'salon' || p.etape === 'horaires' || p.etape === 'inscrit');
  if (horsLigne.length) {
    r.push({
      id: 'pros:hors-ligne',
      categorie: 'pros',
      titre: `Faire mettre en ligne ${horsLigne.length} pro${horsLigne.length > 1 ? 's' : ''}`,
      detail: `Inscrits mais invisibles des clientes : ${horsLigne.slice(0, 4).map((p) => p.nom).join(', ')}${horsLigne.length > 4 ? '…' : ''}. Un message WhatsApp de l'équipe débloque la plupart.`,
      impact: 4,
      cout: 'faible',
      confiance: 0.8,
      lien: '/admin/salons',
    });
  }
  const sansDemande = e.pros.filter((p) => p.etape === 'en_ligne');
  if (sansDemande.length >= 2) {
    r.push({
      id: 'pros:sans-demande',
      categorie: 'pros',
      titre: `${sansDemande.length} salons en ligne sans aucune demande`,
      detail: `${sansDemande.slice(0, 4).map((p) => p.nom).join(', ')}${sansDemande.length > 4 ? '…' : ''} : leur faire partager « Ma pub », leur lien en bio Instagram et le QR au comptoir. Leurs propres clientes sont la première demande.`,
      impact: 4,
      cout: 'faible',
      confiance: 0.6,
      lien: '/admin/salons',
    });
  }

  // 6. Temps de réponse des pros.
  if (e.requetes.reponseMedianeMin != null && e.requetes.reponseMedianeMin > 30) {
    r.push({
      id: 'reponse',
      categorie: 'conversion',
      titre: `Les pros répondent en ${e.requetes.reponseMedianeMin} min (médiane)`,
      detail: `${e.requetes.expirees} demandes expirées sur ${e.requetes.aValider} à valider. Proposer la confirmation automatique aux salons lents.`,
      impact: 3,
      cout: 'faible',
      confiance: confiance(e.requetes.aValider),
    });
  }

  // 7. Moteur : passer en réel ce qui a des candidates, arrêter ce qui ne marche pas.
  for (const p of e.politiques) {
    if (p.mode === 'shadow' && p.ombre.decisions >= 3) {
      r.push({
        id: `moteur:reel:${p.politique}`,
        categorie: 'algorithme',
        titre: `Passer « ${e.nomPolitique(p.politique)} » en réel`,
        detail: `${p.ombre.decisions} décisions calculées en ombre. Le groupe témoin mesurera l'effet réel dès les premiers envois.`,
        impact: 3,
        cout: 'faible',
        confiance: 0.5,
      });
    }
    if (p.mode === 'live' && p.live.closes >= 100 && p.effet && p.effet.probPositif < 0.2) {
      r.push({
        id: `moteur:arret:${p.politique}`,
        categorie: 'algorithme',
        titre: `Arrêter « ${e.nomPolitique(p.politique)} »`,
        detail: `Sur ${p.live.closes} décisions closes, l'effet réel est positif avec ${pct(p.effet.probPositif)} de probabilité seulement : elle n'apporte pas de rendez-vous en plus.`,
        impact: 3,
        cout: 'faible',
        confiance: 1 - p.effet.probPositif,
      });
    }
  }

  // 8. Fidélisation : clientes qui décrochent.
  const decrochent = (e.segments.a_risque ?? 0) + (e.segments.perdue ?? 0);
  const retour = e.politiques.find((p) => p.politique === 'retour');
  if (decrochent >= 3 && retour && retour.mode !== 'live') {
    r.push({
      id: 'fidelite:retour',
      categorie: 'fidelisation',
      titre: `${decrochent} clientes décrochent`,
      detail: `Leur dernière visite date de plus de deux fois leur rythme habituel. La politique « Retour au bon moment » les relance sans remise.`,
      impact: 3,
      cout: 'faible',
      confiance: confiance(decrochent),
    });
  }

  // 9. Joignabilité : sans notification, aucune relance ne part.
  if (e.notifications.comptes >= 10 && e.notifications.joignables / e.notifications.comptes < 0.3) {
    r.push({
      id: 'notifications',
      categorie: 'fidelisation',
      titre: `${pct(e.notifications.joignables / e.notifications.comptes)} des comptes joignables par notification`,
      detail: `${e.notifications.joignables} comptes sur ${e.notifications.comptes} ont un appareil inscrit. Toute relance (rappels, créneaux libérés, moteur) est plafonnée par ce chiffre : pousser l'application après chaque réservation.`,
      impact: 3,
      cout: 'moyen',
      confiance: 0.8,
    });
  }

  return r
    .map((x) => ({ ...x, confiance: Number(x.confiance.toFixed(2)), score: Number(((x.impact * x.confiance) / FACTEUR[x.cout]).toFixed(2)) }))
    .sort((a, b) => b.score - a.score);
}
