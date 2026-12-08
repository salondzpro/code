/**
 * MES CONTACTS (6 déc. 2026, demande du propriétaire) — carnet PRIVÉ du compte, côté client comme
 * côté pro, pour retrouver ses contacts sur tous ses appareils (téléphone, PC) après déconnexion.
 *
 * Personne d'autre ne les voit : ni le super administrateur, ni un autre compte (RLS + aucune route
 * d'administration ne lit `user_contacts`, migration 0071). « Importer mes contacts » ouvre la
 * feuille système où la personne choisit (elle peut tout sélectionner) ; là où le téléphone ne sait
 * pas l'ouvrir (iPhone, ordinateur), on ajoute à la main. « Supprimer mon carnet » efface tout.
 *
 * REFONTE (8 déc. 2026) — UNE seule logique pour les deux espaces (`pro` ne change que le
 * rapprochement avec les clients du salon) :
 *  - le nom et les numéros s'affichent TELS QUE LE RÉPERTOIRE LES DONNE ; on peut renommer un contact
 *    ici (`customName`) sans toucher au téléphone, et une nouvelle synchronisation garde ce nom ;
 *  - les numéros se comparent par leur CLÉ internationale (`phoneKey`, +33 / +213 / +1… respectés,
 *    jamais +213 imposé) : pas de doublon quand un numéro est écrit autrement ;
 *  - côté pro, toucher un contact cherche son numéro parmi les clients du salon et propose sa fiche.
 *    Côté client on ne cherche PAS les numéros parmi les comptes de la plateforme : cela révélerait
 *    qui est inscrit sans son accord.
 */
import { useEffect, useMemo, useState } from 'react';
import { ICONE } from '@/lib/actionIcons';
import { Contact } from 'lucide-react';
import {
  useClearContacts,
  useMatchContact,
  useMe,
  useMyContacts,
  useRenameContact,
  useReplaceContacts,
} from '@salondz/api-client';
import type { UserContact } from '@salondz/types';
import { callingCodeOf, phoneKey, whatsappDigits } from '@salondz/constants';
import { canImportContacts, importContacts, ouvrirReglagesContacts } from '@/lib/contacts';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { BottomSheet, Button, Dim, Field, I, IconButton, Input, LinkButton, SearchBox, TopBar } from '@/components/ui';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { env } from '@/lib/env';
import { t } from '@/i18n';

/** Message d'invitation prêt à envoyer (lien universel de l'application). */
function messageInvitation(): string {
  const lien = `${env.siteUrl}/app`;
  return t('Bonjour, je prends mes rendez-vous sur Salon DZ. Téléchargez l’application : {lien}', { lien });
}

/** Nom affiché : celui choisi dans l'application, sinon EXACTEMENT celui du répertoire. */
const nomAffiche = (c: Pick<UserContact, 'displayName' | 'customName'>) => c.customName?.trim() || c.displayName;

