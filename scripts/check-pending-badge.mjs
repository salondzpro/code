/**
 * PASTILLE DES DEMANDES à confirmer sur l'onglet du pro, contre la production, comptes jetables :
 *
 *   node --env-file=.env scripts/check-pending-badge.mjs
 *
 * 0 → 1 → 2 demandes : le compte suit SANS actualiser ; une confirmation le fait baisser. Lu depuis « Ma
 * page » : l'accueil et la liste marquent vues les demandes qu'ils affichent, et la pastille y retombe
 * exprès — ce que le dernier point vérifie.
 */
import { chromium } from 'playwright-core';
import { call, CHROME, compte, controle, ok, pageConnectee, reserver, salonDe, WEB } from './jetables.mjs';

let nav = null;
await controle(async () => {
  try {
    const pro = await compte('past-pro', 'pro', 'Karim Controle', '+213550990188');
    const a = await compte('past-a', 'client', 'Amel Controle', '+213550990190');
    const b = await compte('past-b', 'client', 'Bilal Controle', '+213550990191');
    const salon = await salonDe(pro);
    nav = await chromium.launch({ executablePath: CHROME });
    const page = await pageConnectee(nav, pro);
    await page.goto(`${WEB}/pro/ma-page`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.nvb a[href="/pro/reservations"]', { timeout: 25_000 });
    await page.waitForTimeout(4_000);
    const lire = () => page.evaluate(() => document.querySelector('.nvb a[href="/pro/reservations"] .nvd')?.textContent.trim() ?? '0');
    const attendre = async (voulu, quoi) => {
      const t = Date.now();
      let vu;
      while ((vu = await lire()) !== voulu && Date.now() - t < 15_000) await page.waitForTimeout(100);
      ok(vu === voulu, `${quoi} : ${vu}${vu === voulu ? ` en ${((Date.now() - t) / 1000).toFixed(1)} s` : `, attendu ${voulu}`}`);
    };
    await attendre('0', 'aucune demande');
    const r1 = await reserver(a, salon, '10:00');
    ok(r1.json?.status === 'pending', `demande envoyée (${r1.status}, ${r1.json?.status})`);
    await attendre('1', 'une demande');
    await reserver(b, salon, '11:00');
    await attendre('2', 'deux demandes');
    await call('POST', `/pro/bookings/${r1.json.id}/status`, pro.token, { status: 'confirmed' });
    await attendre('1', 'après une confirmation');
    await page.click('.nvb a[href="/pro/reservations"]');
    await attendre('0', 'demandes affichées, donc vues');
  } finally {
    await nav?.close().catch(() => undefined);
  }
});
