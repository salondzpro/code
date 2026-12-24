/**
 * Réservation POUR QUELQU'UN D'AUTRE, contre la production, comptes jetables (`jetables.mjs`) :
 *
 *   node --env-file=.env scripts/check-booking-for-other.mjs
 *
 * 1. La personne a un compte → le rendez-vous est sur SON compte et dans SES rendez-vous.
 * 2. Elle n'en a pas → son numéro seul l'identifie.
 * 3. Qui a réservé est conservé, et retrouve ces rendez-vous dans les siens.
 * 4. Les limites se lisent sur la personne concernée, pas sur celle qui réserve.
 */
import { call, compte, controle, db, ok, reserver, salonDe } from './jetables.mjs';

await controle(async () => {
  const pro = await compte('autre-pro', 'pro', 'Karim Controle', '+213550990183');
  const amel = await compte('autre-a', 'client', 'Amel Controle', '+213550990184');
  const bilal = await compte('autre-b', 'client', 'Bilal Controle', '+213550990185');
  const salon = await salonDe(pro);
  const ligne = async (id) => (await db.from('bookings').select('client_id, client_name, booked_by, booked_by_name').eq('id', id).maybeSingle()).data;
  const pourBilal = { beneficiary: { fullName: 'Bilal Controle', phone: '0550990185' } };

  const b1 = await reserver(amel, salon, '10:00', pourBilal);
  const l1 = b1.json?.id ? await ligne(b1.json.id) : null;
  ok(b1.status === 201 && l1?.client_id === bilal.id, `personne avec un compte : sur SON compte (${b1.status})`);
  ok(l1?.booked_by === amel.id && l1?.booked_by_name === 'Amel Controle', 'qui a réservé est conservé');
  const b2 = await reserver(amel, salon, '11:00', { beneficiary: { fullName: 'Nadia Autre', phone: '0550990189' } });
  const l2 = b2.json?.id ? await ligne(b2.json.id) : null;
  ok(b2.status === 201 && l2?.client_id === null && l2?.client_name === 'Nadia Autre', `personne sans compte : par son numéro (${b2.status})`);

  const siens = async (qui) => ((await call('GET', '/me/bookings?scope=upcoming&limit=50', qui.token)).json?.items ?? []).map((x) => x.id);
  const chezAmel = await siens(amel);
  ok([b1, b2].every((b) => chezAmel.includes(b.json?.id)), 'celle qui a réservé retrouve les deux');
  const chezBilal = await siens(bilal);
  ok(chezBilal.includes(b1.json?.id) && !chezBilal.includes(b2.json?.id), 'la personne concernée voit le sien, pas l’autre');

  const b3 = await reserver(amel, salon, '14:00', pourBilal);
  ok(b3.status === 201, `deuxième rendez-vous de Bilal (${b3.status})`);
  const b4 = await reserver(amel, salon, '15:00', pourBilal);
  ok(b4.status >= 400 && b4.status < 500, `troisième : refusé, limite de 2 par personne (${b4.status} ${b4.json?.error?.code ?? ''})`);
  const b5 = await reserver(amel, salon, '16:00');
  ok(b5.status === 201, `Amel réserve encore pour elle-même (${b5.status} ${b5.json?.error?.code ?? ''})`);
});
