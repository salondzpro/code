/**
 * Le fichier de « Ma vidéo », préparé en arrière-plan dès l'accueil et gardé sur le téléphone. Le pro qui
 * ouvre sa vidéo la trouve donc prête : télécharger et partager marchent tout de suite. La clé porte le
 * jour, car la vidéo montre la date et les heures libres.
 */
import { useSyncExternalStore } from 'react';
import { BIO_VIDEO_MS, BIO_VIDEO_SIZE, bioSoundCues, bioVoiceLines, drawBioFrame, type BioVideoData } from './bioVideo';
import { renderBioSound } from './bioVideoSound';
import { encodeVideo } from './videoEncode';

type State = { key: string; blob: Blob | null; progress: number; failed: boolean };

const DB = 'salondz-video';
const STORE = 'files';
const LATEST = 'latest';
const IDLE: State = { key: '', blob: null, progress: 0, failed: false };
let state = IDLE;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

function open(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

async function readSaved(key: string): Promise<Blob | null> {
  const db = await open();
  return new Promise((ok) => {
    const r = db.transaction(STORE).objectStore(STORE).get(LATEST);
    r.onsuccess = () => {
      const saved = r.result as { key: string; blob: Blob } | undefined;
      ok(saved?.key === key ? saved.blob : null);
    };
    r.onerror = () => ok(null);
  });
}

async function save(key: string, blob: Blob) {
  const db = await open();
  db.transaction(STORE, 'readwrite').objectStore(STORE).put({ key, blob }, LATEST);
}

/**
 * Polices de la charte (Lora pour les titres, Poppins pour l'interface) ; en arabe, Cairo, qui n'est
 * pas déclarée en CSS : chargée ici à la demande (même fichier que les étiquettes).
 */
export const loadVideoFonts = async () => {
  if (typeof FontFace !== 'undefined' && ![...document.fonts].some((x) => x.family.replace(/"/g, '') === 'Cairo')) {
    try {
      const cairo = new FontFace('Cairo', 'url(/fonts/cairo-arabic.woff2)', { weight: '200 1000' });
      document.fonts.add(await cairo.load());
    } catch {
      /* repli : police du système */
    }
  }
  await Promise.all(['600 60px "Lora"', '400 16px "Poppins"', '500 16px "Poppins"', '600 16px "Poppins"'].map((f) => document.fonts.load(f).catch(() => undefined)));
};

/** La bande son, rendue une fois par vidéo : sert au fichier ET à la lecture à l'écran. */
let sound: { key: string; buffer: Promise<AudioBuffer | null> } | null = null;
export function soundtrack(key: string, data: BioVideoData): Promise<AudioBuffer | null> {
  if (sound?.key !== key) sound = { key, buffer: renderBioSound(bioSoundCues(data), BIO_VIDEO_MS, bioVoiceLines(data)).catch(() => null) };
  return sound.buffer;
}

/** Une seule fabrication à la fois, et jamais deux fois la même. */
/** Format du fichier (Ma pub, 13 déc. 2026) : story 9:16, ou publication 1:1 où le montage 9:16 est posé au centre. */
export type BioFormat = 'story' | 'carre';
export const bioFormatSize = (f: BioFormat) => (f === 'carre' ? { width: BIO_VIDEO_SIZE.width, height: BIO_VIDEO_SIZE.width } : BIO_VIDEO_SIZE);
/** Dessine une image dans le format voulu : en 1:1, l'image 9:16 tient en hauteur au centre d'un fond noir. */
export function bioFormatDrawer(f: BioFormat, data: BioVideoData): (g: CanvasRenderingContext2D, ms: number) => void {
  if (f === 'story') return (g, ms) => drawBioFrame(g, ms, data);
  const off = document.createElement('canvas');
  off.width = BIO_VIDEO_SIZE.width;
  off.height = BIO_VIDEO_SIZE.height;
  const og = off.getContext('2d')!;
  return (g, ms) => {
    drawBioFrame(og, ms, data);
    const side = BIO_VIDEO_SIZE.width;
    const w = Math.round((side * BIO_VIDEO_SIZE.width) / BIO_VIDEO_SIZE.height);
    g.fillStyle = '#0f0f11';
    g.fillRect(0, 0, side, side);
    g.drawImage(off, Math.round((side - w) / 2), 0, w, side);
  };
}

export function prepareVideo(key: string, load: () => Promise<BioVideoData>, format: BioFormat = 'story') {
  if (state.key === key) return;
  state = { ...IDLE, key };
  listeners.forEach((l) => l());
  void (async () => {
    const saved = await readSaved(key).catch(() => null);
    if (state.key !== key) return;
    if (saved) {
      set({ blob: saved, progress: 1 });
      return;
    }
    const [data] = await Promise.all([load(), loadVideoFonts()]);
    const sound = await soundtrack(key, data);
    if (state.key !== key) return;
    const blob = await encodeVideo(
      bioFormatSize(format),
      BIO_VIDEO_MS,
      bioFormatDrawer(format, data),
      (progress) => state.key === key && set({ progress }),
      () => state.key !== key,
      sound,
    ).catch(() => null);
    if (state.key !== key) return;
    if (!blob) {
      set({ failed: true });
      return;
    }
    set({ blob, progress: 1 });
    await save(key, blob).catch(() => undefined);
  })().catch(() => state.key === key && set({ failed: true }));
}

/** Pour le dernier recours : un fichier obtenu par l'enregistrement de la lecture. */
export const provideVideo = (key: string, blob: Blob) => state.key === key && set({ blob, progress: 1, failed: false });

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useVideoFile = () => useSyncExternalStore(subscribe, () => state);
