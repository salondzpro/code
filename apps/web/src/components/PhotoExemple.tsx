/**
 * PHOTO D'EXEMPLE (22 déc. 2026, demande du propriétaire, migration 0086) : la cliente joint une photo de ce
 * qu'elle veut à sa réservation, si le salon l'accepte (Règles de réservation). L'image est allégée ici puis
 * part dans un seau privé par adresse signée, comme le reçu de versement (`lib/deposit.ts`).
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ImageIcon, X } from 'lucide-react';
import { useApi, useReferencePhoto, useSalonBookingLimits, type ApiClient } from '@salondz/api-client';
import { STORAGE_BUCKETS } from '@salondz/constants';
import type { Booking } from '@salondz/types';
import { I } from '@/components/ui';
import { FactRow } from '@/components/BookingFacts';
import { ProofViewer } from '@/components/DepositReview';
import { compressImage } from '@/lib/upload';
import { supabase } from '@/lib/supabase';
import { isDemo } from '@/demo/session';
import { t } from '@/i18n';

/** Photo choisie avant de confirmer : gardée si l'on passe corriger son compte ou son heure. */
let gardee: { slug: string; file: File } | null = null;
export const lirePhotoGardee = (slug: string): File | null => (gardee?.slug === slug ? gardee.file : null);
export const garderPhoto = (slug: string, file: File | null): void => {
  gardee = file ? { slug, file } : null;
};

const toDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

async function envoyerPhoto(api: ApiClient, bookingId: string, original: File): Promise<void> {
  const file = await compressImage(original);
  if (isDemo()) {
    await api.bookings.savePhoto(bookingId, await toDataUrl(file));
    return;
  }
  const { path, token } = await api.bookings.photoUploadUrl(bookingId, { contentType: 'image/webp', size: file.size });
  const up = await supabase.storage.from(STORAGE_BUCKETS.references).uploadToSignedUrl(path, token, file, { contentType: 'image/webp' });
  if (up.error) throw up.error;
  await api.bookings.savePhoto(bookingId, path);
}

export type EtatPhoto = 'envoi' | 'ok' | 'ratee';

export function usePhotoExemple() {
  const { api } = useApi();
  const qc = useQueryClient();
  const [etat, setEtat] = useState<EtatPhoto | null>(null);
  const envoyer = async (bookingId: string, file: File) => {
    setEtat('envoi');
    try {
      await envoyerPhoto(api, bookingId, file);
      setEtat('ok');
      await qc.invalidateQueries({ queryKey: ['booking', bookingId] });
    } catch {
      setEtat('ratee');
    }
  };
  return { etat: etat ?? 'envoi', enCours: etat === 'envoi', ratee: etat === 'ratee', envoyer };
}

/** « Confirmer » : la photo choisie, avant l'envoi. */
export function PhotoAttente({ file, onRetirer }: { file: File; onRetirer: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <div className="rcp-card">
      <div className="pexl">
        {url && <img className="pexl-im" src={url} alt="" />}
        <span>{t('Photo d’exemple')}</span>
        <button type="button" className="rcp-x" aria-label={t('Retirer la photo')} onClick={onRetirer}>
          <I icon={X} size={18} />
        </button>
      </div>
    </div>
  );
}

/** Après la réservation : où en est la photo. */
export function PhotoEnvoi({ etat, reessayer }: { etat: EtatPhoto; reessayer: () => void }) {
  return (
    <div className="crd !py-1" role="status">
      <FactRow
        icon={ImageIcon}
        tone={etat === 'ratee' ? 'danger' : undefined}
        title={etat === 'ok' ? t('Photo envoyée') : etat === 'ratee' ? t('Photo non envoyée') : t('Envoi de la photo…')}
        right={
          etat === 'ratee' && (
            <button type="button" className="pl-link" onClick={reessayer}>
              {t('Réessayer')}
            </button>
          )
        }
      />
    </div>
  );
}

/** Fiche du rendez-vous, côté cliente : voir sa photo, l'ajouter ou la changer tant que le rendez-vous est à venir. */
export function PhotoExempleCliente({ booking: b }: { booking: Booking }) {
  const aVenir = (b.status === 'pending' || b.status === 'confirmed') && new Date(b.endsAt).getTime() > Date.now();
  const permis = !!useSalonBookingLimits(aVenir ? b.salonId : undefined).data?.clientPhotos;
  const [vue, setVue] = useState(false);
  const photo = useReferencePhoto(b.id, b.referencePhotoPath, 'client', vue);
  const { envoyer, enCours, ratee } = usePhotoExemple();
  const input = useRef<HTMLInputElement>(null);
  if (!b.referencePhotoPath && !permis) return null;
  return (
    <>
      <FactRow
        icon={ImageIcon}
        title={t('Photo d’exemple')}
        sub={enCours ? t('Envoi de la photo…') : ratee ? t('Photo non envoyée') : photo.isError ? t('Photo indisponible') : undefined}
        right={
          <span className="flex gap-4">
            {b.referencePhotoPath && (
              <button type="button" className="pl-link" onClick={() => (photo.isError ? void photo.refetch() : setVue(true))}>
                {t('Voir')}
              </button>
            )}
            {permis && (
              <button type="button" className="pl-link" disabled={enCours} onClick={() => input.current?.click()}>
                {b.referencePhotoPath ? t('Changer') : t('Ajouter')}
              </button>
            )}
          </span>
        }
      />
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void envoyer(b.id, f);
          e.target.value = '';
        }}
      />
      {vue && photo.data && <ProofViewer url={photo.data.url} label={t('Photo d’exemple')} onClose={() => setVue(false)} />}
    </>
  );
}

/** Chez le professionnel : la vignette, qui s'ouvre en plein écran. */
export function PhotoExemplePro({ booking: b }: { booking: Booking }) {
  const photo = useReferencePhoto(b.id, b.referencePhotoPath, 'pro');
  const [vue, setVue] = useState(false);
  if (!b.referencePhotoPath) return null;
  return (
    <>
      <button type="button" className="pexl" onClick={() => (photo.data ? setVue(true) : void photo.refetch())}>
        {photo.data ? <img className="pexl-im" src={photo.data.url} alt="" /> : <i className="pexl-im" aria-hidden />}
        <span>{t('Photo d’exemple')}</span>
        <span className="pl-link !flex-none">{photo.isError ? t('Réessayer') : t('Voir')}</span>
      </button>
      {vue && photo.data && <ProofViewer url={photo.data.url} label={t('Photo d’exemple')} onClose={() => setVue(false)} />}
    </>
  );
}
