/**
 * 18 déc. 2026 : la feuille « Plus » est retirée — l'onglet ≡ ouvre Paramètres, qui affiche ces entrées
 * dans sa carte « Gérer » (demande du propriétaire : « mets tout dans les paramètres »). Restent ici les
 * entrées, partagées avec le rail de l'ordinateur.
 *
 * Histoire — Menu « Plus » de l'espace pro (refonte du 1er nov. 2026, ergonomie mew3id) : une feuille qui monte
 * du bas, l'identité du salon en tête, une GRILLE DE TUILES sans sous-menus, « Se déconnecter » en bas.
 * Il remplace le tiroir de 18 entrées : une indépendante n'y trouve que ce qui lui sert.
 * « Équipe » n'apparaît qu'à partir de deux personnes actives (95 % des pros travaillent seuls).
 */
import { ChartColumn, CircleHelp, Crown, Link2, Scissors, Send, Settings, Star, Users, type LucideIcon } from 'lucide-react';
import { useProReviewsUnanswered, useProSalon } from '@salondz/api-client';
import { useRemindersToSend } from '@/lib/reminders';
import { t } from '@/i18n';

interface Tile {
  to: string;
  label: string;
  icon: LucideIcon;
  count?: number;
}

/** Entrées du menu « Plus » — partagées avec le rail de l'ordinateur (`ProNav`). */
export function usePlusTiles(): Tile[] {
  const salon = useProSalon().data?.salon ?? null;
  const unanswered = useProReviewsUnanswered(!!salon).data?.count ?? 0;
  const reminders = useRemindersToSend(!!salon);
  const team = (salon?.staff.filter((m) => m.isActive).length ?? 0) > 1;
  return [
    // Accueil v7 (13 déc. 2026) : « Clientes » devient un onglet de la barre du bas, « Rappels » passe ici.
    { to: '/pro/rappels', label: t('Rappels'), icon: Send, count: reminders },
    { to: '/pro/catalogue', label: t('Prestations'), icon: Scissors },
    { to: '/pro/ma-page', label: t('Ma page'), icon: Link2 },
    { to: '/pro/avis', label: t('Avis'), icon: Star, count: unanswered },
    { to: '/pro/chiffre-affaires', label: t("Chiffre d'affaires"), icon: ChartColumn },
    ...(team ? [{ to: '/pro/equipe', label: t('Équipe'), icon: Users }] : []),
    { to: '/pro/abonnement', label: t('Abonnement'), icon: Crown },
    { to: '/pro/parametres', label: t('Paramètres'), icon: Settings },
    { to: '/pro/aide', label: t('Aide'), icon: CircleHelp },
  ];
}
