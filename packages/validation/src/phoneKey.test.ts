/** Clés de comparaison des numéros du carnet « Mes contacts » : tous pays, jamais +213 imposé. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneKey, samePhone, whatsappDigits, callingCodeOf } from '../../constants/src/phone';

test('un indicatif présent est respecté, jamais remplacé', () => {
  assert.equal(phoneKey('+33 6 12 34 56 78'), '+33612345678');
  assert.equal(phoneKey('0033 6 12 34 56 78'), '+33612345678');
  assert.equal(phoneKey('+1 (555) 123-4567'), '+15551234567');
  assert.equal(phoneKey('+213 661 23 45 67'), '+213661234567');
  assert.equal(phoneKey('00213661234567'), '+213661234567');
});

test('le 0 national après l’indicatif est retiré', () => {
  assert.equal(phoneKey('+213 (0) 661 23 45 67'), '+213661234567');
  assert.equal(phoneKey('+33 (0)6 12 34 56 78'), '+33612345678');
});

test('sans indicatif : celui de la personne qui tient le carnet, sinon 213', () => {
  assert.equal(phoneKey('0661 23 45 67'), '+213661234567');
  assert.equal(phoneKey('661-23-45-67'), '+213661234567');
  assert.equal(phoneKey('06 12 34 56 78', '33'), '+33612345678');
});

test('déjà international sans le plus', () => {
  assert.equal(phoneKey('213661234567'), '+213661234567');
  assert.equal(phoneKey('33612345678'), '+33612345678');
  assert.equal(phoneKey('33612345678', '213'), '+33612345678');
});

test('un même numéro écrit de plusieurs façons = une seule clé', () => {
  assert.ok(samePhone('0661234567', '+213 661 23 45 67'));
  assert.ok(samePhone('+213661234567', '00213 661 234 567'));
  assert.ok(!samePhone('+33661234567', '+213661234567')); // même fin, pays différents : pas la même personne
});

test('illisible → null', () => {
  assert.equal(phoneKey(''), null);
  assert.equal(phoneKey('abc'), null);
  assert.equal(phoneKey('123'), null);
  assert.equal(phoneKey(null), null);
});

test('poste et WhatsApp', () => {
  assert.equal(phoneKey('+213 661 23 45 67;ext=12'), '+213661234567');
  assert.equal(whatsappDigits('0661234567'), '213661234567');
  assert.equal(whatsappDigits('+33 6 12 34 56 78'), '33612345678');
  assert.equal(callingCodeOf('+33612345678'), '33');
  assert.equal(callingCodeOf('+213661234567'), '213');
  assert.equal(callingCodeOf('0661234567'), null);
});
