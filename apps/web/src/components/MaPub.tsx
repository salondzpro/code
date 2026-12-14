/**
 * L'outil « Ma pub » (13 déc. 2026) : ouvert DIRECTEMENT par le rond de l'accueil, dans la `Fenetre` commune
 * des ronds. Minimaliste (demande du propriétaire) : le salon en haut, son et fermeture ; la vidéo ENTIÈRE au
 * centre, au seul format 9:16 (stories ET reels) ; « Partager » et « Télécharger ». Pendant la fabrication du
 * fichier, la vidéo se joue déjà et l'avancement s'affiche dans « Partager ». « Partager » ouvre une fenêtre
 * Instagram, TikTok, Statut WhatsApp, Snapchat.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import { Check, ChevronRight, Copy, Download, Play, Share2, Volume2, VolumeX, X } from 'lucide-react';
import type { SalonOwnerView } from '@salondz/types';
import { I } from './ui';
import { Fenetre } from './Fenetre';
import { InstagramLogo, SnapchatLogo, TikTokLogo, WhatsAppLogo } from './BrandIcons';
import { BIO_VIDEO_MS, BIO_VIDEO_SIZE, bioVideoTypes, drawBioFrame, type BioVideoData } from '@/lib/bioVideo';
import { loadVideoFonts, prepareVideo, provideVideo, useVideoFile } from '@/lib/bioVideoStore';
import { profilePhotos } from '@/lib/proProfile';
import { saveImage, shareStory, type StoryChannel } from '@/lib/storyImage';
import { t } from '@/i18n';

const mmss = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const PUB_DUREE = mmss(BIO_VIDEO_MS);

/** Dernier recours, sans encodeur : la lecture dessinée est enregistrée une fois, puis devient le fichier. */
function LectureEnregistree({ load, fileKey, onTime }: { load: () => Promise<BioVideoData>; fileKey: string; onTime: (ms: number) => void }) {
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
      const draw = (g: CanvasRenderingContext2D, ms: number) => drawBioFrame(g, ms, data);
      const play = (record: boolean) => {
        const type = record ? types[0] : undefined;
        recorder = null;
        if (type && c.captureStream) {
          const parts: Blob[] = [];
          recorder = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 16_000_000, audioBitsPerSecond: 192_000 });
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
  return <canvas ref={canvas} {...BIO_VIDEO_SIZE} aria-label={t('Votre vidéo')} />;
}

/**
 * Pendant la fabrication du fichier, la vidéo se JOUE déjà : dessinée en direct (30 images/s, sans son),
 * pour que le pro n'attende pas devant un compteur (13 déc. 2026, demande du propriétaire).
 */
