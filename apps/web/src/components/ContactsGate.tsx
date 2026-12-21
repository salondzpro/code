/**
 * IMPORT DES CONTACTS DÈS LA PREMIÈRE OUVERTURE, APRÈS L'INSCRIPTION (8 déc. 2026, demande du
 * propriétaire — remplace la fenêtre d'explication par la mention à la case des CGU).
 *
 * Quand la personne a coché « J'accepte les CGU, dont l'import de mes contacts » à l'inscription
 * (`lib/contactsAccord.ts`), la première ouverture de l'application connectée pose directement la
 * question du téléphone, puis copie le répertoire dans le carnet PRIVÉ du compte. Une seule fois.
 * Sans accord (Google, Apple, ancien compte), rien n'est demandé. Dans l'application seulement ; refus
 * définitif ou application sans le greffon : rien. Passe avant la demande de notifications.
 */
import { useEffect, useLayoutEffect, useState } from 'react';
import { useReplaceContacts } from '@salondz/api-client';
import { useAuth } from '@/lib/auth';
import { etatContacts, importContacts } from '@/lib/contacts';
import { accordConsomme, accordDonne } from '@/lib/contactsAccord';
import { contactsBarriere } from '@/lib/contactsBarriere';
import { positionADemander } from '@/lib/useAutoLocate';
import { isNative } from '@/lib/native';

export function ContactsGate({ role = 'client' }: { role?: 'client' | 'pro' }) {
  const { session } = useAuth();
  const uid = session?.user?.id ?? '';
  const remplacer = useReplaceContacts();
  const [fini, setFini] = useState(false);
  const [, relire] = useState(0);

  const candidat = isNative() && !!uid && !fini && accordDonne();
  // La fenêtre de la position (place de marché) passe d'abord — côté CLIENT seulement, comme dans
  // `NotificationsGate`. Dans l'espace pro, cette question n'est JAMAIS posée : l'attendre bloquait la
  // barrière pour toujours, et la demande de notifications ne venait jamais (21 déc. 2026 : aucun
  // téléphone Android de Salon DZ Pro inscrit).
  const position = role === 'client' && positionADemander();
  useEffect(() => {
    if (!candidat || !position) return;
    const id = window.setInterval(() => relire((x) => x + 1), 800);
    return () => window.clearInterval(id);
  }, [candidat, position]);

  // Barrière posée avant les effets des voisins : les notifications attendent les contacts.
  useLayoutEffect(() => {
    if (candidat) contactsBarriere.set(true);
  }, [candidat]);
  useEffect(() => () => contactsBarriere.set(false), []);

  useEffect(() => {
    if (!candidat || position) return;
    let vivant = true;
    void (async () => {
      try {
        const etat = await etatContacts();
        // Greffon absent (ancienne version) ou refus définitif : on n'insiste pas.
        if (etat !== 'absent' && etat !== 'denied') {
          const res = await importContacts();
          if (res.contacts.length > 0) await remplacer.mutateAsync({ contacts: res.contacts, mode: res.complet ? 'mirror' : 'merge' });
        }
      } catch {
        /* l'écran « Mes contacts » permet de réessayer */
      } finally {
        accordConsomme();
        contactsBarriere.set(false);
        if (vivant) setFini(true);
      }
    })();
    return () => {
      vivant = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidat, position]);

  return null;
}
