/**
 * L'outil « Ma pub » (13 déc. 2026, maquette `maquettes/ma-pub`) : ouvert DIRECTEMENT par le rond de l'accueil,
 * en fenêtre qui monte du bas sur le fond de l'accueil (#fafafb + halos) ; glisser la poignée vers le bas
 * ou toucher le voile referme. Le salon en haut, son et fermeture à droite ; la vidéo au centre,
 * au format story (9:16) ou publication (1:1) ; sous la vidéo, ce qu'elle contient (photo, prestations,
 * lien, Instagram) ; « Partager » (blanc) et « Télécharger ». « Partager » ouvre une fenêtre Instagram,
 * TikTok, Statut WhatsApp, Snapchat. Pendant la fabrication du fichier : un anneau et trois étapes.
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { Check, ChevronRight, Download, ImagePlus, Link2, Play, Share2, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { toLocalDateKey, formatLocale } from '@salondz/constants';
import type { SalonOwnerView } from '@salondz/types';
import { I } from './ui';
import { InstagramGlyph, InstagramLogo, SnapchatLogo, TikTokLogo, WhatsAppLogo } from './BrandIcons';
import { BIO_VIDEO_MS, bioVideoTypes, type BioVideoData } from '@/lib/bioVideo';
import { bioFormatDrawer, bioFormatSize, loadVideoFonts, prepareVideo, provideVideo, useVideoFile, type BioFormat } from '@/lib/bioVideoStore';
import { profilePhotos } from '@/lib/proProfile';
import { saveImage, shareStory, type StoryChannel } from '@/lib/storyImage';
import { t } from '@/i18n';

const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const PUB_DUREE = mmss(BIO_VIDEO_MS);

/** Date de la dernière version de la vidéo : « Mise à jour aujourd'hui avec vos prix ». */
function useMiseAJour(salonId: string, version: string): { label: string; changed: boolean } {
  const [res] = useState(() => {
    const key = `salondz:pub-maj:${salonId}`;
    const today = toLocalDateKey();
    let prev: { v: string; d: string } | null = null;
    try {
      prev = JSON.parse(localStorage.getItem(key) ?? 'null');
    } catch {
      prev = null;
    }
    let d = prev?.d ?? today;
    const changed = !!prev && prev.v !== version;
    if (!prev || changed) {
      d = today;
      try {
        localStorage.setItem(key, JSON.stringify({ v: version, d }));
      } catch {
        /* navigation privée */
      }
    }
    const label =
      d === today
        ? t("Mise à jour aujourd'hui avec vos prix")
        : t('Mise à jour le {date} avec vos prix', {
            date: new Intl.DateTimeFormat(formatLocale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)),
          });
    return { label, changed };
  });
  return res;
}

/** Dernier recours, sans encodeur : la lecture dessinée est enregistrée une fois, puis devient le fichier. */
function LectureEnregistree({ load, fileKey, format, onTime }: { load: () => Promise<BioVideoData>; fileKey: string; format: BioFormat; onTime: (ms: number) => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    let dead = false;
    let raf = 0;
    let recorder: MediaRecorder | null = null;
    const types = bioVideoTypes();
    void Promise.all([load(), loadVideoFonts()]).then(([data]) => {
      if (dead) return;
      const draw = bioFormatDrawer(format, data);
      const play = (record: boolean) => {
        const type = record ? types[0] : undefined;
        recorder = null;
        if (type && c.captureStream) {
          const parts: Blob[] = [];
          recorder = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 5_000_000 });
          recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
          recorder.onstop = () => {
            if (dead) return;
            const blob = new Blob(parts, { type: type.split(';')[0] });
            if (blob.size) provideVideo(fileKey, blob);
          };
          recorder.start();
        }
        const start = performance.now();
        const tick = (now: number) => {
          const ms = Math.min(Math.max(0, now - start), BIO_VIDEO_MS);
          draw(g, ms);
          onTime(ms);
          if (ms < BIO_VIDEO_MS) {
            raf = requestAnimationFrame(tick);
            return;
          }
          if (recorder?.state === 'recording') recorder.stop();
          play(false);
        };
        raf = requestAnimationFrame(tick);
      };
      play(true);
    });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      if (recorder?.state === 'recording') recorder.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);
  return <canvas ref={canvas} {...bioFormatSize(format)} aria-label={t('Votre vidéo')} />;
}

