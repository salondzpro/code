/**
 * MOTEUR DE CROISSANCE — tests UNITAIRES (aucune base, aucun réseau) :
 *   pnpm --filter @salondz/api test (avec la suite), ou seul : tsx --test test/moteur-unite.test.ts
 * Loi Bêta, Thompson et propension, seau du groupe témoin, effet réel, textes fr/ar/en, rythmes.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seau, thompson, tirageBeta, uplift } from '../src/lib/moteur/hasard';
import { libelleJour, texteMoteur } from '../src/lib/moteur/messages';
import { MOTEUR_BRAS, MOTEUR_POLITIQUES, MOTEUR_RYTHME_JOURS } from '../../../packages/constants/src/moteur';
import { CATEGORY_IDS } from '../../../packages/constants/src/categories';

test('loi Bêta : moyenne a / (a + b)', () => {
  for (const [a, b] of [[1, 9], [5, 5], [30, 3], [0.5, 0.5]] as const) {
    let s = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) s += tirageBeta(a, b);
    assert.ok(Math.abs(s / n - a / (a + b)) < 0.015, `Bêta(${a}, ${b}) : ${s / n}`);
  }
});

test('Thompson : le meilleur bras gagne le plus souvent, propension cohérente', () => {
  let gagne = 0;
  for (let i = 0; i < 400; i++) {
    const c = thompson([
      { bras: 'faible', a: 2, b: 98 },
      { bras: 'fort', a: 30, b: 70 },
    ]);
    if (c.bras === 'fort') gagne += 1;
    assert.ok(c.propension > 0 && c.propension <= 1);
  }
  assert.ok(gagne > 380, `fort choisi ${gagne}/400`);
  const seul = thompson([{ bras: 'seul', a: 1, b: 9 }]);
  assert.equal(seul.propension, 1);
  // Sans donnée, deux bras identiques : propension ≈ 0,5, donc exploration réelle.
  const egal = thompson([
    { bras: 'a', a: 1, b: 9 },
    { bras: 'b', a: 1, b: 9 },
  ]);
  assert.ok(egal.propension > 0.35 && egal.propension < 0.65, `propension ${egal.propension}`);
});

test('groupe témoin : seau stable et réparti', () => {
  assert.equal(seau('compte-1'), seau('compte-1'));
  const parts = new Array(10).fill(0);
  let temoin = 0;
  for (let i = 0; i < 20000; i++) {
    const s = seau(`compte-${i}`);
    assert.ok(s >= 0 && s < 100);
    parts[Math.floor(s / 10)] += 1;
    if (s < 10) temoin += 1;
  }
  for (const p of parts) assert.ok(p > 1700 && p < 2300, `dizaine ${p}`);
  assert.ok(temoin > 1750 && temoin < 2250, `témoin ${temoin}`);
});

test('effet réel : nul quand les taux sont égaux, positif quand il l’est', () => {
  const nul = uplift(20, 200, 20, 200)!;
  assert.ok(nul.probPositif > 0.3 && nul.probPositif < 0.7, `nul ${nul.probPositif}`);
  assert.ok(nul.bas < 0 && nul.haut > 0);
  const net = uplift(60, 200, 10, 200)!;
  assert.ok(net.probPositif > 0.99 && net.moyenne > 0.15, `net ${net.moyenne}`);
  assert.equal(uplift(1, 1, 0, 0), null);
});

test('textes : chaque politique, chaque bras, chaque langue, sans trou', () => {
  const demain = new Date(Date.now() + 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  for (const p of MOTEUR_POLITIQUES)
    for (const b of MOTEUR_BRAS[p])
      for (const l of ['fr', 'ar', 'en'] as const) {
        const x = texteMoteur(p, b, l, { salon: 'Katia beauty', prestation: 'Coupe', jours: 33, jour: demain, heure: '14:00', libres: 2, note: 4.8 });
        assert.ok(x.title.length > 5 && x.body.length > 5, `${p}/${b}/${l}`);
        assert.ok(!/undefined|null|NaN/.test(x.title + x.body), `${p}/${b}/${l} : ${x.title} — ${x.body}`);
        assert.ok(x.title.length <= 80, `titre trop long ${x.title}`);
      }
  assert.equal(libelleJour(demain, 'fr'), 'demain');
  assert.equal(texteMoteur('retour', 'creneau', 'fr', { salon: 'X', jours: 30, jour: demain, heure: '09:30' }).title, 'X : demain à 09:30, c’est libre');
  // Sans créneau, le bras « créneau » retombe sur le rappel simple plutôt que d'écrire un trou.
  assert.equal(texteMoteur('retour', 'creneau', 'fr', { salon: 'X', jours: 30 }).title, 'Envie de revenir chez X ?');
});

test('rythmes : chaque métier de Salon DZ a le sien', () => {
  for (const id of CATEGORY_IDS) assert.ok(id in MOTEUR_RYTHME_JOURS, `rythme manquant : ${id}`);
});

/* ---------------------------------------------------------------- 2e lot (11 déc. 2026) */
import { auc, entrainer, evaluationIPS, predire, variables } from '../src/lib/moteur/modele';
import { recommander } from '../src/lib/moteur/recommandations';

