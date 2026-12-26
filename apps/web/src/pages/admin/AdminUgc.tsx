/**
 * ADMINISTRATION — OUTILS › UGC (26 déc. 2026, demande du propriétaire, maquette validée
 * `maquettes/annonces/`) : créer une annonce Instagram, story ou post, et la télécharger en image ou en
 * petite vidéo animée. Le logo Salon DZ est toujours posé par le moteur (`lib/annonce.ts`).
 *
 * Tout se fabrique dans le navigateur, rien n'est envoyé au serveur. L'annonce en cours est gardée sur
 * l'appareil. Sur téléphone, la feuille de partage exige un toucher récent : la vidéo terminée attend
 * donc un second toucher sur « Enregistrer ».
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clapperboard, Download, Image as ImageIcon, MessageCircleQuestion, Megaphone, PenLine, Plus, RotateCcw, Smartphone, Store, Type, UserPlus, Video, X, type LucideIcon } from 'lucide-react';
import { I, Segmented } from '@/components/ui';
import { chargerAnnonces, FONDS, FORMATS, peintre, preparer, type Annonce, type FondAnnonce, type Media, type VisuelAnnonce } from '@/lib/annonce';
import { encodeVideo } from '@/lib/videoEncode';
import { t } from '@/i18n';
import './AdminUgc.css';

type Reglages = Annonce & { qualite: 'instagram' | '4k'; modele: number };
type Modele = Pick<Annonce, 'titre' | 'phrase' | 'points' | 'bouton' | 'visuel' | 'fond'> & { nom: string; icone: LucideIcon };

/** Textes de départ, à réécrire librement : ce sont des annonces publiées, donc en français, pas des libellés d'écran. */
const MODELES: Modele[] = [
  { nom: 'Créateur UGC', icone: Video, titre: 'On cherche des créateurs de vidéos UGC', phrase: 'Tu filmes avec ton téléphone ? Rejoins Salon DZ.', points: 'Coiffure\nOngles\nBarbier\nBeauté', bouton: 'Écris-nous en message', visuel: 'camera', fond: 'noir' },
  { nom: 'Recrutement', icone: UserPlus, titre: 'On agrandit l’équipe Salon DZ', phrase: 'Présente-toi en message, on lit tout.', points: '', bouton: 'Postuler en message', visuel: 'texte', fond: 'vert' },
  { nom: 'Nouveauté', icone: Megaphone, titre: 'Du nouveau dans l’application', phrase: 'Disponible dès maintenant.', points: '', bouton: 'salondz.com/app', visuel: 'ecran', fond: 'creme' },
  { nom: 'Aux salons', icone: Store, titre: 'Tes clientes réservent en ligne', phrase: '', points: 'Ta page\nTon agenda\nTes rappels', bouton: 'salondz.com/app', visuel: 'ecran', fond: 'rose' },
  { nom: 'Question', icone: MessageCircleQuestion, titre: 'C’est quoi ta prestation préférée ?', phrase: '', points: '', bouton: 'Réponds à la story', visuel: 'texte', fond: 'bleu' },
  { nom: 'Photo', icone: ImageIcon, titre: 'Ton salon mérite d’être vu', phrase: '', points: '', bouton: 'salondz.com/app', visuel: 'photo', fond: 'noir' },
  { nom: 'Libre', icone: PenLine, titre: '', phrase: '', points: '', bouton: '', visuel: 'texte', fond: 'lilas' },
];
const VISUELS: { v: VisuelAnnonce; l: string; icone: LucideIcon }[] = [
  { v: 'camera', l: 'Caméra', icone: Clapperboard },
  { v: 'ecran', l: 'Téléphone', icone: Smartphone },
  { v: 'photo', l: 'Photo', icone: ImageIcon },
  { v: 'texte', l: 'Texte', icone: Type },
];

const CLE = 'salondz:admin:ugc';
const duModele = (i: number) => {
  const { titre, phrase, points, bouton, visuel, fond } = MODELES[i]!;
  return { titre, phrase, points, bouton, visuel, fond, modele: i };
};
const DEPART: Reglages = { ...duModele(0), format: 'story', style: 'affiche', qualite: 'instagram' };
function lire(): Reglages {
  try {
    const r = { ...DEPART, ...(JSON.parse(localStorage.getItem(CLE) ?? '{}') as Partial<Reglages>) };
    if (MODELES[r.modele] && FONDS[r.fond] && FORMATS[r.format] && VISUELS.some((x) => x.v === r.visuel)) return r;
  } catch {
    /* stockage illisible ou refusé : on repart du premier modèle */
  }
  return DEPART;
}

