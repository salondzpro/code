/**
 * LE SALON EN UN SEUL ÉCRAN (9 déc. 2026, planche « parcours pro » validée par le propriétaire, façon
 * Uber Eats / Planity) : pour qui (Hommes / Femmes), le nom avec le lien vérifié en direct, la WILAYA
 * et la COMMUNE — puis le salon est créé tout de suite et l'on passe aux prestations pré-remplies.
 *
 * Plus de carte à régler pendant l'inscription : c'était l'écran où l'on perdait les pros (trois
 * sous-étapes et une épingle à glisser, au téléphone, dans le navigateur de TikTok). Le salon est
 * placé au centre de sa commune (communes embarquées, `lib/places.ts`) ; l'adresse exacte et
 * l'épingle se règlent ensuite dans Mon salon (`/pro/salon`), et un conseil le rappelle. Les
 * spécialités du marché sont prises d'office (au plus 6), modifiables dans Mon salon.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Check, Store } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, useApi, useProSalonMutations } from '@salondz/api-client';
import { MARKET_LABELS_FR, SERVICE_TEMPLATES, categoriesForMarket, wilayaName, type CategoryId, type Market } from '@salondz/constants';
import { DESIGN_IMAGES } from '@/lib/authFlow';
import { clearProDraft, readProDraft, writeProDraft } from '@/lib/proDraft';
import { chargerCommunes } from '@/lib/places';
import { Badge, Field, I, Input } from '@/components/ui';
import { WilayaPicker } from '@/components/WilayaPicker';
import { errorText } from '@/components/ErrorMessage';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { StepBar, StepSheet, StepTitle } from './Shared';
import { env } from '@/lib/env';
import { etape } from '@/lib/audience';
import { getLocale, t } from '@/i18n';

const CARDS: { id: Market; img: string }[] = [
  { id: 'men', img: DESIGN_IMAGES.marketMen.src },
  { id: 'women', img: DESIGN_IMAGES.marketWomen.src },
];

type CommuneDZ = { nom: string; ar: string; lat: number; lng: number };

/** Spécialités prises d'office : celles du marché qui ont des prestations types, au plus 6. */
export function defaultSpecialties(market: Market): string[] {
  const cats = categoriesForMarket(market);
  const withTpl = cats.filter((c) => (SERVICE_TEMPLATES[c.id as keyof typeof SERVICE_TEMPLATES] ?? []).length > 0);
  return (withTpl.length ? withTpl : cats).slice(0, 6).map((c) => c.id);
}

