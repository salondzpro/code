/**
 * MARKETING CIBLÉ (11 déc. 2026, demande du propriétaire : « tous les pros dans le programme par
 * défaut, mais pour réduire le prix il faut l'autorisation du pro, 10 % minimum, jusqu'au maximum qu'il
 * définit, 20 % par défaut »). `GET/PUT /v1/pro/marketing`, `lib/moteur/marketing.ts`.
 *
 * Même charte que « Promotions » : une liste de lignes (`.lst` + `SettingRow`) — relances de ses
 * clientes (interrupteur), offres ciblées (interrupteur), réduction maximale (choix rapides dans une
 * fenêtre du bas) — puis ce que Salon DZ lui a ramené sur 30 jours.
 */
import { BellRing, CalendarCheck, Wallet } from 'lucide-react';
import { useProMarketing, useSaveProMarketing } from '@salondz/api-client';
import { MARKETING_REMISE_MIN, MARKETING_REMISE_PLAFOND, formatDA } from '@salondz/constants';
import { useState } from 'react';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { Badge, I, SectionLabel, SettingRow, Toggle, TopBar } from '@/components/ui';
import { PageLoading } from '@/components/PageLoading';
import { ErrorMessage, errorText } from '@/components/ErrorMessage';
import { ValueSheet } from '@/components/ValueSheet';
import { PlanLock } from '@/components/Plans';
import { ICONE } from '@/lib/actionIcons';
import { CibleIA, EtincellesIA } from '@/lib/customIcons';
import { t } from '@/i18n';

/** « Marketing ciblé IA ✨ » : le titre et ses étincelles dessinées (Paramètres + en-tête de la page). */
export function TitreIA() {
  return (
    <span className="ia-titre">
      {t('Marketing ciblé IA')}
      <I icon={EtincellesIA} size={15} />
    </span>
  );
}

export function ProMarketing() {
  const q = useProMarketing();
  const save = useSaveProMarketing();
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (q.isPending) return <PageLoading />;
  if (q.isError) return <ErrorMessage error={q.error} retry={() => void q.refetch()} />;
  const m = q.data;
  const ecrire = async (patch: Partial<{ programme: boolean; remises: boolean; remiseMax: number }>) => {
    setError(null);
    try {
      await save.mutateAsync({ programme: m.programme, remises: m.remises, remiseMax: m.remiseMax, ...patch });
    } catch (err) {
      setError(errorText(err));
    }
  };
  const s = m.stats;
  // Marketing ciblé IA = offre Max (11 déc. 2026) : hors Max, tout est éteint et l'encart mène aux offres.
  const actif = m.max !== false;

  return (
    <Screen bottom={NAV_PAD} gap={16}>
      <TopBar backTo="/pro/parametres" title={<TitreIA />} />
      <PlanLock need="salon" what={t('Le marketing ciblé IA')} />
      <div className="lst">
        <SettingRow
          icon={CibleIA}
          className="ia-row"
          title={t('Relancer mes clientes')}
          sub={t('Au bon moment, selon le rythme de chaque cliente')}
          right={<Toggle on={actif && m.programme} onChange={(v) => void ecrire({ programme: v })} label={t('Relancer mes clientes')} disabled={save.isPending || !actif} />}
        />
        {actif && m.programme && (
          <SettingRow
            icon={ICONE.promo}
            title={t('Offres ciblées')}
            sub={t('Clientes hésitantes ou absentes, sur vos créneaux libres')}
            right={<Toggle on={m.remises} onChange={(v) => void ecrire({ remises: v })} label={t('Offres ciblées')} disabled={save.isPending} />}
          />
        )}
        {actif && m.programme && m.remises && (
          <SettingRow
            icon={ICONE.promo}
            title={t('Réduction maximale')}
            onClick={() => setSheet(true)}
            right={
              <Badge tone="cn" md dot={false}>
                −{m.remiseMax} %
              </Badge>
            }
          />
        )}
      </div>

      <SectionLabel>{t('30 derniers jours')}</SectionLabel>
      <div className="lst">
        <SettingRow icon={BellRing} title={t('Clientes relancées')} right={<b className="text-[1rem]">{s.relancees}</b>} />
        <SettingRow icon={CalendarCheck} title={t('Rendez-vous obtenus')} right={<b className="text-[1rem]">{s.rendezVous}</b>} />
        <SettingRow icon={Wallet} title={t('Chiffre réalisé')} right={<b className="text-[1rem]" dir="ltr">{formatDA(s.chiffre)}</b>} />
        {m.remises && <SettingRow icon={ICONE.promo} title={t('Offres utilisées')} right={<b className="text-[1rem]">{t('{u} sur {e}', { u: s.offresUtilisees, e: s.offresEnvoyees })}</b>} />}
      </div>

      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}

      {sheet && (
        <ValueSheet
          title={t('Réduction maximale')}
          value={m.remiseMax}
          min={MARKETING_REMISE_MIN}
          max={MARKETING_REMISE_PLAFOND}
          unitLabel="%"
          choices={[15, 20, 30].map((n) => ({ value: n, label: `−${n} %` }))}
          onClose={() => setSheet(false)}
          onDone={(n) => {
            setSheet(false);
            void ecrire({ remiseMax: n });
          }}
        />
      )}
    </Screen>
  );
}