const mobile = () => matchMedia('(pointer: coarse)').matches;
/** Faux : la feuille du téléphone n'a pas pu s'ouvrir, il faut retoucher le bouton. */
async function livrer(f: File): Promise<boolean> {
  if (mobile() && navigator.canShare?.({ files: [f] })) {
    try {
      await navigator.share({ files: [f] });
      return true;
    } catch (e) {
      const nom = (e as Error).name;
      if (nom === 'AbortError') return true;
      if (nom === 'NotAllowedError') return false;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return true;
}
/** Cale la vidéo importée sur l'instant à dessiner. */
function caler(m: Media | null, ms: number): Promise<void> {
  if (!(m instanceof HTMLVideoElement)) return Promise.resolve();
  const s = (ms / 1000) % Math.max(0.1, m.duration || 1);
  if (Math.abs(m.currentTime - s) < 0.01) return Promise.resolve();
  return new Promise((ok) => {
    const fin = () => {
      clearTimeout(garde);
      m.removeEventListener('seeked', fin);
      ok();
    };
    const garde = setTimeout(fin, 1500);
    m.addEventListener('seeked', fin);
    m.currentTime = s;
  });
}
function nomFichier(c: Reglages, ext: string) {
  const mots = c.titre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36).replace(/^-|-$/g, '');
  return `salondz-${c.format}-${mots || 'annonce'}${c.qualite === '4k' ? '-4k' : ''}.${ext}`;
}

function Champ({ label, value, onChange, max, titre = false }: { label: string; value: string; onChange: (v: string) => void; max: number; titre?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <label className={`ugc-ch${titre ? ' titre' : ''}`}>
      <span>{label}</span>
      <textarea ref={ref} rows={1} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function AdminUgc() {
  const [c, setC] = useState<Reglages>(lire);
  const [stock, setStock] = useState<Awaited<ReturnType<typeof chargerAnnonces>> | null>(null);
  const [media, setMedia] = useState<Media | null>(null);
  const [travail, setTravail] = useState<{ quoi: 'image' | 'video'; part: number } | null>(null);
  const [pret, setPret] = useState<File | null>(null);
  const [erreur, setErreur] = useState('');
  const [essai, setEssai] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fichier = useRef<HTMLInputElement>(null);
  /** `debut` : départ de l'animation ; `fige` : tant qu'on écrit, l'annonce reste affichée entière. */
  const horloge = useRef({ debut: 0, fige: 0 });
  const arret = useRef(false);

  const d = useMemo(() => (stock ? preparer(c) : null), [c, stock]);

  useEffect(() => {
    let vivant = true;
    chargerAnnonces().then(
      (s) => vivant && (setStock(s), setErreur('')),
      () => vivant && setErreur(t('Les images de l’outil ne se chargent pas. Vérifie ta connexion.')),
    );
    return () => {
      vivant = false;
    };
  }, [essai]);
  useEffect(() => {
    arret.current = false;
    return () => {
      arret.current = true;
    };
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(CLE, JSON.stringify(c));
    } catch {
      /* stockage refusé : l'annonce ne sera pas retrouvée, rien d'autre ne change */
    }
  }, [c]);
  useEffect(
    () => () => {
      if (!media) return;
      if (media instanceof HTMLVideoElement) media.pause();
      URL.revokeObjectURL(media.src);
    },
    [media],
  );

  const pinceau = useMemo(() => (stock ? peintre(720, stock) : null), [stock]);
  useEffect(() => () => pinceau?.dispose(), [pinceau]);
  useEffect(() => {
    const g = canvas.current?.getContext('2d');
    if (!pinceau || !d || !g || travail) return;
    let id = 0;
    const image = (n: number) => {
      id = requestAnimationFrame(image);
      const h = horloge.current;
      if (h.fige && n < h.fige) return pinceau.dessiner(g, c, d, d.pose, media);
      if (h.fige || !h.debut || n - h.debut > d.duree + 900) {
        h.fige = 0;
        h.debut = n;
      }
      pinceau.dessiner(g, c, d, Math.min(n - h.debut, d.duree), media);
    };
    id = requestAnimationFrame(image);
    return () => cancelAnimationFrame(id);
  }, [pinceau, d, c, media, travail]);

  const changer = useCallback((plus: Partial<Reglages>, ecrit = false) => {
    horloge.current = ecrit ? { debut: 0, fige: performance.now() + 1600 } : { debut: 0, fige: 0 };
    setPret(null);
    setErreur('');
    setC((x) => ({ ...x, ...plus }));
  }, []);

  const importer = async (f: File | undefined) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      let m: Media;
      if (f.type.startsWith('video/')) {
        const v = document.createElement('video');
        Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto', src: url });
        await new Promise((ok, non) => {
          v.onloadeddata = ok;
          v.onerror = non;
          v.load();
        });
        await v.play().catch(() => undefined);
        m = v;
      } else {
        m = new Image();
        m.src = url;
        await m.decode();
      }
      changer({});
      setMedia(m);
    } catch {
      URL.revokeObjectURL(url);
      setErreur(t('Ce fichier ne s’ouvre pas ici. Choisis une photo JPG ou une vidéo MP4.'));
    }
  };

  const fabriquer = async (quoi: 'image' | 'video') => {
    if (!stock || !d || travail) return;
    if (quoi === 'video' && pret) {
      await livrer(pret);
      return;
    }
    setErreur('');
    setTravail({ quoi, part: 0 });
    if (media instanceof HTMLVideoElement) media.pause();
    const width = c.qualite === '4k' ? 2160 : 1080;
    const taille = { width, height: (width * FORMATS[c.format]) / 1080 };
    const p = peintre(width, stock);
    try {
      if (quoi === 'image') {
        const cv = document.createElement('canvas');
        cv.width = taille.width;
        cv.height = taille.height;
        await caler(media, d.pose);
        p.dessiner(cv.getContext('2d')!, c, d, d.pose, media);
        const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
        if (!b) throw new Error('image vide');
        await livrer(new File([b], nomFichier(c, 'png'), { type: 'image/png' }));
      } else {
        const b = await encodeVideo(
          taille,
          d.duree,
          async (g, ms) => {
            await caler(media, ms);
            p.dessiner(g, c, d, ms, media);
          },
          (part) => setTravail({ quoi, part }),
          () => arret.current,
        );
        if (arret.current) return;
        if (!b) {
          setErreur(c.qualite === '4k' ? t('Cet appareil ne fabrique pas de vidéo 4K. Choisis la qualité Instagram.') : t('Ce navigateur ne fabrique pas de vidéo. Ouvre l’administration dans Chrome ou Safari à jour.'));
        } else {
          const f = new File([b], nomFichier(c, 'mp4'), { type: 'video/mp4' });
          setPret(f);
          if (!mobile()) await livrer(f);
        }
      }
    } catch {
      setErreur(t('Le fichier n’a pas pu être fabriqué. Essaie la qualité Instagram.'));
    } finally {
      p.dispose();
      if (media instanceof HTMLVideoElement && !arret.current) void media.play().catch(() => undefined);
      horloge.current = { debut: 0, fige: 0 };
      setTravail(null);
    }
  };

  const occupe = !!travail || !d;
  return (
    <div className="adx-page ugc">
      <header className="adx-hd">
        <h1>{t('UGC')}</h1>
      </header>

      <div className="ugc-vue">
        <div className={`ugc-cadre ${c.format}`}>
          <canvas ref={canvas} width={720} height={(720 * FORMATS[c.format]) / 1080} role="img" aria-label={c.titre || t('Aperçu')} />
          <button type="button" aria-label={t('Revoir l’animation')} onClick={() => (horloge.current = { debut: 0, fige: 0 })}>
            <I icon={RotateCcw} size={18} />
          </button>
        </div>
        <div className="ugc-bts">
          <button type="button" className="ugc-bt" disabled={occupe} onClick={() => void fabriquer('image')}>
            <I icon={ImageIcon} size={18} /> {t('Image')}
          </button>
          <button type="button" className="ugc-bt n" disabled={occupe} onClick={() => void fabriquer('video')}>
            {travail?.quoi === 'video' && <i style={{ width: `${travail.part * 100}%` }} />}
            <I icon={Download} size={18} /> <span>{travail?.quoi === 'video' ? `${Math.round(travail.part * 100)} %` : pret ? t('Enregistrer') : t('Vidéo')}</span>
          </button>
        </div>
        {erreur && (
          <p className="ugc-err" role="alert">
            {erreur}
            {!stock && (
              <button type="button" onClick={() => setEssai((n) => n + 1)}>
                <I icon={RotateCcw} size={14} /> {t('Réessayer')}
              </button>
            )}
          </p>
        )}
      </div>

      {/* Pendant la fabrication, l'annonce ne change plus : le fichier est celui qu'on voit. */}
      <fieldset className="ugc-col" disabled={!!travail}>
        <div className="ugc-puces">
          {MODELES.map((m, i) => (
            <button key={m.nom} type="button" className={`ugc-puce${i === c.modele ? ' on' : ''}`} aria-pressed={i === c.modele} onClick={() => changer(duModele(i))}>
              <I icon={m.icone} size={16} /> {t(m.nom)}
            </button>
          ))}
        </div>

        <section className="adx-card ugc-carte">
          <Champ titre label={t('Titre')} max={140} value={c.titre} onChange={(titre) => changer({ titre }, true)} />
          <Champ label={t('Phrase')} max={180} value={c.phrase} onChange={(phrase) => changer({ phrase }, true)} />
          <Champ label={t('Points cochés, un par ligne')} max={260} value={c.points} onChange={(points) => changer({ points }, true)} />
          <Champ label={t('Bouton')} max={42} value={c.bouton} onChange={(b) => changer({ bouton: b.replace(/\n/g, ' ') }, true)} />
        </section>

        <div className="ugc-vis">
          {VISUELS.map((x) => (
            <button key={x.v} type="button" className={x.v === c.visuel ? 'on' : ''} aria-pressed={x.v === c.visuel} onClick={() => changer({ visuel: x.v })}>
              <I icon={x.icone} size={20} /> {t(x.l)}
            </button>
          ))}
        </div>

        <section className="adx-card ugc-carte">
          {c.visuel !== 'texte' && (
            <div className="ugc-rang">
              <b>{c.visuel === 'ecran' ? t('Ma capture d’écran') : t('Ma photo ou vidéo')}</b>
              <button
                type="button"
                className="ugc-pt"
                onClick={() => {
                  if (!media) return fichier.current?.click();
                  changer({});
                  setMedia(null);
                }}
              >
                <I icon={media ? X : Plus} size={16} /> {media ? t('Retirer') : t('Ajouter')}
              </button>
              <input
                ref={fichier}
                type="file"
                accept="image/*,video/*"
                hidden
                onChange={(e) => {
                  void importer(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          )}
          {c.visuel !== 'photo' && (
            <div className="ugc-rang">
              <b>{t('Fond')}</b>
              <div className="ugc-coul">
                {(Object.keys(FONDS) as FondAnnonce[]).map((f) => (
                  <button key={f} type="button" aria-label={t(FONDS[f].nom)} aria-pressed={f === c.fond} style={{ background: FONDS[f].bg, color: FONDS[f].fg }} onClick={() => changer({ fond: f })}>
                    {f === c.fond && <I icon={Check} size={16} />}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="ugc-rang">
            <b>{t('Format')}</b>
            <Segmented label={t('Format')} value={c.format} onChange={(format) => changer({ format })} options={[{ value: 'story', label: t('Story') }, { value: 'post', label: t('Post') }]} />
          </div>
          <div className="ugc-rang">
            <b>{t('Écriture')}</b>
            <Segmented label={t('Écriture')} value={c.style} onChange={(style) => changer({ style })} options={[{ value: 'affiche', label: t('Affiche') }, { value: 'elegant', label: t('Élégante') }]} />
          </div>
          <div className="ugc-rang">
            <b>{t('Qualité')}</b>
            <Segmented label={t('Qualité')} value={c.qualite} onChange={(qualite) => changer({ qualite })} options={[{ value: 'instagram', label: t('Instagram') }, { value: '4k', label: t('4K') }]} />
          </div>
        </section>
      </fieldset>
    </div>
  );
}