function ApercuDirect({ load, onTime }: { load: () => Promise<BioVideoData>; onTime: (ms: number) => void }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    let dead = false;
    let raf = 0;
    void Promise.all([load(), loadVideoFonts()]).then(([data]) => {
      if (dead) return;
      const draw = (g: CanvasRenderingContext2D, ms: number) => drawBioFrame(g, ms, data);
      const start = performance.now();
      let last = -1;
      const tick = (now: number) => {
        const ms = (now - start) % BIO_VIDEO_MS;
        const image = Math.floor(ms / (1000 / 30));
        if (image !== last) {
          last = image;
          draw(g, ms);
          onTime(ms);
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <canvas ref={canvas} {...BIO_VIDEO_SIZE} aria-label={t('Votre vidéo')} />;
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
  const fileKey = version;
  const store = useVideoFile();
  const mine = store.key === fileKey;
  const video = mine ? store.blob : null;
  const failed = mine && store.failed;
  const recordable = bioVideoTypes().length > 0;
  const photo = profilePhotos(salon)[0];

  useEffect(() => {
    prepareVideo(fileKey, load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);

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

  const fileName = video ? `${file}.${video.type.includes('mp4') ? 'mp4' : 'webm'}` : file;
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

  const [copie, setCopie] = useState(false);
  const copier = () => {
    void navigator.clipboard?.writeText(link).catch(() => undefined);
    setCopie(true);
    window.setTimeout(() => setCopie(false), 1800);
  };
  const preparing = !video && !failed;
  // Pas de compteur (13 déc. 2026, demande du propriétaire) : les boutons sont toujours prêts. Touchés avant la
  // fin de la fabrication, la fenêtre de partage s'ouvre dès que le fichier est là (on y enregistre aussi).
  const [enAttente, setEnAttente] = useState(false);
  const ouvrirPartage = () => (video ? setPartage(true) : setEnAttente(true));
  useEffect(() => {
    if (video && enAttente) {
      setEnAttente(false);
      setPartage(true);
    }
  }, [video, enAttente]);

  return (
    <Fenetre label={t('Ma pub')} className="mp" onClose={onClose}>
      {(fermer) => (
      <>
      <div className="fen-top">
        <span className="fen-av" style={photo ? { backgroundImage: `url("${photo}")` } : undefined} aria-hidden />
        <b>
          {t('Ma pub')}
          <small dir="auto">{salon.name}</small>
        </b>
        <button type="button" className="fen-rnd" aria-label={muted ? t('Activer le son') : t('Couper le son')} aria-pressed={!muted} onClick={() => setMuted((m) => !m)}>
          <I icon={muted ? VolumeX : Volume2} size={18} />
        </button>
        <button type="button" className="fen-rnd" aria-label={t('Fermer')} onClick={fermer}>
          <I icon={X} size={18} />
        </button>
      </div>

      <>
          <div className="mp-vid">
            <div className="mp-cadre">
              {src ? (
                <video ref={el} src={src} loop playsInline onClick={toggle} onTimeUpdate={(e) => setMs(e.currentTarget.currentTime * 1000)} />
              ) : preparing ? (
                <ApercuDirect load={load} onTime={setMs} />
              ) : failed && recordable ? (
                <LectureEnregistree load={load} fileKey={fileKey} onTime={setMs} />
              ) : (
                <p className="mp-no">{t('Ce téléphone ne sait pas créer la vidéo.')}</p>
              )}
              {src && paused && (
                <button type="button" className="mp-play" aria-label={t('Lire')} onClick={toggle}>
                  <Play size={28} strokeWidth={2.2} fill="currentColor" aria-hidden />
                </button>
              )}
              <div className="mp-tl" aria-hidden>
                <b style={{ width: `${Math.min(100, (ms / BIO_VIDEO_MS) * 100)}%` }} />
              </div>
            </div>
          </div>

          <div className="mp-act">
            <button type="button" className="mp-bt mp-w" onClick={ouvrirPartage}>
              <I icon={Share2} size={18} />
              {t('Partager')}
            </button>
            <button type="button" className="mp-bt mp-g" onClick={() => (video ? void saveImage(video, fileName) : ouvrirPartage())}>
              <I icon={Download} size={18} />
              {t('Télécharger')}
            </button>
          </div>
      </>

      {partage && (
        <>
          <button type="button" className="mp-dim" aria-label={t('Fermer')} onClick={() => setPartage(false)} />
          <div className="mp-sheet" role="dialog" aria-modal="true" aria-label={t('Partager ma pub')}>
            <div className="mp-grab" aria-hidden />
            <h4>{t('Partager ma pub')}</h4>
            {/* Le pas-à-pas du Reel Instagram (14 déc. 2026, demande du propriétaire : « ultra précis ») */}
            <ol className="mp-guide">
              <li style={{ ['--k' as string]: 0 } as CSSProperties}>
                <b>1</b>
                <span>
                  {t('Touchez')} <strong>{t('Instagram')}</strong>, {t('puis')} <strong>{t('Reels')}</strong>
                </span>
              </li>
              <li style={{ ['--k' as string]: 1 } as CSSProperties}>
                <b>2</b>
                <span>{t('Publiez : la vidéo montre déjà comment réserver chez vous')}</span>
              </li>
              <li style={{ ['--k' as string]: 2 } as CSSProperties}>
                <b>3</b>
                <span>{t('Votre lien dans votre bio Instagram')}</span>
                <button type="button" className={copie ? 'ok' : ''} onClick={copier}>
                  <I icon={copie ? Check : Copy} size={14} />
                  {copie ? t('Copié') : link.replace(/^https?:\/\//, '')}
                </button>
              </li>
            </ol>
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
            <button type="button" className="mp-row" onClick={() => (fermer(), navigate('/pro/reseaux'))}>
              <span className="ri">
                <InstagramLogo size={18} />
              </span>
              <div>
                {handle ? t('Mon Instagram') : t('Ajouter mon Instagram')}
                <small>{t('Votre compte apparaît dans la vidéo')}</small>
              </div>
              <I icon={ChevronRight} size={18} />
            </button>
          </div>
        </>
      )}
      </>
      )}
    </Fenetre>
  );
}
