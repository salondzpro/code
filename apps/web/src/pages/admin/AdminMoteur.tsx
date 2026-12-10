/**
 * Administration — CROISSANCE (10-11 déc. 2026). `GET /v1/admin/moteur`, `lib/moteur` (API),
 * migrations 0078-0079, `docs/MOTEUR_CROISSANCE.md`.
 *
 * Ordre de lecture : ce qu'il faut faire d'abord (recommandations classées par impact × confiance ÷
 * coût), les chiffres qui comptent, l'acquisition et son coût par canal, où le parcours casse pour
 * chaque canal, la liquidité par zone, le suivi des pros, les demandes et le temps de réponse, la
 * fidélité et les segments de clientes, les salons ; puis le moteur — politiques, étage
 * d'apprentissage (retour arrière), modèles versionnés, décisions récentes — et la vitesse de l'API.
 * Passer une politique en « Réel » envoie de vrais messages : confirmation en deux temps, niveau owner.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMe, useApi, type MoteurEtageApi, type MoteurModeApi, type MoteurPolitiqueStats, type MoteurTableau } from '@salondz/api-client';
import { Screen } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Button, Segmented, Skeleton } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

const nb = (x: number | null | undefined) => (x ?? 0).toLocaleString('fr-FR');
const pct = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? '—' : `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: x < 0.1 ? 1 : 0 })} %`);
const part = (a: number, b: number) => (b > 0 ? pct(a / b) : '—');
const da = (x: number | null | undefined) => `${nb(Math.round(x ?? 0))} DA`;
const eur = (x: number | null | undefined) => (x == null ? '—' : `${x.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`);
const heure = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' });

const NOM_POLITIQUE: Record<string, string> = { retour: 'Retour au bon moment', favori: 'Salon favori', panier: 'Réservation non terminée', alternative: 'Alternative après un refus', remplissage: 'Remplir les créneaux libres' };
const NOM_BRAS: Record<string, string> = { simple: 'Rappel simple', creneau: 'Créneau précis', avis: 'Note du salon', rappel: 'Rappel', rarete: 'Places restantes', promo: 'Promotion du salon' };
const NOM_MODE: Record<string, string> = { live: 'Réel', shadow: 'Ombre', holdout: 'Témoin', off: 'Éteint' };
const NOM_ETAGE: Record<string, string> = { regles: 'Règles + Thompson par message', contextuel: 'Thompson par segment', predictif: 'Modèle prédictif', renforcement: 'Apprentissage par renforcement' };
const NOM_ECART: Record<string, string> = { recharge: 'déjà contactées récemment', plafond_semaine: 'plafond de la semaine', ecart: 'écart minimal', fatigue: 'pause (sans réponse)', sans_creneau: 'salon complet', heure: 'pas leur heure', jour: 'pas leur jour', agenda_rempli: 'agenda déjà rempli', salon_hors_programme: 'salon sans relances' };
const NOM_SRC: Record<string, string> = { direct: 'Accès direct', appli: 'Depuis l’application' };
const NOM_COUT: Record<string, string> = { faible: 'coût faible', moyen: 'coût moyen', eleve: 'coût élevé' };
const NOM_ETAPE_PRO: Record<string, string> = { inscrit: 'Inscrit', salon: 'Salon créé', horaires: 'Horaires posés', en_ligne: 'En ligne', demande: '1re demande', prestation: '1re prestation' };
const NOM_SEGMENT: Record<string, string> = {
  a_venir: 'Rendez-vous à venir',
  a_jour: 'À jour',
  a_revoir: 'À revoir bientôt',
  a_risque: 'À risque',
  perdue: 'Perdues',
  sans_visite: 'Demande sans visite',
  jamais: 'Jamais réservé',
};
const nomBras = (b: string) => (/^remise(\d+)$/.test(b) ? `Offre −${b.slice(6)} %` : (NOM_BRAS[b] ?? b));
const nomSrc = (s: string) => NOM_SRC[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

function Chiffre({ valeur, libelle }: { valeur: string; libelle: string }) {
  return (
    <div className="crd !gap-0 !py-3">
      <span className="block text-[1.714rem] font-semibold leading-tight tracking-[-0.6px]">{valeur}</span>
      <span className="block text-[0.857rem] text-muted">{libelle}</span>
    </div>
  );
}

function Ligne({ nom, valeur }: { nom: React.ReactNode; valeur: React.ReactNode }) {
  return (
    <div className="li">
      <span className="min-w-0 truncate">{nom}</span>
      <b className="whitespace-nowrap">{valeur}</b>
    </div>
  );
}

/** Ligne à deux étages : nom + valeur, puis le détail en gris. */
function Bloc({ nom, valeur, detail, alerte }: { nom: React.ReactNode; valeur?: React.ReactNode; detail?: React.ReactNode; alerte?: React.ReactNode }) {
  return (
    <div className="li !block">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate">{nom}</span>
        {valeur != null && <b className="whitespace-nowrap">{valeur}</b>}
      </div>
      {detail && <p className="mt-0.5 text-[0.857rem] text-muted">{detail}</p>}
      {alerte && <p className="mt-0.5 text-[0.857rem] font-semibold text-danger">{alerte}</p>}
    </div>
  );
}

