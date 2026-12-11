/**
 * Inscription depuis un téléphone (11 déc. 2026) : une adresse qui PARAÎT juste doit passer, et un
 * champ secondaire (retour, provenance) ne bloque jamais la création du compte.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailSignupSchema } from './schemas';
import { emailValide, nettoyerEmail } from '../../constants/src/email';

const base = { password: 'motdepasse-test-123', role: 'pro', fullName: 'Prénom Nom', phone: '+213550000000' };
const invisible = String.fromCharCode(0x200b);

test('adresse avec caractère invisible, espace, point final, majuscules : acceptée et nettoyée', () => {
  for (const email of [`prenom.nom@gmail.com${invisible}`, ' Prenom.Nom@Gmail.com ', 'prenom.nom@gmail.com.', 'prenom.nom@gmail,com']) {
    const r = emailSignupSchema.safeParse({ ...base, email });
    assert.ok(r.success, email);
    assert.equal(r.data.email, 'prenom.nom@gmail.com');
  }
});

test('écran et serveur voient la même adresse', () => {
  const tapee = `prenom.nom@gmail.com${invisible}`;
  assert.ok(emailValide(nettoyerEmail(tapee)));
  assert.equal(emailSignupSchema.parse({ ...base, email: tapee }).email, nettoyerEmail(tapee));
});

test('retour et provenance inattendus ne bloquent pas l’inscription', () => {
  const r = emailSignupSchema.safeParse({ ...base, email: 'a@b.dz', next: 'https://ailleurs.com', acq: { src: 'x'.repeat(90), at: -1 }, gender: '' });
  assert.ok(r.success);
  assert.equal(r.data.next, '/');
  assert.equal(r.data.acq, undefined);
});

test('une vraie adresse fausse reste refusée, en français', () => {
  const r = emailSignupSchema.safeParse({ ...base, email: 'prenom.nom' });
  assert.ok(!r.success);
  assert.equal(r.error.issues[0]?.message, 'Adresse e-mail invalide.');
});

test('un salon à plusieurs métiers peut avoir plus de 6 spécialités (mise en ligne)', async () => {
  const { updateSalonSchema } = await import('./schemas');
  const { CATEGORY_IDS } = await import('../../constants/src/categories');
  const r = updateSalonSchema.safeParse({ isPublished: true, categoryIds: [...CATEGORY_IDS.slice(0, 9), CATEGORY_IDS[0]] });
  assert.ok(r.success);
  assert.equal(r.data.categoryIds?.length, 9);
});
