/**
 * PHOTO D'EXEMPLE (22 déc. 2026, demande du propriétaire, migration 0086) : la cliente joint une ou deux photos
 * (0087) de ce qu'elle veut à sa réservation, si le salon l'accepte (Règles de réservation). L'image est allégée ici puis
 * part dans un seau privé par adresse signée, comme le reçu de versement (`lib/deposit.ts`).
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ImageIcon, ImagePlus, X } from 'lucide-react';
import { useApi, useReferencePhoto, useSalonBookingLimits, type ApiClient } from '@salondz/api-client';
import { REFERENCE_PHOTO_MAX, STORAGE_BUCKETS } from '@salondz/constants';
import type { Booking } from '@salondz/types';
import { I } from '@/components/ui';
import { FactRow } from '@/components/BookingFacts';
import { ProofViewer } from '@/components/DepositReview';
import { compressImage } from '@/lib/upload';
import { supabase } from '@/lib/supabase';
import { isDemo } from '@/demo/session';
import { t } from '@/i18n';

/** Photos choisies avant de confirmer : gardées si l'on passe corriger son compte ou son heure. */
let gardees: { slug: string; files: File[] } | null = null;
export const lirePhotosGardees = (slug: string): File[] => (gardees?.slug === slug ? gardees.files : []);
export const garderPhotos = (slug: string, files: File[]): void => {
  gardees = files.length ? { slug, files } : null;
};

const toDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

type Place = 1 | 2;

async function envoyerPhoto(api: ApiClient, bookingId: string, original: File, place: Place): Promise<void> {
  const file = await compressImage(original);
  if (isDemo()) {
    await api.bookings.savePhoto(bookingId, await toDataUrl(file), place);
    return;
  }
  const { path, token } = await api.bookings.photoUploadUrl(bookingId, { contentType: 'image/webp', size: file.size });
  const up = await supabase.storage.from(STORAGE_BUCKETS.references).uploadToSignedUrl(path, token, file, { contentType: 'image/webp' });
  if (up.error) throw up.error;
  await api.bookings.savePhoto(bookingId, path, place);
}

export type EtatPhoto = 'envoi' | 'ok' | 'ratee';

export function usePhotoExemple() {
  const { api } = useApi();
  const qc = useQueryClient();
  const [etat, setEtat] = useState<EtatPhoto | null>(null);
  const envoyer = async (bookingId: string, file: File, place: Place = 1) => {
    setEtat('envoi');
    try {
      await envoyerPhoto(api, bookingId, file, place);
      setEtat('ok');
      await qc.invalidateQueries({ queryKey: ['booking', bookingId] });
    } catch {
      setEtat('ratee');
    }
  };
  // Toutes les photos de « Confirmer », l'une après l'autre ; « Réessayer » reprend à celle qui a échoué.
  const parties = useRef(0);
  const envoyerTout = async (bookingId: string, files: File[]) => {
    setEtat('envoi');
    try {
      while (parties.current < files.length) {
        await envoyerPhoto(api, bookingId, files[parties.current]!, parties.current === 0 ? 1 : 2);
        parties.current++;
      }
      setEtat('ok');
    } catch {
      setEtat('ratee');
    }
    if (parties.current) await qc.invalidateQueries({ queryKey: ['booking', bookingId] });
  };
  return { etat: etat ?? 'envoi', enCours: etat === 'envoi', ratee: etat === 'ratee', envoyer, envoyerTout };
}

/** Case vide : une vraie zone à toucher, large tant qu'il n'y a aucune photo. */
function CaseVide({ label, sous, enCours, onClick }: { label: string; sous?: string; enCours?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="pxt-v" onClick={onClick} disabled={enCours}>
      <span className="pxt-i" aria-hidden>
        <I icon={ImagePlus} size={22} />
      </span>
      <b>{enCours ? t('Envoi de la photo…') : label}</b>
      {sous && !enCours && <small>{sous}</small>}
    </button>
  );
}

function ApercuFichier({ file, onRetirer }: { file: File; onRetirer: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <div className="pxt-p">
      {url && <img src={url} alt="" />}
      <button type="button" className="pxt-x" aria-label={t('Retirer la photo')} onClick={onRetirer}>
        <I icon={X} size={18} />
      </button>
    </div>
  );
}