function Barre({ valeur }: { valeur: number }) {
  return (
    <div className="mt-1.5 h-[6px] w-full overflow-hidden rounded-full bg-[var(--color-fill)]">
      <div className="h-full rounded-full bg-[var(--color-ink)]" style={{ width: `${Math.max(0, Math.min(100, valeur * 100))}%` }} />
    </div>
  );
}

export function AdminMoteur() {
  const { api } = useApi();
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['admin', 'moteur', days], queryFn: () => api.admin.moteur(days), staleTime: 60_000 });
  return (
    <Screen gap={16} width="page">
      <h1 className="h1">{t('Croissance')}</h1>
      <Segmented
        value={String(days)}
        onChange={(v) => setDays(Number(v))}
        label={t('Période')}
        options={[
          { value: '7', label: t('7 jours') },
          { value: '30', label: t('30 jours') },
          { value: '90', label: t('90 jours') },
        ]}
      />
      {q.isError ? (
        <ErrorMessage error={q.error} retry={() => void q.refetch()} />
      ) : q.isPending ? (
        <>
          <Skeleton className="h-[5rem] w-full !rounded-[var(--radius-card)]" />
          <Skeleton className="h-[12rem] w-full !rounded-[var(--radius-card)]" />
        </>
      ) : (
        <Contenu d={q.data} />
      )}
    </Screen>
  );
}

function Contenu({ d }: { d: MoteurTableau }) {
  const k = d.kpis;
  const r = k.reservations;
  const rq = d.requetes;
  return (
    <>
      <Recommandations d={d} />

      <div className="gr four grid grid-cols-2 gap-1.5">
        <Chiffre valeur={nb(k.clients.nouveaux)} libelle={t('nouveaux comptes clients')} />
        <Chiffre valeur={nb(k.clients.premieresResa)} libelle={t('premières réservations')} />
        <Chiffre valeur={nb(r.enLigne)} libelle={t('réservations en ligne')} />
        <Chiffre valeur={nb(r.realisees)} libelle={t('rendez-vous réalisés · {p}', { p: pct(r.tauxRealisation) })} />
        <Chiffre valeur={da(k.argent.caRealise)} libelle={t('chiffre réalisé des salons')} />
        <Chiffre valeur={da(k.argent.panierMoyen)} libelle={t('panier moyen')} />
        <Chiffre valeur={pct(k.remplissage.taux)} libelle={t('agendas remplis · 7 prochains jours')} />
        <Chiffre valeur={part(rq.expirees + rq.refusees, rq.enLigne)} libelle={t('demandes perdues (refus, expiration)')} />
        <Chiffre valeur={rq.reponseMedianeMin == null ? '—' : t('{n} min', { n: rq.reponseMedianeMin })} libelle={t('réponse médiane des pros')} />
        <Chiffre valeur={part(d.notifications.joignables, d.notifications.comptes)} libelle={t('comptes joignables par notification')} />
        <Chiffre valeur={da(k.argent.revenuPlateforme)} libelle={t('revenu Salon DZ (abonnements)')} />
        <Chiffre valeur={da(k.argent.valeurVieClient)} libelle={t('valeur vie cliente')} />
      </div>

      <Acquisition d={d} />
      <Trafic d={d} />
      <Liquidite d={d} />
      <Pros d={d} />
      <Demandes d={d} />
      <Fidelite d={d} />
      <Salons d={d} />
      <Moteur d={d} />
      <Latence d={d} />
    </>
  );
}

