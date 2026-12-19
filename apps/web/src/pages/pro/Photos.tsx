/**
 * Profil pro → « Photos du salon » : photo de profil (logo rond, affichée sur les cartes, la page publique et les
 * rendez-vous) et photos de couverture (la première est la couverture ; jusqu'à SALON_MAX_PHOTOS) et, dans un second onglet, les réalisations. Tout ce qui est
 * changé ici se répercute partout : cartes marketplace, page publique, favoris, fiches de rendez-vous.
 */
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Camera, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import { useProSalon, useProSalonMutations } from '@salondz/api-client';
import { SALON_MAX_PHOTOS } from '@salondz/constants';
import { uploadSalonPhoto } from '@/lib/upload';
import { errorText } from '@/components/ErrorMessage';
import { Avatar, I } from '@/components/ui';
import { PhotoProfil } from '@/components/PhotoProfil';
import { RealisationsSection } from './onboarding/Step8Works';
import { Onglets, Tete, TitreSection } from '@/components/SousPage';
import { Screen } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { COVER_ASPECT, ImageCropper } from '@/components/ImageCropper';
import { t } from '@/i18n';

export function ProPhotos() {
  const salon = useProSalon().data?.salon ?? null;
  const { updateSalon, setPhotos } = useProSalonMutations();
  const [busy, setBusy] = useState<'logo' | 'photos' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cropLogo, setCropLogo] = useState<File | null>(null);
  // Photos de couverture à recadrer une par une avant l'envoi groupé.
  const [queue, setQueue] = useState<File[]>([]);
  const [ready, setReady] = useState<File[]>([]);
  const logoInput = useRef<HTMLInputElement | null>(null);
  const photosInput = useRef<HTMLInputElement | null>(null);
  // Deux onglets comme Rappels (19 déc. 2026) : on ne fait pas défiler les photos ET les réalisations.
  const [params, setParams] = useSearchParams();
  const onglet: 'photos' | 'realisations' = params.get('onglet') === 'realisations' ? 'realisations' : 'photos';
  if (!salon) return <PageLoading />;
  const photos = salon.photos;
  const room = Math.max(0, SALON_MAX_PHOTOS - photos.length);

  const changeLogo = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy('logo');
    try {
      const url = await uploadSalonPhoto(salon.id, file);
      await updateSalon.mutateAsync({ logoUrl: url });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };
  const addPhotos = async (list: File[]) => {
    if (list.length === 0) return;
    setError(null);
    setBusy('photos');
    try {
      const urls: string[] = [];
      for (const f of list) urls.push(await uploadSalonPhoto(salon.id, f));
      await setPhotos.mutateAsync([
        ...photos.map((p) => ({ url: p.url })),
        ...urls.map((url) => ({ url })),
      ]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };
  const save = async (next: { url: string }[]) => {
    setError(null);
    try {
      await setPhotos.mutateAsync(next);
    } catch (err) {
      setError(errorText(err));
    }
  };
  const makeCover = (url: string) =>
    void save([{ url }, ...photos.filter((p) => p.url !== url).map((p) => ({ url: p.url }))]);
  const remove = (url: string) =>
    void save(photos.filter((p) => p.url !== url).map((p) => ({ url: p.url })));

  return (
    <Screen gap={0} className="spx rfx">
      <Tete titre={t('Photos et réalisations')} retour="/pro/mon-salon" />
      <Onglets<'photos' | 'realisations'>
        value={onglet}
        onChange={(v) => setParams(v === 'realisations' ? { onglet: v } : {}, { replace: true })}
        items={[
          { value: 'photos', label: t('Photos'), n: photos.length },
          { value: 'realisations', label: t('Réalisations'), n: salon.works.length },
        ]}
      />
      {onglet === 'realisations' ? (
        <div className="mt-3.5">
          <RealisationsSection />
        </div>
      ) : (
      <>
      <div className="spx-c spx-prof">
        <PhotoProfil src={salon.logoUrl} size={62} onClick={() => logoInput.current?.click()} />
        <b className="spx-nm">{t('Photo de profil')}</b>
        {salon.logoUrl && (
          <button
            type="button"
            className="spx-i !h-10 !w-10 !text-danger"
            aria-label={t('Retirer')}
            disabled={updateSalon.isPending}
            onClick={() => void updateSalon.mutateAsync({ logoUrl: null }).catch((err) => setError(errorText(err)))}
          >
            <I icon={Trash2} size={16} />
          </button>
        )}
        <button type="button" className="spx-i !h-10 !w-10" aria-label={t('Changer')} onClick={() => logoInput.current?.click()} disabled={busy !== null}>
          <I icon={busy === 'logo' ? Camera : Pencil} size={16} />
        </button>
        <input
          ref={logoInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setCropLogo(f);
            e.target.value = '';
          }}
        />
      </div>

      <TitreSection>{t('Couverture')}</TitreSection>
      <div className="spx-g2">
        {photos.map((p, i) => (
          <div key={p.id} className="spx-ph3">
            <img src={p.url} alt="" />
            {i === 0 ? (
              <span className="spx-tt"><I icon={Star} size={12} /> {t('En tête')}</span>
            ) : (
              <button type="button" className="spx-tt" onClick={() => makeCover(p.url)} disabled={setPhotos.isPending}>
                <I icon={Star} size={12} /> {t('Mettre en tête')}
              </button>
            )}
            <button type="button" className="spx-x" aria-label={t('Supprimer la photo')} onClick={() => remove(p.url)} disabled={setPhotos.isPending}>
              <I icon={X} size={14} />
            </button>
          </div>
        ))}
        {room > 0 && (
          <button type="button" className="spx-ph3 plus" aria-label={t('Ajouter')} onClick={() => photosInput.current?.click()} disabled={busy !== null}>
            <I icon={Plus} size={22} />
            {busy === 'photos' && <small>{t('Envoi…')}</small>}
          </button>
        )}
        <input
          ref={photosInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            setQueue(Array.from(e.target.files ?? []).slice(0, room));
            setReady([]);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}
      </>
      )}
      {cropLogo && (
        <ImageCropper
          file={cropLogo}
          aspect={1}
          round
          title={t("Recadrer la photo de profil")}
          onCancel={() => setCropLogo(null)}
          onDone={(f) => {
            setCropLogo(null);
            void changeLogo(f);
          }}
        />
      )}
      {queue[0] && (
        <ImageCropper
          file={queue[0]}
          aspect={COVER_ASPECT}
          title={
            queue.length > 1
              ? `Recadrer la photo (${ready.length + 1}/${ready.length + queue.length})`
              : 'Recadrer la couverture'
          }
          onCancel={() => {
            const rest = queue.slice(1);
            setQueue(rest);
            if (rest.length === 0 && ready.length > 0) {
              const all = ready;
              setReady([]);
              void addPhotos(all);
            }
          }}
          onDone={(f) => {
            const rest = queue.slice(1);
            const all = [...ready, f];
            setQueue(rest);
            if (rest.length === 0) {
              setReady([]);
              void addPhotos(all);
            } else setReady(all);
          }}
        />
      )}
    </Screen>
  );
}
