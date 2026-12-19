/**
 * « VOTRE VITRINE » (12 déc. 2026, demande du propriétaire, sur le modèle de la fenêtre des réseaux sociaux) :
 * à l'ouverture de l'application, tant qu'il manque la photo de profil, la couverture ou les réalisations, une
 * fenêtre montre la page du salon en miniature qui se construit sous les yeux du pro, puis se remplit avec SES
 * photos. Rien d'obligatoire : « Plus tard » la range 3 jours ; une fois par ouverture de l'application ; jamais
 * en pilotage ni en démonstration. Envois et règles identiques à Mon salon → Photos du salon / Réalisations.
 *
 * Effets (2e version, même jour, « une animation encore meilleure ») : page en 3D posée sur une pile de cartes,
 * qui suit le doigt ou l'inclinaison du téléphone ; viseur d'appareil photo sur la case à remplir et reflet qui
 * balaie les cases vides ; la photo choisie S'ENVOLE de sa ligne jusqu'à sa place et s'y DÉVELOPPE (floue et
 * sans couleur pendant l'envoi, nette à l'arrivée) ; flash ; vignette dans la ligne ; éclats quand tout est là.
 */
import { useEffect, useRef, useState } from 'react';
import { Camera, Check, CircleUserRound, Image as ImageIcon, Images, Plus } from 'lucide-react';
import type { SalonOwnerView } from '@salondz/types';
import { SALON_MAX_PHOTOS, SALON_MAX_WORKS } from '@salondz/constants';
import { useProSalonMutations } from '@salondz/api-client';
import { BottomSheet, Dim, I } from '@/components/ui';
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
const ECLATS = 22;

const fait = (s: SalonOwnerView): Record<Etape, boolean> => ({
  profil: !!s.logoUrl,
  couverture: s.photos.length > 0,
  realisations: s.works.length > 0,
});

const sansMouvement = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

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

/** La photo choisie vole de sa ligne jusqu'à sa case (copie posée au-dessus de tout, puis retirée). */
function envol(url: string, de: Element | null, vers: Element | null, rond: boolean, retard = 0) {
  if (!de || !vers || sansMouvement()) return;
  const a = de.getBoundingClientRect();
  const b = vers.getBoundingClientRect();
  if (!b.width || !a.width) return;
  const img = document.createElement('img');
  img.src = url;
  img.className = 'vp-vol' + (rond ? ' rond' : '');
  Object.assign(img.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
  document.body.appendChild(img);
  const sx = a.width / b.width;
  const sy = a.height / b.height;
  const dx = a.left - b.left;
  const dy = a.top - b.top;
  const anim = img.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(-12deg)`, opacity: 0.2, borderRadius: '14px' },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.55 - 70}px) scale(${Math.max(sx, 0.55)}) rotate(8deg)`, opacity: 1, offset: 0.45 },
      { transform: 'translate(0, 0) scale(1.08) rotate(-2deg)', offset: 0.82 },
      { transform: 'none', opacity: 1, borderRadius: rond ? '50%' : '10px' },
    ],
    { duration: 720, delay: retard, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)', fill: 'backwards' },
  );
  anim.onfinish = () => {
    img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).onfinish = () => img.remove();
  };
}