/** « Confirmer » : la carte des photos d'exemple, bien visible (22 déc. 2026, demande du propriétaire). */
export function PhotosChoix({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const reste = REFERENCE_PHOTO_MAX - files.length;
  return (
    <section className="rcp-card pxt">
      <h2 className="pxt-t">{t('Photos d’exemple')}</h2>
      <div className="pxt-g" data-n={files.length}>
        {files.map((f, i) => (
          <ApercuFichier key={`${f.name}-${f.lastModified}-${i}`} file={f} onRetirer={() => onChange(files.filter((_, k) => k !== i))} />
        ))}
        {reste > 0 && (
          <CaseVide
            label={files.length ? t('Deuxième photo') : t('Ajouter une photo')}
            sous={files.length ? undefined : t('Montrez le résultat que vous voulez')}
            onClick={() => input.current?.click()}
          />
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const f = [...(e.target.files ?? [])];
          if (f.length) onChange([...files, ...f].slice(0, REFERENCE_PHOTO_MAX));
          e.target.value = '';
        }}
      />
    </section>
  );
}

/** Après la réservation : où en est la photo. */
export function PhotoEnvoi({ etat, nombre, reessayer }: { etat: EtatPhoto; nombre: number; reessayer: () => void }) {
  const deux = nombre > 1;
  return (
    <div className="crd !py-1" role="status">
      <FactRow
        icon={ImageIcon}
        tone={etat === 'ratee' ? 'danger' : undefined}
        title={etat === 'ok' ? (deux ? t('Photos envoyées') : t('Photo envoyée')) : etat === 'ratee' ? t('Photo non envoyée') : deux ? t('Envoi des photos…') : t('Envoi de la photo…')}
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

/** Ce qui renouvelle la lecture quand une photo change. */
const cheminsPhotos = (b: Booking) => [b.referencePhotoPath, b.secondReferencePhotoPath].filter(Boolean).join('|') || null;
const urlsPhotos = (d: { url: string; urls?: string[] }) => d.urls ?? [d.url];

/** Fiche du rendez-vous, côté cliente : voir ses photos, en ajouter (deux au plus) ou les changer tant que le rendez-vous est à venir. */
export function PhotoExempleCliente({ booking: b }: { booking: Booking }) {
  const aVenir = (b.status === 'pending' || b.status === 'confirmed') && new Date(b.endsAt).getTime() > Date.now();
  const permis = !!useSalonBookingLimits(aVenir ? b.salonId : undefined).data?.clientPhotos;
  const photo = useReferencePhoto(b.id, cheminsPhotos(b), 'client');
  if (!b.referencePhotoPath && !permis) return null;
  const urls = photo.data ? urlsPhotos(photo.data) : [];
  const nombre = b.secondReferencePhotoPath ? 2 : b.referencePhotoPath ? 1 : 0;
  return (
    <section className="crd pxt">
      <h2 className="pxt-t">{t('Photos d’exemple')}</h2>
      <div className="pxt-g" data-n={nombre}>
        {([1, 2] as const).slice(0, permis ? nombre + 1 : nombre).map((place) => (
          <CasePhoto key={place} bookingId={b.id} place={place} presente={place <= nombre} url={urls[place - 1]} permis={permis} erreur={photo.isError} relire={() => void photo.refetch()} />
        ))}
      </div>
    </section>
  );
}

function CasePhoto({ bookingId, place, presente, url, permis, erreur, relire }: { bookingId: string; place: Place; presente: boolean; url?: string; permis: boolean; erreur: boolean; relire: () => void }) {
  const [vue, setVue] = useState(false);
  const { envoyer, enCours, ratee } = usePhotoExemple();
  const input = useRef<HTMLInputElement>(null);
  const choisir = () => input.current?.click();
  return (
    <>
      {presente ? (
        <div className="pxt-p" aria-busy={enCours}>
          <button type="button" className="pxt-o" aria-label={t('Voir')} onClick={() => (url ? setVue(true) : relire())}>
            {url ? <img src={url} alt="" /> : erreur && <span>{t('Photo indisponible')}</span>}
          </button>
          {permis && (
            <button type="button" className="pxt-c" disabled={enCours} onClick={choisir}>
              {enCours ? t('Envoi de la photo…') : ratee ? t('Réessayer') : t('Changer')}
            </button>
          )}
        </div>
      ) : (
        <CaseVide
          label={ratee ? t('Photo non envoyée') : place === 1 ? t('Ajouter une photo') : t('Deuxième photo')}
          sous={ratee ? t('Réessayer') : place === 1 ? t('Montrez le résultat que vous voulez') : undefined}
          enCours={enCours}
          onClick={choisir}
        />
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void envoyer(bookingId, f, place);
          e.target.value = '';
        }}
      />
      {vue && url && <ProofViewer url={url} label={place === 1 ? t('Photo d’exemple') : t('Deuxième photo')} onClose={() => setVue(false)} />}
    </>
  );
}

/** Chez le professionnel : une ou deux vignettes, chacune s'ouvre en plein écran. */
export function PhotoExemplePro({ booking: b }: { booking: Booking }) {
  const photo = useReferencePhoto(b.id, cheminsPhotos(b), 'pro');
  const [vue, setVue] = useState<number | null>(null);
  if (!b.referencePhotoPath) return null;
  const urls = photo.data ? urlsPhotos(photo.data) : [];
  const nombre = b.secondReferencePhotoPath ? 2 : 1;
  const titre = nombre > 1 ? t('Photos d’exemple') : t('Photo d’exemple');
  const ouvrir = (i: number) => (urls[i] ? setVue(i) : void photo.refetch());
  return (
    <>
      <div className="pexl">
        {Array.from({ length: nombre }, (_, i) => (
          <button key={i} type="button" className="pexl-b" aria-label={`${t('Voir')} : ${i ? t('Deuxième photo') : t('Photo d’exemple')}`} onClick={() => ouvrir(i)}>
            {urls[i] ? <img className="pexl-im" src={urls[i]} alt="" /> : <i className="pexl-im" aria-hidden />}
          </button>
        ))}
        <span>{titre}</span>
        {/* Deux photos : on touche celle qu'on veut voir. */}
        {(photo.isError || nombre === 1) && (
          <button type="button" className="pl-link !flex-none" onClick={() => (photo.isError ? void photo.refetch() : ouvrir(0))}>
            {photo.isError ? t('Réessayer') : t('Voir')}
          </button>
        )}
      </div>
      {vue !== null && urls[vue] && <ProofViewer url={urls[vue]} label={titre} onClose={() => setVue(null)} />}
    </>
  );
}