export function MaPub({
  salon,
  load,
  version,
  file,
  handle,
  link,
  onClose,
}: {
  salon: SalonOwnerView;
  load: () => Promise<BioVideoData>;
  /** Version de la vidéo (prix, prestations, lien, Instagram) et jour proposé. */
  version: string;
  file: string;
  handle: string | null;
  /** Lien court du salon, copié pour le sticker Lien des stories ou joint au Statut. */
  link: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [format, setFormat] = useState<BioFormat>('story');
  const fileKey = format === 'story' ? version : `${version}|1:1`;
  const store = useVideoFile();
  const mine = store.key === fileKey;
  const video = mine ? store.blob : null;
  const failed = mine && store.failed;
  const progress = mine ? store.progress : 0;
  const recordable = bioVideoTypes().length > 0;
  const maj = useMiseAJour(salon.id, version.includes('|') ? version.slice(0, version.lastIndexOf('|')) : version);
  const photo = profilePhotos(salon)[0];
  const nServices = Math.min(4, salon.services.filter((s) => s.isActive).length);

  useEffect(() => {
    prepareVideo(fileKey, load, format);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);

  // Fermeture animée : la fenêtre redescend, puis disparaît.
  const [sortie, setSortie] = useState(false);
  const fermer = () => {
    if (sortie) return;
    setSortie(true);
    window.setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
  };
  // Glisser la poignée vers le bas referme (au-delà de 110 px), sinon la fenêtre revient en place.
  const panneau = useRef<HTMLDivElement | null>(null);
  const glisse = useRef<{ y: number; dy: number } | null>(null);
  const lacher = () => {
    const g = glisse.current;
    const el = panneau.current;
    glisse.current = null;
    if (!g || !el) return;
    el.style.transition = '';
    el.style.transform = g.dy > 110 ? 'translateY(105%)' : '';
    if (g.dy > 110) fermer();
  };
  const tirer = {
    onPointerDown: (e: RPointerEvent) => {
      glisse.current = { y: e.clientY, dy: 0 };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: RPointerEvent) => {
      const g = glisse.current;
      const el = panneau.current;
      if (!g || !el) return;
      g.dy = Math.max(0, e.clientY - g.y);
      el.style.transition = 'none';
      el.style.transform = `translateY(${g.dy}px)`;
    },
    onPointerUp: lacher,
    onPointerCancel: lacher,
  };

  // Fenêtre : la page ne défile plus derrière, Échap referme.
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La lecture du VRAI fichier, en boucle.
  const el = useRef<HTMLVideoElement | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!video) return setSrc(null);
    const u = URL.createObjectURL(video);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [video]);
  useEffect(() => {
    const v = el.current;
    if (!v || !src) return;
    v.muted = muted;
    void v.play().catch(() => {
      // Son refusé sans geste : on relance sans le son.
      v.muted = true;
      setMuted(true);
      void v.play().catch(() => setPaused(true));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  useEffect(() => {
    if (el.current) el.current.muted = muted;
  }, [muted]);
  const toggle = () => {
    const v = el.current;
    if (!v) return;
    if (v.paused) void v.play().then(() => setPaused(false));
    else {
      v.pause();
      setPaused(true);
    }
  };

  const fileName = video ? `${file}${format === 'carre' ? '-carre' : ''}.${video.type.includes('mp4') ? 'mp4' : 'webm'}` : file;
  const [partage, setPartage] = useState(false);
  const [busy, setBusy] = useState(false);
  const envoyer = async (channel: StoryChannel) => {
    if (!video || busy) return;
    setBusy(true);
    try {
      await shareStory({ blob: video, name: fileName, channel, link, message: link });
    } finally {
      setBusy(false);
    }
  };

  const preparing = !video && !failed;
  const pct = Math.round(progress * 100);
  const R = 52;
  const C = 2 * Math.PI * R;

  return createPortal(
    <>
    <button type="button" className={`mp-voile${sortie ? ' out' : ''}`} aria-label={t('Fermer')} onClick={fermer} />
    <div ref={panneau} className={`mp${sortie ? ' out' : ''}`} role="dialog" aria-modal="true" aria-label={t('Ma pub')}>
      <div className="mp-poignee" {...tirer} aria-hidden>
        <i />
      </div>
      <div className="mp-top">
        <span className="mp-av" style={photo ? { backgroundImage: `url("${photo}")` } : undefined} aria-hidden />
        <b>
          {t('Ma pub')}
          <small dir="auto">{salon.name}</small>
        </b>
        <button type="button" className="mp-rnd" aria-label={muted ? t('Activer le son') : t('Couper le son')} aria-pressed={!muted} onClick={() => setMuted((m) => !m)}>
          <I icon={muted ? VolumeX : Volume2} size={18} />
        </button>
        <button type="button" className="mp-rnd" aria-label={t('Fermer')} onClick={fermer}>
          <I icon={X} size={18} />
        </button>
      </div>

      {preparing ? (
        <div className="mp-prep">
          <div className="mp-ring">
            <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden>
              <circle cx="60" cy="60" r={R} fill="none" stroke="var(--color-line)" strokeWidth="6" />
              <circle cx="60" cy="60" r={R} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(C * progress).toFixed(1)} ${C.toFixed(1)}`} />
            </svg>
            <b>{pct} %</b>
          </div>
          <h3>{t('Votre pub se prépare')}</h3>
          <p>{maj.changed ? t('Un prix a changé : la vidéo se met à jour.') : t('La vidéo se fabrique à partir de votre salon.')}</p>
          <div className="mp-steps">
            <div className={progress > 0 ? 'ok' : 'en'}>
              <i>{progress > 0 && <I icon={Check} size={13} strokeWidth={3} />}</i>
              {t('Photo et prestations')}
            </div>
            <div className={progress > 0 ? 'en' : 'at'}>
              <i />
              {t('Montage de la vidéo')}
            </div>
            <div className="at">
              <i />
              {t('Prête à partager')}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className={`mp-vid${format === 'carre' ? ' carre' : ''}`}>
            {src ? (
              <video ref={el} src={src} loop playsInline onClick={toggle} onTimeUpdate={(e) => setMs(e.currentTarget.currentTime * 1000)} />
            ) : failed && recordable ? (
              <LectureEnregistree load={load} fileKey={fileKey} format={format} onTime={setMs} />
            ) : (
              <p className="mp-no">{t('Ce téléphone ne sait pas créer la vidéo.')}</p>
            )}
            <div className="mp-fmt" role="group" aria-label={t('Format')}>
              <button type="button" className={format === 'story' ? 'on' : ''} aria-pressed={format === 'story'} onClick={() => setFormat('story')}>
                {t('Story 9:16')}
              </button>
              <button type="button" className={format === 'carre' ? 'on' : ''} aria-pressed={format === 'carre'} onClick={() => setFormat('carre')}>
                {t('Publication 1:1')}
              </button>
            </div>
            {src && paused && (
              <button type="button" className="mp-play" aria-label={t('Lire')} onClick={toggle}>
                <Play size={28} strokeWidth={2.2} fill="currentColor" aria-hidden />
              </button>
            )}
            <div className="mp-tl" dir="ltr" aria-hidden>
              <span>{mmss(ms)}</span>
              <i>
                <b style={{ width: `${Math.min(100, (ms / BIO_VIDEO_MS) * 100)}%` }} />
              </i>
              <span>{PUB_DUREE}</span>
            </div>
          </div>

          <div className="mp-info">
            <h3>{t('Votre pub est prête')}</h3>
            <p>{maj.label}</p>
            <div className="mp-chips">
              {photo && (
                <span>
                  <I icon={ImagePlus} size={13} />
                  {t('Photo du salon')}
                </span>
              )}
              {nServices > 0 && (
                <span>
                  <I icon={Sparkles} size={13} />
                  {nServices === 1 ? t('1 prestation') : t('{n} prestations', { n: nServices })}
                </span>
              )}
              <span>
                <I icon={Link2} size={13} />
                {t('Votre lien')}
              </span>
              {handle && (
                <span dir="ltr">
                  <InstagramGlyph size={13} />@{handle}
                </span>
              )}
            </div>
          </div>

          <div className="mp-act">
            <button type="button" className="mp-bt mp-w" disabled={!video} onClick={() => setPartage(true)}>
              <I icon={Share2} size={18} />
              {t('Partager')}
            </button>
            <button type="button" className="mp-bt mp-g" disabled={!video} onClick={() => video && void saveImage(video, fileName)}>
              <I icon={Download} size={18} />
              {t('Télécharger')}
            </button>
          </div>
        </>
      )}

      {partage && (
        <>
          <button type="button" className="mp-dim" aria-label={t('Fermer')} onClick={() => setPartage(false)} />
          <div className="mp-sheet" role="dialog" aria-modal="true" aria-label={t('Partager ma pub')}>
            <div className="mp-grab" aria-hidden />
            <h4>{t('Partager ma pub')}</h4>
            <div className="mp-sub">{t('Le lien de réservation est déjà dans la vidéo')}</div>
            <div className="mp-dest">
              <button type="button" disabled={busy} onClick={() => void envoyer('instagram')}>
                <span className="lg">
                  <InstagramLogo size={28} />
                </span>
                {t('Instagram')}
              </button>
              <button type="button" disabled={busy} onClick={() => void envoyer('instagram')}>
                <span className="lg">
                  <TikTokLogo size={26} />
                </span>
                {t('TikTok')}
              </button>
              <button type="button" disabled={busy} onClick={() => void envoyer('whatsapp')}>
                <span className="lg">
                  <WhatsAppLogo size={28} />
                </span>
                {t('Statut')}
              </button>
              <button type="button" disabled={busy} onClick={() => void envoyer('snapchat')}>
                <span className="lg sc">
                  <SnapchatLogo size={26} />
                </span>
                {t('Snapchat')}
              </button>
            </div>
            <button type="button" className="mp-row" onClick={() => video && void saveImage(video, fileName)}>
              <span className="ri">
                <I icon={Download} size={18} />
              </span>
              <div>
                {t('Enregistrer dans la galerie')}
                <small>{t('Pour la publier plus tard')}</small>
              </div>
            </button>
            <button type="button" className="mp-row" onClick={() => (onClose(), navigate('/pro/reseaux'))}>
              <span className="ri">
                <InstagramLogo size={18} />
              </span>
              <div>
                {handle ? t('Mon Instagram') : t('Ajouter mon Instagram')}
                <small>{t('Votre compte apparaît à la fin de la vidéo')}</small>
              </div>
              <I icon={ChevronRight} size={18} />
            </button>
          </div>
        </>
      )}
    </div>
    </>,
    document.body,
  );
}
