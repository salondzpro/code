/**
 * Paramètres (refonte du 1er nov. 2026, ergonomie mew3id) : UNE page qui rassemble tous les réglages
 * du salon, en une carte de lignes. Elle remplace les pages relais « Profil », « Mon salon » et
 * « Rendez-vous » du tiroir. « Équipe » n'est proposée en avant qu'à partir de deux personnes ; une
 * indépendante la trouve sous « Travailler à plusieurs ».
 *
 * 17 déc. 2026 (maquette validée `maquettes/parametres/`) : titre Lora à gauche, carte du salon en tête,
 * trois cartes titrées (Votre salon, Gagner +, Vous), états en pastilles de sens avec icône.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AtSign, CalendarClock, CalendarOff, Check, ChevronRight, CircleOff, Clock, Landmark, LogOut, UserCircle, Users } from 'lucide-react';
import { formatDA, loyaltyHeadline } from '@salondz/constants';
import { useProLoyalty, useProMarketing, useProReseaux, useProSalon } from '@salondz/api-client';
import { reseauAffiche } from '@salondz/constants';
import { NOM_RESEAU } from '@/components/Reseaux';
import { ICONE } from '@/lib/actionIcons';
import { CibleIA } from '@/lib/customIcons';
import { TitreIA } from '@/pages/pro/ProMarketing';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { I, SettingRow } from '@/components/ui';
import { QuickCloseButton } from '@/components/QuickClose';
import { usePlusTiles } from '@/components/ProPlusSheet';
import { PlanTag, usePlan } from '@/components/Plans';
import { useSignOut } from '@/lib/auth';
import { t } from '@/i18n';

type Ton = 'ok' | 'p' | 'off';
/** État d'un réglage en pastille de sens : vert = actif, orange = à compléter, gris = désactivé. */
/** Interrupteur LU (la ligne ouvre la page où il se règle) : remplace « Activé / Désactivé ». */
function Inter({ on }: { on: boolean }) {
  return <span className={`sw${on ? ' on' : ''} pointer-events-none shrink-0`} aria-hidden />;
}

function Etat({ ton, children }: { ton: Ton; children: ReactNode }) {
  return (
    <span className={`pmx-tg ${ton}`}>
      <I icon={ton === 'ok' ? Check : ton === 'p' ? Clock : CircleOff} size={12} strokeWidth={2.6} />
      {children}
    </span>
  );
}