test('modèle prédictif : apprend un signal réel, refuse le bruit', () => {
  // Données d'essai SYNTHÉTIQUES (test seulement) : le bras « creneau » convertit 3 fois mieux.
  const signal = Array.from({ length: 3000 }, (_, i) => {
    const arm = i % 2 ? 'creneau' : 'simple';
    const p = arm === 'creneau' ? 0.3 : 0.1;
    return { id: `s${i}`, policy: 'retour', arm, context: { etape: 'du', marche: 'women', valeur: 1500 }, y: (Math.random() < p ? 1 : 0) as 0 | 1 };
  });
  const m = entrainer(signal);
  assert.ok(m.mesures.aucTest > 0.6, `AUC ${m.mesures.aucTest}`);
  assert.ok(m.valide, 'un vrai signal doit être validé');
  const pc = predire(m, variables('retour', 'creneau', { etape: 'du', marche: 'women', valeur: 1500 }));
  const ps = predire(m, variables('retour', 'simple', { etape: 'du', marche: 'women', valeur: 1500 }));
  assert.ok(pc > ps + 0.1, `creneau ${pc} vs simple ${ps}`);
  const bruit = Array.from({ length: 3000 }, (_, i) => ({ id: `b${i}`, policy: 'retour', arm: i % 2 ? 'creneau' : 'simple', context: {}, y: (Math.random() < 0.1 ? 1 : 0) as 0 | 1 }));
  assert.equal(entrainer(bruit).valide, false, 'du bruit ne doit jamais être promu');
  assert.equal(auc([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1]), 1);
});

test('évaluation hors ligne : la politique cible meilleure ressort', () => {
  const logs = Array.from({ length: 4000 }, (_, i) => {
    const bras = i % 2 ? 'a' : 'b';
    const succes = (Math.random() < (bras === 'a' ? 0.3 : 0.1) ? 1 : 0) as 0 | 1;
    return { bras, propension: 0.5, succes, choixCible: 'a' };
  });
  const e = evaluationIPS(logs)!;
  assert.ok(e.valeurCible! > e.valeurJournal + 0.05, `cible ${e.valeurCible} journal ${e.valeurJournal}`);
  assert.equal(evaluationIPS([]), null);
});

