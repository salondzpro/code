/**
 * PARAMÈTRES (19 déc. 2026, maquette `maquettes/menu-pro/` validée par le propriétaire : « on part sur
 * cette idée-là »). Rien n'est retiré : mêmes routes, mêmes données.
 *   1. Carte du salon (→ Mon salon) + pilule de l'offre à couronne (→ Abonnement).
 *   2. Quatre ronds : Rappels, Avis (pastilles), Prestations, Revenus.
 *   3. Gagner + : carte encre, les 5 leviers en ronds (allumés = actifs) → `/pro/gagner`.
 *   4. Gérer : Ma page, Équipe, Mes contacts.
 *   5. Compte : Mon compte (la déconnexion y est), Aide.
 */
import { Link } from 'react-router';
import { Check, ChevronRight, CircleHelp, Clock, CircleOff, Crown, Landmark, Link2, Scissors, Send, Star, TrendingUp, UserCircle, Users, type LucideIcon } from 'lucide-react';
import { planById, promoActive } from '@salondz/constants';
import { useProCredits, useProLoyalty, useProMarketing, useProPromos, useProSalon } from '@salondz/api-client';
import { ICONE } from '@/lib/actionIcons';
import { CibleIA } from '@/lib/customIcons';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { I, SettingRow } from '@/components/ui';
import { QuickCloseButton } from '@/components/QuickClose';
import { usePlusTiles } from '@/components/ProPlusSheet';
import { usePlan } from '@/components/Plans';
import { t } from '@/i18n';

function Rond({ to, icon, label, n }: { to: string; icon: LucideIcon; label: string; n?: number }) {
  return (
    <Link to={to} className="pr-qa-b" aria-label={n ? `${label} · ${n}` : label}>
      <span className="pr-qa-r">
        <I icon={icon} size={22} strokeWidth={1.9} />
        {!!n && <em>{n > 9 ? '9+' : n}</em>}
      </span>
      <b>{label}</b>
    </Link>
  );
}

export function Parametres() {
  const salon = useProSalon().data?.salon ?? null;
  const team = (salon?.staff.filter((m) => m.isActive).length ?? 0) > 1;
  const tiles = usePlusTiles();
  const nb = (to: string) => tiles.find((x) => x.to === to)?.count ?? 0;
  const plan = usePlan(!!salon).data?.plan;
  const loyalty = useProLoyalty().data;
  const marketing = useProMarketing().data;
  const promos = useProPromos().data;
  const credits = useProCredits().data;

  // Les cinq leviers de Gagner +, dans l'ordre de leur page ; allumé = en marche.
  const leviers: { icon: LucideIcon; nom: string; on: boolean }[] = [
    { icon: Landmark, nom: t('Versement à la réservation'), on: (salon?.depositMode ?? 'off') !== 'off' },
    { icon: ICONE.fidelite, nom: t('Programme fidélité'), on: !!loyalty?.enabled },
    { icon: CibleIA, nom: t('Marketing ciblé IA'), on: !!marketing && marketing.max !== false && !!marketing.programme },
    { icon: ICONE.promo, nom: t('Promotions'), on: (promos ?? []).some((p) => promoActive(p)) },
    { icon: ICONE.credit, nom: t('Crédits clients'), on: (credits ?? []).length > 0 },
  ];
  const actifs = leviers.filter((l) => l.on).length;

  return (
    <Screen bottom={NAV_PAD} gap={0} className="pmx rfx prx">
      <div className="mpg-hd">
        <h1>{t('Paramètres')}</h1>
        {salon && <QuickCloseButton openingHours={salon.openingHours} />}
      </div>

      {salon && (
        <div className="pr-sal">
          <Link to="/pro/mon-salon" className="pr-sal-l">
            <span className="pmx-lg" aria-hidden>
              {salon.logoUrl ? <img src={salon.logoUrl} alt="" /> : salon.name.trim().charAt(0).toUpperCase()}
            </span>
            <span className="c">
              <b>{salon.name}</b>
              {!salon.isPublished ? (
                <span className="pmx-tg p">
                  <I icon={Clock} size={12} strokeWidth={2.6} />
                  {t('Hors ligne')}
                </span>
              ) : (
                <small>{t('Mon salon')}</small>
              )}
            </span>
          </Link>
          {plan && (
            <Link to="/pro/abonnement" className={`pr-plan ${plan}`} aria-label={t('Abonnement')}>
              <I icon={plan === 'free' ? CircleOff : Crown} size={14} strokeWidth={2.2} />
              {plan === 'free' ? t('Free') : t(planById(plan).name)}
            </Link>
          )}
        </div>
      )}

      <div className="pr-qa">
        <Rond to="/pro/rappels" icon={Send} label={t('Rappels')} n={nb('/pro/rappels')} />
        <Rond to="/pro/avis" icon={Star} label={t('Avis')} n={nb('/pro/avis')} />
        <Rond to="/pro/catalogue" icon={Scissors} label={t('Prestations')} />
        <Rond to="/pro/chiffre-affaires" icon={TrendingUp} label={t('Revenus')} />
      </div>

      <Link to="/pro/gagner" className="pr-gx2" aria-label={t('Gagner +')}>
        <span className="pr-gx2-t">
          <b>
            {t('Gagner +')}
            <small>{t('{n} actifs sur 5', { n: actifs })}</small>
          </b>
          <I icon={ChevronRight} size={18} strokeWidth={2} className="rtl:rotate-180" />
        </span>
        <span className="pr-gx2-l">
          {leviers.map((l) => (
            <span key={l.nom} className={l.on ? 'on' : undefined} title={l.nom}>
              <I icon={l.icon} size={17} strokeWidth={2} />
              {l.on && (
                <i>
                  <I icon={Check} size={9} strokeWidth={3.4} />
                </i>
              )}
            </span>
          ))}
        </span>
      </Link>

      <div className="a7-h">
        <b>{t('Gérer')}</b>
      </div>
      <div className="lst">
        <SettingRow to="/pro/ma-page" icon={Link2} title={t('Ma page')} />
        <SettingRow to="/pro/equipe" icon={Users} title={team ? t('Équipe') : t('Travailler à plusieurs')} />
        <SettingRow to="/pro/contacts" icon={ICONE.contacts} title={t('Mes contacts')} />
      </div>

      <div className="a7-h">
        <b>{t('Compte')}</b>
      </div>
      <div className="lst">
        <SettingRow to="/pro/compte" icon={UserCircle} title={t('Mon compte')} />
        <SettingRow to="/pro/aide" icon={CircleHelp} title={t('Aide')} />
      </div>
    </Screen>
  );
}
