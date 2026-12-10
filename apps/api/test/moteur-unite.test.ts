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
