/**
 * ADMINISTRATION — FINANCES (13 déc. 2026, refonte demandée par le propriétaire).
 *
 * Deux argents qu'on ne mélange jamais : ce que la PLATEFORME encaisse (abonnements payés par
 * Chargily, mode production seulement) et le montant des rendez-vous terminés dans les salons, qui
 * appartient aux salons. Puis les abonnements qui arrivent à échéance (essais compris) et tous les
 * paiements lancés. Données : `GET /v1/admin/finances`.
 */
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronRight, Clock, Gift, X } from 'lucide-react';
import { useApi } from '@salondz/api-client';
import { formatDA, formatDateShortDZ } from '@salondz/constants';
import { ErrorMessage } from '@/components/ErrorMessage';
import { I, Skeleton } from '@/components/ui';
import { t } from '@/i18n';

const nomOffre = (p: string) => (p === 'salon' ? t('Max') : t('Pro'));
const joursAvant = (d: string) => Math.ceil((new Date(`${d}T23:59:59`).getTime() - Date.now()) / 86_400_000);

export function AdminFinances() {
  const { api } = useApi();
  const q = useQuery({ queryKey: ['admin', 'finances'], queryFn: () => api.admin.finances(), staleTime: 60_000 });

  if (q.isError)
    return (
      <div className="adx-page">
        <ErrorMessage error={q.error} retry={() => void q.refetch()} />
      </div>
    );
  if (q.isPending)
    return (
      <div className="adx-page">
        <Skeleton className="h-[6rem] w-full !rounded-[var(--radius-card)]" />
        <Skeleton className="h-[14rem] w-full !rounded-[var(--radius-card)]" />
      </div>
    );
  const f = q.data;

  return (
    <div className="adx-page">
      <header className="adx-hd">
        <h1>{t('Finances')}</h1>
        {f.modeTest && (
          <span className="adx-st wait">
            <I icon={Clock} size={13} />
            {t('Chargily en clé de test')}
          </span>
        )}
      </header>

      <div className="adx-kpis adx-kpis-4">
        <div className="adx-kpi">
          <span className="adx-kpi-l">{t('Encaissé par la plateforme')}</span>
          <span className="adx-kpi-v" dir="ltr">{formatDA(f.encaisse)}</span>
          <span className="adx-kpi-s">{t('{m} sur 30 jours', { m: formatDA(f.encaisse30) })}</span>
        </div>
        <div className="adx-kpi">
          <span className="adx-kpi-l">{t('Offres hors essai')}</span>
          <span className="adx-kpi-v">{f.abonnements.payants}</span>
          <span className="adx-kpi-s">{t('{a} Max · {b} Pro en tout', { a: f.abonnements.max, b: f.abonnements.pro })}</span>
        </div>
        <div className="adx-kpi">
          <span className="adx-kpi-l">{t('En essai offert')}</span>
          <span className="adx-kpi-v">{f.abonnements.essais}</span>
          <span className="adx-kpi-s">{f.enAttente > 1 ? t('{n} paiements en attente', { n: f.enAttente }) : f.enAttente ? t('Un paiement en attente') : t('Aucun paiement en attente')}</span>
        </div>
        <Link to="/admin/rendez-vous" className="adx-kpi">
          <span className="adx-kpi-l">{t('Montant terminé dans les salons')}</span>
          <span className="adx-kpi-v" dir="ltr">{formatDA(f.montantSalons30)}</span>
          <span className="adx-kpi-s">{t('30 jours, revient aux salons')}</span>
        </Link>
      </div>

      <div className="adx-grid">
        <section className="adx-card">
          <div className="adx-ch">
            <h2>{t('Échéances à venir')}</h2>
            <Link to="/admin/abonnements" className="adx-lk">
              {t('Abonnements')}
              <I icon={ChevronRight} size={15} className="rtl:-scale-x-100" />
            </Link>
          </div>
          {f.echeances.length === 0 ? (
            <p className="adx-vide">{t('Aucun abonnement en cours')}</p>
          ) : (
            <div className="adx-rows">
              {f.echeances.map((e) => {
                const j = e.until ? joursAvant(e.until) : null;
                return (
                  <Link key={e.salonId} to={`/admin/salons/${e.salonId}`} className="adx-row">
                    <span className="min-w-0 flex-1">
                      <b>{e.name}</b>
                      <span>
                        {nomOffre(e.plan)}
                        {e.until ? ` · ${t('jusqu’au {d}', { d: formatDateShortDZ(`${e.until}T12:00:00Z`) })}` : ''}
                      </span>
                    </span>
                    {e.trial && (
                      <span className="adx-st up">
                        <I icon={Gift} size={13} />
                        {t('Essai')}
                      </span>
                    )}
                    {j !== null && (
                      <span className={`adx-num ${j <= 7 ? 'adx-alerte' : ''}`}>{j <= 0 ? t('aujourd’hui') : t('{n} j', { n: j })}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section className="adx-card">
          <div className="adx-ch">
            <h2>{t('Paiements Chargily')}</h2>
          </div>
          {f.paiements.length === 0 ? (
            <p className="adx-vide">{t('Aucun paiement lancé')}</p>
          ) : (
            <div className="adx-rows">
              {f.paiements.map((p) => (
                <div key={p.id} className="adx-row">
                  <span className="min-w-0 flex-1">
                    <b>{p.salons?.name ?? '—'}</b>
                    <span>
                      {nomOffre(p.plan)} · {t('{n} mois', { n: p.months })} · {formatDateShortDZ(p.createdAt)}
                      {!p.livemode ? ` · ${t('test')}` : ''}
                    </span>
                  </span>
                  {p.status === 'paid' ? (
                    <span className="adx-st ok">
                      <I icon={Check} size={13} strokeWidth={2.2} />
                      {t('Payé')}
                    </span>
                  ) : p.status === 'pending' ? (
                    <span className="adx-st wait">
                      <I icon={Clock} size={13} />
                      {t('En attente')}
                    </span>
                  ) : (
                    <span className="adx-st no">
                      <I icon={X} size={13} strokeWidth={2.2} />
                      {t('Échoué')}
                    </span>
                  )}
                  <span className="adx-num" dir="ltr">
                    {formatDA(p.amountDa)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
