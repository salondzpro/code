/**
 * Administration — MOTEUR DE CROISSANCE (10 déc. 2026). `GET /v1/admin/moteur`, `lib/moteur` (API),
 * migration 0078, `docs/MOTEUR_CROISSANCE.md`.
 *
 * Ordre de lecture : les chiffres qui comptent (clientes, réservations réalisées, argent, rétention,
 * remplissage), les semaines, les canaux, les salons ; puis le moteur — chaque politique avec son mode
 * (éteint / ombre / réel), ce qu'elle a produit contre le groupe témoin, ses messages ; les seuils
 * d'apprentissage ; ce qu'il a décidé récemment ; la latence réelle de l'API.
 * Passer une politique en « Réel » envoie de vrais messages : confirmation en deux temps, niveau owner.
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMe, useApi, type MoteurModeApi, type MoteurPolitiqueStats, type MoteurTableau } from '@salondz/api-client';
import { Screen } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Button, Segmented, Skeleton } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

const nb = (x: number | null | undefined) => (x ?? 0).toLocaleString('fr-FR');
const pct = (x: number | null | undefined) => (x == null ? '—' : `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: x < 0.1 ? 1 : 0 })} %`);
const da = (x: number | null | undefined) => `${nb(Math.round(x ?? 0))} DA`;
const heure = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' });

const NOM_POLITIQUE: Record<string, string> = { retour: 'Retour au bon moment', favori: 'Salon favori', panier: 'Réservation non terminée' };
const NOM_BRAS: Record<string, string> = { simple: 'Rappel simple', creneau: 'Créneau précis', avis: 'Note du salon', rappel: 'Rappel', rarete: 'Places restantes' };
const NOM_MODE: Record<string, string> = { live: 'Réel', shadow: 'Ombre', holdout: 'Témoin', off: 'Éteint' };
const NOM_ETAGE: Record<string, string> = { contextuel: 'Thompson par segment', predictif: 'Modèle prédictif', renforcement: 'Apprentissage par renforcement' };
const NOM_ECART: Record<string, string> = { recharge: 'déjà contactées récemment', plafond_semaine: 'plafond de la semaine', ecart: 'écart minimal', fatigue: 'pause (sans réponse)', sans_creneau: 'salon complet' };
const NOM_SRC: Record<string, string> = { direct: 'Accès direct' };

function Chiffre({ valeur, libelle }: { valeur: string; libelle: string }) {
  return (
    <div className="crd !gap-0 !py-3">
      <span className="block text-[1.714rem] font-semibold leading-tight tracking-[-0.6px]">{valeur}</span>
      <span className="block text-[0.857rem] text-muted">{libelle}</span>
    </div>
  );
}

function Ligne({ nom, valeur }: { nom: string; valeur: React.ReactNode }) {
  return (
    <div className="li">
      <span className="min-w-0 truncate">{nom}</span>
      <b className="whitespace-nowrap">{valeur}</b>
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
  const ret = (j: string) => {
    const x = k.retention[j];
    return x && x.cohorte ? `${pct(x.revenus / x.cohorte)} (${x.revenus}/${x.cohorte})` : '—';
  };
  const maxSem = Math.max(1, ...k.semaines.map((s) => s.enLigne));
  return (
    <>
      <div className="gr four grid grid-cols-2 gap-1.5">
        <Chiffre valeur={nb(k.clients.nouveaux)} libelle={t('nouveaux comptes clients')} />
        <Chiffre valeur={nb(k.clients.premieresResa)} libelle={t('premières réservations')} />
        <Chiffre valeur={nb(r.enLigne)} libelle={t('réservations en ligne')} />
        <Chiffre valeur={nb(r.realisees)} libelle={t('rendez-vous réalisés · {p}', { p: pct(r.tauxRealisation) })} />
        <Chiffre valeur={da(k.argent.caRealise)} libelle={t('chiffre réalisé des salons')} />
        <Chiffre valeur={da(k.argent.panierMoyen)} libelle={t('panier moyen')} />
        <Chiffre valeur={pct(k.remplissage.taux)} libelle={t('agendas remplis · 7 prochains jours')} />
        <Chiffre valeur={da(k.argent.revenuPlateforme)} libelle={t('revenu Salon DZ (abonnements)')} />
      </div>

      <span className="h3">{t('Fidélité')}</span>
      <div className="crd !gap-0 !py-1">
        <Ligne nom={t('Reviennent sous 7 jours')} valeur={ret('7')} />
        <Ligne nom={t('Reviennent sous 30 jours')} valeur={ret('30')} />
        <Ligne nom={t('Reviennent sous 90 jours')} valeur={ret('90')} />
        <Ligne nom={t('Rendez-vous par cliente')} valeur={k.argent.frequence ?? '—'} />
        <Ligne nom={t('Valeur vie cliente')} valeur={da(k.argent.valeurVieClient)} />
        <Ligne nom={t('Délai inscription → 1re réservation')} valeur={k.clients.delaiPremiereResaJours == null ? '—' : t('{n} j', { n: k.clients.delaiPremiereResaJours })} />
        <Ligne nom={t('Annulées par la cliente · par le salon · absences')} valeur={`${r.annuleesClient} · ${r.annuleesSalon} · ${r.absences}`} />
      </div>

      <span className="h3">{t('Réservations en ligne par semaine')}</span>
      <div className="crd">
        <div className="flex h-[110px] items-end gap-[3px]" role="img" aria-label={t('Réservations en ligne par semaine')}>
          {k.semaines.map((s) => (
            <div key={s.semaine} className="flex h-full flex-1 flex-col justify-end" title={`${s.semaine} · ${s.enLigne} en ligne · ${s.realisees} réalisés · ${s.nouveaux} comptes`}>
              <div className="w-full rounded-t-[3px] bg-[var(--color-ink)]" style={{ height: `${(s.enLigne / maxSem) * 100}%`, minHeight: s.enLigne ? 2 : 0 }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-[0.786rem] text-muted" dir="ltr">
          <span>{k.semaines[0]?.semaine.slice(5).split('-').reverse().join('/')}</span>
          <span>{k.semaines[k.semaines.length - 1]?.semaine.slice(5).split('-').reverse().join('/')}</span>
        </div>
      </div>

      <span className="h3">{t('Canaux')}</span>
      <div className="crd !gap-0 !py-1">
        {k.canaux.map((c) => (
          <Ligne
            key={c.src}
            nom={NOM_SRC[c.src] ?? c.src.charAt(0).toUpperCase() + c.src.slice(1)}
            valeur={
              <>
                {t('{n} nouveaux', { n: c.nouveaux })} <span className="font-normal text-muted">· {t('{a} ont réservé · {v} venues', { a: c.avecResa, v: c.avecVisite })}</span>
              </>
            }
          />
        ))}
      </div>

      <span className="h3">{t('Salons')}</span>
      <div className="crd !gap-0 !py-1">
        {k.salons.map((s) => {
          const refus = s.enLigne90 >= 4 ? s.refus90 / s.enLigne90 : 0;
          return (
            <div key={s.id} className="li !block">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{s.nom}</span>
                <b className="whitespace-nowrap">{da(s.ca)}</b>
              </div>
              <p className="mt-0.5 text-[0.857rem] text-muted">
                {t('{e} en ligne · {r} réalisés · {v} vues 30 j · agenda {p}', { e: s.enLigne, r: s.realisees, v: s.vues, p: pct(s.remplissage) })}
              </p>
              {refus >= 0.25 && <p className="mt-0.5 text-[0.857rem] font-semibold text-danger">{t('{p} des demandes en ligne refusées ou expirées (90 j)', { p: pct(refus) })}</p>}
            </div>
          );
        })}
      </div>

      <Moteur d={d} />
      <Latence d={d} />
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
  const reglages = useMutation({
    mutationFn: (p: { politique: string; mode: MoteurModeApi }) =>
      api.admin.setMoteurReglages({ ...m.reglages, politiques: { ...m.reglages.politiques, [p.politique]: p.mode } }),
    onSuccess: () => {
      setAConfirmer(null);
      void qc.invalidateQueries({ queryKey: ['admin', 'moteur'] });
    },
  });
  const passage = useMutation({
    mutationFn: () => api.admin.runMoteur(),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'moteur'] }),
  });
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
        {m.dernier && (
          <Ligne
            nom={t('Dernier passage · {h}', { h: heure(m.dernier.at) })}
            valeur={
              m.dernier.saute
                ? t('rien à faire ({r})', { r: m.dernier.saute === 'hors_heures' ? t('hors heures') : m.dernier.saute === 'tout_eteint' ? t('tout éteint') : m.dernier.saute })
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
      <div className="crd !gap-0 !py-1">
        {m.portes.map((p) => (
          <Ligne
            key={p.etage}
            nom={t(NOM_ETAGE[p.etage] ?? p.etage)}
            valeur={
              p.atteint ? (
                <span className="text-[var(--color-ok-fg)]">{t('actif')}</span>
              ) : (
                <span className="font-normal text-muted">{t('{d}/{dn} décisions · {c}/{cn} réalisés', { d: m.decisionsReelles, dn: nb(p.decisionsReelles), c: m.conversions, cn: nb(p.conversions) })}</span>
              )
            }
          />
        ))}
      </div>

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
                  {heure(x.at)} · {t(NOM_POLITIQUE[x.politique] ?? x.politique)} · {t(NOM_BRAS[x.bras] ?? x.bras)}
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
        {p.bras.map((b) => (
          <Ligne key={b.bras} nom={t(NOM_BRAS[b.bras] ?? b.bras)} valeur={<span className="font-normal text-muted">{t('{d} envoyés · {p} estimé', { d: b.decisions, p: pct(b.moyenne) })}</span>} />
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
