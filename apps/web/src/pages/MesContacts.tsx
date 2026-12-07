/**
 * MES CONTACTS (6 déc. 2026, demande du propriétaire) — carnet PRIVÉ du compte, côté client comme
 * côté pro, pour retrouver ses contacts sur tous ses appareils (téléphone, PC) après déconnexion.
 *
 * Personne d'autre ne les voit : ni le super administrateur, ni un autre compte (RLS + aucune route
 * d'administration ne lit `user_contacts`, migration 0071). « Importer mes contacts » ouvre la
 * feuille système où la personne choisit (elle peut tout sélectionner) ; là où le téléphone ne sait
 * pas l'ouvrir (iPhone, ordinateur), on ajoute à la main. « Supprimer mon carnet » efface tout.
 */
import { useMemo, useState } from 'react';
import { ICONE } from '@/lib/actionIcons';
import { Contact } from 'lucide-react';
import { useMyContacts, useReplaceContacts, useClearContacts } from '@salondz/api-client';
import type { UserContact } from '@salondz/types';
import { canImportContacts, importContacts, ouvrirReglagesContacts } from '@/lib/contacts';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { BottomSheet, Button, Dim, Field, I, Input, SearchBox, TopBar } from '@/components/ui';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { env } from '@/lib/env';
import { t } from '@/i18n';

/** Message d'invitation prêt à envoyer (lien universel de l'application). */
function messageInvitation(): { texte: string; lien: string } {
  const lien = `${env.siteUrl}/app`;
  return { lien, texte: t('Bonjour, je prends mes rendez-vous sur Salon DZ. Téléchargez l’application : {lien}', { lien }) };
}

/** Numéro en format international pour WhatsApp (best effort, Algérie par défaut). */
function waNumero(tel: string): string {
  let d = tel.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0') && d.length === 10) d = '213' + d.slice(1);
  return d;
}

/** Clé de dédoublonnage : même nom + mêmes numéros = même personne. */
const cle = (name: string, phones: string[]) => `${name.trim().toLowerCase()}|${[...phones].sort().join(',')}`;

type Ligne = { name: string; phones: string[]; emails: string[]; source: 'device' | 'manual' };

export function MesContacts({ backTo = '/profil' }: { backTo?: string }) {
  const liste = useMyContacts();
  const remplacer = useReplaceContacts();
  const vider = useClearContacts();
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [confirmVider, setConfirmVider] = useState(false);
  const [saisie, setSaisie] = useState<{ nom: string; tel: string } | null>(null);
  const [refus, setRefus] = useState(false);
  const [copie, setCopie] = useState(false);

  const partagerApp = async () => {
    const { texte, lien } = messageInvitation();
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Salon DZ', text: texte, url: lien });
        return;
      }
    } catch {
      return; // partage annulé
    }
    try {
      await navigator.clipboard?.writeText(lien);
      setCopie(true);
      setTimeout(() => setCopie(false), 2500);
    } catch {
      /* presse-papiers indisponible */
    }
  };

  const items = liste.data?.items ?? [];
  const filtres = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter(
      (c) => c.displayName.toLowerCase().includes(s) || c.phones.some((p) => p.includes(s)),
    );
  }, [items, q]);

  if (liste.isPending) return <PageLoading />;

  const enregistrer = async (ajouts: Ligne[]) => {
    // On FUSIONNE avec l'existant (l'API remplace tout le carnet) : réimporter enrichit, n'efface pas.
    const map = new Map<string, Ligne>();
    for (const c of items as UserContact[])
      map.set(cle(c.displayName, c.phones), { name: c.displayName, phones: c.phones, emails: c.emails, source: c.source });
    for (const a of ajouts) map.set(cle(a.name, a.phones), a);
    await remplacer.mutateAsync({ contacts: [...map.values()] });
  };

  const importer = async () => {
    setError(null);
    setRefus(false);
    setOccupe(true);
    try {
      const res = await importContacts();
      if (res.contacts.length > 0) await enregistrer(res.contacts);
      // Refusé : on le dit et on propose d'ouvrir les réglages (relance possible à tout moment).
      else if (res.refuse) setRefus(true);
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
      await enregistrer([{ name: name || tel, phones: tel ? [tel] : [], emails: [], source: 'manual' }]);
      setSaisie(null);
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

  const peutImporter = canImportContacts();
  const vide = items.length === 0;

  return (
    <Screen bottom={NAV_PAD} gap={16}>
      <TopBar backTo={backTo} title={t('Mes contacts')} />

      {!vide && (
        <SearchBox value={q} onChange={setQ} placeholder={t('Rechercher un contact')} />
      )}

      {/* Actions d'import : la feuille système si le téléphone sait l'ouvrir, sinon la saisie à la main. */}
      <div className="flex flex-col gap-2.5">
        {peutImporter && (
          <Button
            icon={ICONE.importerContacts}
            loading={occupe || remplacer.isPending}
            onClick={() => void importer()}
          >
            {vide ? t('Importer mes contacts') : t('Synchroniser mes contacts')}
          </Button>
        )}
        <Button variant="g" icon={ICONE.ajouter} onClick={() => setSaisie({ nom: '', tel: '' })}>
          {t('Ajouter un contact')}
        </Button>
        {/* Partager l'application à n'importe qui (feuille système, ou copie du lien en repli). */}
        <Button variant="g" icon={ICONE.partager} onClick={() => void partagerApp()}>
          {copie ? t('Lien copié') : t('Partager l’application')}
        </Button>
      </div>

      {/* Là où le téléphone ne permet pas la reprise du répertoire (Safari iPhone, ordinateur) : on le dit. */}
      {!peutImporter && (
        <p className="text-[0.929rem] text-muted">
          {t('L’import de tout votre répertoire se fait dans l’application Salon DZ. Ici, ajoutez vos contacts à la main.')}
        </p>
      )}

      {/* Autorisation refusée : on explique en une ligne et on ouvre les réglages du téléphone, comme
          les grandes applications. L'import reste proposé au-dessus : un nouveau toucher redemande. */}
      {refus && (
        <div className="crd !gap-2.5">
          <p className="text-[1rem]">{t('Autorisez l’accès à vos contacts pour les importer.')}</p>
          <Button variant="g" icon={ICONE.reglages} onClick={() => void ouvrirReglagesContacts()}>
            {t('Ouvrir les réglages')}
          </Button>
        </div>
      )}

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
            {filtres.map((c) => (
              <div key={c.id} className="li">
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="min-w-0 truncate text-[1rem] font-semibold">{c.displayName}</b>
                  {c.phones[0] && (
                    <small className="truncate text-[0.929rem] text-muted" dir="ltr">
                      {c.phones.join(' · ')}
                    </small>
                  )}
                </span>
                {/* Inviter ce contact à télécharger l'application (WhatsApp pré-rempli). */}
                {c.phones[0] && (
                  <a
                    className="btn g sm flex-none"
                    href={`https://wa.me/${waNumero(c.phones[0])}?text=${encodeURIComponent(messageInvitation().texte)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <I icon={ICONE.codeWhatsApp} size={16} />
                    {t('Inviter')}
                  </a>
                )}
              </div>
            ))}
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
