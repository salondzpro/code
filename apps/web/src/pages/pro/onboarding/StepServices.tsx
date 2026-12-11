/**
 * INSCRIPTION PRO — écran 3 sur 3 : « VOTRE MÉTIER » PUIS SES PRESTATIONS (9 déc. 2026, planche validée par
 * le propriétaire, salondz.com/maquettes/votre-metier/).
 *   1) La pro choisit SON métier (tuiles du côté choisi à l'étape 2 : Pour femmes / Pour hommes).
 *   2) Seules les prestations de ce métier sont proposées : 3 de départ cochées (2 pour le maquillage),
 *      prises dans le référentiel `SERVICE_TEMPLATES` (`packages/constants/src/metiers.ts`), prix et durée
 *      modifiables ; les autres du métier repliées ; « Ajouter une prestation » pour le reste.
 *      « Autres métiers de beauté » : rien d'office, la pro écrit sa première prestation.
 *   3) RIEN N'EST CRÉÉ avant « Mettre mon salon en ligne » : c'est la confirmation de la pro. Les spécialités
 *      du salon deviennent celles des prestations cochées ; le serveur garde ses règles de publication
 *      (prestation active, horaires, membre).
 * Mesure : `metier_<id>` au choix, `salon_en_ligne` à la publication → abandon par métier.
 * Photos, description, horaires et règles se règlent plus tard, depuis l'espace pro.
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Brush, Check, Eye, Flower2, Gem, Hand, Palette, Scissors, Sparkles, X, type LucideIcon } from 'lucide-react';
import { useProSalon, useProSalonMutations, useProServiceMutations } from '@salondz/api-client';
import {
  SERVICE_TEMPLATES,
  categoriesForMarket,
  categoryLabel,
  metierPro,
  metiersPour,
  prestationsDuMetier,
  type CategoryId,
  type Market,
  type MetierPro,
} from '@salondz/constants';
import { formatDuration } from '@/lib/format';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { BottomSheet, Button, Dim, Field, I, Input } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { clearProDraft } from '@/lib/proDraft';
import { etape } from '@/lib/audience';
import { montrerFaute } from '@/lib/montrerFaute';
import { StepBar, StepSheet, StepTitle } from './Shared';
import { t } from '@/i18n';

type Row = { key: string; name: string; minutes: number; priceDa: number; categoryId: CategoryId; on: boolean; custom?: boolean; priceFrom?: boolean };

/** Durées proposées (minutes) : celles du métier, d'un toucher. */
const DUREES = [10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

/** Icônes des métiers : le vocabulaire des spécialités (`SpecialtiesGrid`). */
const ICONES_METIER: Record<MetierPro['icon'], LucideIcon> = { hand: Hand, scissors: Scissors, eye: Eye, flower: Flower2, brush: Brush, palette: Palette, sparkles: Sparkles, gem: Gem };

/** Métiers choisis (PLUSIEURS possibles : onglerie ET perceuse), gardés pour la session. */
const cleMetier = (salonId: string) => `salondz:metier:${salonId}`;
const lireMetier = (salonId: string) => {
  try {
    return (sessionStorage.getItem(cleMetier(salonId)) ?? '').split(',').filter(Boolean);
  } catch {
    return [];
  }
};

const ligneDe = (p: { name: string; minutes: number; priceDa: number; categoryId: CategoryId; priceFrom?: boolean }, on: boolean): Row => ({
  key: `${p.categoryId}:${p.name}`,
  name: p.name,
  minutes: p.minutes,
  priceDa: p.priceDa,
  categoryId: p.categoryId,
  priceFrom: p.priceFrom,
  on,
});

export function StepServices() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const { create } = useProServiceMutations();
  const { updateSalon } = useProSalonMutations();
  const market: Market = salon?.genderTarget === 'men' ? 'men' : 'women';
  const [metierIds, setMetierIds] = useState<string[]>(() => (salon ? lireMetier(salon.id) : []));
  // Tuiles touchées sur l'écran « Votre métier », avant « Continuer ».
  const [tuiles, setTuiles] = useState<string[]>(metierIds);
  const [edits, setEdits] = useState<Record<string, Partial<Row>>>({});
  // Prestations PERSONNALISÉES ajoutées à l'inscription (20 nov. 2026, demande du propriétaire).
  const [customs, setCustoms] = useState<Row[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [ajout, setAjout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Faute PAR LIGNE (clé de la prestation → phrase), montrée sur la ligne elle-même (11 déc. 2026). */
  const [fautes, setFautes] = useState<Record<string, string>>({});

  const metiers = metierIds.map((id) => metierPro(market, id)).filter((m): m is MetierPro => !!m);
  const metier = metiers[0] ?? null;
  // « Autres » seul : rien d'office. Avec d'autres métiers, il ne propose rien de plus.
  const seulAutres = metiers.length > 0 && metiers.every((m) => m.id === 'autres');
  const { depart, autres } = useMemo<{ depart: Row[]; autres: Row[] }>(() => {
    if (!metiers.length) return { depart: [], autres: [] };
    if (seulAutres) {
      // « Autres métiers » : rien d'office ; les prestations types du côté choisi restent consultables.
      const toutes: Row[] = [];
      const vus = new Set<string>();
      for (const c of categoriesForMarket(market))
        for (const tpl of SERVICE_TEMPLATES[c.id as CategoryId] ?? []) {
          if (vus.has(tpl.name)) continue;
          vus.add(tpl.name);
          toutes.push(ligneDe({ ...tpl, categoryId: c.id as CategoryId }, false));
        }
      return { depart: [], autres: toutes };
    }
    // Plusieurs métiers : leurs prestations à la suite, sans doublon de nom.
    const vus = new Set<string>();
    const dep: Row[] = [];
    const aut: Row[] = [];
    for (const m of metiers.filter((x) => x.id !== 'autres')) {
      const p = prestationsDuMetier(m);
      for (const x of p.depart) if (!vus.has(x.name)) { vus.add(x.name); dep.push(ligneDe(x, true)); }
      for (const x of p.autres) if (!vus.has(x.name)) { vus.add(x.name); aut.push(ligneDe(x, false)); }
    }
    return { depart: dep, autres: aut };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metierIds.join(','), market]);

  if (!salon) return <PageLoading />;

  const choisir = (ids: string[]) => {
    setMetierIds(ids);
    setTuiles(ids);
    setEdits({});
    setOuvert(false);
    setError(null);
    try {
      if (ids.length) sessionStorage.setItem(cleMetier(salon.id), ids.join(','));
      else sessionStorage.removeItem(cleMetier(salon.id));
    } catch {
      /* stockage indisponible : le choix vaut pour cet écran */
    }
    for (const id of ids) etape(`metier_${id}`);
  };
  const basculer = (id: string) => setTuiles((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  /* ------------------------------------------------------------------ 1. Le métier */
  if (!metier)
    return (
      <Screen bottom={SHEET_PAD} gap={14}>
        {/* Pas de retour : l'étape d'avant (le salon) est faite, la flèche y renvoyait et le garde ramenait ici. */}
        <StepBar step={3} noBack />
        <StepTitle icon={Scissors}>{t('Votre métier')}</StepTitle>
        {/* PLUSIEURS métiers possibles (10 déc. 2026, demande du propriétaire : une onglerie peut aussi percer). */}
        <div className="vm-g" role="group" aria-label={t('Votre métier')}>
          {metiersPour(market).map((m) => {
            const on = tuiles.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                className={`vm-t${m.id === 'autres' ? ' large' : ''}${on ? ' on' : ''}`}
                onClick={() => basculer(m.id)}
              >
                <span className="vm-i" aria-hidden>
                  <I icon={ICONES_METIER[m.icon]} size={19} />
                </span>
                <b>{t(m.nom)}</b>
                {on && (
                  <span className="vm-ok" aria-hidden>
                    <I icon={Check} size={13} strokeWidth={2.8} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <StepSheet
          label={t('Continuer')}
          disabled={tuiles.length === 0}
          onClick={() => choisir(metiersPour(market).map((m) => m.id).filter((id) => tuiles.includes(id)))}
        />
      </Screen>
    );

  /* ------------------------------------------------------------------ 2. Ses prestations */
  const lignes = [...depart, ...(ouvert ? autres : []), ...customs].map((r) => ({ ...r, ...edits[r.key] }));
  // Une prestation repliée mais cochée (puis repliée) reste comptée.
  const cochees = [...depart, ...autres, ...customs].map((r) => ({ ...r, ...edits[r.key] })).filter((r) => r.on);
  const chosen = cochees.filter((r) => r.priceDa > 0);
  const set = (key: string, patch: Partial<Row>) => {
    setEdits((e) => ({ ...e, [key]: { ...e[key], ...patch } }));
    // La personne corrige la ligne : sa faute disparaît aussitôt.
    setFautes((f) => {
      if (!f[key]) return f;
      const { [key]: _, ...reste } = f;
      return reste;
    });
  };
  /** Montre les lignes en faute : message en bas avec le compte, défilement jusqu'à la première. */
  const signaler = (f: Record<string, string>, champ: Record<string, 'prix' | 'duree'> = {}) => {
    setFautes(f);
    // Une ligne en faute dans les prestations repliées : on déplie pour qu'elle se voie.
    if (autres.some((r) => f[r.key])) setOuvert(true);
    const n = Object.keys(f).length;
    setError(n === 1 ? t('1 prestation à corriger, signalée en rouge.') : t('{n} prestations à corriger, signalées en rouge.', { n }));
    const premiere = Object.keys(f)[0];
    // Après le rendu (la ligne a pu être dépliée) : défiler, faire clignoter, curseur dans le champ fautif.
    if (premiere)
      window.setTimeout(() => {
        const c = champ[premiere];
        montrerFaute(document.getElementById(`obs-${premiere}`), c ? document.getElementById(`obs-${c}-${premiere}`) : null);
      }, 60);
  };
  const catsMetiers = [...new Set(metiers.flatMap((m) => m.categories))];
  const catsAjout = (catsMetiers.length ? catsMetiers : categoriesForMarket(market).map((c) => c.id)) as CategoryId[];
  const autresNom = seulAutres ? t('Voir les prestations types') : t('{n} autres prestations', { n: autres.length });

  const goLive = async () => {
    setError(null);
    setFautes({});
    // 1. Contrôle de CHAQUE ligne cochée avant tout envoi : une ligne cochée sans prix n'est plus
    //    ignorée en silence, elle est signalée.
    const avant: Record<string, string> = {};
    const champAvant: Record<string, 'prix' | 'duree'> = {};
    for (const r of cochees) {
      if (r.name.trim().length < 2) avant[r.key] = t('Indiquez le nom de la prestation.');
      else if (!(r.priceDa > 0)) {
        avant[r.key] = t('Indiquez un prix, ou décochez cette prestation.');
        champAvant[r.key] = 'prix';
      } else if (r.minutes < 5 || r.minutes > 8 * 60) {
        avant[r.key] = t('Durée invalide : entre 5 minutes et 8 heures.');
        champAvant[r.key] = 'duree';
      }
    }
    if (Object.keys(avant).length) return signaler(avant, champAvant);
    setBusy(true);
    try {
      // EN PARALLÈLE (22 nov. 2026, audit : une à une, la mise en ligne prenait plusieurs secondes sur
      // un réseau lent) ; l'ordre du catalogue suit celui de la liste grâce à `sortOrder`. Chaque ligne
      // a son propre résultat : celle que le serveur refuse est marquée, les autres sont gardées (et
      // ne seront pas recréées au prochain essai, filtre par nom).
      const base0 = salon.services.length;
      const aCreer = chosen.filter((r) => !salon.services.some((s) => s.name.toLowerCase() === r.name.toLowerCase()));
      const res = await Promise.allSettled(
        aCreer.map((r, i) =>
          create.mutateAsync({ name: r.name, durationMinutes: r.minutes, priceDa: r.priceDa, categoryId: r.categoryId, isActive: true, sortOrder: base0 + i, ...(r.priceFrom ? { priceFrom: true } : {}) }),
        ),
      );
      const refus: Record<string, string> = {};
      const champRefus: Record<string, 'prix' | 'duree'> = {};
      res.forEach((x, i) => {
        if (x.status !== 'rejected') return;
        const cle = aCreer[i]!.key;
        refus[cle] = errorText(x.reason);
        // Le serveur dit le champ refusé : le curseur va dedans.
        const chemin = String(((x.reason as { details?: { path?: string }[] })?.details ?? [])[0]?.path ?? '');
        if (chemin.includes('priceDa')) champRefus[cle] = 'prix';
        else if (chemin.includes('durationMinutes')) champRefus[cle] = 'duree';
      });
      if (Object.keys(refus).length) return signaler(refus, champRefus);
      // Spécialités du salon = celles des prestations cochées (le métier choisi), jamais les 6 d'office.
      const specialites = [...new Set(chosen.map((r) => r.categoryId))];
      if (!salon.isPublished) await updateSalon.mutateAsync({ isPublished: true, ...(specialites.length ? { categoryIds: specialites } : {}) });
      // professional_activated : salon EN LIGNE avec ses prestations (l'indicateur qui compte).
      etape('salon_en_ligne');
      clearProDraft();
      try {
        sessionStorage.removeItem(cleMetier(salon.id));
      } catch {
        /* rien */
      }
      // Puis « Votre salon est en ligne » et l'application (9 déc. 2026, façon Uber Eats).
      navigate('/pro/en-ligne', { replace: true });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen bottom={SHEET_PAD} gap={14}>
      <StepBar step={3} noBack />
      <StepTitle icon={Scissors}>{seulAutres && !lignes.length ? t('Votre première prestation') : t('Vos prestations')}</StepTitle>

      <div className="vm-puce">
        <span>
          <I icon={ICONES_METIER[metier.icon]} size={17} />
          {metiers.map((m) => t(m.nom)).join(' · ')}
        </span>
        <button type="button" onClick={() => choisir([])}>
          {t('Changer')}
        </button>
      </div>

      {lignes.length > 0 && (
        <div className="lst obs">
          {lignes.map((r) => (
            <div key={r.key} id={`obs-${r.key}`} className={`obs-r${r.on ? ' on' : ''}${fautes[r.key] ? ' ligne-err' : ''}`}>
              <button type="button" className="obs-t" role="checkbox" aria-checked={r.on} onClick={() => set(r.key, { on: !r.on })}>
                <span className="obs-c" aria-hidden>
                  {r.on && <I icon={Check} size={14} strokeWidth={2.8} />}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{r.custom ? r.name : t(r.name)}</b>
                </span>
              </button>
              <select
                id={`obs-duree-${r.key}`}
                className="obs-d"
                dir="ltr"
                value={r.minutes}
                aria-label={`${t('Durée')} · ${r.custom ? r.name : t(r.name)}`}
                onChange={(e) => set(r.key, { minutes: Number(e.target.value), on: true })}
              >
                {[...new Set([...DUREES, r.minutes])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)}
                  </option>
                ))}
              </select>
              <label className="obs-p" dir="ltr">
                <input
                  id={`obs-prix-${r.key}`}
                  inputMode="numeric"
                  value={r.priceDa || ''}
                  aria-label={`${t('Prix')} · ${r.custom ? r.name : t(r.name)}`}
                  onChange={(e) => set(r.key, { priceDa: Math.min(1_000_000, Number(e.target.value.replace(/\D/g, '')) || 0), on: true })}
                />
                <span>DA</span>
              </label>
              {r.custom && (
                <button type="button" className="obs-x" aria-label={`${t('Retirer')} · ${r.name}`} onClick={() => setCustoms((c) => c.filter((x) => x.key !== r.key))}>
                  <I icon={X} size={16} />
                </button>
              )}
              {fautes[r.key] && (
                <p className="ligne-err-t" role="alert">
                  {fautes[r.key]}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {autres.length > 0 && !ouvert && (
        <button type="button" className="vm-plus" onClick={() => setOuvert(true)}>
          <I icon={ICONE.ajouter} size={16} />
          <u>{autresNom}</u>
        </button>
      )}

      <Button variant="g" icon={ICONE.ajouter} onClick={() => setAjout(true)}>
        {seulAutres && !customs.length ? t('Ajouter ma première prestation') : t('Ajouter une prestation')}
      </Button>
      {ajout && (
        <AjoutPrestation
          cats={catsAjout}
          choixObligatoire={seulAutres}
          onClose={() => setAjout(false)}
          onAdd={(r) => {
            setCustoms((c) => [...c, { ...r, key: `custom:${Date.now()}`, on: true, custom: true }]);
            setAjout(false);
          }}
        />
      )}

      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}
      <StepSheet
        label={chosen.length ? t('Mettre mon salon en ligne') : t('Choisissez au moins une prestation')}
        disabled={chosen.length === 0}
        busy={busy}
        onClick={() => void goLive()}
      />
    </Screen>
  );
}

/** Fenêtre « Ajouter une prestation » : nom, durée, prix, et la spécialité si le salon en a plusieurs. */
function AjoutPrestation({
  cats,
  choixObligatoire = false,
  onClose,
  onAdd,
}: {
  cats: CategoryId[];
  /** « Autres métiers » : la spécialité se choisit, jamais prise d'office (elle classe le salon). */
  choixObligatoire?: boolean;
  onClose: () => void;
  onAdd: (r: { name: string; minutes: number; priceDa: number; categoryId: CategoryId }) => void;
}) {
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [prix, setPrix] = useState('');
  const [cat, setCat] = useState<CategoryId | ''>(choixObligatoire ? '' : cats[0]!);
  const priceDa = Math.min(1_000_000, Number(prix.replace(/\D/g, '')) || 0);
  const ok = name.trim().length >= 2 && priceDa > 0 && !!cat;
  return (
    <>
      <Dim onClose={onClose} />
      <BottomSheet modal>
        <div className="flex flex-col gap-3">
          <b className="text-[1.143rem]">{t('Nouvelle prestation')}</b>
          <Field label={t('Nom')} htmlFor="ob-sv-n">
            <Input id="ob-sv-n" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Ex. Coupe + brushing')} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Durée')} htmlFor="ob-sv-d">
              <select id="ob-sv-d" className="inp" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                {DUREES.map((m) => (
                  <option key={m} value={m}>
                    {formatDuration(m)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Prix (DA)')} htmlFor="ob-sv-p">
              <Input id="ob-sv-p" inputMode="numeric" dir="ltr" value={prix} onChange={(e) => setPrix(e.target.value.replace(/\D/g, ''))} placeholder="1500" />
            </Field>
          </div>
          {cats.length > 1 && (
            <Field label={t('Spécialité')} htmlFor="ob-sv-c">
              <select id="ob-sv-c" className="inp" value={cat} onChange={(e) => setCat(e.target.value as CategoryId)}>
                {!cat && <option value="">{t('Choisir')}</option>}
                {cats.map((c) => (
                  <option key={c} value={c}>
                    {t(categoryLabel(c))}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Button icon={ICONE.ajouter} disabled={!ok} onClick={() => cat && onAdd({ name: name.trim(), minutes, priceDa, categoryId: cat })}>
            {t('Ajouter')}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
