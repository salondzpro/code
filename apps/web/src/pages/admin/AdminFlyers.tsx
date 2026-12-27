/**
 * ADMINISTRATION — FLYERS SUIVIS UN PAR UN (27 déc. 2026, demande du propriétaire : « tracer chaque flyer,
 * comme Uber Eats, et savoir quelles zones intéressent les pros »).
 *
 * Entonnoir imprimés → donnés → scannés → pros inscrites → salons en ligne → 1er rendez-vous, carte des
 * flyers donnés (couleur = où en est la pro), classement des zones et des distributeurs, puis les lots :
 * fichier imprimeur (un QR et un numéro par flyer), lien terrain du distributeur, flyers un par un avec
 * rattachement à la main. Données : `GET /v1/admin/flyers` (`lib/flyers.ts`).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Download, Link2, MapPin, Plus, ScanLine, Store, UserPlus } from 'lucide-react';
import type * as Leaflet from 'leaflet';
import { useApi, type AdminFlyers as Donnees, type FlyerEntonnoir, type FlyerLot } from '@salondz/api-client';
import { WILAYA_BY_CODE } from '@salondz/constants';
import { ErrorMessage, errorText } from '@/components/ErrorMessage';
import { Fenetre } from '@/components/Fenetre';
import { WilayaPicker } from '@/components/WilayaPicker';
import { Button, Field, I, Input, Segmented, Skeleton } from '@/components/ui';
import { fichierImprimeur, numeroFlyer, qrSvg } from '@/lib/flyerPdf';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

const entier = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)} %` : '—');
const lieuDe = (x: { wilayaCode: number | null; commune: string | null; zone: string | null }) =>
  [x.zone, x.commune, x.wilayaCode ? WILAYA_BY_CODE.get(x.wilayaCode)?.name : null].filter(Boolean).join(', ') || t('Zone non précisée');

const ETAPES: { k: keyof FlyerEntonnoir; l: string }[] = [
  { k: 'imprimes', l: 'Imprimés' },
  { k: 'distribues', l: 'Donnés' },
  { k: 'scannes', l: 'Scannés' },
  { k: 'inscrits', l: 'Pros inscrites' },
  { k: 'enLigne', l: 'Salons en ligne' },
  { k: 'actifs', l: '1er rendez-vous' },
];

/** Entonnoir : chaque étape, sa barre et le passage depuis l'étape précédente. */
function Entonnoir({ e }: { e: FlyerEntonnoir }) {
  const max = Math.max(1, e.imprimes);
  return (
    <ol className="adx-fl-ent">
      {ETAPES.map((s, i) => {
        const v = e[s.k];
        const avant = i ? e[ETAPES[i - 1]!.k] : null;
        return (
          <li key={s.k} className={v === 0 ? 'zero' : ''}>
            <span className="adx-fl-ent-l">{t(s.l)}</span>
            <span className="adx-fl-ent-b" aria-hidden>
              <i className={s.k === 'actifs' || s.k === 'enLigne' ? 'ok' : ''} style={{ width: `${(v / max) * 100}%` }} />
            </span>
            <b dir="ltr">{entier(v)}</b>
            <span className="adx-fl-ent-p" dir="ltr">
              {avant !== null ? pct(v, avant) : ''}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ------------------------------------------------------------------ carte (Leaflet chargé à la demande)
type LeafletModule = typeof Leaflet;
let chargeL: Promise<LeafletModule> | null = null;
const leaflet = () =>
  (chargeL ??= Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([m]) => ((m as { default?: LeafletModule }).default ?? m) as LeafletModule));

const COULEUR: Record<Donnees['lieux'][number]['etat'], { v: string; l: string }> = {
  distribue: { v: '--color-muted', l: 'Donné' },
  scanne: { v: '--color-ink', l: 'Scanné' },
  inscrit: { v: '--color-pending-fg', l: 'Pro inscrite' },
  actif: { v: '--color-ok-fg', l: 'Reçoit des rendez-vous' },
};

/** Un rond par boutique ou salon : taille = flyers laissés, couleur = meilleur résultat ;
 *  cercle en pointillés = rayon d'impact (salon inscrit le plus éloigné grâce à ce lieu). */
function Carte({ points }: { points: Donnees['lieux'] }) {
  const el = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let carte: Leaflet.Map | null = null;
    let vivant = true;
    void leaflet().then((L) => {
      if (!vivant || !el.current) return;
      const css = getComputedStyle(document.documentElement);
      carte = L.map(el.current, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'map-tiles' }).addTo(carte);
      const ordre = ['distribue', 'scanne', 'inscrit', 'actif'] as const;
      const tries = [...points].sort((a, b) => ordre.indexOf(a.etat) - ordre.indexOf(b.etat));
      for (const p of tries) {
        const c = css.getPropertyValue(COULEUR[p.etat].v).trim() || '#2f2c28';
        if (p.rayonKm) L.circle([p.lat, p.lng], { radius: p.rayonKm * 1000, color: c, weight: 1.5, dashArray: '4 5', fill: false }).addTo(carte);
        L.circleMarker([p.lat, p.lng], { radius: Math.min(18, 5 + Math.sqrt(p.distribues) * 1.2), color: '#fff', weight: 2, fillColor: c, fillOpacity: 1 })
          .bindTooltip(
            [
              p.salon || t('Lieu non noté'),
              t('{n} flyers', { n: p.distribues }),
              t('{n} scannés', { n: p.scannes }),
              p.inscrits ? t('{n} pros inscrites', { n: p.inscrits }) : null,
              p.rayonKm ? t('rayon {k} km', { k: p.rayonKm }) : null,
            ]
              .filter(Boolean)
              .join(' · '),
          )
          .addTo(carte);
      }
      if (points.length) carte.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])).pad(0.2), { maxZoom: 15 });
      else carte.setView([36.75, 3.06], 11);
    });
    return () => {
      vivant = false;
      carte?.remove();
    };
  }, [points]);
  return (
    <section className="adx-card adx-fl-carte">
      <div className="adx-ch">
        <h2>{t('Carte des flyers donnés')}</h2>
      </div>
      <div ref={el} className="adx-fl-map" />
      <ul className="adx-fl-leg">
        {(Object.keys(COULEUR) as (keyof typeof COULEUR)[]).map((k) => (
          <li key={k}>
            <i style={{ background: `var(${COULEUR[k].v})` }} aria-hidden />
            {t(COULEUR[k].l)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Classement (zones ou distributeurs) : la meilleure ligne en tête, les lignes à zéro pâlies. */
function Classement({ titre, lignes }: { titre: string; lignes: { cle: string; nom: string; sous?: string | null; e: FlyerEntonnoir }[] }) {
  if (!lignes.length) return null;
  return (
    <section className="adx-card">
      <div className="adx-ch">
        <h2>{titre}</h2>
      </div>
      <div className="adx-fl-tab" role="table">
        <div className="adx-fl-tr th" role="row">
          <span role="columnheader" />
          <span role="columnheader">{t('Donnés')}</span>
          <span role="columnheader">{t('Scannés')}</span>
          <span role="columnheader">{t('Inscrites')}</span>
          <span role="columnheader">{t('1er RDV')}</span>
        </div>
        {lignes.map((l) => (
          <div key={l.cle} className={`adx-fl-tr${l.e.scannes === 0 && l.e.inscrits === 0 ? ' zero' : ''}`} role="row">
            <span role="cell" className="adx-fl-nom">
              <b>{l.nom}</b>
              {l.sous && <small>{l.sous}</small>}
            </span>
            <span role="cell" dir="ltr">
              {entier(l.e.distribues)}
            </span>
            <span role="cell" dir="ltr">
              {entier(l.e.scannes)}
              <small>{pct(l.e.scannes, l.e.distribues || l.e.imprimes)}</small>
            </span>
            <span role="cell" dir="ltr">
              {entier(l.e.inscrits)}
            </span>
            <span role="cell" dir="ltr" className={l.e.actifs ? 'ok' : ''}>
              {entier(l.e.actifs)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ un lot
function Lot({ l, code }: { l: FlyerLot; code: string }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [avance, setAvance] = useState<number | null>(null);
  const [copie, setCopie] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lien = `${window.location.origin}/terrain/${l.terrainToken}`;
  /** Ce qu'on envoie au distributeur : le lien et son code d'accès, demandé une fois sur son téléphone. */
  const message = `${lien}\n${t('Code : {c}', { c: code })}`;

  const imprimer = async () => {
    setErr(null);
    setAvance(0);
    try {
      const d = await api.admin.flyerImpression(l.id);
      const blob = await fichierImprimeur(d, (f, n) => setAvance(Math.round((f / Math.max(1, n)) * 100)));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `SalonDZ-flyers-lot-${l.numero}-${l.modele}-${l.quantite}ex-A6-fond-perdu.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setAvance(null);
    }
  };
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 1800);
    } catch {
      window.prompt(t('Lien terrain'), message);
    }
  };

  return (
    <section className="adx-card adx-fl-lot">
      <div className="adx-fl-lot-hd">
        <span className="adx-fl-num" dir="ltr">
          {l.numero}
        </span>
        <span className="min-w-0 flex-1">
          <b>
            {l.modele === 'hommes' ? t('Hommes') : t('Femmes')} · {t('{n} flyers', { n: entier(l.quantite) })}
          </b>
          <small>
            {lieuDe(l)}
            {l.distributeurNom ? ` · ${l.distributeurNom}` : ''}
          </small>
        </span>
      </div>
      <Entonnoir e={l.entonnoir} />
      {err && <p className="adx-pub-al">{err}</p>}
      <div className="adx-pub-bt adx-fl-bt">
        <button type="button" className="adx-pub-btn p" onClick={() => void imprimer()} disabled={avance !== null}>
          <I icon={Download} size={16} />
          {avance !== null ? t('Préparation… {p} %', { p: avance }) : t('Fichier imprimeur')}
        </button>
        <button type="button" className="adx-pub-btn s" onClick={() => void copier()}>
          <I icon={copie ? Check : Link2} size={16} />
          {copie ? t('Lien copié') : t('Lien terrain')}
        </button>
        <button type="button" className="adx-pub-btn s" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}>
          <I icon={ChevronDown} size={16} className={ouvert ? 'rotate-180' : ''} />
          {t('Flyers un par un')}
        </button>
      </div>
      {ouvert && <Flyers lotId={l.id} numero={l.numero} onChange={() => void qc.invalidateQueries({ queryKey: ['admin', 'flyers'] })} />}
    </section>
  );
}

type Filtre = 'tous' | 'donnes' | 'scannes' | 'inscrits';
function Flyers({ lotId, numero, onChange }: { lotId: string; numero: number; onChange: () => void }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'flyers', lotId], queryFn: () => api.admin.flyerLot(lotId) });
  const [filtre, setFiltre] = useState<Filtre>('scannes');
  const [lier, setLier] = useState<string | null>(null);
  const [cible, setCible] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  if (q.isError) return <ErrorMessage error={q.error} retry={() => void q.refetch()} />;
  if (q.isPending) return <Skeleton className="mt-3 h-[8rem] w-full !rounded-[12px]" />;
  const tous = q.data.flyers;
  const liste = tous
    .filter((f) => (filtre === 'tous' ? true : filtre === 'donnes' ? !!f.distribueAt : filtre === 'scannes' ? f.scans > 0 : !!f.pro))
    .slice(0, 300);
  const valider = async (code: string, valeur: string | null) => {
    setEnvoi(true);
    setErr(null);
    try {
      await api.admin.flyerLier(code, valeur);
      setLier(null);
      setCible('');
      await qc.invalidateQueries({ queryKey: ['admin', 'flyers', lotId] });
      onChange();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <div className="adx-fl-fly">
      <Segmented
        label={t('Flyers')}
        value={filtre}
        onChange={setFiltre}
        options={[
          { value: 'scannes', label: t('Scannés') },
          { value: 'inscrits', label: t('Inscrites') },
          { value: 'donnes', label: t('Donnés') },
          { value: 'tous', label: t('Tous') },
        ]}
      />
      {liste.length === 0 && <p className="adx-vide">{t('Aucun flyer')}</p>}
      <ul>
        {liste.map((f) => (
          <li key={f.code}>
            <span className="adx-fl-qr" aria-hidden dangerouslySetInnerHTML={{ __html: qrSvg(f.code) }} />
            <span className="min-w-0 flex-1">
              <b dir="ltr">N° {numeroFlyer(numero, f.numero)}</b>
              <small>
                {f.pro
                  ? `${f.pro.salon ?? f.pro.nom}${f.pro.actif ? ` · ${t('1er RDV reçu')}` : f.pro.enLigne ? ` · ${t('en ligne')}` : ''}`
                  : f.scans > 0
                    ? t('Scanné {n} fois', { n: f.scans })
                    : f.distribueAt
                      ? (f.distribueSalon ?? t('Donné'))
                      : t('Pas encore donné')}
              </small>
            </span>
            {f.pro ? (
              <span className={`adx-st ${f.pro.actif ? 'ok' : ''}`}>
                <I icon={f.pro.actif ? Check : f.pro.enLigne ? Store : UserPlus} size={12} />
                {f.pro.actif ? t('Active') : f.pro.enLigne ? t('En ligne') : t('Inscrite')}
              </span>
            ) : f.scans > 0 ? (
              <button type="button" className="adx-lk" onClick={() => setLier(lier === f.code ? null : f.code)}>
                <I icon={UserPlus} size={14} /> {t('Rattacher')}
              </button>
            ) : f.gps ? (
              <I icon={MapPin} size={14} className="text-muted" />
            ) : null}
            {lier === f.code && (
              <div className="adx-fl-lier">
                <Input value={cible} onChange={(e) => setCible(e.target.value)} placeholder={t('E-mail du pro ou nom exact du salon')} autoComplete="off" />
                {err && <p className="text-danger">{err}</p>}
                <Button sm icon={ICONE.valider} loading={envoi} disabled={cible.trim().length < 3} onClick={() => void valider(f.code, cible)}>
                  {t('Rattacher')}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ nouveau lot
const QUANTITES = [100, 250, 500, 1000];
function NouveauLot({ onClose }: { onClose: () => void }) {
  const { api } = useApi();
  const qc = useQueryClient();
  const [modele, setModele] = useState<'hommes' | 'femmes'>('hommes');
  const [quantite, setQuantite] = useState('500');
  const [wilaya, setWilaya] = useState<number | null>(16);
  const [commune, setCommune] = useState('');
  const [zone, setZone] = useState('');
  const [nom, setNom] = useState('');
  const [tel, setTel] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = Number(quantite);
  const creer = async (fermer: () => void) => {
    setEnvoi(true);
    setErr(null);
    try {
      await api.admin.flyerCreerLot({ modele, quantite: n, wilayaCode: wilaya, commune: commune.trim() || null, zone: zone.trim() || null, distributeurNom: nom.trim() || null, distributeurTel: tel.trim() || null });
      await qc.invalidateQueries({ queryKey: ['admin', 'flyers'] });
      fermer();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <Fenetre label={t('Nouveau lot de flyers')} onClose={onClose} className="adx-fl-fen">
      {(fermer) => (
        <div className="adx-fl-form">
          <h2>{t('Nouveau lot de flyers')}</h2>
          <Segmented
            label={t('Modèle')}
            value={modele}
            onChange={setModele}
            options={[
              { value: 'hommes', label: t('Hommes') },
              { value: 'femmes', label: t('Femmes') },
            ]}
          />
          <Field label={t('Quantité')} htmlFor="fl-q">
            <div className="adx-fl-qte">
              {QUANTITES.map((x) => (
                <button key={x} type="button" className={n === x ? 'on' : ''} onClick={() => setQuantite(String(x))} dir="ltr">
                  {entier(x)}
                </button>
              ))}
              <Input id="fl-q" inputMode="numeric" value={quantite} onChange={(e) => setQuantite(e.target.value.replace(/\D/g, '').slice(0, 5))} dir="ltr" />
            </div>
          </Field>
          <Field label={t('Wilaya')}>
            <WilayaPicker value={wilaya} onChange={setWilaya} />
          </Field>
          <div className="adx-fl-2">
            <Field label={t('Commune')} htmlFor="fl-c">
              <Input id="fl-c" value={commune} onChange={(e) => setCommune(e.target.value)} placeholder="Bab Ezzouar" />
            </Field>
            <Field label={t('Quartier')} htmlFor="fl-z">
              <Input id="fl-z" value={zone} onChange={(e) => setZone(e.target.value)} placeholder={t('Facultatif')} />
            </Field>
          </div>
          <div className="adx-fl-2">
            <Field label={t('Distributeur')} htmlFor="fl-n">
              <Input id="fl-n" value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" />
            </Field>
            <Field label={t('Téléphone')} htmlFor="fl-t">
              <Input id="fl-t" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} dir="ltr" autoComplete="off" />
            </Field>
          </div>
          {err && <p className="text-danger">{err}</p>}
          <Button icon={ICONE.ajouter} loading={envoi} disabled={!(n >= 1 && n <= 20000)} onClick={() => void creer(fermer)}>
            {t('Créer {n} flyers', { n: entier(n || 0) })}
          </Button>
        </div>
      )}
    </Fenetre>
  );
}

// ------------------------------------------------------------------ page
export function AdminFlyers() {
  const { api } = useApi();
  const q = useQuery({ queryKey: ['admin', 'flyers'], queryFn: () => api.admin.flyers(), staleTime: 60_000 });
  const [nouveau, setNouveau] = useState(false);
  const lieux = useMemo(
    () =>
      (q.data?.lieux ?? []).map((x) => ({
        cle: `${x.lat}|${x.lng}|${x.salon ?? ''}`,
        nom: x.salon || t('Lieu non noté'),
        sous: x.rayonKm ? t('Rayon d’impact {k} km', { k: x.rayonKm }) : null,
        e: x,
      })),
    [q.data],
  );
  const zones = useMemo(
    () => (q.data?.zones ?? []).map((z) => ({ cle: lieuDe(z), nom: lieuDe(z), e: z })),
    [q.data],
  );
  const distri = useMemo(() => (q.data?.distributeurs ?? []).map((d) => ({ cle: d.nom, nom: d.nom, sous: d.tel, e: d })), [q.data]);

  if (q.isError)
    return (
      <div className="adx-page">
        <ErrorMessage error={q.error} retry={() => void q.refetch()} />
      </div>
    );
  if (q.isPending)
    return (
      <div className="adx-page">
        <Skeleton className="h-[12rem] w-full !rounded-[var(--radius-card)]" />
        <Skeleton className="h-[20rem] w-full !rounded-[var(--radius-card)]" />
      </div>
    );
  const d = q.data;
  return (
    <div className="adx-page adx-fl">
      <header className="adx-hd">
        <h1>{t('Flyers')}</h1>
        <button type="button" className="adx-fl-new" onClick={() => setNouveau(true)}>
          <I icon={Plus} size={16} />
          {t('Nouveau lot')}
        </button>
      </header>

      {d.lots.length === 0 ? (
        <section className="adx-card adx-fl-vide">
          <I icon={ScanLine} size={28} />
          <b>{t('Aucun lot de flyers')}</b>
          <Button auto icon={ICONE.ajouter} onClick={() => setNouveau(true)}>
            {t('Créer un lot')}
          </Button>
        </section>
      ) : (
        <>
          <section className="adx-card adx-fl-tot">
            <Entonnoir e={d.total} />
          </section>
          <Carte points={d.lieux} />
          <div className="adx-fl-g2">
            <Classement titre={t('Boutiques et salons')} lignes={lieux} />
            <Classement titre={t('Zones')} lignes={zones} />
            <Classement titre={t('Distributeurs')} lignes={distri} />
          </div>
          <h2 className="adx-pub-h">{t('Lots')}</h2>
          {d.lots.map((l) => (
            <Lot key={l.id} l={l} code={d.codeTerrain} />
          ))}
        </>
      )}
      {nouveau && <NouveauLot onClose={() => setNouveau(false)} />}
    </div>
  );
}