function Recommandations({ d }: { d: MoteurTableau }) {
  if (!d.recommandations.length) return null;
  return (
    <>
      <span className="h3">{t('À faire en premier')}</span>
      <div className="crd !gap-0 !py-1">
        {d.recommandations.slice(0, 8).map((x, i) => (
          <div key={x.id} className="li !block">
            <div className="flex items-baseline justify-between gap-3">
              <b className="min-w-0">
                {i + 1}. {x.titre}
              </b>
              {x.lien && (
                <Link to={x.lien} className="whitespace-nowrap text-[0.857rem] font-semibold underline">
                  {t('Ouvrir')}
                </Link>
              )}
            </div>
            <p className="mt-0.5 text-[0.857rem] text-muted">{x.detail}</p>
            <p className="mt-1 flex flex-wrap gap-1.5 text-[0.786rem]">
              <span className="pill soft">{t('impact {n}/5', { n: x.impact })}</span>
              <span className="pill soft">{t(NOM_COUT[x.cout] ?? x.cout)}</span>
              <span className="pill soft">{t('confiance {p}', { p: pct(x.confiance) })}</span>
            </p>
          </div>
        ))}
      </div>
    </>
  );
}

function Acquisition({ d }: { d: MoteurTableau }) {
  const lignes = d.acquisition.filter((a) => a.clientes || a.pros || a.depenseEur);
  if (!lignes.length) return null;
  return (
    <>
      <span className="h3">{t('Acquisition par canal')}</span>
      <div className="crd !gap-0 !py-1">
        {lignes.map((a) => (
          <Bloc
            key={a.src}
            nom={nomSrc(a.src)}
            valeur={a.depenseEur != null ? eur(a.depenseEur) : undefined}
            detail={
              <>
                {t('Clientes : {c} comptes ({n} nouveaux) · {r} 1res réservations · {v} venues · {ca}', { c: a.clientes, n: a.nouvellesClientes, r: a.premieresResa, v: a.venues, ca: da(a.caSalons) })}
                <br />
                {t('Pros : {p} inscrits · {e} en ligne · {dm} avec une demande', { p: a.pros, e: a.prosEnLigne, dm: a.prosAvecDemande })}
                {a.depenseEur != null && (
                  <>
                    <br />
                    {t('Coût : {r} par 1re réservation · {p} par pro en ligne', { r: eur(a.coutPremiereResaEur), p: eur(a.coutProEnLigneEur) })}
                  </>
                )}
              </>
            }
          />
        ))}
      </div>
    </>
  );
}

function Trafic({ d }: { d: MoteurTableau }) {
  const lignes = d.trafic.filter((x) => x.sessions >= 5);
  if (!lignes.length) return null;
  return (
    <>
      <span className="h3">{t('Où le parcours casse')}</span>
      <div className="crd !gap-0 !py-1">
        {lignes.map((x) => {
          const etapes = [
            { n: x.sessions - x.moins2s, l: t('restent plus de 2 s') },
            { n: x.salon, l: t('voient un salon') },
            { n: x.quand, l: t('choisissent un créneau') },
            { n: x.reserve, l: t('réservent') },
          ];
          // Plus grosse perte relative entre deux étapes (au moins 10 personnes avant).
          let pire = -1;
          let taux = 0;
          let prec = x.sessions;
          etapes.forEach((e, i) => {
            const perte = prec > 0 ? 1 - e.n / prec : 0;
            if (prec >= 10 && perte > taux) {
              taux = perte;
              pire = i;
            }
            prec = e.n;
          });
          return (
            <Bloc
              key={x.src}
              nom={nomSrc(x.src)}
              valeur={t('{n} visites', { n: nb(x.sessions) })}
              detail={
                <>
                  {etapes.map((e) => `${part(e.n, x.sessions)} ${e.l}`).join(' · ')}
                  {x.inscriptionPro ? ` · ${t('{n} inscriptions pro', { n: x.inscriptionPro })}` : ''}
                  {x.entree ? ` · ${t('arrivée : {p}', { p: x.entree })}` : ''}
                </>
              }
              alerte={pire >= 0 && taux >= 0.5 ? t('Rupture : {p} perdus avant « {e} »', { p: pct(taux), e: etapes[pire]!.l }) : undefined}
            />
          );
        })}
      </div>
    </>
  );
}

