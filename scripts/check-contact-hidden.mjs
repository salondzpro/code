/**
 * NUMÉRO DU SALON : le choix du professionnel est-il respecté ? Contre la production, comptes jetables.
 *
 *   node --env-file=.env scripts/check-contact-hidden.mjs
 *
 * Désactivé (par défaut) : ni appel, ni WhatsApp, ni numéro, sur aucun écran client NI dans les réponses de
 * l'API. Activé : la cliente peut appeler. (« Afficher mon numéro aux clients », 26 nov. 2026.)
 */
import { chromium } from 'playwright-core';
import { call, CHROME, compte, controle, ok, pageConnectee, reserver, salonDe, WEB } from './jetables.mjs';

const NUMERO = '551234567';
const chiffres = (t) => t.replace(/\D/g, '');
let nav = null;
await controle(async () => {
  try {
    const pro = await compte('num-pro', 'pro', 'Karim Controle', '+213550990186');
    const cliente = await compte('num-cli', 'client', 'Amel Controle', '+213550990187');
    const salon = await salonDe(pro, { autoConfirm: true });
    const rdv = await reserver(cliente, salon, '10:00');
    if (rdv.status !== 201) throw new Error(`réservation : ${rdv.status} ${rdv.text.slice(0, 200)}`);
    nav = await chromium.launch({ executablePath: CHROME });
    const page = await pageConnectee(nav, cliente);
    const ecrans = [
      ['page du salon', `/s/${salon.slug}`, salon.name],
      ['mes rendez-vous', '/rendez-vous', salon.name],
      ['fiche du rendez-vous', `/rendez-vous/${rdv.json.id}`, salon.name],
      ['confirmation', `/rendez-vous/${rdv.json.id}/confirme`, salon.name],
    ];
    const lire = async (chemin, attendu) => {
      await page.goto(WEB + chemin, { waitUntil: 'domcontentloaded' });
      const charge = await page.waitForFunction((x) => document.body.innerText.includes(x), attendu, { timeout: 20_000 }).then(() => true, () => false);
      await page.waitForTimeout(1_500);
      const v = await page.evaluate(() => ({ appel: document.querySelectorAll('a[href^="tel:"], a[href*="wa.me"]').length, texte: document.body.innerText }));
      return { charge, visible: v.appel > 0 || chiffres(v.texte).includes(NUMERO) };
    };
    const api = async () => (await Promise.all([call('GET', `/salons/${salon.slug}`), call('GET', '/me/bookings?scope=upcoming', cliente.token), call('GET', `/bookings/${rdv.json.id}`, cliente.token)])).map((r) => r.status === 200 && r.text.includes(NUMERO));

    console.log('\nNuméro masqué (par défaut)');
    ok((await api()).every((x) => !x), 'aucune réponse de l’API ne porte le numéro');
    for (const [nom, chemin, attendu] of ecrans) {
      const v = await lire(chemin, attendu);
      ok(v.charge && !v.visible, `${nom} : ${!v.charge ? `écran non chargé (${page.url()})` : v.visible ? 'NUMÉRO VISIBLE' : 'rien'}`);
    }
    console.log('\nNuméro affiché par le pro');
    const mis = await call('PUT', '/pro/contact-settings', pro.token, { showPhone: true });
    ok(mis.status === 200, `réglage activé (${mis.status})`);
    const v = await lire(ecrans[2][1], ecrans[2][2]);
    ok(v.charge && v.visible, `fiche du rendez-vous : ${v.visible ? 'la cliente peut appeler' : 'numéro absent'}`);
  } finally {
    await nav?.close().catch(() => undefined);
  }
});