export function MesContacts({ backTo = '/profil', pro = false }: { backTo?: string; pro?: boolean }) {
  const liste = useMyContacts();
  const me = useMe();
  const remplacer = useReplaceContacts();
  const renommer = useRenameContact();
  const rapprocher = useMatchContact();
  const vider = useClearContacts();
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [confirmVider, setConfirmVider] = useState(false);
  const [saisie, setSaisie] = useState<{ nom: string; tel: string } | null>(null);
  const [refus, setRefus] = useState(false);
  const [maj, setMaj] = useState(false);
  // Contact ouvert (fenêtre du bas) + nom en cours de saisie + client du salon retrouvé (pro).
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [nomSaisi, setNomSaisi] = useState('');
  const [fiche, setFiche] = useState<{ clientKey: string; name: string } | null>(null);

  const items = liste.data?.items ?? [];
  // Indicatif de repli pour un numéro sans indicatif : celui du numéro du compte (jamais +213 d'office).
  const cc = callingCodeOf(me.data?.profile?.phone) ?? '213';
  const courant = items.find((c) => c.id === ouvert) ?? null;

  const filtres = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    const chiffres = s.replace(/\D/g, '');
    return items.filter(
      (c) =>
        c.displayName.toLowerCase().includes(s) ||
        (c.customName ?? '').toLowerCase().includes(s) ||
        c.phones.some((p) => p.includes(s) || (chiffres.length >= 3 && p.replace(/\D/g, '').includes(chiffres))),
    );
  }, [items, q]);

  // Ouverture d'un contact : préremplir le nom et, côté pro, chercher la fiche client par numéro.
  const matchPhones = courant ? courant.phones.join('|') : '';
  useEffect(() => {
    setFiche(null);
    if (!courant) return;
    setNomSaisi(nomAffiche(courant));
    if (!pro || courant.phones.length === 0 || courant.phones.every((p) => phoneKey(p, cc) === null)) return;
    let vivant = true;
    rapprocher
      .mutateAsync(courant.phones)
      .then((r) => vivant && setFiche(r.client))
      .catch(() => undefined); // un rapprochement raté ne bloque rien : le contact s'ouvre quand même
    return () => {
      vivant = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courant?.id, matchPhones, pro]);

  if (liste.isPending) return <PageLoading />;

  const importer = async () => {
    setError(null);
    setRefus(false);
    setMaj(false);
    setOccupe(true);
    try {
      const res = await importContacts();
      // Reprise complète du répertoire : le carnet s'y aligne (mise à jour, ajouts, retraits). Sélecteur
      // du navigateur : on ajoute seulement. Le serveur retrouve les contacts par leur numéro et garde
      // le nom choisi ici.
      if (res.contacts.length > 0) await remplacer.mutateAsync({ contacts: res.contacts, mode: res.complet ? 'mirror' : 'merge' });
      // Refusé : on le dit et on propose d'ouvrir les réglages (relance possible à tout moment).
      else if (res.refuse) setRefus(true);
      // Application installée sans le greffon (ancienne version) : inviter à mettre à jour.
      else if (res.majApp) setMaj(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setOccupe(false);
    }
  };

  const ajouterManuel = async () => {
    if (!saisie) return;
    const name = saisie.nom.trim();
    const tel = saisie.tel.trim();
    if (!name && !tel) return setSaisie(null);
    setError(null);
    try {
      await remplacer.mutateAsync({
        contacts: [{ name: name || tel, phones: tel ? [tel] : [], emails: [], source: 'manual' }],
        mode: 'merge',
      });
      setSaisie(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const enregistrerNom = async () => {
    if (!courant) return;
    setError(null);
    const v = nomSaisi.trim();
    try {
      // Même nom que le répertoire (ou vide) = retour au nom du répertoire.
      await renommer.mutateAsync({ id: courant.id, customName: !v || v === courant.displayName ? null : v });
      setOuvert(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const viderCarnet = async () => {
    setError(null);
    try {
      await vider.mutateAsync();
      setConfirmVider(false);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const lienInvitation = (tel: string): string | null => {
    const n = whatsappDigits(tel, cc);
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(messageInvitation())}` : null;
  };

  const peutImporter = canImportContacts();
  const vide = items.length === 0;

  return (
    <Screen bottom={NAV_PAD} gap={16}>
      {/* Ajout manuel = action SECONDAIRE : une petite icône « + » dans la barre, pas un bouton. */}
      <TopBar
        backTo={backTo}
        title={t('Mes contacts')}
        right={
          <IconButton aria-label={t('Ajouter un contact')} onClick={() => setSaisie({ nom: '', tel: '' })}>
            <I icon={ICONE.ajouter} size={20} />
          </IconButton>
        }
      />

      {!vide && <SearchBox value={q} onChange={setQ} placeholder={t('Rechercher un contact')} />}

      {/* PRIORITÉ DE LA PAGE : importer son répertoire. Un seul bouton, en évidence (plein noir). */}
      {peutImporter && (
        <Button icon={ICONE.importerContacts} loading={occupe || remplacer.isPending} onClick={() => void importer()}>
          {vide ? t('Importer mes contacts') : t('Synchroniser mes contacts')}
        </Button>
      )}

      {/* Là où le téléphone ne permet pas la reprise du répertoire (Safari iPhone, ordinateur) : on le dit. */}
      {!peutImporter && (
        <p className="text-[0.929rem] text-muted">
          {t('L’import de tout votre répertoire se fait dans l’application Salon DZ. Ici, ajoutez vos contacts à la main.')}
        </p>
      )}

      {/* Autorisation refusée : on explique en une ligne et on ouvre les réglages du téléphone. */}
      {refus && (
        <div className="crd !gap-2.5">
          <p className="text-[1rem]">{t('Autorisez l’accès à vos contacts pour les importer.')}</p>
          <Button variant="g" icon={ICONE.reglages} onClick={() => void ouvrirReglagesContacts()}>
            {t('Ouvrir les réglages')}
          </Button>
        </div>
      )}

      {/* Application installée sans le greffon (ancienne version) : l'import n'est pas encore dans ce binaire. */}
      {maj && <p className="text-[1rem]">{t('Mettez à jour l’application Salon DZ pour importer vos contacts.')}</p>}

      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}

      {vide ? (
        <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
          <span className="mb-1 flex h-[3.714rem] w-[3.714rem] items-center justify-center rounded-full bg-accent-soft text-accent-strong">
            <Contact size={24} strokeWidth={1.9} />
          </span>
          <div className="h2">{t('Votre carnet est vide')}</div>
          <p className="p">{t('Retrouvez vos contacts sur tous vos appareils.')}</p>
        </div>
      ) : (
        <>
          <div className="crd !gap-0 !py-1">
            {filtres.map((c) => {
              const wa = c.phones[0] ? lienInvitation(c.phones[0]) : null;
              return (
                <div key={c.id} className="li">
                  {/* Toucher la ligne ouvre le contact (renommer, fiche client côté pro). */}
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 flex-col items-start text-start"
                    onClick={() => setOuvert(c.id)}
                  >
                    <b className="min-w-0 max-w-full truncate text-[1rem] font-semibold">{nomAffiche(c)}</b>
                    {c.phones[0] && (
                      <small className="max-w-full truncate text-[0.929rem] text-muted" dir="ltr">
                        {c.phones.join(' · ')}
                      </small>
                    )}
                  </button>
                  {/* Inviter ce contact à télécharger l'application (WhatsApp pré-rempli). `auto` : sans lui,
                      le bouton prend toute la largeur de la ligne et le nom disparaît. */}
                  {wa && (
                    <a className="btn g sm auto flex-none" href={wa} target="_blank" rel="noopener noreferrer">
                      <I icon={ICONE.codeWhatsApp} size={16} />
                      {t('Inviter')}
                    </a>
                  )}
                </div>
              );
            })}
            {filtres.length === 0 && (
              <div className="li">
                <span className="text-[1rem] text-muted">{t('Aucun contact ne correspond.')}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="self-center text-[0.929rem] text-danger underline underline-offset-2"
            onClick={() => setConfirmVider(true)}
          >
            {t('Supprimer mon carnet')}
          </button>
        </>
      )}

      {/* Un contact : nom (modifiable ici seulement), numéros tels quels, fiche client côté pro */}
      {courant && (
        <>
          <Dim onClose={() => setOuvert(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{nomAffiche(courant)}</div>
            {courant.customName && (
              <p className="p">{t('Dans votre répertoire : {nom}', { nom: courant.displayName })}</p>
            )}
            {courant.phones.map((p) => (
              <div key={p} className="text-[1rem]" dir="ltr">
                {p}
              </div>
            ))}

            {/* Pro : ce numéro est déjà celui d'un client du salon → sa fiche. */}
            {pro && fiche && (
              <LinkButton to={`/pro/clients/${encodeURIComponent(fiche.clientKey)}`} icon={ICONE.fiche}>
                {t('Ouvrir la fiche de {nom}', { nom: fiche.name })}
              </LinkButton>
            )}

            <Field label={t('Nom dans Salon DZ')} htmlFor="c-renom">
              <Input id="c-renom" value={nomSaisi} onChange={(e) => setNomSaisi(e.target.value)} autoComplete="off" />
            </Field>
            <Button icon={ICONE.enregistrer} loading={renommer.isPending} onClick={() => void enregistrerNom()}>
              {t('Enregistrer')}
            </Button>
            <Button variant="g" icon={ICONE.fermerFenetre} onClick={() => setOuvert(null)}>
              {t('Fermer')}
            </Button>
          </BottomSheet>
        </>
      )}

      {/* Ajouter un contact à la main */}
      {saisie && (
        <>
          <Dim onClose={() => setSaisie(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Ajouter un contact')}</div>
            <Field label={t('Nom')} htmlFor="c-nom">
              <Input
                id="c-nom"
                value={saisie.nom}
                onChange={(e) => setSaisie({ ...saisie, nom: e.target.value })}
                autoComplete="name"
              />
            </Field>
            <Field label={t('Téléphone')} htmlFor="c-tel">
              <Input
                id="c-tel"
                value={saisie.tel}
                onChange={(e) => setSaisie({ ...saisie, tel: e.target.value })}
                inputMode="tel"
                dir="ltr"
                autoComplete="tel"
              />
            </Field>
            <Button icon={ICONE.enregistrer} loading={remplacer.isPending} onClick={() => void ajouterManuel()}>
              {t('Enregistrer')}
            </Button>
            <Button variant="g" icon={ICONE.fermerFenetre} onClick={() => setSaisie(null)}>
              {t('Annuler')}
            </Button>
          </BottomSheet>
        </>
      )}

      {/* Supprimer tout le carnet */}
      {confirmVider && (
        <>
          <Dim onClose={() => (vider.isPending ? undefined : setConfirmVider(false))} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Supprimer mon carnet ?')}</div>
            <p className="p">{t('Tous vos contacts enregistrés seront effacés. Définitif.')}</p>
            <Button icon={ICONE.supprimer} variant="d" loading={vider.isPending} onClick={() => void viderCarnet()}>
              {t('Supprimer définitivement')}
            </Button>
            <Button icon={ICONE.garder} variant="g" onClick={() => setConfirmVider(false)} disabled={vider.isPending}>
              {t('Garder mon carnet')}
            </Button>
          </BottomSheet>
        </>
      )}
    </Screen>
  );
}