export function Parametres() {
  const salon = useProSalon().data?.salon ?? null;
  const loyalty = useProLoyalty();
  const marketing = useProMarketing();
  const reseaux = useProReseaux(!!salon);
  const affiche = reseaux.data ? reseauAffiche(reseaux.data) : null;
  const team = (salon?.staff.filter((m) => m.isActive).length ?? 0) > 1;
  const m = marketing.data;
  // Tout le menu « Plus » vit ici (18 déc. 2026, demande du propriétaire) : l'onglet ≡ ouvre cette page.
  const gerer = usePlusTiles().filter((x) => x.to !== '/pro/parametres');
  const plan = usePlan(!!salon).data?.plan;
  const { seDeconnecter, enCours } = useSignOut();
  const compte = (to: string, n?: number) =>
    !n ? undefined : <Etat ton="p">{to === '/pro/avis' ? t('{n} sans réponse', { n }) : to === '/pro/rappels' ? t('{n} à prévenir', { n }) : String(n)}</Etat>;
  return (
    <Screen bottom={NAV_PAD} gap={0} className="pmx rfx">
      {/* « Arrêt / Pause » (fermer tout de suite pour quelques heures) : il vivait sur l’accueil, que la
          maquette 11 a allégé. */}
      <div className="mpg-hd">
        <h1>{t('Paramètres')}</h1>
        {salon && <QuickCloseButton openingHours={salon.openingHours} />}
      </div>

      {salon && (
        <Link to="/pro/mon-salon" className="mpg-card pmx-sal">
          <span className="pmx-lg" aria-hidden>
            {salon.logoUrl ? <img src={salon.logoUrl} alt="" /> : salon.name.trim().charAt(0).toUpperCase()}
          </span>
          <span className="c">
            <b>{salon.name}</b>
            {/* Lien et état vivent dans Mon salon : ici, seulement l'alerte (zéro information en double). */}
            {!salon.isPublished && <Etat ton="p">{t('Hors ligne')}</Etat>}
          </span>
          <I icon={ChevronRight} size={20} className="shrink-0 text-disabled rtl:rotate-180" />
        </Link>
      )}

      <div className="a7-h">
        <b>{t('Gérer')}</b>
      </div>
      <div className="lst">
        {gerer.map((x) => (
          <SettingRow
            key={x.to}
            to={x.to}
            icon={x.icon}
            title={x.label}
            sub={compte(x.to, x.count)}
            right={x.to === '/pro/abonnement' && plan ? <span className="flex items-center gap-2"><PlanTag plan={plan} /><I icon={ChevronRight} size={18} className="shrink-0 text-disabled rtl:rotate-180" /></span> : undefined}
          />
        ))}
      </div>

      <div className="a7-h">
        <b>{t('Votre salon')}</b>
      </div>
      <div className="lst">
        <SettingRow
          to="/pro/reseaux"
          icon={AtSign}
          title={t('Réseaux sociaux')}
          sub={
            reseaux.data ? (
              affiche ? (
                <Etat ton="ok">{`${NOM_RESEAU[affiche.reseau]} · @${affiche.compte}`}</Etat>
              ) : reseaux.data.instagram || reseaux.data.snapchat ? (
                <Etat ton="off">{t('Masqués sur ma page')}</Etat>
              ) : (
                <Etat ton="p">{t('À compléter')}</Etat>
              )
            ) : undefined
          }
        />
        <SettingRow to="/pro/profil/horaires" icon={Clock} title={t("Horaires d'ouverture")} />
        <SettingRow to="/pro/blocages" icon={CalendarOff} title={t('Fermetures')} />
        <SettingRow to="/pro/profil/regles" icon={CalendarClock} title={t('Règles de réservation')} />
      </div>

      <div className="a7-h">
        <b>{t('Gagner +')}</b>
      </div>
      <div className="lst">
        <SettingRow
          to="/pro/profil/versement"
          icon={Landmark}
          title={t('Versement à la réservation')}
          right={salon ? <Inter on={(salon.depositMode ?? 'off') !== 'off'} /> : undefined}
          sub={
            (salon?.depositMode ?? 'off') === 'off'
              ? undefined
              : salon?.depositMode === 'percent'
                ? `${salon?.depositValue ?? 0} %`
                : formatDA(salon?.depositValue ?? 0)
          }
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
          className="ia-row"
          title={<TitreIA />}
          right={m && m.max !== false ? <Inter on={!!m.programme} /> : undefined}
          sub={
            m ? (
              m.max === false ? (
                <Etat ton="p">{t('Offre Max')}</Etat>
              ) : m.programme && m.remises ? (
                t('Offres jusqu’à −{n} %', { n: m.remiseMax })
              ) : undefined
            ) : undefined
          }
        />
        <SettingRow to="/pro/promotions" icon={ICONE.promo} title={t('Promotions')} />
        <SettingRow to="/pro/credits" icon={ICONE.credit} title={t('Crédits clients')} />
      </div>

      <div className="a7-h">
        <b>{t('Vous')}</b>
      </div>
      <div className="lst">
        <SettingRow to="/pro/contacts" icon={ICONE.contacts} title={t('Mes contacts')} />
        {/* À plusieurs, « Équipe » est dans « Gérer » : une seule entrée. */}
        {!team && <SettingRow to="/pro/equipe" icon={Users} title={t('Travailler à plusieurs')} />}
        <SettingRow to="/pro/compte" icon={UserCircle} title={t('Mon compte')} />
        <SettingRow onClick={() => { if (!enCours) void seDeconnecter(); }} icon={LogOut} title={enCours ? t('Déconnexion…') : t('Se déconnecter')} right={<span />} />
      </div>
    </Screen>
  );
}
