/**
 * L'APPLICATION DU COMPTE, dans l'administration (17 déc. 2026, demande du propriétaire : « vérifie si
 * les professionnels sont bien sur l'application et écris-le, il faut être sûr »). Le serveur ne rend
 * que des preuves (`apps/api/src/lib/appliPro.ts`) : passage de l'application avec sa date, jeton de
 * téléphone. Pastille de la liste des professionnels + phrase de la fiche et du résultat d'envoi.
 */
import { BellOff, Check, X } from 'lucide-react';
import type { AdminAppliEtat } from '@salondz/api-client';
import { formatDateShortDZ } from '@salondz/constants';
import { I } from '@/components/ui';
import { t } from '@/i18n';

const nomAppli = (a: AdminAppliEtat) => (a.appli === 'pro' ? t('Salon DZ Pro') : t('Salon DZ'));
const nomSysteme = (a: AdminAppliEtat) => (a.systeme === 'ios' ? 'iPhone' : a.systeme === 'android' ? 'Android' : null);

/** Une ligne : application, téléphone, notifications, dernière ouverture. */
export function appliPhrase(a: AdminAppliEtat | null | undefined): string {
  if (!a) return '';
  if (!a.appli) return t('Aucune application sur son téléphone.');
  const sys = nomSysteme(a);
  const ou = sys ? t('{app} sur {sys}', { app: nomAppli(a), sys }) : nomAppli(a);
  const notif = a.notifications ? t('notifications actives') : t('notifications désactivées');
  return a.vueLe ? t('{ou}, {notif}, ouverte le {date}.', { ou, notif, date: formatDateShortDZ(a.vueLe) }) : t('{ou}, {notif}.', { ou, notif });
}

/** Pastille de la liste : vert = joignable par notification, orange = application sans notifications, rouge = pas d'application. */
export function AppliPastille({ a }: { a: AdminAppliEtat | null | undefined }) {
  if (!a) return null;
  if (!a.appli)
    return (
      <span className="adx-st no" title={appliPhrase(a)}>
        <I icon={X} size={13} strokeWidth={2.2} />
        {t('Pas l’appli')}
      </span>
    );
  return (
    <span className={`adx-st ${a.notifications ? 'ok' : 'wait'}`} title={appliPhrase(a)}>
      <I icon={a.notifications ? Check : BellOff} size={13} strokeWidth={2.2} />
      {nomSysteme(a) ?? t('Appli')}
      {a.appli === 'salondz' ? ` · ${t('Salon DZ')}` : ''}
    </span>
  );
}
