/**
 * Bouclier anti-fraude sur la fiche d'un compte (11 déc. 2026, serveur `lib/appareils.ts`) :
 * appareils et adresses IP vus avec ce compte, autres comptes nés des mêmes appareils, et LE geste
 * — bloquer le fraudeur, son compte et ses appareils (applications et navigateurs).
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { Ban, ShieldAlert } from 'lucide-react';
import { useAdminActions, useAdminProfileFraud } from '@salondz/api-client';
import { formatDateShortDZ } from '@salondz/constants';
import { Badge, Button, I, Skeleton } from '@/components/ui';
import { ReasonSheet } from './ReasonSheet';
import { t } from '@/i18n';

/** « iPhone · Safari », « Android · application Pro »… lisible d'un coup d'œil. */
export function appareilLisible(ua: string | null, app?: string | null) {
  const u = ua ?? '';
  const sys = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : t('Appareil');
  const ver = u.match(/OS (\d+)_(\d+)/)?.slice(1).join('.') ?? u.match(/Android (\d+)/)?.[1] ?? '';
  const ou = app === 'pro' ? t('application Pro') : app === 'client' ? t('application') : /CriOS|Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : '';
  return [sys + (ver ? ` ${ver}` : ''), ou].filter(Boolean).join(' · ');
}

export function FraudeCompte({ id, owner }: { id: string; owner: boolean }) {
  const info = useAdminProfileFraud(id);
  const actions = useAdminActions();
  const [ouvert, setOuvert] = useState(false);

  if (info.isPending) return <Skeleton className="h-[4.5rem] w-full !rounded-[var(--radius-card)]" />;
  if (info.isError) return null;
  const f = info.data;
  const ips = [...new Set([...f.sessions.map((s) => s.ip), ...f.appareils.flatMap((a) => a.ips)].filter(Boolean))] as string[];
  const voisins = [...new Set(f.voisins.map((v) => v.userKey))];

  return (
    <>
      <span className="h3">{t('Fraude')}</span>
      <div className="crd !gap-3">
        {f.banned ? (
          <div className="flex items-center gap-2">
            <I icon={Ban} size={18} />
            <span className="min-w-0 flex-1 text-[1rem] font-semibold">{t('Fraudeur bloqué avec ses appareils')}</span>
            <Badge tone="cn">{f.interdits.length}</Badge>
          </div>
        ) : (
          owner && (
            <Button variant="d" onClick={() => setOuvert(true)}>
              <I icon={ShieldAlert} size={16} /> {t('Bloquer le fraudeur et ses appareils')}
            </Button>
          )
        )}
        <div className="!gap-0">
          {f.sessions.slice(0, 5).map((s, i) => (
            <div key={`s${i}`} className="li">
              <span className="min-w-0 truncate text-[0.929rem]">{appareilLisible(s.userAgent)}</span>
              <span className="mono flex-none text-[0.857rem] text-muted" dir="ltr">{s.ip ?? '—'}</span>
            </div>
          ))}
          {f.appareils.map((a) => (
            <div key={a.device} className="li">
              <span className="min-w-0 truncate text-[0.929rem]">{appareilLisible(a.ua, a.app)}</span>
              <span className="mono flex-none text-[0.857rem] text-muted" dir="ltr">{formatDateShortDZ(a.lastSeen)}</span>
            </div>
          ))}
          {ips.length > 0 && (
            <div className="li">
              <span>{t('Adresses IP')}</span>
              <span className="mono min-w-0 truncate text-[0.857rem] text-muted" dir="ltr">{ips.slice(0, 4).join(' · ')}</span>
            </div>
          )}
          {voisins.length > 0 && (
            <div className="li">
              <span>{t('Autres comptes sur ces appareils')}</span>
              <span className="flex flex-wrap justify-end gap-2">
                {voisins.slice(0, 6).map((v) => (
                  <Link key={v} to={`/admin/comptes/${v}`} className="mono text-[0.857rem] underline">{v.slice(0, 8)}</Link>
                ))}
              </span>
            </div>
          )}
        </div>
      </div>
      {ouvert && (
        <ReasonSheet
          title={t('Bloquer le fraudeur et ses appareils')}
          description={t('Compte suspendu, salon masqué, sessions fermées. Son adresse, son numéro, ses appareils et ses adresses IP sont refusés : tout nouveau compte né de ces appareils sera bloqué aussi.')}
          confirmLabel={t('Bloquer')}
          danger
          pending={actions.banProfile.isPending}
          error={actions.banProfile.error}
          onClose={() => setOuvert(false)}
          onConfirm={(reason) => actions.banProfile.mutate({ id, reason }, { onSuccess: () => setOuvert(false) })}
        />
      )}
    </>
  );
}
