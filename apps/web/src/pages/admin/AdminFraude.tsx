/**
 * Administration — BOUCLIER ANTI-FRAUDE (11 déc. 2026, serveur `lib/appareils.ts`, migration 0082) :
 * fraudeurs bloqués et ce qui leur est interdit, appareils reliés à plusieurs comptes, tentatives
 * refusées depuis un appareil bloqué, comptes supprimés (fiches 2 ans) et leurs réinscriptions
 * (`ComptesSupprimes`). Lever un interdit : niveau owner, avec motif.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useAdminActions, useAdminFraud, useAdminMe, type FraudBan } from '@salondz/api-client';
import { formatDateShortDZ } from '@salondz/constants';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Badge, Button, Skeleton, TopBar } from '@/components/ui';
import { Screen } from '@/components/AppFrame';
import { ReasonSheet } from './ReasonSheet';
import { appareilLisible } from './FraudeCompte';
import { ComptesSupprimes } from './ComptesSupprimes';
import { t } from '@/i18n';

const GENRE: Record<FraudBan['kind'], string> = {
  user: 'Compte',
  email: 'Adresse e-mail',
  phone: 'Numéro',
  device: 'Appareil',
  fingerprint: 'Empreinte',
  ip: 'Adresse IP',
};

const valeur = (b: FraudBan) =>
  b.kind === 'user' ? b.value.slice(0, 8) : b.kind === 'device' || b.kind === 'fingerprint' ? b.value.slice(0, 14) : b.value;

export function AdminFraude() {
  const q = useAdminFraud();
  const moi = useAdminMe();
  const actions = useAdminActions();
  const [lever, setLever] = useState<FraudBan | null>(null);
  const owner = moi.data?.level === 'owner';

  if (q.isError) return <Screen gap={12}><ErrorMessage error={q.error} retry={() => void q.refetch()} /></Screen>;
  if (q.isPending) return <Screen gap={12}><Skeleton className="h-[8rem] w-full !rounded-[var(--radius-card)]" /></Screen>;
  const { interdits, multi, tentatives, noms } = q.data;
  const parSource = new Map<string, FraudBan[]>();
  for (const b of interdits) {
    const k = b.sourceUserId ?? '—';
    parSource.set(k, [...(parSource.get(k) ?? []), b]);
  }

  return (
    <Screen gap={14} width="page">
      <TopBar title={t('Fraude')} />

      <span className="h3">{t('Fraudeurs bloqués')} · {parSource.size}</span>
      {parSource.size === 0 && <div className="crd"><span className="p">{t('Aucun fraudeur bloqué.')}</span></div>}
      {[...parSource].map(([source, liste]) => (
        <div key={source} className="crd !gap-0 !py-1">
          <div className="li">
            {source !== '—' ? (
              <Link to={`/admin/comptes/${source}`} className="min-w-0 truncate text-[1rem] font-semibold underline">
                {noms[source] ?? source.slice(0, 8)}
              </Link>
            ) : (
              <span>—</span>
            )}
            <span className="flex-none text-[0.857rem] text-muted">{formatDateShortDZ(liste[0]!.createdAt)}</span>
          </div>
          {liste.map((b) => (
            <div key={b.id} className="li">
              <span className="min-w-0">
                <span className="block text-[0.929rem]">{t(GENRE[b.kind])}</span>
                <span className="mono block truncate text-[0.857rem] text-muted" dir="ltr">
                  {valeur(b)}
                  {b.kind === 'fingerprint' && b.ips?.length ? ` · ${b.ips.slice(0, 3).join(' · ')}` : ''}
                  {b.expiresAt ? ` · ${t("jusqu'au")} ${formatDateShortDZ(b.expiresAt)}` : ''}
                </span>
              </span>
              {owner && (
                <Button variant="g" onClick={() => setLever(b)}>
                  {t('Lever')}
                </Button>
              )}
            </div>
          ))}
        </div>
      ))}

      <span className="h3">{t('Appareils à plusieurs comptes')} · {multi.length}</span>
      <div className="crd !gap-0 !py-1">
        {multi.length === 0 && <div className="li"><span className="p">{t('Aucun.')}</span></div>}
        {multi.map((m) => (
          <div key={m.device} className="li">
            <span className="min-w-0">
              <span className="block text-[0.929rem]">
                {t('{n} comptes', { n: m.comptes })} · {appareilLisible(null, m.app)}
              </span>
              <span className="flex flex-wrap gap-2">
                {m.userIds.slice(0, 6).map((u) => (
                  <Link key={u} to={`/admin/comptes/${u}`} className="mono text-[0.857rem] underline">{u.slice(0, 8)}</Link>
                ))}
              </span>
            </span>
            <span className="mono flex-none text-[0.857rem] text-muted" dir="ltr">{m.ip ?? ''}</span>
          </div>
        ))}
      </div>

      <span className="h3">{t('Tentatives refusées')} · {tentatives.length}</span>
      <div className="crd !gap-0 !py-1">
        {tentatives.length === 0 && <div className="li"><span className="p">{t('Aucune.')}</span></div>}
        {tentatives.map((e) => (
          <div key={e.id} className="li">
            <span className="min-w-0">
              <span className="block truncate text-[0.929rem]">{appareilLisible(e.ua)}</span>
              <span className="mono block truncate text-[0.857rem] text-muted" dir="ltr">{e.ip ?? '—'} · {e.path}</span>
            </span>
            <span className="flex flex-none flex-col items-end gap-1">
              <span className="text-[0.857rem] text-muted">{formatDateShortDZ(e.at)}</span>
              {e.userId && <Badge tone="cn">{t('Compte')}</Badge>}
            </span>
          </div>
        ))}
      </div>

      <ComptesSupprimes />

      {lever && (
        <ReasonSheet
          title={t('Lever cet interdit')}
          description={t('Le compte reste suspendu : la suspension se lève depuis sa fiche.')}
          confirmLabel={t('Lever')}
          pending={actions.liftFraudBan.isPending}
          error={actions.liftFraudBan.error}
          onClose={() => setLever(null)}
          onConfirm={(reason) => actions.liftFraudBan.mutate({ id: lever.id, reason }, { onSuccess: () => setLever(null) })}
        />
      )}
    </Screen>
  );
}