test('recommandations : demandes perdues et trafic mort en tête', () => {
  const r = recommander({
    salons: [{ id: 's1', nom: 'Katia beauty', enLigne90: 16, refus90: 6 }],
    trafic: [{ src: 'tiktok', sessions: 7331, moins2s: 4149, salon: 0, quand: 0, reserve: 0, inscriptionPro: 1, proEnLigne: 1, entree: '/telecharger' }],
    depenses: { 'tiktok|pros-femmes': 26 },
    liquidite: [{ wilaya: 16, cote: 'women', salons: 2, score: 17, manques: ['onglerie'], enLigne30: 1, favoris: 0, vues30: 71 }],
    pros: [{ etape: 'salon', nom: 'A' }, { etape: 'en_ligne', nom: 'B' }, { etape: 'en_ligne', nom: 'C' }],
    segments: { a_risque: 3, perdue: 1 },
    requetes: { reponseMedianeMin: null, expirees: 5, aValider: 5 },
    politiques: [{ politique: 'retour', mode: 'shadow', ombre: { decisions: 3 }, live: { closes: 0 }, effet: null }],
    notifications: { comptes: 39, joignables: 8 },
    nomWilaya: (c) => `W${c}`,
    nomPolitique: (p) => p,
  });
  assert.ok(r.length >= 6);
  assert.ok(r[0]!.score >= r[r.length - 1]!.score);
  assert.ok(r.some((x) => x.id === 'auto-confirm:s1'));
  assert.ok(r.some((x) => x.id === 'trafic:tiktok' && /téléchargement/.test(x.detail)));
  for (const x of r) assert.ok(x.confiance > 0 && x.confiance <= 1 && x.impact >= 1 && x.impact <= 5);
});

test('textes : alternative et promotion du pro', () => {
  const demain = new Date(Date.now() + 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  const a = texteMoteur('alternative', 'creneau', 'fr', { salon: 'Nails', origine: 'Katia', jour: demain, heure: '15:00' });
  assert.equal(a.title, 'Nails a de la place demain à 15:00');
  assert.match(a.body, /Katia n’a pas pu confirmer/);
  const p = texteMoteur('retour', 'promo', 'fr', { salon: 'Katia', prestation: 'Pose gel', jours: 30, promo: '−20 %' });
  assert.equal(p.title, 'Katia : −20 % sur Pose gel');
  // Sans promotion décidée par le pro, jamais de remise inventée.
  assert.equal(texteMoteur('retour', 'promo', 'fr', { salon: 'Katia', jours: 30 }).title, 'Envie de revenir chez Katia ?');
});

/* ---------------------------------------------------------------- marketing ciblé (11 déc. 2026) */
import { MARKETING_NIVEAUX, MARKETING_REMISE_MIN, pctRemise } from '../../../packages/constants/src/moteur';

test('offres ciblées : niveaux, textes, jamais sans date limite', () => {
  assert.equal(pctRemise('remise15'), 15);
  assert.equal(pctRemise('creneau'), null);
  assert.ok(MARKETING_NIVEAUX.every((n) => n >= MARKETING_REMISE_MIN));
  const fin = new Date(Date.now() + 3_600_000 + 3 * 86_400_000).toISOString().slice(0, 10);
  const demain = new Date(Date.now() + 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  const r = texteMoteur('retour', 'remise20', 'fr', { salon: 'Katia', prestation: 'Pose gel', jours: 40, finOffre: fin });
  assert.equal(r.title, 'Katia : −20 % pour vous');
  assert.match(r.body, /date de 6 semaines\. Offre valable jusqu’à .+, déduite au salon\./);
  const p = texteMoteur('panier', 'remise10', 'fr', { salon: 'Katia', finOffre: fin });
  assert.equal(p.title, '−10 % pour finir votre réservation');
  const f = texteMoteur('remplissage', 'remise15', 'fr', { salon: 'Katia', jour: demain, heure: '14:00', finOffre: fin });
  assert.match(f.body, /^Place libre demain à 14:00\. Offre valable/);
  // Sans date limite (offre non créée), jamais de réduction annoncée.
  assert.doesNotMatch(texteMoteur('remplissage', 'remise15', 'fr', { salon: 'Katia', jour: demain, heure: '14:00' }).title, /%/);
  for (const l of ['fr', 'ar', 'en'] as const) {
    const x = texteMoteur('favori', 'remise30', l, { salon: 'K', jour: demain, heure: '10:00', finOffre: fin });
    assert.ok(!/undefined|null|NaN/.test(x.title + x.body), x.title + x.body);
  }
});
