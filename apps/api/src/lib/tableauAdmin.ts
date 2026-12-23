/**
 * TABLEAU DE BORD ET FINANCES DE L'ADMINISTRATION (13 déc. 2026, refonte demandée par le propriétaire).
 *
 * Un seul appel pour l'accueil : ce qu'il faut traiter, les chiffres clés, la courbe des 30 jours,
 * les derniers rendez-vous et les derniers salons. Tout est lu dans les vraies tables, rien n'est
 * estimé. Les compteurs généraux restent ceux de `admin_overview` (une seule définition).
 */
import { db } from './supabase';
import { unwrap } from './errors';
import { camelize } from './mappers';
import { readAllPlans } from './plans';
import { etatsAppli } from './appliPro';

const JOURS = 30;
const jourAlger = (d: Date | string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));

/** Les 30 dernières dates (heure d'Alger), de la plus ancienne à aujourd'hui. */
function joursRecents(): string[] {
  const out: string[] = [];
  for (let i = JOURS - 1; i >= 0; i--) out.push(jourAlger(new Date(Date.now() - i * 86_400_000)));
  return out;
}

interface SalonLigne {
  id: string;
  name: string;
  city: string | null;
  is_published: boolean;
  suspended_at: string | null;
  suspension_level: string | null;
  owner_id: string;
  owner_phone: string | null;
  bookings_30: number;
  created_at: string;
}

export async function tableauAdmin() {
  const depuis = new Date(Date.now() - JOURS * 86_400_000).toISOString();
  const [overview, rdv30, comptes30, salons, signalements, paiements, derniers, nonVus, plans] = await Promise.all([
    db.rpc('admin_overview'),
    db.from('bookings').select('created_at, status, salon_id').gte('created_at', depuis).limit(20_000),
    db.from('profiles').select('created_at, role').gte('created_at', depuis).limit(20_000),
    db.rpc('admin_salons_page', { p_q: null, p_status: null, p_wilaya: null, p_limit: 5000, p_offset: 0 }),
    db.from('review_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    db.from('plan_payments').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    db.rpc('admin_rdv_page', { p_vue: 'recents', p_limit: 8 }),
    db.rpc('admin_rdv_page', { p_vue: 'non_vus', p_limit: 1 }),
    readAllPlans(),
  ]);

  const lignes = (unwrap(salons) as SalonLigne[]) ?? [];
  // Salons masqués par la plateforme (vitrine, démonstration, fraude) : hors de tous les chiffres.
  const masques = new Set(lignes.filter((s) => s.suspension_level === 'hidden').map((s) => s.id));

  const jours = joursRecents();
  const parJour = new Map(jours.map((j) => [j, { jour: j, reservations: 0, annulations: 0, clientes: 0, pros: 0 }]));
  const statuts: Record<string, number> = {};
  for (const b of (unwrap(rdv30) as { created_at: string; status: string; salon_id: string }[]) ?? []) {
    if (masques.has(b.salon_id)) continue;
    const p = parJour.get(jourAlger(b.created_at));
    if (p) {
      p.reservations++;
      if (b.status === 'cancelled') p.annulations++;
    }
    statuts[b.status] = (statuts[b.status] ?? 0) + 1;
  }
  for (const c of (unwrap(comptes30) as { created_at: string; role: string }[]) ?? []) {
    const p = parJour.get(jourAlger(c.created_at));
    if (p) c.role === 'pro' ? p.pros++ : p.clientes++;
  }

  const visibles = lignes.filter((s) => s.is_published && !s.suspended_at);
  const sansRdv = visibles.filter((s) => !Number(s.bookings_30));
  const brouillonsActifs = lignes.filter((s) => !s.is_published && !s.suspended_at && Number(s.bookings_30) > 0);

  // Deux salons en ligne pour un même numéro : les clientes réservent dans celui que le pro ne
  // regarde plus (cas réel du 23 déc. 2026). On nomme les salons pour en masquer un.
  const parNumero = new Map<string, SalonLigne[]>();
  for (const s of visibles) if (s.owner_phone) parNumero.set(s.owner_phone, [...(parNumero.get(s.owner_phone) ?? []), s]);
  const doublons = [...parNumero.values()].filter((l) => l.length > 1);

  // Pros qui travaillent mais qu'aucune notification n'atteint : preuves de `lib/appliPro.ts`.
  const actifs = visibles.filter((s) => Number(s.bookings_30) > 0);
  const appli = await etatsAppli(actifs.map((s) => s.owner_id)).catch(() => null);
  const sansNotif = appli ? actifs.filter((s) => !appli.get(s.owner_id)?.notifications) : [];

  // Offres : seules celles encore valables comptent (une offre échue redevient Gratuit à la lecture).
  const offres = { free: 0, pro: 0, salon: 0, essai: 0 };
  for (const s of lignes) {
    const p = plans.get(s.id);
    const plan = p?.plan ?? 'free';
    offres[plan]++;
    if (plan !== 'free' && p?.trial) offres.essai++;
  }

  const rdvRows = (unwrap(derniers) as Record<string, unknown>[]) ?? [];
  return {
    ...(unwrap(overview) as Record<string, unknown>),
    serie: [...parJour.values()],
    statuts30: statuts,
    aTraiter: {
      signalements: signalements.count ?? 0,
      paiementsEnAttente: paiements.count ?? 0,
      salonsSansRdv: sansRdv.length,
      rdvNonVus: Number((unwrap(nonVus) as { total_count: number }[])?.[0]?.total_count ?? 0),
      doublons: doublons.map((l) => ({ id: l[0]!.id, noms: l.map((s) => s.name), telephone: l[0]!.owner_phone! })),
      prosSansNotif: sansNotif.map((s) => ({ id: s.id, name: s.name })),
      brouillonsActifs: brouillonsActifs.map((s) => ({ id: s.id, name: s.name, bookings30: Number(s.bookings_30) })),
    },
    offres,
    derniersRdv: rdvRows.map(({ total_count: _t, client_phone: _p, ...r }) => camelize(r)),
    nouveauxSalons: [...lignes]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 6)
      .map((s) => ({ id: s.id, name: s.name, city: s.city, createdAt: s.created_at, isPublished: s.is_published, bookings30: Number(s.bookings_30) })),
  };
}

