/**
 * PARAMÈTRES (refonte du 19 déc. 2026, demande du propriétaire — base : la grille 2 × 2, meilleures idées
 * de la version compacte). Rien n'est retiré : mêmes routes, mêmes données, mêmes gestes.
 *   1. Carte du salon (→ Mon salon) + pastille de l'offre à couronne (→ Abonnement).
 *   2. Raccourcis 2 × 2 : Prestations, Chiffre d'affaires, Avis (badge), Ma page.
 *   3. Au quotidien : Rappels (« 2 à prévenir »), Équipe, Mes contacts.
 *   4. Gagner + : carte beige, chaque levier NOMMÉ avec son état (interrupteur lu ou valeur).
 *   5. Compte : Mon compte, Aide, Se déconnecter.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChartColumn, Check, ChevronRight, CircleHelp, CircleOff, Clock, Crown, Landmark, Link2, LogOut, Scissors, Send, Star, UserCircle, Users, type LucideIcon } from 'lucide-react';
import { formatDA, loyaltyHeadline, planById } from '@salondz/constants';
import { useProLoyalty, useProMarketing, useProSalon } from '@salondz/api-client';
import { ICONE } from '@/lib/actionIcons';
import { CibleIA } from '@/lib/customIcons';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { I, SettingRow } from '@/components/ui';
import { QuickCloseButton } from '@/components/QuickClose';
import { usePlusTiles } from '@/components/ProPlusSheet';
import { usePlan } from '@/components/Plans';

import { useSignOut } from '@/lib/auth';
import { t } from '@/i18n';

type Ton = 'ok' | 'p' | 'off';
function Etat({ ton, children }: { ton: Ton; children: ReactNode }) {
  return (
    <span className={`pmx-tg ${ton}`}>
      <I icon={ton === 'ok' ? Check : ton === 'p' ? Clock : CircleOff} size={12} strokeWidth={2.6} />
      {children}
    </span>
  );
}

/** Interrupteur LU (la ligne ouvre la page où il se règle). */
function Inter({ on }: { on: boolean }) {
  return <span className={`sw${on ? ' on' : ''} pointer-events-none shrink-0`} aria-hidden />;
}

function Tuile({ to, icon, label, n }: { to: string; icon: LucideIcon; label: string; n?: number }) {
  return (
    <Link to={to} className="pr-tu" aria-label={n ? `${label} · ${n}` : label}>
      <span className="pr-tu-i">
        <I icon={icon} size={20} strokeWidth={1.9} />
      </span>
      <b>{label}</b>
      {!!n && <em>{n > 9 ? '9+' : n}</em>}
    </Link>
  );
}

export function Parametres() {
  const salon = useProSalon().data?.salon ?? null;
  const loyalty = useProLoyalty();
  const marketing = useProMarketing();
  const team = (salon?.staff.filter((m) => m.isActive).length ?? 0) > 1;
  const m = marketing.data;
  const tiles = usePlusTiles();
  const nb = (to: string) => tiles.find((x) => x.to === to)?.count ?? 0;
  const plan = usePlan(!!salon).data?.plan;
  const { seDeconnecter, enCours } = useSignOut();
  const rappels = nb('/pro/rappels');
  const depositOn = (salon?.depositMode ?? 'off') !== 'off';

  return (
    <Screen bottom={NAV_PAD} gap={0} className="pmx rfx prx">
      <div className="mpg-hd">
        <h1>{t('Paramètres')}</h1>
        {salon && <QuickCloseButton openingHours={salon.openingHours} />}
      </div>

      {/* 1. Le salon, et l'offre à côté du nom (une seule entrée vers chacun). */}
      {salon && (
        <div className="pr-sal">
          <Link to="/pro/mon-salon" className="pr-sal-l">
            <span className="pmx-lg" aria-hidden>
              {salon.logoUrl ? <img src={salon.logoUrl} alt="" /> : salon.name.trim().charAt(0).toUpperCase()}
            </span>
            <span className="c">
              <b>{salon.name}</b>
              {!salon.isPublished ? <Etat ton="p">{t('Hors ligne')}</Etat> : <small>{t('Mon salon')}</small>}
            </span>
          </Link>
          {plan && (
            <Link to="/pro/abonnement" className={`pr-plan ${plan}`} aria-label={t('Abonnement')}>
              <I icon={Crown} size={13} strokeWidth={2.2} />
              {plan === 'free' ? t('Free') : t(planById(plan).name)}
            </Link>
          )}
        </div>
      )}

      {/* 2. Les quatre pages qu'on ouvre le plus. */}
      <div className="pr-tus">
        <Tuile to="/pro/catalogue" icon={Scissors} label={t('Prestations')} />
        <Tuile to="/pro/chiffre-affaires" icon={ChartColumn} label={t("Chiffre d'affaires")} />
        <Tuile to="/pro/avis" icon={Star} label={t('Avis')} n={nb('/pro/avis')} />
        <Tuile to="/pro/ma-page" icon={Link2} label={t('Ma page')} />
      </div>

      {/* 3. Au quotidien. */}
      <div className="a7-h">
        <b>{t('Au quotidien')}</b>
      </div>
      <div className="lst">
        <SettingRow to="/pro/rappels" icon={Send} title={t('Rappels')} sub={rappels ? <Etat ton="p">{t('{n} à prévenir', { n: rappels })}</Etat> : undefined} />
        {team ? (
          <SettingRow to="/pro/equipe" icon={Users} title={t('Équipe')} />
        ) : (
          <SettingRow to="/pro/equipe" icon={Users} title={t('Travailler à plusieurs')} />
        )}
        <SettingRow to="/pro/contacts" icon={ICONE.contacts} title={t('Mes contacts')} />
      </div>

      {/* 4. Gagner + : chaque levier nommé, avec son état — rien à deviner. */}
      <div className="a7-h">
        <b>{t('Gagner +')}</b>
      </div>
      <div className="lst pr-gx">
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
          sub={m ? (m.max === false ? <Etat ton="p">{t('Offre Max')}</Etat> : m.programme && m.remises ? t('Offres jusqu’à −{n} %', { n: m.remiseMax }) : undefined) : undefined}
        />
        <SettingRow to="/pro/promotions" icon={ICONE.promo} title={t('Promotions')} />
        <SettingRow to="/pro/credits" icon={ICONE.credit} title={t('Crédits clients')} />
      </div>

      {/* 5. Compte. */}
      <div className="a7-h">
        <b>{t('Compte')}</b>
      </div>
      <div className="lst">
        <SettingRow to="/pro/compte" icon={UserCircle} title={t('Mon compte')} />
        <SettingRow to="/pro/aide" icon={CircleHelp} title={t('Aide')} />
        <SettingRow onClick={() => { if (!enCours) void seDeconnecter(); }} icon={LogOut} title={enCours ? t('Déconnexion…') : t('Se déconnecter')} right={<span />} />
      </div>
    </Screen>
  );
}