function Liquidite({ d }: { d: MoteurTableau }) {
  if (!d.liquidite.length) return null;
  return (
    <>
      <span className="h3">{t('Liquidité par zone')}</span>
      <div className="crd !gap-0 !py-1">
        {d.liquidite.map((z) => (
          <div key={`${z.wilaya}-${z.cote}`} className="li !block">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">
                {z.nom} · {z.cote === 'women' ? t('Femmes') : t('Hommes')}
              </span>
              <b className="whitespace-nowrap">{z.score}/100</b>
            </div>
            <Barre valeur={z.score / 100} />
            <p className="mt-1 text-[0.857rem] text-muted">
              {t('{s} salons réservables · {m}/{mt} métiers · {e} réservations en ligne 30 j · {p} perdues · agendas {r}', {
                s: z.salons,
                m: z.metiers,
                mt: z.metiersCote,
                e: z.enLigne30,
                p: z.perdues30,
                r: part(z.reserveMin, z.ouvertMin),
              })}
            </p>
            {z.manques.length > 0 && <p className="mt-0.5 text-[0.786rem] text-muted">{t('Absents : {m}', { m: z.manques.slice(0, 5).join(', ') })}</p>}
          </div>
        ))}
      </div>
    </>
  );
}

function Pros({ d }: { d: MoteurTableau }) {
  const p = d.pros;
  const etapes = [
    { nom: 'Inscrits', n: p.total },
    { nom: 'Salon créé', n: p.salon },
    { nom: 'Horaires posés', n: p.horaires },
    { nom: 'En ligne', n: p.enLigne },
    { nom: '1re demande en ligne', n: p.demande },
    { nom: '1re prestation réalisée', n: p.prestation },
  ];
  const bloques = p.pros.filter((x) => x.etape !== 'prestation').slice(0, 12);
  return (
    <>
      <span className="h3">{t('Suivi des professionnels')}</span>
      <div className="crd !gap-0 !py-1">
        {etapes.map((e) => (
          <div key={e.nom} className="li !block">
            <div className="flex items-baseline justify-between gap-3">
              <span>{t(e.nom)}</span>
              <b>
                {e.n} <span className="font-normal text-muted">{part(e.n, p.total)}</span>
              </b>
            </div>
            <Barre valeur={p.total ? e.n / p.total : 0} />
          </div>
        ))}
        <Ligne nom={t('Inscription → 1re demande (médiane)')} valeur={p.joursVersDemande == null ? '—' : t('{n} j', { n: p.joursVersDemande })} />
      </div>
      {bloques.length > 0 && (
        <div className="crd !gap-0 !py-1">
          {bloques.map((x) => (
            <Bloc
              key={`${x.nom}-${x.inscrit}`}
              nom={x.nom}
              valeur={<span className="pill soft !text-[0.786rem]">{t(NOM_ETAPE_PRO[x.etape] ?? x.etape)}</span>}
              detail={t('{s} · inscrit le {d}{a}', { s: nomSrc(x.src), d: heure(x.inscrit).slice(0, 5), a: x.autoConfirm === false ? ` · ${t('confirmation manuelle')}` : '' })}
            />
          ))}
        </div>
      )}
    </>
  );
}

