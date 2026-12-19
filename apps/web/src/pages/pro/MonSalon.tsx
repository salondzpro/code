/**
 * Mon salon (refonte du 13 nov. 2026, demande du propriétaire : « l'essentiel et le plus utile d'abord,
 * et comprendre ce qu'on modifie ») — charte `docs/CHARTE.md`.
 *
 *   1. Le salon TEL QUE LE VOIENT LES CLIENTES : photo de couverture, logo, nom, adresse — un aperçu
 *      qui dit immédiatement ce qui manque (pas de photo, pas de logo).
 *   2. « Ce que voient vos clientes », dans l'ordre d'importance : nom et description, photos et logo,
 *      adresse, réalisations. Chaque ligne dit CE QU'ELLE MODIFIE et sa valeur actuelle.
 *   3. « Votre activité » : clientèle et spécialités.
 *
 * Nom et description s'éditent dans une FENÊTRE dédiée (titre, champs nommés, compteur, Enregistrer) ;
 * avant, la zone de texte s'ouvrait sans titre sous la carte, loin de la ligne touchée.
 */
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useState } from 'react';
import { AtSign, CalendarClock, CalendarOff, Camera, ChevronRight, Clock, Eye, FileText, Globe, Images, Link2, MapPin, Sparkles, Store, Users, type LucideIcon } from 'lucide-react';
import { useApi, useProReseaux, useProSalon, useProSalonMutations } from '@salondz/api-client';
import { NOM_RESEAU } from '@/components/Reseaux';
import { MARKET_LABELS_FR, categoryLabel, reseauAffiche, slugifier, wilayaName, type GenderTarget } from '@salondz/constants';
import { useLabelUrl } from '@/lib/publicLinks';
import { PickerField } from '@/components/Picker';
import { errorText } from '@/components/ErrorMessage';
import { Avatar, BackButton, BottomSheet, Button, Dim, Field, I, IconButton, Input, ListRow, Textarea, Toggle } from '@/components/ui';
import { PhotoProfil } from '@/components/PhotoProfil';
import { openExternal } from '@/lib/openExternal';
import { env } from '@/lib/env';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

export function RowText({ icon, title, sub, alerte }: { icon: LucideIcon; title: string; sub?: string; alerte?: boolean }) {
  return (
    <span className="msx-rt">
      <span className="msx-ri">
        <I icon={icon} size={19} />
      </span>
      <span className="min-w-0">
        <span className="msx-t">{title}</span>
        {sub &&
          (alerte ? (
            <span className="pmx-tg p">
              <I icon={Clock} size={12} strokeWidth={2.6} />
              {sub}
            </span>
          ) : (
            <span className="msx-s">{sub}</span>
          ))}
      </span>
    </span>
  );
}

const DESC_MAX = 1500;

type EtatLien = 'available' | 'current' | 'taken' | 'reserved' | 'invalid' | 'checking';

/**
 * Fenêtre « Lien de réservation » (17 déc. 2026, demande du propriétaire) : le pro choisit son lien
 * s'il est libre. L'ancien lien reste à lui et mène toujours à sa page (QR et flyers imprimés).
 */