/**
 * FINANCES : ce que la PLATEFORME encaisse (abonnements payés par Chargily, en production seulement)
 * et, à part, le montant des rendez-vous terminés dans les salons — qui n'est pas à elle.
 */
export async function financesAdmin() {
  const depuis = new Date(Date.now() - JOURS * 86_400_000).toISOString();
  const [paiements, termines, plans, salons] = await Promise.all([
    db
      .from('plan_payments')
      .select('id, salon_id, plan, months, amount_da, livemode, status, paid_at, plan_until, created_at, salons(name, slug)')
      .order('created_at', { ascending: false })
      .limit(500),
    db.from('bookings').select('price_da, salons!inner(suspension_level)').eq('status', 'completed').or('suspension_level.is.null,suspension_level.neq.hidden', { referencedTable: 'salons' }).gte('starts_at', depuis).limit(20_000),
    readAllPlans(),
    db.from('salons').select('id, name').limit(5000),
  ]);
  const rows = (unwrap(paiements) as Record<string, unknown>[]) ?? [];
  const payes = rows.filter((p) => p.status === 'paid' && p.livemode);
  const il30 = Date.now() - JOURS * 86_400_000;
  const somme = (l: Record<string, unknown>[]) => l.reduce((a, p) => a + Number(p.amount_da ?? 0), 0);

  // Abonnements en cours : payés (hors essai) et essais, avec leur échéance.
  const noms = new Map(((unwrap(salons) as { id: string; name: string }[]) ?? []).map((s) => [s.id, s.name]));
  const enCours = [...plans.entries()]
    .filter(([id, p]) => p.plan !== 'free' && noms.has(id))
    .map(([id, p]) => ({ salonId: id, name: noms.get(id)!, plan: p.plan, until: p.until, trial: !!p.trial }))
    .sort((a, b) => (a.until ?? '9999').localeCompare(b.until ?? '9999'));

  return {
    encaisse: somme(payes),
    encaisse30: somme(payes.filter((p) => p.paid_at && new Date(p.paid_at as string).getTime() >= il30)),
    paiementsPayes: payes.length,
    enAttente: rows.filter((p) => p.status === 'pending').length,
    modeTest: rows.length > 0 && rows.every((p) => !p.livemode),
    montantSalons30: ((unwrap(termines) as { price_da: number }[]) ?? []).reduce((a, b) => a + Number(b.price_da ?? 0), 0),
    abonnements: {
      payants: enCours.filter((x) => !x.trial).length,
      essais: enCours.filter((x) => x.trial).length,
      pro: enCours.filter((x) => x.plan === 'pro').length,
      max: enCours.filter((x) => x.plan === 'salon').length,
    },
    echeances: enCours.slice(0, 30),
    paiements: rows.map((p) => camelize(p)),
  };
}
