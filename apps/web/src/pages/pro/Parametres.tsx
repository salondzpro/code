/**
 * Paramètres (refonte du 1er nov. 2026, ergonomie mew3id) : UNE page qui rassemble tous les réglages
 * du salon, en une carte de lignes. Elle remplace les pages relais « Profil », « Mon salon » et
 * « Rendez-vous » du tiroir. « Équipe » n'est proposée en avant qu'à partir de deux personnes ; une
 * indépendante la trouve sous « Travailler à plusieurs ».
 *
 * 17 déc. 2026 (maquette validée `maquettes/parametres/`) : titre Lora à gauche, carte du salon en tête,
 * trois cartes titrées (Votre salon, Gagner plus, Vous), états en pastilles de sens avec icône.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AtSign, CalendarClock, CalendarOff, Check, ChevronRight, CircleOff, Clock, Landmark, UserCircle, Users } from 'lucide-react';
import { formatDA, loyaltyHeadline } from '@salondz/constants';
import { useProLoyalty, useProMarketing, useProReseaux, useProSalon } from '@salondz/api-client';
import { reseauAffiche } from '@salondz/constants';
import { NOM_RESEAU } from '@/components/Reseaux';
import { ICONE } from '@/lib/actionIcons';
import { CibleIA } from '@/lib/customIcons';
import { TitreIA } from '@/pages/pro/ProMarketing';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { I, SettingRow } from '@/components/ui';
import { useLabelUrl } from '@/lib/publicLinks';
import { QuickCloseButton } from '@/components/QuickClose';
import { t } from '@/i18n';

type Ton = 'ok' | 'p' | 'off';
/** État d'un réglage en pastille de sens : vert = actif, orange = à compléter, gris = désactivé. */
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
  const { short } = useLabelUrl(salon?.slug ?? '');
  const m = marketing.data;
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
            <small dir="ltr">{short}</small>
            {salon.isPublished ? <Etat ton="ok">{t('En ligne')}</Etat> : <Etat ton="off">{t('Hors ligne')}</Etat>}
          </span>
          <I icon={ChevronRight} size={20} className="shrink-0 text-disabled rtl:rotate-180" />
        </Link>
      )}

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
        <b>{t('Gagner plus')}</b>
      </div>
      <div className="lst">
        <SettingRow
          to="/pro/profil/versement"
          icon={Landmark}
          title={t('Versement à la réservation')}
          sub={
            (salon?.depositMode ?? 'off') === 'off' ? (
              <Etat ton="off">{t('Désactivé')}</Etat>
            ) : (
              <Etat ton="ok">
                {salon?.depositMode === 'percent' ? `${salon?.depositValue ?? 0} %` : formatDA(salon?.depositValue ?? 0)}
              </Etat>
            )
          }
        />
        <SettingRow
          to="/pro/profil/fidelite"
          icon={ICONE.fidelite}
          title={t('Programme fidélité')}
          sub={
            loyalty.data ? (
              loyalty.data.enabled ? (
                <Etat ton="ok">{loyaltyHeadline(loyalty.data)}</Etat>
              ) : (
                <Etat ton="off">{t('Désactivée')}</Etat>
              )
            ) : undefined
          }
        />
        <SettingRow
          to="/pro/marketing"
          icon={CibleIA}
          className="ia-row"
          title={<TitreIA />}
          sub={
            m ? (
              m.max === false ? (
                <Etat ton="p">{t('Offre Max')}</Etat>
              ) : !m.programme ? (
                <Etat ton="off">{t('Désactivé')}</Etat>
              ) : (
                <Etat ton="ok">{m.remises ? t('Offres jusqu’à −{n} %', { n: m.remiseMax }) : t('Relances actives')}</Etat>
              )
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
        {/* À plusieurs, « Équipe » est dans le menu « Plus » : une seule entrée. */}
        {!team && <SettingRow to="/pro/equipe" icon={Users} title={t('Travailler à plusieurs')} />}
        <SettingRow to="/pro/compte" icon={UserCircle} title={t('Mon compte')} />
      </div>
    </Screen>
  );
}