function LienSheet({ actuel, onClose }: { actuel: string; onClose: () => void }) {
  const { api } = useApi();
  const { setSlug } = useProSalonMutations();
  const [saisie, setSaisie] = useState(actuel);
  const [etat, setEtat] = useState<EtatLien>('current');
  const [error, setError] = useState<string | null>(null);
  const slug = slugifier(saisie);
  const apercu = useLabelUrl(slug || '…').short;

  useEffect(() => {
    if (slug === actuel) return setEtat('current');
    if (slug.length < 3) return setEtat('invalid');
    setEtat('checking');
    let vivant = true;
    const minuteur = setTimeout(() => {
      api.pro
        .linkCheck(slug)
        .then((r) => vivant && setEtat(r.status))
        .catch(() => vivant && setEtat('available'));
    }, 400);
    return () => {
      vivant = false;
      clearTimeout(minuteur);
    };
  }, [slug, actuel, api]);

  const enregistrer = async () => {
    setError(null);
    try {
      await setSlug.mutateAsync(slug);
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const faute =
    etat === 'taken'
      ? t('Ce lien est déjà pris par un autre salon.')
      : etat === 'reserved'
        ? t('Ce lien est réservé. Choisissez-en un autre.')
        : etat === 'invalid' && saisie.trim()
          ? t('Au moins 3 lettres ou chiffres.')
          : undefined;

  return (
    <>
      <Dim onClose={onClose} />
      <BottomSheet modal>
        <div className="h2 !text-[1.286rem]">{t('Lien de réservation')}</div>
        <Field
          label={t('Votre lien')}
          htmlFor="ms-lien"
          error={faute}
          hint={faute ? undefined : etat === 'available' ? t('Disponible · l’ancien lien reste valable') : undefined}
        >
          <Input
            id="ms-lien"
            dir="ltr"
            value={saisie}
            maxLength={60}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            err={!!faute}
            onChange={(e) => setSaisie(e.target.value)}
          />
        </Field>
        <p className="truncate text-[0.929rem] text-muted" dir="ltr">
          {apercu}
        </p>
        {error && (
          <p className="text-[0.929rem] text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="g2 mt-auto">
          <Button icon={ICONE.fermerFenetre} variant="g" onClick={onClose}>
            {t('Annuler')}
          </Button>
          <Button
            icon={ICONE.enregistrer}
            loading={setSlug.isPending}
            disabled={etat !== 'available'}
            onClick={() => void enregistrer()}
          >
            {t('Enregistrer')}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}

export function MonSalon() {
  const salon = useProSalon().data?.salon ?? null;
  const { updateSalon } = useProSalonMutations();
  const lienCourt = useLabelUrl(salon?.slug ?? '').short;
  const [lienOuvert, setLienOuvert] = useState(false);
  /** Fenêtre « Nom et description » : brouillon ouvert, ou `null`. */
  const [edit, setEdit] = useState<{ name: string; description: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reseaux = useProReseaux(!!salon);
  const affiche = reseaux.data ? reseauAffiche(reseaux.data) : null;
  if (!salon) return <PageLoading />;
  // Adresse courte, sans redire ce qu'elle contient déjà (« Cité 5 Juillet, Bab Ezzouar », pas « …, Bab Ezzouar, Bab Ezzouar, Alger »).
  const place = [salon.address, salon.zone ?? salon.city, salon.address ? null : wilayaName(salon.wilayaCode)]
    .filter((x): x is string => !!x)
    .reduce<string[]>((acc, x) => (acc.some((a) => a.toLowerCase().includes(x.toLowerCase())) ? acc : [...acc, x]), [])
    .slice(0, 2)
    .join(', ');
  const cover = salon.photos[0]?.url ?? salon.coverUrl ?? null;
  const nPhotos = salon.photos.length;
  const nWorks = salon.works.length;

  const enregistrer = async () => {
    if (!edit) return;
    const name = edit.name.trim();
    if (name.length < 2) return setError(t('Indiquez le nom du salon.'));
    setError(null);
    try {
      await updateSalon.mutateAsync({ name, description: edit.description.trim() || undefined });
      setEdit(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="msx rfx">
      {/* MAQUETTE VALIDÉE (17 déc. 2026, `maquettes/pages-pro/`) : rond retour, titre Lora, Aperçu en
          rond ; chaque information une seule fois (le nom sur la couverture, l'adresse dans sa ligne). */}
      <div className="mpg-hd">
        <BackButton to="/pro/parametres" />
        <h1>{t('Mon salon')}</h1>
        <IconButton aria-label={t('Aperçu')} title={t('Aperçu')} onClick={() => void openExternal(`${env.siteUrl}/s/${salon.slug}`)}>
          <I icon={Eye} size={19} />
        </IconButton>
      </div>

      {/* 1. L'aperçu : ce que voit une cliente en arrivant sur la page du salon. */}
      <div className="ms-apercu">
        <span className="ms-couv">
          {cover ? <img src={cover} alt="" /> : <span className="ms-couv-vide"><I icon={Camera} size={22} /> {t('Ajouter une photo de couverture')}</span>}
        </span>
        <span className="ms-id">
          <span className="ms-logo">
            <PhotoProfil src={salon.logoUrl} size={60} to="/pro/photos" />
          </span>
          <b className="msx-nom">{salon.name}</b>
        </span>
      </div>

      {/* « Page publiée » vit ici, et plus dans Mon compte : c'est l'état de la page du salon. */}
      <div className="crd msx-c">
        <div className="li">
          <RowText icon={Globe} title={t('Page publiée')} />
          <Toggle
            on={salon.isPublished}
            onChange={(v) => updateSalon.mutate({ isPublished: v }, { onError: (e) => setError(errorText(e)) })}
            label={t('Page publiée')}
          />
        </div>
      </div>

      {/* 2. Ce que voient les clientes, dans l'ordre d'importance. */}
      <div className="a7-h">
        <b>{t('Votre page')}</b>
      </div>
      <div className="crd msx-c">
        <button
          type="button"
          className="li w-full text-start"
          onClick={() => {
            setError(null);
            setEdit({ name: salon.name, description: salon.description ?? '' });
          }}
        >
          <RowText
            icon={FileText}
            title={t('Nom et description')}
            sub={salon.description || t('À compléter')}
            alerte={!salon.description}
          />
          <I icon={ChevronRight} size={17} className="flex-none text-disabled rtl:-scale-x-100" />
        </button>
        <button type="button" className="li w-full text-start" onClick={() => setLienOuvert(true)}>
          <RowText icon={Link2} title={t('Lien de réservation')} sub={lienCourt} />
          <I icon={ChevronRight} size={17} className="flex-none text-disabled rtl:-scale-x-100" />
        </button>
        <ListRow to="/pro/photos">
          <RowText
            icon={Images}
            title={t('Photos')}
            sub={!salon.logoUrl ? t('Photo de profil à ajouter') : !nPhotos ? t('Couverture à ajouter') : undefined}
            alerte={!nPhotos || !salon.logoUrl}
          />
        </ListRow>
        <ListRow to="/pro/realisations">
          <RowText
            icon={Sparkles}
            title={t('Réalisations')}
            sub={nWorks ? t(nWorks > 1 ? '{n} photos de votre travail' : '{n} photo de votre travail', { n: nWorks }) : t('À compléter')}
            alerte={!nWorks}
          />
        </ListRow>
        <ListRow to="/pro/reseaux">
          <RowText
            icon={AtSign}
            title={t('Réseaux sociaux')}
            sub={affiche ? `${NOM_RESEAU[affiche.reseau]} · @${affiche.compte}` : reseaux.data && !reseaux.data.instagram && !reseaux.data.snapchat ? t('À compléter') : undefined}
            alerte={!!reseaux.data && !reseaux.data.instagram && !reseaux.data.snapchat}
          />
        </ListRow>
      </div>

      {/* 3. Votre activité. */}
      <div className="a7-h">
        <b>{t('Votre salon')}</b>
      </div>
      <div className="crd msx-c">
        <div className="li !py-3">
          <RowText icon={Users} title={t('Clientèle')} />
          <PickerField
            label={t('Clientèle')}
            title={t('Votre clientèle')}
            inline
            value={salon.genderTarget}
            onChange={(v: GenderTarget) => updateSalon.mutate({ genderTarget: v }, { onError: (e) => setError(errorText(e)) })}
            options={[
              { value: 'men', label: t(MARKET_LABELS_FR.men), hint: t('Barbier, coiffure homme') },
              { value: 'women', label: t(MARKET_LABELS_FR.women), hint: t('Coiffure, ongles, cils, soins') },
              { value: 'unisex', label: t('Mixte'), hint: t('Hommes et femmes · les deux catalogues') },
            ]}
          />
        </div>
        <ListRow to="/pro/salon">
          <RowText icon={MapPin} title={t('Adresse')} sub={place || t('À compléter')} alerte={!place} />
        </ListRow>
        <ListRow to="/pro/profil/horaires">
          <RowText icon={Clock} title={t("Horaires d'ouverture")} />
        </ListRow>
        <ListRow to="/pro/blocages">
          <RowText icon={CalendarOff} title={t('Fermetures')} />
        </ListRow>
        <ListRow to="/pro/profil/regles">
          <RowText icon={CalendarClock} title={t('Règles de réservation')} />
        </ListRow>
        <ListRow to="/pro/specialites">
          <RowText
            icon={Store}
            title={t('Spécialités')}
            sub={salon.categoryIds.length ? salon.categoryIds.map((id) => categoryLabel(id)).join(' · ') : t('À compléter')}
            alerte={!salon.categoryIds.length}
          />
        </ListRow>
      </div>
      {error && !edit && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}

      {lienOuvert && <LienSheet actuel={salon.slug} onClose={() => setLienOuvert(false)} />}

      {/* Fenêtre « Nom et description » : on sait ce qu'on modifie, et où cela s'affiche. */}
      {edit && (
        <>
          <Dim onClose={() => setEdit(null)} />
          <BottomSheet modal>
            <div className="h2 !text-[1.286rem]">{t('Nom et description')}</div>
            <Field label={t('Nom du salon')} htmlFor="ms-nom">
              <Input id="ms-nom" value={edit.name} maxLength={80} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field
              label={t('Description')}
              htmlFor="ms-desc"
              hint={t('{n} caractères sur {max}', { n: edit.description.length, max: DESC_MAX })}
            >
              <Textarea
                id="ms-desc"
                rows={5}
                value={edit.description}
                maxLength={DESC_MAX}
                onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                placeholder={t('Salon calme, produits sans parabène…')}
              />
            </Field>
            {error && (
              <p className="text-[0.929rem] text-danger" role="alert">
                {error}
              </p>
            )}
            <div className="g2 mt-auto">
              <Button icon={ICONE.fermerFenetre} variant="g" onClick={() => setEdit(null)}>
                {t('Annuler')}
              </Button>
              <Button icon={ICONE.enregistrer} loading={updateSalon.isPending} onClick={() => void enregistrer()}>
                {t('Enregistrer')}
              </Button>
            </div>
          </BottomSheet>
        </>
      )}
    </Screen>
  );
}
