/**
 * PAGE TERRAIN DES DISTRIBUTEURS DE FLYERS (27 déc. 2026, demande du propriétaire, « comme Uber Eats »).
 *
 * `salondz.com/terrain/<jeton>` : lien personnel d'un lot, ouvert sur le téléphone du distributeur, SANS
 * compte. Il scanne le PREMIER puis le DERNIER flyer du paquet laissé au commerce (le nombre se calcule), écrit le nom du commerçant, touche « Prendre la position » (verte quand elle est exacte),
 * touche « Donné » : heure et position GPS sont enregistrées. L'administration voit alors, zone par zone,
 * qui a scanné, qui s'est inscrite, qui reçoit des rendez-vous.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, LocateFixed, MapPinOff, X } from 'lucide-react';
import { ApiError, useApi } from '@salondz/api-client';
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

/** Position EXACTE du commerce, prise devant lui au toucher de « Prendre la position » :
 *  GPS frais (jamais une position gardée), 15 s au plus. */
function position(): Promise<Pos | null> {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) }),
      () => ok(null),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

/** Le serveur dit précisément ce qui ne va pas (« Ce flyer n’appartient pas à votre lot. ») : on le montre
 *  tel quel au lieu du « Introuvable. » générique. */
const msg = (e: unknown) => (e instanceof ApiError && e.status < 500 && e.message && !e.code.startsWith('VALIDATION') ? t(e.message) : errorText(e));

/** Au-delà de 50 m, la position est approximative (localisation précise coupée, intérieur) : à reprendre. */
const PRECISION_OK = 50;

const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' });

/** Le paquet laissé au commerce : du premier au dernier flyer (un seul si le dernier n'est pas scanné). */
type Paquet = { debut: number; fin: number | null };

function Camera({ titre, onLu, onClose }: { titre: string; onLu: (texte: string) => boolean; onClose: () => void }) {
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
    <div className={`scn${etat === 'sans-camera' ? ' noir' : ''}`} role="dialog" aria-modal="true" aria-label={titre}>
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
        <b>{titre}</b>
        <span className="scn-rond vide" aria-hidden />
      </div>
      <p className="scn-aide" role="status">
        {msg ?? (etat === 'sans-camera' ? t('Caméra indisponible') : etat === 'demarrage' ? t('Ouverture de la caméra…') : t('Visez le QR du flyer'))}
      </p>
    </div>
  );
}

/** Le code d'accès est demandé UNE fois : l'appareil le retient pour ce lien. */
const clePin = (jeton: string) => `salondz:terrain-pin:${jeton}`;
const pinGarde = (jeton: string) => {
  try {
    return localStorage.getItem(clePin(jeton)) ?? '';
  } catch {
    return '';
  }
};

/** Écran du code d'accès (lien partagé + code donné à part). */
function CodeAcces({ erreur, onCode }: { erreur: string | null; onCode: (pin: string) => void }) {
  const [pin, setPin] = useState('');
  return (
    <main className="ft">
      <header className="ft-hd">
        <Wordmark pro size={1.1} />
      </header>
      <section className="ft-card ft-code">
        <h1 className="ft-h">{t('Code d’accès')}</h1>
        <Input
          lg
          inputMode="numeric"
          autoComplete="one-time-code"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
          onKeyDown={(e) => e.key === 'Enter' && pin.length >= 4 && onCode(pin)}
          aria-label={t('Code d’accès')}
          dir="ltr"
        />
        {erreur && (
          <p className="text-[1rem] text-danger" role="alert">
            {erreur}
          </p>
        )}
        <Button icon={ICONE.continuer} disabled={pin.length < 4} onClick={() => onCode(pin)}>
          {t('Entrer')}
        </Button>
      </section>
    </main>
  );
}

/** Jeton du lot = 24 caractères (18 octets en base64url). Tout ce qui suit (un code collé avec le lien,
 * un espace, un retour à la ligne) est ignoré, et l'adresse est nettoyée. */
const JETON_LONGUEUR = 24;

