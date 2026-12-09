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
import { Brush, Check, Eye, Flower2, Hand, Palette, Scissors, Sparkles, X, type LucideIcon } from 'lucide-react';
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
import { StepBar, StepSheet, StepTitle } from './Shared';
import { t } from '@/i18n';

type Row = { key: string; name: string; minutes: number; priceDa: number; categoryId: CategoryId; on: boolean; custom?: boolean };

/** Durées proposées (minutes) : celles du métier, d'un toucher. */
const DUREES = [10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];

/** Icônes des métiers : le vocabulaire des spécialités (`SpecialtiesGrid`). */
const ICONES_METIER: Record<MetierPro['icon'], LucideIcon> = { hand: Hand, scissors: Scissors, eye: Eye, flower: Flower2, brush: Brush, palette: Palette, sparkles: Sparkles };

/** Métier choisi, gardé pour la session (un rechargement ne le redemande pas). */
const cleMetier = (salonId: string) => `salondz:metier:${salonId}`;
const lireMetier = (salonId: string) => {
  try {
    return sessionStorage.getItem(cleMetier(salonId));
  } catch {
    return null;
  }
};

const ligneDe = (p: { name: string; minutes: number; priceDa: number; categoryId: CategoryId }, on: boolean): Row => ({
  key: `${p.categoryId}:${p.name}`,
  name: p.name,
  minutes: p.minutes,
  priceDa: p.priceDa,
  categoryId: p.categoryId,
  on,
});

export function StepServices() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const { create } = useProServiceMutations();
  const { updateSalon } = useProSalonMutations();
  const market: Market = salon?.genderTarget === 'men' ? 'men' : 'women';
  const [metierId, setMetierId] = useState<string | null>(() => (salon ? lireMetier(salon.id) : null));
  const [edits, setEdits] = useState<Record<string, Partial<Row>>>({});
  // Prestations PERSONNALISÉES ajoutées à l'inscription (20 nov. 2026, demande du propriétaire).
  const [customs, setCustoms] = useState<Row[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [ajout, setAjout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const metier = metierPro(market, metierId ?? (salon ? lireMetier(salon.id) : null));
  const { depart, autres } = useMemo<{ depart: Row[]; autres: Row[] }>(() => {
    if (!metier) return { depart: [], autres: [] };
    if (metier.id === 'autres') {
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
    const p = prestationsDuMetier(metier);
    return { depart: p.depart.map((x) => ligneDe(x, true)), autres: p.autres.map((x) => ligneDe(x, false)) };
  }, [metier, market]);

  if (!salon) return <PageLoading />;

  const choisir = (id: string | null) => {
    setMetierId(id);
    setEdits({});
    setOuvert(false);
    setError(null);
    try {
      if (id) sessionStorage.setItem(cleMetier(salon.id), id);
      else sessionStorage.removeItem(cleMetier(salon.id));
    } catch {
      /* stockage indisponible : le choix vaut pour cet écran */
    }
    if (id) etape(`metier_${id}`);
  };

  /* ------------------------------------------------------------------ 1. Le métier */
  if (!metier)
    return (
      <Screen gap={14}>
        {/* Pas de retour : l'étape d'avant (le salon) est faite, la flèche y renvoyait et le garde ramenait ici. */}
        <StepBar step={3} noBack />
        <StepTitle icon={Scissors}>{t('Votre métier')}</StepTitle>
        <div className="vm-g" role="radiogroup" aria-label={t('Votre métier')}>
          {metiersPour(market).map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={false}
              className={`vm-t${m.id === 'autres' ? ' large' : ''}`}
              onClick={() => choisir(m.id)}
            >
              <span className="vm-i" aria-hidden>
                <I icon={ICONES_METIER[m.icon]} size={19} />
              </span>
              <b>{t(m.nom)}</b>
            </button>
          ))}
        </div>
        {/* Une seule action : toucher son métier (pas de bouton inactif dessous). */}
      </Screen>
    );

  /* ------------------------------------------------------------------ 2. Ses prestations */
  const lignes = [...depart, ...(ouvert ? autres : []), ...customs].map((r) => ({ ...r, ...edits[r.key] }));
  // Une prestation repliée mais cochée (puis repliée) reste comptée.
  const cochees = [...depart, ...autres, ...customs].map((r) => ({ ...r, ...edits[r.key] })).filter((r) => r.on);
  const chosen = cochees.filter((r) => r.priceDa > 0);
  const set = (key: string, patch: Partial<Row>) => setEdits((e) => ({ ...e, [key]: { ...e[key], ...patch } }));
  const catsAjout = (metier.categories.length ? metier.categories : categoriesForMarket(market).map((c) => c.id)) as CategoryId[];
  const autresNom =
    metier.id === 'autres' ? t('Voir les prestations types') : t('{n} autres prestations', { n: autres.length });

  const goLive = async () => {
    setError(null);
    setBusy(true);
    try {
      // EN PARALLÈLE (22 nov. 2026, audit : une à une, la mise en ligne prenait plusieurs secondes sur
      // un réseau lent) ; l'ordre du catalogue suit celui de la liste grâce à `sortOrder`.
      const base0 = salon.services.length;
      const aCreer = chosen.filter((r) => !salon.services.some((s) => s.name.toLowerCase() === r.name.toLowerCase()));
      await Promise.all(
        aCreer.map((r, i) =>
          create.mutateAsync({ name: r.name, durationMinutes: r.minutes, priceDa: r.priceDa, categoryId: r.categoryId, isActive: true, sortOrder: base0 + i }),
        ),
      );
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
      <StepTitle icon={Scissors}>{metier.id === 'autres' && !lignes.length ? t('Votre première prestation') : t('Vos prestations')}</StepTitle>

      <div className="vm-puce">
        <span>
          <I icon={ICONES_METIER[metier.icon]} size={17} />
          {t(metier.nom)}
        </span>
        <button type="button" onClick={() => choisir(null)}>
          {t('Changer')}
        </button>
      </div>

      {lignes.length > 0 && (
        <div className="lst obs">
          {lignes.map((r) => (
            <div key={r.key} className={`obs-r${r.on ? ' on' : ''}`}>
              <button type="button" className="obs-t" role="checkbox" aria-checked={r.on} onClick={() => set(r.key, { on: !r.on })}>
                <span className="obs-c" aria-hidden>
                  {r.on && <I icon={Check} size={14} strokeWidth={2.8} />}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{r.custom ? r.name : t(r.name)}</b>
                </span>
              </button>
              <select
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
        {metier.id === 'autres' && !customs.length ? t('Ajouter ma première prestation') : t('Ajouter une prestation')}
      </Button>
      {ajout && (
        <AjoutPrestation
          cats={catsAjout}
          choixObligatoire={metier.id === 'autres'}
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
