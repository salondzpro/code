/**
 * « VOTRE VITRINE » (12 déc. 2026, demande du propriétaire, sur le modèle de la fenêtre des réseaux sociaux) :
 * à l'ouverture de l'application, tant qu'il manque la photo de profil, la couverture ou les réalisations, une
 * fenêtre montre la page du salon en miniature qui se construit sous les yeux du pro, puis se remplit avec SES
 * photos au fur et à mesure (chaque photo se dévoile, une coche se dessine). Rien d'obligatoire : « Plus tard »
 * la range 3 jours ; une fois par ouverture de l'application ; jamais en pilotage ni en démonstration.
 * Envois et règles identiques à Mon salon → Photos du salon / Réalisations (mêmes mutations, même recadreur).
 */
import { useEffect, useRef, useState } from 'react';
import { Camera, Check, CircleUserRound, Image as ImageIcon, Images, Plus } from 'lucide-react';
import type { SalonOwnerView } from '@salondz/types';
import { SALON_MAX_PHOTOS, SALON_MAX_WORKS } from '@salondz/constants';
import { useProSalonMutations } from '@salondz/api-client';
import { BottomSheet, Button, Dim, I } from '@/components/ui';
import { COVER_ASPECT, ImageCropper } from '@/components/ImageCropper';
import { errorText } from '@/components/ErrorMessage';
import { uploadSalonPhoto } from '@/lib/upload';
import { ICONE } from '@/lib/actionIcons';
import { isDemo } from '@/demo/session';
import { t } from '@/i18n';

type Etape = 'profil' | 'couverture' | 'realisations';
const ETAPES: Etape[] = ['profil', 'couverture', 'realisations'];
const PLUS_TARD_MS = 3 * 24 * 3600 * 1000;
const cle = (salonId: string) => `salondz:vitrine-plus-tard:${salonId}`;
// Une fois par ouverture de l'application (la session du navigateur / de la vue native).
const VUE_SESSION = 'salondz:vitrine-vue';

const fait = (s: SalonOwnerView): Record<Etape, boolean> => ({
  profil: !!s.logoUrl,
  couverture: s.photos.length > 0,
  realisations: s.works.length > 0,
});

/** Faut-il proposer la fenêtre maintenant ? (une photo manque, pas rangée « Plus tard », pas déjà vue). */
export function vitrineADemander(s: SalonOwnerView | null): boolean {
  if (!s || isDemo()) return false;
  const f = fait(s);
  if (f.profil && f.couverture && f.realisations) return false;
  try {
    if (sessionStorage.getItem(VUE_SESSION) === s.id) return false;
    const tard = Number(localStorage.getItem(cle(s.id)) || 0);
    if (tard && Date.now() - tard < PLUS_TARD_MS) return false;
  } catch {
    /* stockage indisponible : on propose */
  }
  return true;
}

