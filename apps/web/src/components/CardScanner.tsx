/**
 * SCANNER DES CARTES DE FIDÉLITÉ (11 déc. 2026, demande du propriétaire : « un petit beau bouton pour
 * scanner sur l'accueil des professionnels »).
 *
 * Au comptoir, la cliente montre sa carte Apple Wallet ; le pro touche le bouton à côté de la cloche,
 * vise le QR code (`salondz.com/carte/<numéro>`) et arrive sur la fiche de la cliente (cadeau à
 * déduire, historique). Une carte d'un autre salon ne lui apprend rien (le serveur répond 404).
 *
 * Plein écran façon appareil photo de l'iPhone : image de la caméra arrière, voile sombre percé d'un
 * viseur à quatre coins blancs, qui se resserrent et passent au VERT quand la carte est reconnue
 * (vibration, nom de la cliente), puis la fiche s'ouvre. Lampe si le téléphone la propose.
 * Décodage : `BarcodeDetector` du navigateur quand il existe (Android), sinon jsQR (iPhone), chargé à
 * la demande. Sans caméra utilisable (refus, application Android sans la permission, ordinateur sans
 * webcam) : photo du QR code, ou saisie du numéro imprimé sous le QR (« KY99 8KAB XQ6R »).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { useApi, type Comptoir } from '@salondz/api-client';
import { ComptoirSheet } from './Comptoir';
import { BottomSheet, Button, Dim, I, Input } from './ui';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

/** Numéro d'une carte : 12 caractères sans ambiguïté (comme `newSerial` côté serveur). */
const SERIE = /^[2-9A-HJ-NP-Z]{12}$/;
function numeroDe(texte: string): string | null {
  const url = texte.match(/\/carte\/([2-9A-HJ-NP-Za-hj-np-z]{12})\b/);
  const brut = (url ? url[1]! : texte).replace(/[\s-]/g, '').toUpperCase();
  return SERIE.test(brut) ? brut : null;
}
const formater = (s: string) => s.replace(/[^2-9A-HJ-NP-Za-hj-np-z]/g, '').toUpperCase().slice(0, 12).replace(/(.{4})(?=.)/g, '$1 ');

type Lecteur = (source: CanvasImageSource, w: number, h: number) => Promise<string | null>;

