/** « Votre métier » (9 déc. 2026) : rien d'inventé, rien de hors métier, au plus 3 prestations de départ. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { METIERS_PRO, prestationsDuMetier } from '../../constants/src/metiers';
import { SERVICE_TEMPLATES } from '../../constants/src/serviceTemplates';
import { categoriesForMarket } from '../../constants/src/categories';

for (const [market, metiers] of Object.entries(METIERS_PRO)) {
  const duMarche = new Set(categoriesForMarket(market as 'women' | 'men').map((c) => c.id as string));
  for (const m of metiers) {
    test(`${market} / ${m.id} : prestations du référentiel, du bon côté, 3 au plus`, () => {
      const { depart, autres } = prestationsDuMetier(m);
      assert.ok(depart.length <= 3);
      if (m.id === 'autres') assert.equal(depart.length + autres.length, 0, 'Autres : rien proposé d’office');
      else assert.ok(depart.length >= 2, 'au moins deux prestations de départ');
      for (const c of m.categories) assert.ok(duMarche.has(c), `${c} n'est pas une spécialité ${market}`);
      for (const p of [...depart, ...autres]) {
        const ref = (SERVICE_TEMPLATES as Record<string, { name: string; priceDa: number; minutes: number }[]>)[p.categoryId]!.find((x) => x.name === p.name);
        assert.ok(ref, `${p.name} absent du référentiel`);
        assert.equal(p.priceDa, ref.priceDa);
        assert.equal(p.minutes, ref.minutes);
        assert.ok(m.categories.includes(p.categoryId), `${p.name} hors du métier`);
      }
      assert.equal(new Set(depart.map((p) => p.name)).size, depart.length);
    });
  }
}
