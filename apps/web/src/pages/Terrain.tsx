/**
 * PAGE TERRAIN DES DISTRIBUTEURS DE FLYERS (27 déc. 2026, demande du propriétaire, « comme Uber Eats »).
 *
 * `salondz.com/terrain/<jeton>` : lien personnel d'un lot, ouvert sur le téléphone du distributeur, SANS
 * compte. Il scanne le QR du premier flyer (ou tape son numéro « 7-0123 »), choisit combien il en laisse (1 à un barbier, 200 à une grande boutique), note la boutique,
 * touche « Donné » : heure et position GPS sont enregistrées. L'administration voit alors, zone par zone,
 * qui a scanné, qui s'est inscrite, qui reçoit des rendez-vous.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, LocateFixed, MapPinOff, X } from 'lucide-react';
import { useApi } from '@salondz/api-client';
import { WILAYA_BY_CODE } from '@salondz/constants';
import { BottomSheet, Button, Dim, Field, I, Input, Skeleton } from '@/components/ui';
import { Wordmark } from '@/components/Wordmark';
import { ErrorMessage, errorText } from '@/components/ErrorMessage';
import { lecteur, type Lecteur } from '@/components/CardScanner';
import { ICONE } from '@/lib/actionIcons';
import { numeroFlyer } from '@/lib/flyerPdf';
import { t } from '@/i18n';
import '@/styles/terrain.css';

const CODE = /\/f\/([2-9A-HJ-NP-Za-hj-np-z]{6})\b/;

type Pos = { lat: number; lng: number; precision: number };

/** Position EXACTE de la boutique : GPS frais (jamais une position gardée), 12 s au plus ;
 *  sans GPS, le flyer est quand même enregistré. Demandée dès l'ouverture de la fenêtre. */
function position(): Promise<Pos | null> {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) }),
      () => ok(null),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  });
}

/** Nombre de flyers laissés : 1 à un barbier, un paquet à une boutique de cosmétiques. */
const PAQUETS = [1, 10, 30, 50, 100, 200];

const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' });

type Choix = { code?: string; numero?: number; libelle: string };

