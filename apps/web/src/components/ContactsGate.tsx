/**
 * PROPOSITION D'IMPORTER SES CONTACTS DÈS LA PREMIÈRE OUVERTURE (8 déc. 2026, demande du propriétaire :
 * client ET pro, sans attendre d'arriver sur « Mes contacts »).
 *
 * Dans l'application seulement (le navigateur exige un geste et n'a pas le plein répertoire) : une
 * fenêtre explique CE QUI EST FAIT des contacts — exigé par Google Play (divulgation visible avant la
 * question du système) et Apple — puis « Autoriser l'accès » pose la question du téléphone et copie le
 * répertoire dans le carnet PRIVÉ du compte (`PUT /me/contacts`, visible par la personne seule).
 * « Plus tard » est toujours offert : on n'impose rien (Apple 5.1.1). Reproposée aux ouvertures
 * suivantes, 3 fois au plus par compte ; une autorisation déjà REFUSÉE pour de bon n'est pas reposée
 * (l'écran « Mes contacts » renvoie vers les réglages). Passe avant la demande de notifications.
 */
import { useEffect, useLayoutEffect, useState } from 'react';
import { Contact } from 'lucide-react';
import { useReplaceContacts } from '@salondz/api-client';
import { useAuth } from '@/lib/auth';
import { etatContacts, importContacts } from '@/lib/contacts';
import { contactsBarriere } from '@/lib/contactsBarriere';
import { positionADemander } from '@/lib/useAutoLocate';
import { isNative } from '@/lib/native';
import { ICONE } from '@/lib/actionIcons';
import { BottomSheet, Button, Dim, I } from './ui';
import { errorText } from './ErrorMessage';
import { t } from '@/i18n';

const MAX_PROPOSITIONS = 3;
const cle = (uid: string, nom: 'vus' | 'fini') => `salondz:contacts:${nom}:${uid}`;
const lire = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const ecrire = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* rien */
  }
};

/** Une seule fois par ouverture de l'application (module remis à zéro à chaque lancement). */
let vuCetteOuverture = false;

export function ContactsGate({ role = 'client' }: { role?: 'client' | 'pro' }) {
  const { session } = useAuth();
  const uid = session?.user?.id ?? '';
  const remplacer = useReplaceContacts();
  const [termine, setTermine] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [, relire] = useState(0);

  // Candidat : dans l'application, compte connu, jamais accepté, pas déjà vu cette ouverture,
  // moins de 3 propositions faites.
  const candidat =
    isNative() &&
    !!uid &&
    !termine &&
    !vuCetteOuverture &&
    lire(cle(uid, 'fini')) !== '1' &&
    Number(lire(cle(uid, 'vus')) ?? 0) < MAX_PROPOSITIONS;

  // La fenêtre de la position (place de marché, client) passe d'abord.
  const position = role === 'client' && positionADemander();
  useEffect(() => {
    if (!candidat || !position) return;
    const id = window.setInterval(() => relire((x) => x + 1), 800);
    return () => window.clearInterval(id);
  }, [candidat, position]);

  // Barrière posée AVANT les effets des voisins : les notifications attendent les contacts.
  useLayoutEffect(() => {
    if (candidat) contactsBarriere.set(true);
  }, [candidat]);
  useEffect(() => () => contactsBarriere.set(false), []);

  useEffect(() => {
    if (!candidat || position || ouvert) return;
    let vivant = true;
    void etatContacts().then((etat) => {
      if (!vivant) return;
      // Pas de greffon (ancienne version) ou refus définitif : rien à proposer ici.
      if (etat === 'absent' || etat === 'denied') {
        vuCetteOuverture = true;
        contactsBarriere.set(false);
        setTermine(true);
        return;
      }
      vuCetteOuverture = true;
      ecrire(cle(uid, 'vus'), String(Number(lire(cle(uid, 'vus')) ?? 0) + 1));
      setOuvert(true);
    });
    return () => {
      vivant = false;
    };
  }, [candidat, position, ouvert, uid]);

  const fermer = () => {
    setOuvert(false);
    setTermine(true);
    contactsBarriere.set(false);
  };

  const autoriser = async () => {
    setErreur(null);
    setOccupe(true);
    try {
      const res = await importContacts();
      if (res.contacts.length > 0) await remplacer.mutateAsync({ contacts: res.contacts, mode: res.complet ? 'mirror' : 'merge' });
      // Autorisation donnée (ou refusée à cet instant) : la question est posée, on ne la repose pas.
      ecrire(cle(uid, 'fini'), '1');
      fermer();
    } catch (e) {
      setErreur(errorText(e));
    } finally {
      setOccupe(false);
    }
  };

  if (!ouvert) return null;
  return (
    <>
      <Dim onClose={() => undefined} />
      <BottomSheet modal>
        <div className="flex flex-col items-center gap-3 pt-2 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-fill">
            <I icon={Contact} size={30} strokeWidth={1.6} />
          </span>
          <div className="h1 !text-[1.429rem]">{t('Retrouvez vos contacts')}</div>
          <p className="p">
            {role === 'pro'
              ? t('Salon DZ copie les noms et numéros de votre répertoire dans un carnet privé, visible par vous seul, pour retrouver vos clientes et les inviter.')
              : t('Salon DZ copie les noms et numéros de votre répertoire dans un carnet privé, visible par vous seul, pour inviter vos proches.')}
          </p>
          {erreur && <p className="p text-danger">{erreur}</p>}
        </div>
        <Button icon={ICONE.contacts} loading={occupe} onClick={() => void autoriser()}>
          {t("Autoriser l'accès")}
        </Button>
        <Button icon={ICONE.plusTard} variant="g" onClick={fermer}>
          {t('Plus tard')}
        </Button>
      </BottomSheet>
    </>
  );
}