export function Terrain() {
  const { jeton: brut = '' } = useParams();
  const jeton = (brut.match(/^[A-Za-z0-9_-]+/)?.[0] ?? '').slice(0, JETON_LONGUEUR);
  useEffect(() => {
    if (jeton && brut !== jeton) window.history.replaceState(window.history.state, '', `/terrain/${jeton}`);
  }, [brut, jeton]);
  const { api } = useApi();
  const qc = useQueryClient();
  const [pin, setPin] = useState(() => pinGarde(jeton));
  const q = useQuery({
    queryKey: ['terrain', jeton, pin],
    queryFn: () => api.terrain.lot(jeton, pin),
    enabled: !!pin,
    staleTime: 30_000,
    retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
  });
  // Bon code : retenu sur l'appareil. Mauvais code : effacé, l'écran du code revient.
  useEffect(() => {
    if (q.isSuccess && pin) {
      try {
        localStorage.setItem(clePin(jeton), pin);
      } catch {
        /* navigation privée */
      }
    }
  }, [q.isSuccess, pin, jeton]);
  const codeRefuse = q.error instanceof ApiError && q.error.code.startsWith('TERRAIN_CODE');
  /** Ce que la caméra ou la saisie vise : le premier flyer du paquet, ou le dernier. */
  const [camera, setCamera] = useState<'debut' | 'fin' | null>(null);
  const [saisie, setSaisie] = useState<'debut' | 'fin' | null>(null);
  const [numero, setNumero] = useState('');
  const [paquet, setPaquet] = useState<Paquet | null>(null);
  const [salon, setSalon] = useState('');
  const [ici, setIci] = useState<Pos | null | 'cherche' | 'rate'>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  /** Lecture du flyer scanné en cours (réseau). */
  const [lecture, setLecture] = useState(false);
  /** Information sans blocage : flyers déjà enregistrés. */
  const [avis, setAvis] = useState<string | null>(null);
  const lot = q.data?.lot;

  const poser = useCallback((cible: 'debut' | 'fin', n: number) => {
    setErreur(null);
    setAvis(null);
    if (cible === 'debut') {
      setPaquet({ debut: n, fin: null });
      setSalon('');
      setIci(null);
    } else setPaquet((p) => (p ? { ...p, fin: n === p.debut ? null : n } : p));
  }, []);

  const lu = useCallback(
    (texte: string) => {
      const m = texte.match(CODE);
      if (!m) return false;
      const cible = camera ?? 'debut';
      setCamera(null);
      setLecture(true);
      setErreur(null);
      api.terrain
        .flyer(jeton, m[1]!.toUpperCase(), pin)
        .then((r) => {
          poser(cible, r.numero);
          if (r.donne) setAvis(t('Le flyer {n} est déjà enregistré.', { n: numeroFlyer(lot?.numero ?? 0, r.numero) }));
        })
        .catch((e) => setErreur(msg(e)))
        .finally(() => setLecture(false));
      return true;
    },
    [api, jeton, pin, camera, poser, lot?.numero],
  );

  /** « 7-0123 », « 0123 » ou « 123 » : le numéro dans le lot. */
  const tape = () => {
    const brut = numero.replace(/\s/g, '');
    const m = brut.match(/^(?:(\d+)-)?(\d{1,5})$/);
    if (!m || !lot || (m[1] && Number(m[1]) !== lot.numero)) return setErreur(t('Numéro inconnu dans ce lot.'));
    const n = Number(m[2]);
    if (n < 1 || n > lot.quantite) return setErreur(t('Numéro inconnu dans ce lot.'));
    poser(saisie ?? 'debut', n);
    setSaisie(null);
    setNumero('');
  };

  const localiser = async () => {
    setIci('cherche');
    setIci((await position()) ?? 'rate');
  };

  const de = paquet ? Math.min(paquet.debut, paquet.fin ?? paquet.debut) : 0;
  const a = paquet ? Math.max(paquet.debut, paquet.fin ?? paquet.debut) : 0;
  const nombre = paquet ? a - de + 1 : 0;

  const donner = async () => {
    if (!paquet || !lot) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const pos = ici && typeof ici === 'object' ? ici : null;
      const r = await api.terrain.distribuer(jeton, { pin, numero: de, jusqua: a, salon: salon.trim() || null, lat: pos?.lat ?? null, lng: pos?.lng ?? null });
      try {
        navigator.vibrate?.([16, 50, 16]);
      } catch {
        /* pas de vibreur */
      }
      if (r.nombre === 0) {
        setErreur(r.jusqua > r.numero ? t('Ces flyers étaient déjà enregistrés.') : t('Ce flyer était déjà enregistré.'));
        return;
      }
      // Un seul flyer demandé : son numéro. Un paquet : le nombre RÉELLEMENT enregistré.
      setFait(r.jusqua === r.numero ? t('N° {n} enregistré', { n: numeroFlyer(lot.numero, r.numero) }) : r.nombre > 1 ? t('{n} flyers enregistrés', { n: r.nombre }) : t('1 flyer enregistré'));
      window.setTimeout(() => setFait(null), 2400);
      if (r.deja > 0) {
        setAvis(t('{n} déjà enregistrés avant : non comptés deux fois.', { n: r.deja }));
        window.setTimeout(() => setAvis(null), 5000);
      }
      setPaquet(null);
      setSalon('');
      setIci(null);
      void qc.invalidateQueries({ queryKey: ['terrain', jeton] });
    } catch (e) {
      setErreur(msg(e));
    } finally {
      setEnvoi(false);
    }
  };

  if (!pin || codeRefuse)
    return (
      <CodeAcces
        erreur={pin && codeRefuse ? errorText(q.error) : null}
        onCode={(p) => {
          try {
            localStorage.removeItem(clePin(jeton));
          } catch {
            /* rien */
          }
          if (p === pin) void q.refetch();
          else setPin(p);
        }}
      />
    );
  if (q.isError)
    return (
      <main className="ft">
        {q.error instanceof ApiError && q.error.status === 404 ? (
          <section className="ft-card ft-code">
            <h1 className="ft-h">{t('Lien terrain inconnu')}</h1>
            <p className="ft-gps">{t('Demandez à nouveau le lien du lot, sans rien ajouter derrière.')}</p>
          </section>
        ) : (
          <ErrorMessage error={q.error} retry={() => void q.refetch()} />
        )}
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
  const posPrise = ici && typeof ici === 'object';
  const posOk = posPrise && ici.precision <= PRECISION_OK;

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
        <Button icon={ICONE.scannerCarte} onClick={() => setCamera('debut')}>
          {t('Scanner le premier flyer')}
        </Button>
        <Button icon={ICONE.saisirNumero} variant="g" onClick={() => {
            setErreur(null);
            setSaisie('debut');
          }}>
          {t('Saisir le numéro')}
        </Button>
      </div>
      {lecture && (
        <p className="ft-gps" role="status">
          {t('Lecture du flyer…')}
        </p>
      )}
      {erreur && !paquet && !saisie && (
        <p className="text-[1rem] text-danger" role="alert">
          {erreur}
        </p>
      )}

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
                <span className="ft-salon">{x.salon || t('Commerce non noté')}</span>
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

      {avis && !paquet && (
        <p className="ft-gps" role="status">
          {avis}
        </p>
      )}
      {fait && (
        <div className="toast" role="status">
          <I icon={Check} size={16} /> {fait}
        </div>
      )}

      {camera && <Camera titre={camera === 'fin' ? t('Scanner le dernier flyer') : t('Scanner le premier flyer')} onLu={lu} onClose={() => setCamera(null)} />}

      {saisie && (
        <>
          <Dim onClose={() => setSaisie(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{saisie === 'fin' ? t('Numéro du dernier flyer') : t('Numéro du flyer')}</div>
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

      {paquet && !camera && !saisie && (
        <>
          <Dim onClose={() => setPaquet(null)} />
          <BottomSheet modal>
            <div className="ft-paquet">
              <div>
                <span>{t('Premier')}</span>
                <b dir="ltr">{numeroFlyer(lot.numero, de)}</b>
              </div>
              <div>
                <span>{t('Dernier')}</span>
                {paquet.fin ? (
                  <b dir="ltr">{numeroFlyer(lot.numero, a)}</b>
                ) : (
                  <span className="ft-fin">
                    <button type="button" className="ft-mini" onClick={() => setCamera('fin')} aria-label={t('Scanner le dernier flyer')}>
                      <I icon={ICONE.scannerCarte} size={18} />
                    </button>
                    <button type="button" className="ft-mini" onClick={() => {
                        setErreur(null);
                        setSaisie('fin');
                      }} aria-label={t('Saisir le numéro du dernier')}>
                      <I icon={ICONE.saisirNumero} size={18} />
                    </button>
                  </span>
                )}
              </div>
              <div className="ft-total">
                <b>{nombre}</b>
                <span>{nombre > 1 ? t('flyers') : t('flyer')}</span>
              </div>
            </div>
            <Field label={t('Nom du commerçant')} htmlFor="ft-salon">
              <Input id="ft-salon" value={salon} onChange={(e) => setSalon(e.target.value.slice(0, 80))} placeholder={t('Ex. Cosmétiques El Yasmine')} autoComplete="off" />
            </Field>
            <Button
              variant={posOk ? 'ok' : 'g'}
              icon={posOk ? Check : LocateFixed}
              loading={ici === 'cherche'}
              onClick={() => void localiser()}
            >
              {posOk
                ? t('Position exacte · {m} m', { m: ici.precision })
                : posPrise
                  ? t('Position approximative · {m} m · Reprendre', { m: ici.precision })
                  : ici === 'rate'
                    ? t('Réessayer la position')
                    : t('Prendre la position')}
            </Button>
            {posPrise && !posOk && (
              <p className="ft-gps">
                <I icon={MapPinOff} size={14} />
                {t('Mettez-vous dehors, devant la boutique, et activez la localisation précise.')}
              </p>
            )}
            {ici === 'rate' && (
              <p className="ft-gps">
                <I icon={MapPinOff} size={14} />
                {t('Position indisponible : activez la localisation.')}
              </p>
            )}
            {avis && (
              <p className="ft-gps" role="status">
                {avis}
              </p>
            )}
            {erreur && (
              <p className="text-[1rem] text-danger" role="alert">
                {erreur}
              </p>
            )}
            <Button icon={ICONE.valider} loading={envoi} disabled={!posPrise && ici !== 'rate'} onClick={() => void donner()}>
              {nombre > 1 ? t('{n} flyers donnés', { n: nombre }) : t('Donné')}
            </Button>
          </BottomSheet>
        </>
      )}
    </main>
  );
}