export function PhotosDemande({ salon, onClose }: { salon: SalonOwnerView; onClose: () => void }) {
  const { updateSalon, setPhotos, setWorks } = useProSalonMutations();
  const [busy, setBusy] = useState<Etape | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [crop, setCrop] = useState<{ etape: 'profil' | 'couverture'; file: File } | null>(null);
  // Aperçus locaux, posés dès le choix : la photo est dans sa case avant même la fin de l'envoi, et y reste
  // (déjà chargée) une fois envoyée — l'image du serveur prendra le relais à la prochaine ouverture.
  const [apercu, setApercu] = useState<{ profil?: string; couverture?: string; works: Record<number, string> }>({ works: {} });
  const tousLocaux = useRef<string[]>([]);
  // Ce qui vient d'arriver : flash, coche tracée, éclats (clé = horodatage pour rejouer l'animation).
  const [neuf, setNeuf] = useState<Partial<Record<Etape, number>>>({});
  const [flash, setFlash] = useState(0);
  const [fete, setFete] = useState(0);
  const sheet = useRef<HTMLDivElement | null>(null);
  const scene = useRef<HTMLDivElement | null>(null);
  const inputs = { profil: useRef<HTMLInputElement>(null), couverture: useRef<HTMLInputElement>(null), realisations: useRef<HTMLInputElement>(null) };

  const f = fait(salon);
  const nb = ETAPES.filter((e) => f[e]).length;
  const complet = nb === 3;
  const prochaine = ETAPES.find((e) => !f[e] && !(busy === e)) ?? null;
  const logo = apercu.profil ?? salon.logoUrl;
  const couverture = apercu.couverture ?? salon.photos[0]?.url ?? null;
  const works = [0, 1, 2].map((i) => apercu.works[i] ?? salon.works[i]?.url ?? null);
  const vignette: Record<Etape, string | null> = { profil: logo, couverture, realisations: works[0] ?? null };

  useEffect(() => {
    try {
      sessionStorage.setItem(VUE_SESSION, salon.id);
    } catch {
      /* rien */
    }
    const id = window.setTimeout(() => navigator.vibrate?.(12), 700);
    const locaux = tousLocaux.current;
    return () => {
      window.clearTimeout(id);
      locaux.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [salon.id]);

  // Relief : la page suit le doigt (ou la souris) et, sur Android, l'inclinaison du téléphone.
  useEffect(() => {
    const el = scene.current;
    if (!el || sansMouvement()) return;
    const poser = (rx: number, ry: number) => {
      el.style.setProperty('--rx', `${Math.max(-9, Math.min(9, rx)).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${Math.max(-11, Math.min(11, ry)).toFixed(2)}deg`);
    };
    const bouge = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      poser(-((e.clientY - r.top) / r.height - 0.5) * 14, ((e.clientX - r.left) / r.width - 0.5) * 18);
    };
    const repos = () => poser(0, 0);
    let base: { b: number; g: number } | null = null;
    const incline = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      base ??= { b: e.beta, g: e.gamma };
      poser(-(e.beta - base.b) * 0.35, (e.gamma - base.g) * 0.45);
    };
    el.addEventListener('pointermove', bouge);
    el.addEventListener('pointerleave', repos);
    el.addEventListener('pointerup', repos);
    window.addEventListener('deviceorientation', incline);
    return () => {
      el.removeEventListener('pointermove', bouge);
      el.removeEventListener('pointerleave', repos);
      el.removeEventListener('pointerup', repos);
      window.removeEventListener('deviceorientation', incline);
    };
  }, []);

  const plusTard = () => {
    try {
      if (!complet) localStorage.setItem(cle(salon.id), String(Date.now()));
    } catch {
      /* rien */
    }
    onClose();
  };

  const trouve = (sel: string) => sheet.current?.querySelector(sel) ?? null;

  const envoyer = async (etape: Etape, files: File[]) => {
    if (!files.length) return;
    setErreur(null);
    const room = Math.max(0, SALON_MAX_WORKS - salon.works.length);
    const liste = etape === 'realisations' ? files.slice(0, room) : files.slice(0, 1);
    if (!liste.length) return;
    const locaux = liste.map((file) => URL.createObjectURL(file));
    tousLocaux.current.push(...locaux);
    const debut = salon.works.length;
    // 1. La photo s'envole vers sa case et s'y pose (floue, en cours de développement).
    if (etape === 'realisations') {
      setApercu((a) => {
        const w = { ...a.works };
        locaux.forEach((u, i) => (w[debut + i] = u));
        return { ...a, works: w };
      });
      locaux.slice(0, Math.max(0, 3 - debut)).forEach((u, i) =>
        requestAnimationFrame(() => envol(u, trouve('[data-vp-row="realisations"] .vp-etape-ic'), trouve(`[data-vp-slot="w${debut + i}"]`), false, i * 110)),
      );
    } else {
      setApercu((a) => ({ ...a, [etape]: locaux[0] }));
      requestAnimationFrame(() =>
        envol(locaux[0]!, trouve(`[data-vp-row="${etape}"] .vp-etape-ic`), trouve(`[data-vp-slot="${etape}"]`), etape === 'profil'),
      );
    }
    navigator.vibrate?.(8);
    setBusy(etape);
    try {
      if (etape === 'profil') {
        const url = await uploadSalonPhoto(salon.id, liste[0]!);
        await updateSalon.mutateAsync({ logoUrl: url });
      } else if (etape === 'couverture') {
        const url = await uploadSalonPhoto(salon.id, liste[0]!);
        // La nouvelle photo devient LA couverture ; les autres suivent (limite de Photos du salon).
        await setPhotos.mutateAsync([{ url }, ...salon.photos.map((p) => ({ url: p.url }))].slice(0, SALON_MAX_PHOTOS));
      } else {
        const urls: string[] = [];
        for (const file of liste) urls.push(await uploadSalonPhoto(salon.id, file));
        await setWorks.mutateAsync([...salon.works.map((p) => ({ url: p.url })), ...urls.map((url) => ({ url }))]);
      }
      // 2. Développée : flash, coche, vibration — et les éclats si la vitrine est complète.
      const nouveau = { ...f, [etape]: true };
      setNeuf((n) => ({ ...n, [etape]: Date.now() }));
      setFlash(Date.now());
      if (nouveau.profil && nouveau.couverture && nouveau.realisations) {
        setFete(Date.now());
        navigator.vibrate?.([12, 50, 12, 50, 30]);
      } else navigator.vibrate?.([10, 40, 18]);
    } catch (e) {
      setErreur(errorText(e));
      // Envoi refusé : la case redevient vide.
      setApercu((a) => {
        if (etape !== 'realisations') return { ...a, [etape]: undefined };
        const w = { ...a.works };
        locaux.forEach((_, i) => delete w[debut + i]);
        return { ...a, works: w };
      });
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
  const developpe = (e: Etape) => (busy === e ? ' vp-developpe' : neuf[e] ? ' vp-net' : '');
  const visee = (
    <span className="vp-visee" aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );

  return (
    <>
      <Dim onClose={plusTard} className={crop ? 'vp-cache' : ''} />
      <BottomSheet modal sheetRef={sheet} className={`vp-sheet${crop ? ' vp-cache' : ''}${complet ? ' vp-complet' : ''}`}>
        {/* La page du salon en miniature, en relief sur une pile de cartes. */}
        <div className="vp-scene" ref={scene} aria-hidden>
          <div className="vp-tilt">
            <span className="vp-pile g" />
            <span className="vp-pile d" />
            <div className="vp-page">
              <div className="vp-haut">
                <button
                  type="button"
                  tabIndex={-1}
                  data-vp-slot="couverture"
                  className={`vp-cover${couverture ? ' a' : ''}${prochaine === 'couverture' ? ' suivant' : ''}`}
                  onClick={() => ouvrir('couverture')}
                >
                  {couverture ? (
                    <img key={couverture} src={couverture} alt="" className={developpe('couverture')} />
                  ) : (
                    <span className="vp-vide">
                      <I icon={ImageIcon} size={26} />
                    </span>
                  )}
                  {prochaine === 'couverture' && visee}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-vp-slot="profil"
                  className={`vp-avatar${logo ? ' a' : ''}${prochaine === 'profil' ? ' suivant' : ''}`}
                  onClick={() => ouvrir('profil')}
                >
                  {logo ? <img key={logo} src={logo} alt="" className={developpe('profil')} /> : <I icon={Camera} size={22} />}
                </button>
                {prochaine === 'profil' && (
                  <svg className="vp-anneau" viewBox="0 0 72 72" aria-hidden>
                    <circle cx="36" cy="36" r="34" />
                  </svg>
                )}
              </div>
              <div className="vp-nom">{salon.name}</div>
              <div className="vp-ligne" />
              <div className="vp-works">
                {[0, 1, 2].map((i) => {
                  const w = works[i];
                  const vise = !w && prochaine === 'realisations' && i === works.indexOf(null);
                  return (
                    <button
                      type="button"
                      tabIndex={-1}
                      key={i}
                      data-vp-slot={`w${i}`}
                      className={`vp-work${w ? ' a' : ''}${vise ? ' suivant' : ''}`}
                      style={{ ['--i' as string]: i }}
                      onClick={() => ouvrir('realisations')}
                    >
                      {w ? <img key={w} src={w} alt="" className={developpe('realisations')} /> : <I icon={Plus} size={18} />}
                      {vise && visee}
                    </button>
                  );
                })}
              </div>
              {flash > 0 && <span key={flash} className="vp-flash" />}
              {complet && (
                <span className="vp-sceau">
                  <Check size={18} strokeWidth={3} />
                  {fete > 0 && (
                    <span className="vp-eclats" key={fete}>
                      {Array.from({ length: ECLATS }, (_, i) => (
                        <i
                          key={i}
                          style={{
                            ['--a' as string]: `${(360 / ECLATS) * i + (i % 3) * 7}deg`,
                            ['--d' as string]: `${70 + ((i * 37) % 60)}px`,
                            ['--r' as string]: `${(i * 83) % 360}deg`,
                          }}
                        />
                      ))}
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="nr-txt" key={complet ? 'fin' : 'debut'}>
          <span className="nr-nouveau">{complet ? t('PRÊTE') : t('{n} sur 3', { n: ETAPES.filter((e) => f[e]).length })}</span>
          <h3>{complet ? t('Votre vitrine est prête') : t('Votre vitrine')}</h3>
          <p>{complet ? t('Vos clientes voient votre travail.') : t('Les clientes réservent sur photos.')}</p>
        </div>

        <div className="vp-etapes">
          {ETAPES.map((e, i) => (
            <button
              type="button"
              key={e}
              data-vp-row={e}
              className={`vp-etape${f[e] ? ' ok' : ''}`}
              style={{ ['--i' as string]: i }}
              onClick={() => ouvrir(e)}
              disabled={busy !== null}
            >
              <span className={`vp-etape-ic${vignette[e] ? ' photo' : ''}${e === 'profil' ? ' rond' : ''}`}>
                {vignette[e] ? <img key={vignette[e]!} src={vignette[e]!} alt="" /> : <I icon={ICONES[e]} size={20} />}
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
                <span className={`vp-plus${prochaine === e ? ' suivant' : ''}`}>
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

        <div className="nr-act vp-act2">
          {complet ? (
            <button type="button" className="nr-go" onClick={onClose}>
              <I icon={ICONE.enregistrer} size={17} />
              {t('Terminer')}
            </button>
          ) : (
            <>
              <button type="button" className="nr-go" disabled={busy !== null} onClick={() => prochaine && ouvrir(prochaine)}>
                <I icon={ICONE.ajouter} size={17} />
                {busy !== null ? t('Envoi…') : prochaine ? ACTION[prochaine] : t('Ajouter')}
              </button>
              <button type="button" className="nr-tard" onClick={plusTard} disabled={busy !== null}>
                {t('Plus tard')}
              </button>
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
          title={crop.etape === 'profil' ? t('Recadrer la photo de profil') : t('Recadrer la couverture')}
          onCancel={() => setCrop(null)}
          onDone={(file) => {
            const etape = crop.etape;
            setCrop(null);
            // Laisser la fenêtre réapparaître avant l'envol (sinon les positions sont fausses).
            window.setTimeout(() => void envoyer(etape, [file]), 230);
          }}
        />
      )}
    </>
  );
}