/** Le meilleur décodeur disponible : celui du navigateur, sinon jsQR. */
async function lecteur(canvas: HTMLCanvasElement): Promise<Lecteur> {
  const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (BD) {
    try {
      const d = new BD({ formats: ['qr_code'] });
      return async (src) => (await d.detect(src))[0]?.rawValue ?? null;
    } catch {
      /* format non pris en charge : jsQR */
    }
  }
  await import('@/vendor/jsqr.js');
  const jsQR = (self as unknown as { jsQR: (d: Uint8ClampedArray, w: number, h: number, o?: object) => { data: string } | null }).jsQR;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return async (src, w, h) => {
    // 640 px de large suffisent pour un QR qui remplit le viseur, et gardent le décodage rapide.
    const k = Math.min(1, 640 / w);
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}

/** Le petit bouton rond de l'accueil, à côté de la cloche. */
export function ScanCardButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="h12-bell h12-scan" aria-label={t('Scanner une carte de fidélité')} onClick={() => setOpen(true)}>
        <I icon={ICONE.scannerCarte} size={20} strokeWidth={1.8} />
      </button>
      {/* Rendu À LA RACINE de la page (11 déc. 2026) : dans l'en-tête de l'accueil, qui a sa propre couche
          d'affichage (`isolation`), le lien, « Demain » et la barre du bas passaient par-dessus le scanner. */}
      {open && createPortal(<CardScanner onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

export function CardScanner({ onClose }: { onClose: () => void }) {
  const { api } = useApi();
  const video = useRef<HTMLVideoElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const flux = useRef<MediaStream | null>(null);
  const occupe = useRef(false);
  const photo = useRef<HTMLInputElement | null>(null);
  const [etat, setEtat] = useState<'demarrage' | 'vise' | 'trouve' | 'sans-camera'>('demarrage');
  const [saisie, setSaisie] = useState(false);
  const [numero, setNumero] = useState('');
  const [nom, setNom] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [lampe, setLampe] = useState<boolean | null>(null);
  const [carte, setCarte] = useState<Comptoir | null>(null);
  const lire = useRef<Lecteur | null>(null);

  const arreter = useCallback(() => {
    flux.current?.getTracks().forEach((tr) => tr.stop());
    flux.current = null;
  }, []);

  /** Un numéro lu ou saisi : la fiche de la cliente, ou un message et on reprend. */
  const ouvrir = useCallback(
    async (serie: string) => {
      occupe.current = true;
      try {
        const r = await api.pro.walletScan(serie);
        setNom(r.name);
        setEtat('trouve');
        try {
          navigator.vibrate?.([16, 50, 16]);
        } catch {
          /* pas de vibreur */
        }
        // La carte reconnue ouvre le PASSAGE (12 déc. 2026) : progression, cadeau, rendez-vous du jour, valider.
        window.setTimeout(() => {
          arreter();
          setSaisie(false);
          setCarte(r);
        }, 650);
      } catch {
        setMsg(t('Carte inconnue ou d’un autre salon.'));
        window.setTimeout(() => {
          setMsg(null);
          occupe.current = false;
        }, 1800);
      }
    },
    [api, arreter],
  );

  const texteLu = useCallback(
    (texte: string | null) => {
      if (!texte || occupe.current) return;
      const serie = numeroDe(texte);
      if (serie) return void ouvrir(serie);
      occupe.current = true;
      setMsg(t('Ce QR code n’est pas une carte Salon DZ.'));
      window.setTimeout(() => {
        setMsg(null);
        occupe.current = false;
      }, 1800);
    },
    [ouvrir],
  );

  // Caméra arrière + boucle de lecture (≈ 6 images par seconde).
  useEffect(() => {
    if (saisie || carte) return;
    let fini = false;
    let minuterie = 0;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('pas de caméra');
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (fini) return s.getTracks().forEach((tr) => tr.stop());
        flux.current = s;
        const v = video.current!;
        v.srcObject = s;
        await v.play();
        const piste = s.getVideoTracks()[0];
        const caps = (piste?.getCapabilities?.() ?? {}) as { torch?: boolean };
        if (caps.torch) setLampe(false);
        lire.current = await lecteur(canvas.current!);
        setEtat('vise');
        const tour = async () => {
          if (fini) return;
          if (!occupe.current && v.readyState >= 2 && v.videoWidth) {
            try {
              texteLu(await lire.current!(v, v.videoWidth, v.videoHeight));
            } catch {
              /* image illisible : on continue */
            }
          }
          minuterie = window.setTimeout(() => void tour(), 160);
        };
        void tour();
      } catch {
        if (!fini) setEtat('sans-camera');
      }
    })();
    return () => {
      fini = true;
      window.clearTimeout(minuterie);
      arreter();
    };
  }, [saisie, carte, arreter, texteLu]);

  // La page derrière ne défile plus tant que le scanner est ouvert.
  useEffect(() => {
    document.documentElement.classList.add('scn-ouvert');
    return () => document.documentElement.classList.remove('scn-ouvert');
  }, []);

  // Échap ferme.
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);

  const basculerLampe = async () => {
    const piste = flux.current?.getVideoTracks()[0];
    if (!piste || lampe === null) return;
    try {
      await piste.applyConstraints({ advanced: [{ torch: !lampe } as MediaTrackConstraintSet] });
      setLampe(!lampe);
    } catch {
      setLampe(null);
    }
  };

  /** Secours : une photo du QR code (appareil photo du téléphone ou image). */
  const depuisPhoto = async (f: File | undefined) => {
    if (!f) return;
    try {
      const img = await createImageBitmap(f);
      const l = lire.current ?? (await lecteur(canvas.current!));
      const texte = await l(img, img.width, img.height);
      if (!texte) setMsg(t('Aucun QR code lisible sur la photo.'));
      else texteLu(texte);
    } catch {
      setMsg(t('Aucun QR code lisible sur la photo.'));
    }
  };

  /** Rescanner : on revient à la caméra, prêt pour la cliente suivante. */
  const rescanner = () => {
    setCarte(null);
    setNom('');
    setMsg(null);
    setEtat('demarrage');
    occupe.current = false;
  };

  if (carte) return <ComptoirSheet carte={carte} onClose={onClose} onRescan={rescanner} />;

  if (saisie) {
    const serie = numeroDe(numero);
    return (
      <>
        <Dim onClose={() => setSaisie(false)} />
        <BottomSheet modal>
          <div className="h1 !text-[1.429rem]">{t('Numéro de la carte')}</div>
          <Input
            lg
            className="mono uppercase tracking-[0.08em]"
            value={numero}
            onChange={(e) => setNumero(formater(e.target.value))}
            placeholder="KY99 8KAB XQ6R"
            aria-label={t('Numéro de la carte')}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            dir="ltr"
          />
          {msg && (
            <p className="text-[1rem] text-danger" role="alert">
              {msg}
            </p>
          )}
          <Button icon={ICONE.fiche} disabled={!serie} onClick={() => serie && void ouvrir(serie)}>
            {t('Ouvrir la fiche')}
          </Button>
          <Button icon={ICONE.scannerCarte} variant="g" onClick={() => setSaisie(false)}>
            {t('Scanner')}
          </Button>
        </BottomSheet>
      </>
    );
  }

  return (
    <div className={`scn${etat === 'trouve' ? ' ok' : ''}${etat === 'sans-camera' ? ' noir' : ''}`} role="dialog" aria-modal="true" aria-label={t('Scanner une carte de fidélité')}>
      <video ref={video} className="scn-v" playsInline muted aria-hidden />
      <canvas ref={canvas} hidden />

      <div className="scn-cadre" aria-hidden>
        <i className="c1" />
        <i className="c2" />
        <i className="c3" />
        <i className="c4" />
        {etat === 'trouve' && (
          <span className="scn-trouve">
            <Check size={18} strokeWidth={3} />
            {nom || t('Carte reconnue')}
          </span>
        )}
      </div>

      <div className="scn-hd">
        <button type="button" className="scn-rond" aria-label={t('Fermer')} onClick={onClose}>
          <X size={20} strokeWidth={2} />
        </button>
        <b>{t('Scanner une carte')}</b>
        {lampe !== null ? (
          <button type="button" className={`scn-rond${lampe ? ' on' : ''}`} aria-label={t('Lampe')} aria-pressed={lampe} onClick={() => void basculerLampe()}>
            <I icon={ICONE.lampe} size={19} strokeWidth={1.9} />
          </button>
        ) : (
          <span className="scn-rond vide" aria-hidden />
        )}
      </div>

      <p className="scn-aide" role="status">
        {msg ??
          (etat === 'trouve'
            ? t('Ouverture de la fiche…')
            : etat === 'sans-camera'
              ? t('Caméra indisponible')
              : etat === 'demarrage'
                ? t('Ouverture de la caméra…')
                : t('Visez le QR code de la carte'))}
      </p>

      <div className="scn-bas">
        {etat === 'sans-camera' && (
          <button type="button" className="scn-pil blanc" onClick={() => photo.current?.click()}>
            <I icon={ICONE.photoQr} size={18} strokeWidth={1.9} /> {t('Photo du QR code')}
          </button>
        )}
        <button type="button" className="scn-pil" onClick={() => setSaisie(true)}>
          <I icon={ICONE.saisirNumero} size={18} strokeWidth={1.9} /> {t('Saisir le numéro')}
        </button>
        <input ref={photo} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void depuisPhoto(e.target.files?.[0])} />
      </div>
    </div>
  );
}
