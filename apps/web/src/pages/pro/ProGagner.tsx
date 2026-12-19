/**
 * GAGNER + (19 déc. 2026) : les cinq leviers de chiffre d'affaires, chacun nommé avec son état.
 * Ouvert depuis Paramètres ; chaque ligne mène à la page qui le règle (routes inchangées).
 */
import type { ReactNode } from 'react';
import { Clock, Landmark } from 'lucide-react';
import { formatDA, loyaltyHeadline } from '@salondz/constants';
import { useProLoyalty, useProMarketing, useProSalon } from '@salondz/api-client';
import { ICONE } from '@/lib/actionIcons';
import { CibleIA } from '@/lib/customIcons';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { I, SettingRow } from '@/components/ui';
import { Tete } from '@/components/SousPage';
import { t } from '@/i18n';

function Etat({ children }: { children: ReactNode }) {
  return (
    <span className="pmx-tg p">
      <I icon={Clock} size={12} strokeWidth={2.6} />
      {children}
    </span>
  );
}


function Inter({ on }: { on: boolean }) {
  return <span className={`sw${on ? ' on' : ''} pointer-events-none shrink-0`} aria-hidden />;
}

export function ProGagner() {
  const salon = useProSalon().data?.salon ?? null;
  const loyalty = useProLoyalty();
  const m = useProMarketing().data;
  const depositOn = (salon?.depositMode ?? 'off') !== 'off';
  return (
    <Screen bottom={NAV_PAD} gap={0} className="pmx rfx prx">
      <Tete titre={t('Gagner +')} retour="/pro/parametres" />
      <div className="lst pr-gx" style={{ marginTop: 16 }}>
        <SettingRow
          to="/pro/profil/versement"
          icon={Landmark}
          title={t('Versement à la réservation')}
          right={salon ? <Inter on={depositOn} /> : undefined}
          sub={!depositOn ? undefined : salon?.depositMode === 'percent' ? `${salon?.depositValue ?? 0} %` : formatDA(salon?.depositValue ?? 0)}
        />
        <SettingRow
          to="/pro/profil/fidelite"
          icon={ICONE.fidelite}
          title={t('Programme fidélité')}
          right={loyalty.data ? <Inter on={loyalty.data.enabled} /> : undefined}
          sub={loyalty.data?.enabled ? loyaltyHeadline(loyalty.data) : undefined}
        />
        <SettingRow
          to="/pro/marketing"
          icon={CibleIA}
          title={t('Marketing ciblé IA')}
          right={m && m.max !== false ? <Inter on={!!m.programme} /> : undefined}
          sub={m ? (m.max === false ? <Etat>{t('Offre Max')}</Etat> : m.programme && m.remises ? t('Offres jusqu’à −{n} %', { n: m.remiseMax }) : undefined) : undefined}
        />
        <SettingRow to="/pro/promotions" icon={ICONE.promo} title={t('Promotions')} />
        <SettingRow to="/pro/credits" icon={ICONE.credit} title={t('Crédits clients')} />
      </div>

    </Screen>
  );
}
