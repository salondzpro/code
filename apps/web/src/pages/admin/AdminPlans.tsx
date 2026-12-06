/**
 * Administration — ABONNEMENTS DES SALONS (20 nov. 2026, demande du propriétaire). Chaque salon avec
 * son offre (Free = Gratuit, Pro, Max) et son échéance ; le super admin (`owner`) change l'offre
 * après paiement (BaridiMob / CCP), avec une échéance et un motif — journal `salon_plan_set`.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMe, useApi, type AdminPlanRow, type PlanSettings, type PlanPromoMode } from '@salondz/api-client';
import { PLANS, formatDA, formatDateShortDZ, type PlanId } from '@salondz/constants';
import { Screen } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { BottomSheet, Button, Dim, Field, Input, PageHead, SearchBox, Segmented, Skeleton, Textarea } from '@/components/ui';
import { PlanTag } from '@/components/Plans';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

type Filtre = 'all' | PlanId;

/** Échéance proposée : dans un mois, au format AAAA-MM-JJ. */
function dansUnMois(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toISOString().slice(0, 10);
}

export function AdminPlans() {
  const { api } = useApi();
  const qc = useQueryClient();
  const owner = useAdminMe().data?.level === 'owner';
  const list = useQuery({ queryKey: ['admin', 'plans'], queryFn: () => api.admin.plans() });
  const [q, setQ] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('all');
  const [edit, setEdit] = useState<AdminPlanRow | null>(null);
  const [reglerPrix, setReglerPrix] = useState(false);

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list.data?.items ?? []).filter(
      (x) => (filtre === 'all' || x.plan === filtre) && (!s || `${x.name} ${x.slug} ${x.city ?? ''}`.toLowerCase().includes(s)),
    );
  }, [list.data, q, filtre]);
  const compte = (p: PlanId) => (list.data?.items ?? []).filter((x) => x.plan === p).length;
  // Revenu mensuel attendu au tarif de lancement (approximation : un abonnement payé = son prix de lancement).
  const mensuel = (list.data?.items ?? []).reduce((n, x) => n + (PLANS.find((p) => p.id === x.plan)?.promo ?? 0), 0);

  return (
    <Screen gap={16} width="page">
      <PageHead title={t('Abonnements')} sub={`${compte('free')} Free · ${compte('pro')} Pro · ${compte('salon')} Max · ${formatDA(mensuel)} ${t('/ mois')}`} />
      {owner && (
        <div className="lst">
          <button type="button" className="lst-r w-full text-start" onClick={() => setReglerPrix(true)}>
            <span className="lst-t min-w-0 flex-1">
              {t('Prix et conditions des offres')}
              <small>{t('Montants, promo, avantages, essai offert, taille d’équipe')}</small>
            </span>
          </button>
        </div>
      )}
      <SearchBox value={q} onChange={setQ} placeholder={t('Nom du salon, lien ou ville')} />
      <Segmented
        sm
        label={t('Offre')}
        value={filtre}
        onChange={setFiltre}
        options={[
          { value: 'all', label: t('Tous') },
          { value: 'free', label: 'Free' },
          { value: 'pro', label: 'Pro' },
          { value: 'salon', label: 'Max' },
        ]}
      />
      {list.isError && <ErrorMessage error={list.error} retry={() => void list.refetch()} />}
      {list.isPending && <Skeleton className="h-[12rem] w-full !rounded-[var(--radius-card)]" />}
      {list.data && items.length === 0 && <p className="p">{t('Aucun salon.')}</p>}
      {items.length > 0 && (
        <div className="lst">
          {items.map((x) => (
            <button key={x.salonId} type="button" className="lst-r w-full text-start" disabled={!owner} onClick={() => setEdit(x)}>
              <span className="lst-t min-w-0 flex-1">
                {x.name}
                <small>
                  {[x.city, x.isPublished ? null : t('Non publié'), x.until ? t('jusqu’au {date}', { date: formatDateShortDZ(x.until) }) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <PlanTag plan={x.plan} />
            </button>
          ))}
        </div>
      )}
      {edit &&
        createPortal(
          <ChangerOffre
            row={edit}
            onClose={() => setEdit(null)}
            onDone={() => {
              setEdit(null);
              void qc.invalidateQueries({ queryKey: ['admin', 'plans'] });
            }}
          />,
          document.body,
        )}
      {reglerPrix && createPortal(<ReglerPrix onClose={() => setReglerPrix(false)} />, document.body)}
    </Screen>
  );
}

/** Édition des PRIX et CONDITIONS de toutes les offres (super admin owner). */
function ReglerPrix({ onClose }: { onClose: () => void }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const cur = useQuery({ queryKey: ['admin', 'plan-settings'], queryFn: () => api.admin.planSettings() });
  const [data, setData] = useState<PlanSettings | null>(null);
  // Avantages édités en TEXTE BRUT (la zone de saisie n'est pas pilotée par React) : on ne découpe
  // en lignes qu'à l'enregistrement, sinon le curseur sauterait à chaque retour à la ligne.
  const [featPro, setFeatPro] = useState('');
  const [featSalon, setFeatSalon] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (cur.data && !data) {
      setData(cur.data);
      setFeatPro(cur.data.plans.pro.features.join('\n'));
      setFeatSalon(cur.data.plans.salon.features.join('\n'));
    }
  }, [cur.data, data]);

  const toLines = (txt: string) => txt.split('\n').map((x) => x.trim()).filter(Boolean);
  const save = useMutation({
    mutationFn: () => {
      const d = data as PlanSettings;
      return api.admin.savePlanSettings({
        ...d,
        plans: {
          pro: { ...d.plans.pro, features: toLines(featPro) },
          salon: { ...d.plans.salon, features: toLines(featSalon) },
        },
        reason: reason.trim(),
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['plans'] });
      onClose();
    },
  });

  const majPlan = (id: 'pro' | 'salon', champ: 'price' | 'promo' | 'yearly', v: string) => {
    setData((d) => (d ? { ...d, plans: { ...d.plans, [id]: { ...d.plans[id], [champ]: Math.max(0, Math.round(Number(v) || 0)) } } } : d));
  };
  const majTexte = (id: 'pro' | 'salon', v: string) => {
    setData((d) => (d ? { ...d, plans: { ...d.plans, [id]: { ...d.plans[id], tagline: v } } } : d));
  };

  const ok = !!data && reason.trim().length >= 3 && toLines(featPro).length > 0 && toLines(featSalon).length > 0 && (data.promoMode !== 'until' || /^\d{4}-\d{2}-\d{2}$/.test(data.promoEnd));

  return (
    <>
      <Dim onClose={onClose} />
      <BottomSheet modal>
        <div className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto">
          <b className="text-[1.143rem]">{t('Prix et conditions des offres')}</b>
          {cur.isPending && <Skeleton className="h-[16rem] w-full !rounded-[var(--radius-card)]" />}
          {cur.isError && <ErrorMessage error={cur.error} retry={() => void cur.refetch()} />}
          {data && (
            <>
              {(['pro', 'salon'] as const).map((id) => (
                <div key={id} className="crd !gap-3">
                  <b>{PLANS.find((p) => p.id === id)?.name ?? id}</b>
                  <div className="grid grid-cols-3 gap-2">
                    <Field label={t('Prix / mois')} htmlFor={`${id}-promo`}>
                      <Input id={`${id}-promo`} type="number" inputMode="numeric" dir="ltr" value={data.plans[id].promo} onChange={(e) => majPlan(id, 'promo', e.target.value)} />
                    </Field>
                    <Field label={t('Barré')} htmlFor={`${id}-price`}>
                      <Input id={`${id}-price`} type="number" inputMode="numeric" dir="ltr" value={data.plans[id].price} onChange={(e) => majPlan(id, 'price', e.target.value)} />
                    </Field>
                    <Field label={t('À l’année')} htmlFor={`${id}-yearly`}>
                      <Input id={`${id}-yearly`} type="number" inputMode="numeric" dir="ltr" value={data.plans[id].yearly} onChange={(e) => majPlan(id, 'yearly', e.target.value)} />
                    </Field>
                  </div>
                  <Field label={t('Sous-titre')} htmlFor={`${id}-tag`}>
                    <Input id={`${id}-tag`} maxLength={120} value={data.plans[id].tagline} onChange={(e) => majTexte(id, e.target.value)} />
                  </Field>
                  <Field label={t('Avantages (un par ligne)')} htmlFor={`${id}-feat`}>
                    <Textarea id={`${id}-feat`} rows={5} value={id === 'pro' ? featPro : featSalon} onChange={(e) => (id === 'pro' ? setFeatPro : setFeatSalon)(e.target.value)} />
                  </Field>
                </div>
              ))}

              <div className="crd !gap-3">
                <Segmented
                  label={t('Promotion de lancement')}
                  value={data.promoMode}
                  onChange={(v: PlanPromoMode) => setData({ ...data, promoMode: v })}
                  options={[
                    { value: 'unlimited', label: t('Illimitée') },
                    { value: 'until', label: t('Jusqu’à une date') },
                    { value: 'off', label: t('Désactivée') },
                  ]}
                />
                {data.promoMode === 'until' && (
                  <Field label={t('Fin de la promo')} htmlFor="promo-end">
                    <Input id="promo-end" type="date" value={data.promoEnd} onChange={(e) => setData({ ...data, promoEnd: e.target.value })} />
                  </Field>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Field label={t('Essai offert (mois)')} htmlFor="trial">
                    <Input id="trial" type="number" inputMode="numeric" dir="ltr" value={data.trialMonths} onChange={(e) => setData({ ...data, trialMonths: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
                  </Field>
                  <Field label={t('Équipe Max (personnes)')} htmlFor="team">
                    <Input id="team" type="number" inputMode="numeric" dir="ltr" value={data.teamMax} onChange={(e) => setData({ ...data, teamMax: Math.max(1, Math.round(Number(e.target.value) || 1)) })} />
                  </Field>
                </div>
              </div>

              <Field label={t('Motif')} htmlFor="ps-reason">
                <Input id="ps-reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Baisse de prix de lancement')} />
              </Field>
              {save.isError && <ErrorMessage error={save.error} />}
              <Button icon={ICONE.enregistrer} loading={save.isPending} disabled={!ok || save.isPending} onClick={() => save.mutate()}>
                {t('Enregistrer')}
              </Button>
            </>
          )}
        </div>
      </BottomSheet>
    </>
  );
}

function ChangerOffre({ row, onClose, onDone }: { row: AdminPlanRow; onClose: () => void; onDone: () => void }) {
  const { api } = useApi();
  const [plan, setPlan] = useState<PlanId>(row.plan === 'free' ? 'pro' : row.plan);
  const [until, setUntil] = useState(row.until ?? dansUnMois());
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: () => api.admin.setPlan(row.salonId, { plan, until: plan === 'free' ? null : until || null, reason: reason.trim() }),
    onSuccess: onDone,
  });
  const ok = reason.trim().length >= 3 && (plan === 'free' || /^\d{4}-\d{2}-\d{2}$/.test(until));
  return (
    <>
      <Dim onClose={onClose} />
      <BottomSheet modal>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <b className="truncate text-[1.143rem]">{row.name}</b>
            <PlanTag plan={row.plan} />
          </div>
          <Segmented
            label={t('Offre')}
            value={plan}
            onChange={setPlan}
            options={PLANS.map((p) => ({ value: p.id, label: p.id === 'free' ? 'Free' : `${p.name} · ${formatDA(p.promo)}` }))}
          />
          {plan !== 'free' && (
            <Field label={t('Payé jusqu’au')} htmlFor="ad-plan-u">
              <Input id="ad-plan-u" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          )}
          <Field label={t('Motif (paiement reçu, geste commercial…)')} htmlFor="ad-plan-r">
            <Input id="ad-plan-r" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Reçu CCP du 20/11, 790 DA')} />
          </Field>
          {save.isError && <ErrorMessage error={save.error} />}
          <Button icon={ICONE.publier} loading={save.isPending} disabled={!ok || save.isPending} onClick={() => save.mutate()}>
            {t('Enregistrer')}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
