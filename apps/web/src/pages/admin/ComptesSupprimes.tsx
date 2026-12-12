/**
 * Administration — COMPTES SUPPRIMÉS (12 déc. 2026, serveur `lib/comptesSupprimes.ts`, migration 0083) :
 * réinscriptions reconnues (même adresse, numéro, appareil), puis les fiches gardées 2 ans. Recherche par
 * adresse e-mail ou numéro EXACTS : ils ne sont gardés qu'en empreinte.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useAdminDeleted } from '@salondz/api-client';
import { formatDateShortDZ } from '@salondz/constants';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Badge, SearchBox, Skeleton } from '@/components/ui';
import { appareilLisible } from './FraudeCompte';
import { t } from '@/i18n';

const SUR: Record<string, string> = { email: 'adresse', phone: 'numéro', device: 'appareil', fingerprint: 'empreinte', ip: 'IP' };

export function ComptesSupprimes() {
  const [saisie, setSaisie] = useState('');
  const [q, setQ] = useState('');
  const r = useAdminDeleted(q);

  const parId = new Map((r.data?.supprimes ?? []).map((d) => [d.id, d]));

  return (
    <>
      <span className="h3">{t('Comptes supprimés revenus')} · {r.data?.retours.length ?? 0}</span>
      <div className="crd !gap-0 !py-1">
        {r.data && r.data.retours.length === 0 && <div className="li"><span className="p">{t('Aucun.')}</span></div>}
        {r.data?.retours.map((x) => {
          const d = parId.get(x.deletedId);
          return (
            <div key={x.id} className="li">
              <span className="min-w-0">
                <Link to={`/admin/comptes/${x.newUserId}`} className="block truncate text-[0.929rem] font-semibold underline">
                  {r.data.noms[x.newUserId] ?? x.newUserId.slice(0, 8)}
                </Link>
                <span className="block truncate text-[0.857rem] text-muted">
                  {d ? `${d.salonName ?? d.nomMasque ?? d.emailMasque ?? '—'} · ${t('supprimé le')} ${formatDateShortDZ(d.deletedAt)}` : t('Compte supprimé')}
                  {' · '}
                  {x.matchedOn.map((m) => t(SUR[m] ?? m)).join(', ')}
                </span>
              </span>
              <span className="flex-none text-[0.857rem] text-muted">{formatDateShortDZ(x.at)}</span>
            </div>
          );
        })}
      </div>

      <span className="h3">{t('Comptes supprimés')} · {r.data?.supprimes.length ?? 0}</span>
      <SearchBox value={saisie} onChange={setSaisie} onSubmit={() => setQ(saisie.trim())} placeholder={t('Adresse e-mail ou numéro exacts')} />
      {r.isError && <ErrorMessage error={r.error} retry={() => void r.refetch()} />}
      {r.isPending && <Skeleton className="h-[6rem] w-full !rounded-[var(--radius-card)]" />}
      {r.data && (
        <div className="crd !gap-0 !py-1">
          {r.data.supprimes.length === 0 && <div className="li"><span className="p">{q ? t('Aucun compte supprimé avec cette adresse ou ce numéro.') : t('Aucun.')}</span></div>}
          {r.data.supprimes.map((d) => (
            <div key={d.id} className="li">
              <span className="min-w-0">
                <span className="block truncate text-[0.929rem] font-semibold">
                  {d.salonName ?? d.nomMasque ?? '—'}
                  <span className="font-normal text-muted"> · {d.role === 'pro' ? t('Pro') : t('Client')}</span>
                </span>
                <span className="mono block truncate text-[0.857rem] text-muted" dir="ltr">
                  {[d.emailMasque, d.phoneMasque].filter(Boolean).join(' · ') || '—'}
                </span>
                <span className="block truncate text-[0.857rem] text-muted">
                  {d.signupAt ? `${t('Inscrit le')} ${formatDateShortDZ(d.signupAt)} · ` : ''}
                  {t('supprimé le')} {formatDateShortDZ(d.deletedAt)}
                  {d.deletedVia === 'admin' ? ` ${t('par l’administration')}` : ''}
                </span>
                <span className="mono block truncate text-[0.857rem] text-muted" dir="ltr">
                  {appareilLisible(d.ua)} · {t('{n} appareils', { n: d.devices.length })} · {d.ips.slice(0, 3).join(' · ') || '—'}
                </span>
              </span>
              <span className="flex flex-none flex-col items-end gap-1">
                {d.banned && <Badge tone="cn">{t('Bloqué')}</Badge>}
                {!d.banned && d.suspendedReason && <Badge tone="pd">{t('Suspendu')}</Badge>}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