export function Step1Market() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { api } = useApi();
  const { createSalon } = useProSalonMutations();
  const draft = readProDraft();
  const [market, setMarket] = useState<Market | undefined>(draft.market);
  const [name, setName] = useState(draft.name ?? '');
  const [wilaya, setWilaya] = useState<number | null>(draft.wilayaCode ?? null);
  const [commune, setCommune] = useState(draft.city ?? '');
  const [communes, setCommunes] = useState<CommuneDZ[]>([]);
  const [check, setCheck] = useState<{ slug: string; available: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const host = env.siteUrl.replace(/^https?:\/\/(www\.)?/, '');
  const ar = getLocale() === 'ar';

  useEffect(() => {
    const v = name.trim();
    if (v.length < 2) return setCheck(null);
    setChecking(true);
    const timer = setTimeout(() => {
      api.pro
        .slugCheck(v)
        .then((r) => setCheck(r))
        .catch(() => setCheck(null))
        .finally(() => setChecking(false));
    }, 350);
    return () => clearTimeout(timer);
  }, [name, api]);

  // Communes de la wilaya choisie : table embarquée, sans réseau.
  useEffect(() => {
    if (!wilaya) return setCommunes([]);
    let vivant = true;
    void chargerCommunes().then((tous) => {
      if (!vivant) return;
      const liste = tous.filter((c) => c.wilaya === wilaya).map((c) => ({ nom: c.nom, ar: c.ar, lat: c.lat, lng: c.lng }));
      liste.sort((a, b) => (ar ? (a.ar || a.nom).localeCompare(b.ar || b.nom, 'ar') : a.nom.localeCompare(b.nom, 'fr')));
      setCommunes(liste);
    });
    return () => {
      vivant = false;
    };
  }, [wilaya, ar]);

  const choisie = useMemo(() => communes.find((c) => c.nom === commune), [communes, commune]);
  const taken = !!check && !check.available && !checking;
  const ready = !!market && name.trim().length >= 2 && !taken && !!wilaya && !!choisie;

  const creer = async () => {
    if (!ready || !market || !wilaya || !choisie) return;
    setBusy(true);
    setErreur(null);
    writeProDraft({ market, name: name.trim(), wilayaCode: wilaya, city: choisie.nom });
    try {
      await createSalon.mutateAsync({
        name: name.trim(),
        wilayaCode: wilaya,
        city: choisie.nom,
        zone: choisie.nom,
        // Adresse = la commune tant que la pro ne l'a pas précisée (le conseil « Placez votre salon » le sait).
        address: choisie.nom,
        lat: choisie.lat,
        lng: choisie.lng,
        genderTarget: market,
        categoryIds: defaultSpecialties(market) as CategoryId[],
      });
      etape('salon_cree');
      clearProDraft();
      qc.invalidateQueries({ queryKey: queryKeys.pro.all });
      // ACTIVATION D'ABORD (9 déc. 2026, phase « conversion ») : un salon sans prestation est INVISIBLE
      // aux clientes — et les 2 pros inscrits les 3 derniers jours étaient restés là. On enchaîne donc
      // sur les prestations déjà remplies (un toucher met le salon en ligne), puis « Votre salon est en
      // ligne » et l'application. L'accueil garde « Ajouter mes prestations » pour qui quitte avant.
      navigate('/pro/onboarding/prestations', { replace: true });
    } catch (err) {
      setErreur(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen bottom={SHEET_PAD} gap={14}>
      <StepBar step={2} noBack />
      <StepTitle icon={Store}>{t('Votre salon')}</StepTitle>

      <div className="obm" role="radiogroup" aria-label={t('Pour qui travaillez-vous ?')}>
        {CARDS.map((c) => {
          const on = market === c.id;
          return (
            <button key={c.id} type="button" role="radio" aria-checked={on} className={`obm-c${on ? ' on' : ''}`} onClick={() => setMarket(c.id)}>
              <img src={c.img} alt="" />
              <span className="obm-v" />
              {on && (
                <span className="obm-ok" aria-hidden>
                  <I icon={Check} size={16} strokeWidth={2.6} />
                </span>
              )}
              <b>{t(MARKET_LABELS_FR[c.id])}</b>
            </button>
          );
        })}
      </div>

      <Field label={t('Nom du salon')} htmlFor="salon-name">
        <Input id="salon-name" lg className={name ? 'f' : ''} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t('Salon Sarah')} />
      </Field>
      {check && (
        <div className="flex items-center gap-2 px-1">
          <span className="min-w-0 flex-1 truncate text-[0.929rem] text-muted" dir="ltr">
            {host}/{check.slug}
          </span>
          <Badge tone={taken ? 'cn' : 'ok'} md>
            {checking ? t('Vérification…') : taken ? t('Déjà pris') : t('Disponible')}
          </Badge>
        </div>
      )}

      <Field label={t('Wilaya')} htmlFor="ob-wilaya">
        <WilayaPicker
          id="ob-wilaya"
          value={wilaya}
          onChange={(code) => {
            setWilaya(code);
            setCommune('');
          }}
        />
      </Field>
      <Field label={t('Commune')} htmlFor="ob-commune">
        <select id="ob-commune" className="ob-sel" value={commune} disabled={!wilaya || !communes.length} onChange={(e) => setCommune(e.target.value)}>
          <option value="">{wilaya ? t('Choisir la commune') : t('Choisissez d’abord la wilaya.')}</option>
          {communes.map((c) => (
            <option key={c.nom} value={c.nom}>
              {ar && c.ar ? c.ar : c.nom}
            </option>
          ))}
        </select>
      </Field>
      {choisie && wilaya && (
        <p className="px-1 text-[0.929rem] text-muted">
          {t('Vos clientes vous trouvent à {lieu}', { lieu: `${ar && choisie.ar ? choisie.ar : choisie.nom}, ${wilayaName(wilaya)}` })}
        </p>
      )}
      {erreur && <p className="px-1 text-[0.929rem] text-danger">{erreur}</p>}

      <StepSheet disabled={!ready} busy={busy} onClick={() => void creer()} />
    </Screen>
  );
}