function Demandes({ d }: { d: MoteurTableau }) {
  const rq = d.requetes;
  return (
    <>
      <span className="h3">{t('Demandes et réponses des pros')}</span>
      <div className="crd !gap-0 !py-1">
        <Ligne nom={t('Réservations en ligne')} valeur={nb(rq.enLigne)} />
        <Ligne nom={t('À valider par le pro')} valeur={nb(rq.aValider)} />
        <Ligne nom={t('Expirées sans réponse')} valeur={<span className={rq.expirees ? 'text-danger' : ''}>{nb(rq.expirees)}</span>} />
        <Ligne nom={t('Refusées par le pro')} valeur={nb(rq.refusees)} />
        <Ligne nom={t('Prises moins de 3 h avant')} valeur={nb(rq.derniereMinute)} />
        <Ligne
          nom={t('Temps de réponse (médiane · 90 %)')}
          valeur={rq.reponseMedianeMin == null ? <span className="font-normal text-muted">{t('mesuré depuis le 11 déc.')}</span> : t('{a} min · {b} min', { a: rq.reponseMedianeMin, b: rq.reponseP90Min ?? '—' })}
        />
      </div>
    </>
  );
}

function Fidelite({ d }: { d: MoteurTableau }) {
  const k = d.kpis;
  const s = d.segments;
  const ret = (j: string) => {
    const x = k.retention[j];
    return x && x.cohorte ? `${pct(x.revenus / x.cohorte)} (${x.revenus}/${x.cohorte})` : '—';
  };
  const ordre = ['a_venir', 'a_jour', 'a_revoir', 'a_risque', 'perdue', 'sans_visite', 'jamais'];
  const maxSem = Math.max(1, ...k.semaines.map((w) => w.enLigne));
  return (
    <>
      <span className="h3">{t('Fidélité')}</span>
      <div className="crd !gap-0 !py-1">
        <Ligne nom={t('Reviennent sous 7 jours')} valeur={ret('7')} />
        <Ligne nom={t('Reviennent sous 30 jours')} valeur={ret('30')} />
        <Ligne nom={t('Reviennent sous 90 jours')} valeur={ret('90')} />
        <Ligne nom={t('Rendez-vous par cliente')} valeur={k.argent.frequence ?? '—'} />
        <Ligne nom={t('Délai inscription → 1re réservation')} valeur={k.clients.delaiPremiereResaJours == null ? '—' : t('{n} j', { n: k.clients.delaiPremiereResaJours })} />
        <Ligne nom={t('Annulées par la cliente · par le salon · absences')} valeur={`${k.reservations.annuleesClient} · ${k.reservations.annuleesSalon} · ${k.reservations.absences}`} />
      </div>
      <span className="h3">{t('Clientes par comportement')}</span>
      <div className="crd !gap-0 !py-1">
        {ordre
          .filter((o) => s.segments[o])
          .map((o) => (
            <Ligne key={o} nom={t(NOM_SEGMENT[o] ?? o)} valeur={nb(s.segments[o])} />
          ))}
        <Ligne nom={t('Prochaine visite attendue sous 7 j · 30 j')} valeur={`${s.attendues7} · ${s.attendues30}`} />
        <Ligne nom={t('Suggestions refusées')} valeur={nb(s.optouts)} />
      </div>
      <span className="h3">{t('Réservations en ligne par semaine')}</span>
      <div className="crd">
        <div className="flex h-[110px] items-end gap-[3px]" role="img" aria-label={t('Réservations en ligne par semaine')}>
          {k.semaines.map((w) => (
            <div key={w.semaine} className="flex h-full flex-1 flex-col justify-end" title={`${w.semaine} · ${w.enLigne} en ligne · ${w.realisees} réalisés · ${w.nouveaux} comptes`}>
              <div className="w-full rounded-t-[3px] bg-[var(--color-ink)]" style={{ height: `${(w.enLigne / maxSem) * 100}%`, minHeight: w.enLigne ? 2 : 0 }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-[0.786rem] text-muted" dir="ltr">
          <span>{k.semaines[0]?.semaine.slice(5).split('-').reverse().join('/')}</span>
          <span>{k.semaines[k.semaines.length - 1]?.semaine.slice(5).split('-').reverse().join('/')}</span>
        </div>
      </div>
    </>
  );
}

function Salons({ d }: { d: MoteurTableau }) {
  return (
    <>
      <span className="h3">{t('Salons')}</span>
      <div className="crd !gap-0 !py-1">
        {d.kpis.salons.map((s) => {
          const refus = s.enLigne90 >= 4 ? s.refus90 / s.enLigne90 : 0;
          return (
            <Bloc
              key={s.id}
              nom={s.nom}
              valeur={da(s.ca)}
              detail={t('{e} en ligne · {r} réalisés · {v} vues 30 j · agenda {p}', { e: s.enLigne, r: s.realisees, v: s.vues, p: pct(s.remplissage) })}
              alerte={refus >= 0.25 ? t('{p} des demandes en ligne refusées ou expirées (90 j)', { p: pct(refus) }) : undefined}
            />
          );
        })}
      </div>
    </>
  );
}

function Moteur({ d }: { d: MoteurTableau }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const me = useAdminMe();
  const owner = me.data?.level === 'owner';
  const m = d.moteur;
  const [aConfirmer, setAConfirmer] = useState<{ politique: string; mode: MoteurModeApi } | null>(null);
  const rafraichir = () => void qc.invalidateQueries({ queryKey: ['admin', 'moteur'] });
  const reglages = useMutation({
    mutationFn: (p: { politique?: string; mode?: MoteurModeApi; etageMax?: MoteurEtageApi }) =>
      api.admin.setMoteurReglages({
        ...m.reglages,
        politiques: p.politique ? { ...m.reglages.politiques, [p.politique]: p.mode } : m.reglages.politiques,
        etageMax: p.etageMax ?? m.reglages.etageMax,
      }),
    onSuccess: () => {
      setAConfirmer(null);
      rafraichir();
    },
  });
  const passage = useMutation({ mutationFn: () => api.admin.runMoteur(), onSuccess: rafraichir });
  const modele = useMutation({ mutationFn: (v: string | null) => api.admin.setMoteurModele(v), onSuccess: rafraichir });
  const changer = (politique: string, mode: MoteurModeApi) => (mode === 'live' ? setAConfirmer({ politique, mode }) : reglages.mutate({ politique, mode }));
  const g = m.reglages;
  return (
    <>
      <span className="h3">{t('Moteur')}</span>
      {m.politiques.map((p) => (
        <Politique key={p.politique} p={p} owner={owner} onChange={(mode) => changer(p.politique, mode)} />
      ))}
      {aConfirmer && (
        <div className="crd">
          <p className="p">{t('« {p} » enverra de vrais messages aux clientes (hors groupe témoin de {n} %).', { p: t(NOM_POLITIQUE[aConfirmer.politique]!), n: g.temoinPct })}</p>
          <div className="flex gap-2">
            <Button icon={ICONE.oui} onClick={() => reglages.mutate(aConfirmer)} disabled={reglages.isPending}>
              {t('Passer en réel')}
            </Button>
            <Button icon={ICONE.non} variant="g" onClick={() => setAConfirmer(null)}>
              {t('Annuler')}
            </Button>
          </div>
        </div>
      )}
      {reglages.isError && <ErrorMessage error={reglages.error} />}
      <div className="crd !gap-0 !py-1">
        <Ligne nom={t('Groupe témoin')} valeur={`${g.temoinPct} %`} />
        <Ligne nom={t('Messages par cliente')} valeur={t('{n} par semaine au plus, {j} j d’écart', { n: g.plafondSemaine, j: g.ecartJours })} />
        <Ligne nom={t('Heures d’envoi')} valeur={`${g.heureDebut} h – ${g.heureFin} h`} />
        <Ligne nom={t('Version de la logique')} valeur={m.version} />
        {m.dernier && (
          <Ligne
            nom={t('Dernier passage · {h}', { h: heure(m.dernier.at) })}
            valeur={
              m.dernier.saute
                ? t('rien à envoyer ({r})', { r: m.dernier.saute === 'hors_heures' ? t('hors heures') : m.dernier.saute === 'tout_eteint' ? t('tout éteint') : m.dernier.saute })
                : t('{c} candidates · {d} décisions · {e} envoyés', {
                    c: Object.values(m.dernier.candidats).reduce((s, x) => s + x, 0),
                    d: Object.values(m.dernier.decisions).reduce((s, x) => s + x, 0),
                    e: m.dernier.envoyes,
                  })
            }
          />
        )}
        {m.dernier && Object.keys(m.dernier.ecartes).length > 0 && (
          <Ligne nom={t('Écartées')} valeur={Object.entries(m.dernier.ecartes).map(([k2, v]) => `${v} ${t(NOM_ECART[k2] ?? k2)}`).join(' · ')} />
        )}
      </div>
      {owner && (
        <Button icon={ICONE.reessayer} variant="g" onClick={() => passage.mutate()} disabled={passage.isPending}>
          {passage.isPending ? t('Passage en cours…') : t('Lancer un passage maintenant')}
        </Button>
      )}
      {passage.isError && <ErrorMessage error={passage.error} />}

      <span className="h3">{t('Apprentissage')}</span>
      <div className="crd">
        <Ligne nom={t('Étage en service')} valeur={t(NOM_ETAGE[m.etage] ?? m.etage)} />
        {owner && (
          <>
            <span className="text-[0.857rem] text-muted">{t('Étage maximal autorisé')}</span>
            <Segmented
              sm
              value={g.etageMax}
              onChange={(v) => reglages.mutate({ etageMax: v })}
              label={t('Étage maximal autorisé')}
              options={[
                { value: 'regles', label: t('Règles') },
                { value: 'contextuel', label: t('Segments') },
                { value: 'predictif', label: t('Prédictif') },
              ]}
            />
          </>
        )}
      </div>
      <div className="crd !gap-0 !py-1">
        {m.portes.map((p) => (
          <Ligne
            key={p.etage}
            nom={t(NOM_ETAGE[p.etage] ?? p.etage)}
            valeur={
              p.atteint ? (
                <span className="text-[var(--color-ok-fg)]">{t('seuil atteint')}</span>
              ) : (
                <span className="font-normal text-muted">{t('{d}/{dn} décisions · {c}/{cn} réalisés', { d: m.decisionsReelles, dn: nb(p.decisionsReelles), c: m.conversions, cn: nb(p.conversions) })}</span>
              )
            }
          />
        ))}
      </div>
      {m.modeles.length > 0 && (
        <div className="crd !gap-0 !py-1">
          {m.modeles.map((x) => (
            <Bloc
              key={x.version}
              nom={
                <>
                  {x.version} {m.modeleActif === x.version && <span className="pill soft !text-[0.786rem]">{t('en service')}</span>}
                </>
              }
              valeur={
                owner && x.valide && m.modeleActif !== x.version ? (
                  <button type="button" className="text-[0.857rem] font-semibold underline" onClick={() => modele.mutate(x.version)}>
                    {t('Utiliser')}
                  </button>
                ) : undefined
              }
              detail={t('AUC {a} · perte {l} (référence {r}) · {n} décisions{v}', {
                a: x.mesures.aucTest,
                l: x.mesures.loglossTest,
                r: x.mesures.loglossReference,
                n: x.mesures.n,
                v: x.valide ? '' : ` · ${t('non validé')}`,
              })}
            />
          ))}
          {owner && m.modeleActif && (
            <div className="li">
              <button type="button" className="text-[0.857rem] font-semibold underline" onClick={() => modele.mutate(null)}>
                {t('Retirer le modèle (retour aux règles)')}
              </button>
            </div>
          )}
        </div>
      )}

      {d.decisions.length > 0 && (
        <>
          <span className="h3">{t('Dernières décisions')}</span>
          <div className="crd !gap-0 !py-1">
            {d.decisions.map((x) => (
              <div key={x.id} className="li !block">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-semibold">{x.titre}</span>
                  <span className="pill soft whitespace-nowrap !text-[0.786rem]">{t(NOM_MODE[x.mode] ?? x.mode)}</span>
                </div>
                <p className="mt-0.5 text-[0.857rem] text-muted">{x.corps}</p>
                <p className="mt-0.5 text-[0.786rem] text-muted">
                  {heure(x.at)} · {t(NOM_POLITIQUE[x.politique] ?? x.politique)} · {t(nomBras(x.bras))}
                  {x.issue === 'completed' ? ` · ${t('réalisé')} ${da(x.ca)}` : x.reserve ? ` · ${t('réservé')}` : x.vu ? ` · ${t('vu')}` : ''}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Politique({ p, owner, onChange }: { p: MoteurPolitiqueStats; owner: boolean; onChange: (m: MoteurModeApi) => void }) {
  const taux = (g: { realisees: number; closes: number }) => (g.closes ? pct(g.realisees / g.closes) : '—');
  return (
    <div className="crd">
      <div className="flex items-baseline justify-between gap-3">
        <b>{t(NOM_POLITIQUE[p.politique] ?? p.politique)}</b>
        {!owner && <span className="pill soft !text-[0.786rem]">{t(NOM_MODE[p.mode] ?? p.mode)}</span>}
      </div>
      {owner && (
        <Segmented
          sm
          value={p.mode}
          onChange={onChange}
          label={t('Mode')}
          options={[
            { value: 'off', label: t('Éteint') },
            { value: 'shadow', label: t('Ombre') },
            { value: 'live', label: t('Réel') },
          ]}
        />
      )}
      <div className="!gap-0">
        <Ligne nom={t('Contactées')} valeur={t('{d} · {r} réalisés · {t}', { d: p.live.decisions, r: p.live.realisees, t: taux(p.live) })} />
        <Ligne nom={t('Témoin')} valeur={t('{d} · {r} réalisés · {t}', { d: p.temoin.decisions, r: p.temoin.realisees, t: taux(p.temoin) })} />
        <Ligne nom={t('Ombre')} valeur={t('{d} · {r} réalisés · {t}', { d: p.ombre.decisions, r: p.ombre.realisees, t: taux(p.ombre) })} />
        <Ligne
          nom={t('Effet réel')}
          valeur={
            p.effet ? (
              <>
                {p.effet.moyenne >= 0 ? '+' : ''}
                {(p.effet.moyenne * 100).toFixed(1)} pts{' '}
                <span className="font-normal text-muted">
                  [{(p.effet.bas * 100).toFixed(1)} ; {(p.effet.haut * 100).toFixed(1)}] · {t('{p} sûr', { p: pct(p.effet.probPositif) })}
                </span>
              </>
            ) : (
              <span className="font-normal text-muted">{t('pas encore mesurable')}</span>
            )
          }
        />
        {p.horsLigne && p.horsLigne.valeurCible != null && (
          <Ligne
            nom={t('Évaluation hors ligne')}
            valeur={
              <span className="font-normal text-muted">
                {t('meilleur message {c} · actuel {j} · {n} cas', { c: pct(p.horsLigne.valeurCible), j: pct(p.horsLigne.valeurJournal), n: p.horsLigne.n })}
              </span>
            }
          />
        )}
        {p.bras.filter((b) => b.decisions > 0 || !/^remise/.test(b.bras)).map((b) => (
          <Ligne key={b.bras} nom={t(nomBras(b.bras))} valeur={<span className="font-normal text-muted">{t('{d} envoyés · {p} estimé', { d: b.decisions, p: pct(b.moyenne) })}</span>} />
        ))}
      </div>
    </div>
  );
}

function Latence({ d }: { d: MoteurTableau }) {
  const l = d.latence;
  return (
    <>
      <span className="h3">{t('Vitesse de l’API')}</span>
      <div className="crd !gap-0 !py-1">
        <Ligne nom={t('Toutes les requêtes · depuis {h}', { h: heure(l.depuis) })} valeur={`p50 ${l.global.p50} · p95 ${l.global.p95} · p99 ${l.global.p99} ms`} />
        {l.routes.slice(0, 12).map((r) => (
          <div key={r.route} className="li !block">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[0.857rem]" dir="ltr">
                {r.route}
              </span>
              <b className="whitespace-nowrap text-[0.857rem]">p95 {r.p95} ms</b>
            </div>
            <p className="text-[0.786rem] text-muted">
              {t('{n} requêtes · p50 {a} · p99 {c} ms', { n: nb(r.total), a: r.p50, c: r.p99 })}
              {r.erreurs ? ` · ${t('{e} erreurs', { e: r.erreurs })}` : ''}
            </p>
          </div>
        ))}
      </div>
    </>
  );
}