export function PhotosDemande({ salon, onClose }: { salon: SalonOwnerView; onClose: () => void }) {
  const { updateSalon, setPhotos, setWorks } = useProSalonMutations();
  const [busy, setBusy] = useState<Etape | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [crop, setCrop] = useState<{ etape: 'profil' | 'couverture'; file: File } | null>(null);
  // Ce qui vient d'être ajouté DANS la fenêtre : dévoilement + coche animés (le reste s'affiche tel quel).
  const [neuf, setNeuf] = useState<Partial<Record<Etape, number>>>({});
  const inputs = { profil: useRef<HTMLInputElement>(null), couverture: useRef<HTMLInputElement>(null), realisations: useRef<HTMLInputElement>(null) };

  const f = fait(salon);
  const nb = ETAPES.filter((e) => f[e]).length;
  const complet = nb === 3;
  const prochaine = ETAPES.find((e) => !f[e]) ?? null;
  const couverture = salon.photos[0]?.url ?? null;
  const works = salon.works.slice(0, 3);

  useEffect(() => {
    try {
      sessionStorage.setItem(VUE_SESSION, salon.id);
    } catch {
      /* rien */
    }
    const id = window.setTimeout(() => navigator.vibrate?.(12), 700);
    return () => window.clearTimeout(id);
  }, [salon.id]);

  const plusTard = () => {
    try {
      if (!complet) localStorage.setItem(cle(salon.id), String(Date.now()));
    } catch {
      /* rien */
    }
    onClose();
  };

  const marquer = (e: Etape) => {
    setNeuf((n) => ({ ...n, [e]: Date.now() }));
    navigator.vibrate?.([10, 40, 18]);
  };

  const envoyer = async (etape: Etape, files: File[]) => {
    if (!files.length) return;
    setErreur(null);
    setBusy(etape);
    try {
      if (etape === 'profil') {
        const url = await uploadSalonPhoto(salon.id, files[0]!);
        await updateSalon.mutateAsync({ logoUrl: url });
      } else if (etape === 'couverture') {
        const url = await uploadSalonPhoto(salon.id, files[0]!);
        // La nouvelle photo devient LA couverture ; les autres suivent (limite de Photos du salon).
        await setPhotos.mutateAsync(
          [{ url }, ...salon.photos.map((p) => ({ url: p.url }))].slice(0, SALON_MAX_PHOTOS),
        );
      } else {
        const room = Math.max(0, SALON_MAX_WORKS - salon.works.length);
        const urls: string[] = [];
        for (const file of files.slice(0, room)) urls.push(await uploadSalonPhoto(salon.id, file));
        await setWorks.mutateAsync([...salon.works.map((p) => ({ url: p.url })), ...urls.map((url) => ({ url }))]);
      }
      marquer(etape);
    } catch (e) {
      setErreur(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const ouvrir = (e: Etape) => {
    if (busy) return;
    inputs[e].current?.click();
  };

  const TITRE: Record<Etape, string> = {
    profil: t('Photo de profil'),
    couverture: t('Couverture'),
    realisations: t('Réalisations'),
  };
  const ICONES: Record<Etape, typeof Camera> = { profil: CircleUserRound, couverture: ImageIcon, realisations: Images };
  const ACTION: Record<Etape, string> = {
    profil: t('Ajouter une photo'),
    couverture: t('Ajouter une photo'),
    realisations: t('Ajouter des photos'),
  };

  return (
    <>
      <Dim onClose={plusTard} className={crop ? 'vp-cache' : ''} />
      <BottomSheet modal className={`vp-sheet${crop ? ' vp-cache' : ''}${complet ? ' vp-complet' : ''}`}>
        {/* La page du salon en miniature : couverture, photo ronde, nom, trois réalisations. */}
        <div className="vp-page" aria-hidden>
          <div className="vp-haut">
          <button type="button" tabIndex={-1} className={`vp-cover${couverture ? ' a' : ''}${prochaine === 'couverture' ? ' suivant' : ''}`} onClick={() => ouvrir('couverture')}>
            {couverture ? (
              <img key={`c${neuf.couverture ?? 0}`} src={couverture} alt="" className={neuf.couverture ? 'vp-devoile' : ''} />
            ) : (
              <span className="vp-vide">
                <I icon={ImageIcon} size={26} />
              </span>
            )}
          </button>
          <button type="button" tabIndex={-1} className={`vp-avatar${salon.logoUrl ? ' a' : ''}${prochaine === 'profil' ? ' suivant' : ''}`} onClick={() => ouvrir('profil')}>
            {salon.logoUrl ? (
              <img key={`p${neuf.profil ?? 0}`} src={salon.logoUrl} alt="" className={neuf.profil ? 'vp-devoile rond' : ''} />
            ) : (
              <I icon={Camera} size={22} />
            )}
          </button>
          </div>
          <div className="vp-nom">{salon.name}</div>
          <div className="vp-ligne" />
          <div className="vp-works">
            {[0, 1, 2].map((i) => {
              const w = works[i];
              return (
                <button
                  type="button"
                  tabIndex={-1}
                  key={i}
                  className={`vp-work${w ? ' a' : ''}${!w && prochaine === 'realisations' && i === works.length ? ' suivant' : ''}`}
                  style={{ ['--i' as string]: i }}
                  onClick={() => ouvrir('realisations')}
                >
                  {w ? (
                    <img key={`w${i}${neuf.realisations ?? 0}`} src={w.url} alt="" className={neuf.realisations ? 'vp-devoile' : ''} />
                  ) : (
                    <I icon={Plus} size={18} />
                  )}
                </button>
              );
            })}
          </div>
          {complet && (
            <span className="vp-sceau">
              <Check size={18} strokeWidth={3} />
            </span>
          )}
        </div>

        <div className="vp-barre" aria-hidden>
          {ETAPES.map((e) => (
            <span key={e} className={f[e] ? 'on' : ''} />
          ))}
        </div>

        <div className="vp-t">{complet ? t('Votre vitrine est prête') : t('Votre vitrine')}</div>
        <p className="vp-p">{complet ? t('Vos clientes voient votre travail.') : t('Les clientes réservent sur photos.')}</p>

        <div className="vp-etapes">
          {ETAPES.map((e, i) => (
            <button
              type="button"
              key={e}
              className={`vp-etape${f[e] ? ' ok' : ''}`}
              style={{ ['--i' as string]: i }}
              onClick={() => ouvrir(e)}
              disabled={busy !== null}
            >
              <span className="vp-etape-ic">
                <I icon={ICONES[e]} size={20} />
              </span>
              <span className="vp-etape-nom">
                {TITRE[e]}
                {e === 'realisations' && salon.works.length > 0 && (
                  <span className="vp-etape-n">{t('{n} photos', { n: salon.works.length })}</span>
                )}
              </span>
              {busy === e ? (
                <span className="vp-envoi" role="status" aria-label={t('Envoi…')} />
              ) : f[e] ? (
                <svg key={`k${neuf[e] ?? 0}`} className={`vp-coche${neuf[e] ? ' trace' : ''}`} viewBox="0 0 24 24" aria-label={t('Fait')}>
                  <circle cx="12" cy="12" r="11" />
                  <path d="M7 12.5l3.2 3.2L17 9" />
                </svg>
              ) : (
                <span className="vp-plus">
                  <I icon={Plus} size={16} />
                </span>
              )}
            </button>
          ))}
        </div>

        {erreur && (
          <p className="text-[0.929rem] text-danger" role="alert">
            {erreur}
          </p>
        )}

        <div className="g2 vp-act">
          {complet ? (
            <Button icon={ICONE.enregistrer} onClick={onClose} className="col-span-2">
              {t('Terminer')}
            </Button>
          ) : (
            <>
              <Button icon={ICONE.plusTard} variant="g" onClick={plusTard} disabled={busy !== null}>
                {t('Plus tard')}
              </Button>
              <Button icon={ICONE.ajouter} loading={busy !== null} onClick={() => prochaine && ouvrir(prochaine)}>
                {prochaine ? ACTION[prochaine] : t('Ajouter')}
              </Button>
            </>
          )}
        </div>

        <input
          ref={inputs.profil}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setCrop({ etape: 'profil', file });
            e.target.value = '';
          }}
        />
        <input
          ref={inputs.couverture}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setCrop({ etape: 'couverture', file });
            e.target.value = '';
          }}
        />
        <input
          ref={inputs.realisations}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void envoyer('realisations', files);
          }}
        />
      </BottomSheet>

      {crop && (
        <ImageCropper
          file={crop.file}
          aspect={crop.etape === 'profil' ? 1 : COVER_ASPECT}
          round={crop.etape === 'profil'}
          title={crop.etape === 'profil' ? t('Recadrer le logo') : t('Recadrer la couverture')}
          onCancel={() => setCrop(null)}
          onDone={(file) => {
            const etape = crop.etape;
            setCrop(null);
            void envoyer(etape, [file]);
          }}
        />
      )}
    </>
  );
}
