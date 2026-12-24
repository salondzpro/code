/**
 * L'idempotence tient-elle VRAIMENT ? Contre la production, comptes jetables (`jetables.mjs`).
 *
 *   node --env-file=.env scripts/check-idempotence.mjs
 *
 * Les cas d'un réseau qui lâche : même clé et même corps → réponse d'origine rejouée ; même clé, corps
 * différent → 422 ; aucune clé → comme avant ; une réservation envoyée deux fois, l'une après l'autre puis
 * EN MÊME TEMPS → un seul rendez-vous.
 */
import { call, compte, controle, db, ok, reserver, RUN, salonDe } from './jetables.mjs';

await controle(async () => {
  const pro = await compte('idem-pro', 'pro', 'Karim Controle', '+213550990181');
  const cliente = await compte('idem-cli', 'client', 'Amel Controle', '+213550990182');
  const k = `verif-${RUN}-aaaaaaaa`;
  const nom = { fullName: 'Amel Controle' };
  const a = await call('PATCH', '/me', cliente.token, nom, k);
  ok(a.status === 200, `premier envoi (${a.status})`);
  const b = await call('PATCH', '/me', cliente.token, nom, k);
  ok(b.status === 200 && b.headers.get('idempotency-replayed') === 'true', `reprise, même corps : réponse rejouée (${b.status})`);
  const c = await call('PATCH', '/me', cliente.token, { fullName: 'Autre Nom' }, k);
  ok(c.status === 422, `même clé, autre corps : refusé (${c.status})`);
  const d = await call('PATCH', '/me', cliente.token, nom);
  ok(d.status === 200, `sans clé : accepté (${d.status})`);

  const salon = await salonDe(pro);
  const r1 = await reserver(cliente, salon, '10:00', {}, `rdv-${RUN}-aaaaaaaa`);
  const r2 = await reserver(cliente, salon, '10:00', {}, `rdv-${RUN}-aaaaaaaa`);
  ok(r1.status === 201 && r2.json?.id === r1.json?.id, `réservation rejouée : le même rendez-vous (${r1.status}, ${r2.status})`);
  const deux = await Promise.all([1, 2].map(() => reserver(cliente, salon, '11:00', {}, `rdv-${RUN}-bbbbbbbb`)));
  ok(deux.some((x) => x.status === 201), `deux envois simultanés (${deux.map((x) => x.status).join(', ')})`);
  const n = await db.from('bookings').select('id', { count: 'exact', head: true }).eq('salon_id', salon.id);
  ok(n.count === 2, `rendez-vous en base : ${n.count} pour 4 envois`);
});