function Camera({ onLu, onClose }: { onLu: (texte: string) => boolean; onClose: () => void }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [etat, setEtat] = useState<'demarrage' | 'vise' | 'sans-camera'>('demarrage');
  const [msg, setMsg] = useState<string | null>(null);
  const occupe = useRef(false);

  useEffect(() => {
    let fini = false;
    let minuterie = 0;
    let flux: MediaStream | null = null;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('pas de caméra');
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (fini) return flux.getTracks().forEach((tr) => tr.stop());
        const v = video.current!;
        v.srcObject = flux;
        await v.play();
        const lire: Lecteur = await lecteur(canvas.current!);
        setEtat('vise');
        const tour = async () => {
          if (fini) return;
          if (!occupe.current && v.readyState >= 2 && v.videoWidth) {
            const texte = await lire(v, v.videoWidth, v.videoHeight).catch(() => null);
            if (texte && !onLu(texte)) {
              occupe.current = true;
              setMsg(t('Ce QR n’est pas un flyer Salon DZ.'));
              window.setTimeout(() => {
                setMsg(null);
                occupe.current = false;
              }, 1600);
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
      flux?.getTracks().forEach((tr) => tr.stop());
    };
  }, [onLu]);

  return (
    <div className={`scn${etat === 'sans-camera' ? ' noir' : ''}`} role="dialog" aria-modal="true" aria-label={t('Scanner un flyer')}>
      <video ref={video} className="scn-v" playsInline muted aria-hidden />
      <canvas ref={canvas} hidden />
      <div className="scn-cadre" aria-hidden>
        <i className="c1" />
        <i className="c2" />
        <i className="c3" />
        <i className="c4" />
      </div>
      <div className="scn-hd">
        <button type="button" className="scn-rond" aria-label={t('Fermer')} onClick={onClose}>
          <X size={20} strokeWidth={2} />
        </button>
        <b>{t('Scanner un flyer')}</b>
        <span className="scn-rond vide" aria-hidden />
      </div>
      <p className="scn-aide" role="status">
        {msg ?? (etat === 'sans-camera' ? t('Caméra indisponible') : etat === 'demarrage' ? t('Ouverture de la caméra…') : t('Visez le QR du flyer'))}
      </p>
    </div>
  );
}

export function Terrain() {
  const { jeton = '' } = useParams();
  const { api } = useApi();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['terrain', jeton], queryFn: () => api.terrain.lot(jeton), staleTime: 30_000 });
  const [camera, setCamera] = useState(false);
  const [saisie, setSaisie] = useState(false);
  const [numero, setNumero] = useState('');
  const [choix, setChoix] = useState<Choix | null>(null);
  const [salon, setSalon] = useState('');
  const [nombre, setNombre] = useState(1);
  const [ici, setIci] = useState<Pos | null | 'cherche'>(null);
  const attente = useRef<Promise<Pos | null> | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const lot = q.data?.lot;

  // La fenêtre s'ouvre : on cherche la position pendant que le distributeur tape le nom de la boutique.
  useEffect(() => {
    if (!choix) return;
    setIci('cherche');
    const p = position();
    attente.current = p;
    void p.then((x) => {
      if (attente.current === p) setIci(x);
    });
  }, [choix]);

  const lu = useCallback(
    (texte: string) => {
      const m = texte.match(CODE);
      if (!m) return false;
      setCamera(false);
      setChoix({ code: m[1]!.toUpperCase(), libelle: t('Flyer scanné') });
      return true;
    },
    [],
  );

  /** « 7-0123 », « 0123 » ou « 123 » : le numéro dans le lot. */
  const tape = () => {
    const brut = numero.replace(/\s/g, '');
    const m = brut.match(/^(?:(\d+)-)?(\d{1,5})$/);
    if (!m || !lot || (m[1] && Number(m[1]) !== lot.numero)) return setErreur(t('Numéro inconnu dans ce lot.'));
    const n = Number(m[2]);
    if (n < 1 || n > lot.quantite) return setErreur(t('Numéro inconnu dans ce lot.'));
    setErreur(null);
    setSaisie(false);
    setChoix({ numero: n, libelle: `N° ${numeroFlyer(lot.numero, n)}` });
  };

  const donner = async () => {
    if (!choix) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const pos = (await attente.current) ?? null;
      const r = await api.terrain.distribuer(jeton, {
        code: choix.code,
        numero: choix.numero,
        quantite: nombre,
        salon: salon.trim() || null,
        lat: pos?.lat ?? null,
        lng: pos?.lng ?? null,
      });
      try {
        navigator.vibrate?.([16, 50, 16]);
      } catch {
        /* pas de vibreur */
      }
      setFait(r.jusqua > r.numero ? t('{n} flyers', { n: r.nombre }) : `N° ${numeroFlyer(lot!.numero, r.numero)}`);
      window.setTimeout(() => setFait(null), 2400);
      setChoix(null);
      setSalon('');
      setNumero('');
      setNombre(1);
      void qc.invalidateQueries({ queryKey: ['terrain', jeton] });
    } catch (e) {
      setErreur(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };

  if (q.isError)
    return (
      <main className="ft">
        <ErrorMessage error={q.error} retry={() => void q.refetch()} />
      </main>
    );
  if (q.isPending || !lot)
    return (
      <main className="ft">
        <Skeleton className="h-[10rem] w-full !rounded-[var(--radius-card)]" />
      </main>
    );
  const d = q.data;
  const part = Math.min(100, (d.distribues / Math.max(1, lot.quantite)) * 100);
  const lieu = [lot.zone, lot.commune, lot.wilayaCode ? WILAYA_BY_CODE.get(lot.wilayaCode)?.name : null].filter(Boolean).join(', ');

  return (
    <main className="ft">
      <header className="ft-hd">
        <Wordmark pro size={1.1} />
        <span>{t('Lot {n}', { n: lot.numero })}</span>
      </header>

      <section className="ft-card ft-compte">
        <p className="ft-sur">
          {lot.modele === 'hommes' ? t('Flyers hommes') : t('Flyers femmes')}
          {lieu ? ` · ${lieu}` : ''}
        </p>
        <div className="ft-gros">
          <b>{d.distribues}</b>
          <span>/ {lot.quantite} {t('donnés')}</span>
        </div>
        <div className="ft-bar" aria-hidden>
          <i style={{ width: `${part}%` }} />
        </div>
        <p className="ft-scan">
          <I icon={Check} size={14} />
          {t('{n} scannés par des pros', { n: d.scannes })}
        </p>
      </section>

      <div className="ft-actions">
        <Button icon={ICONE.scannerCarte} onClick={() => setCamera(true)}>
          {t('Scanner un flyer')}
        </Button>
        <Button icon={ICONE.saisirNumero} variant="g" onClick={() => setSaisie(true)}>
          {t('Saisir le numéro')}
        </Button>
      </div>

      {d.derniers.length > 0 && (
        <section className="ft-card">
          <h2 className="ft-h">{t('Derniers flyers donnés')}</h2>
          <ul className="ft-liste">
            {d.derniers.map((x) => (
              <li key={x.numero}>
                <span className="ft-num" dir="ltr">
                  {numeroFlyer(lot.numero, x.numero)}
                  {x.nombre > 1 && <small> ×{x.nombre}</small>}
                </span>
                <span className="ft-salon">{x.salon || t('Lieu non noté')}</span>
                {x.scannes > 0 ? (
                  <span className="ft-ok">
                    <I icon={Check} size={12} />
                    {x.nombre > 1 ? t('{n} scannés', { n: x.scannes }) : t('Scanné')}
                  </span>
                ) : (
                  <span className="ft-heure">{heure(x.at)}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {fait && (
        <div className="toast" role="status">
          <I icon={Check} size={16} /> {t('{n} enregistré', { n: fait })}
        </div>
      )}

      {camera && <Camera onLu={lu} onClose={() => setCamera(false)} />}

      {saisie && (
        <>
          <Dim onClose={() => setSaisie(false)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Numéro du flyer')}</div>
            <Input
              lg
              inputMode="numeric"
              value={numero}
              onChange={(e) => setNumero(e.target.value.replace(/[^\d-]/g, '').slice(0, 10))}
              placeholder={`${lot.numero}-0001`}
              aria-label={t('Numéro du flyer')}
              dir="ltr"
            />
            {erreur && (
              <p className="text-[1rem] text-danger" role="alert">
                {erreur}
              </p>
            )}
            <Button icon={ICONE.continuer} disabled={!numero} onClick={tape}>
              {t('Continuer')}
            </Button>
          </BottomSheet>
        </>
      )}

      {choix && (
        <>
          <Dim onClose={() => setChoix(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{choix.libelle}</div>
            <div className="dp-presets" role="radiogroup" aria-label={t('Nombre de flyers')}>
              {PAQUETS.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={nombre === n} className={`dp-tile${nombre === n ? ' on' : ''}`} onClick={() => setNombre(n)}>
                  <b>{n}</b>
                  <small>{n > 1 ? t('flyers') : t('flyer')}</small>
                </button>
              ))}
            </div>
            {nombre > 1 && choix.numero && lot && (
              <p className="ft-plage" dir="ltr">
                {numeroFlyer(lot.numero, choix.numero)} → {numeroFlyer(lot.numero, Math.min(lot.quantite, choix.numero + nombre - 1))}
              </p>
            )}
            <Field label={t('Boutique ou salon')} htmlFor="ft-salon">
              <Input id="ft-salon" value={salon} onChange={(e) => setSalon(e.target.value.slice(0, 80))} placeholder={t('Ex. Cosmétiques El Yasmine')} autoComplete="off" />
            </Field>
            <p className={`ft-gps${ici && ici !== 'cherche' ? ' ok' : ''}`}>
              <I icon={ici === 'cherche' ? LocateFixed : ici ? Check : MapPinOff} size={14} />
              {ici === 'cherche'
                ? t('Position en cours…')
                : ici
                  ? t('Position exacte · {m} m', { m: ici.precision })
                  : t('Position indisponible')}
            </p>
            {erreur && (
              <p className="text-[1rem] text-danger" role="alert">
                {erreur}
              </p>
            )}
            <Button icon={ICONE.valider} loading={envoi} onClick={() => void donner()}>
              {nombre > 1 ? t('{n} flyers donnés', { n: nombre }) : t('Donné')}
            </Button>
          </BottomSheet>
        </>
      )}
    </main>
  );
}
