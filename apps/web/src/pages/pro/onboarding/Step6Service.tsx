/** PRO-F 08 — Étape 6 : prestation (nom, prix, durée libre en minutes, groupe du catalogue créé librement, catégorie, description) → photos. */
import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useProSalon, useProServiceMutations } from '@salondz/api-client';
import { CATEGORY_BY_ID, categoriesForSalon, formatDA, serviceTemplatesFor, type CategoryId } from '@salondz/constants';
import type { ServiceOption } from '@salondz/types';
import { createServiceSchema } from '@salondz/validation';
import { formatDuration } from '@/lib/format';
import { errorText } from '@/components/ErrorMessage';
import { BottomSheet, Button, Dim, Field, I, Img, Input, Pill, Toggle } from '@/components/ui';
import { ImageCropper } from '@/components/ImageCropper';
import { uploadSalonPhoto } from '@/lib/upload';
import { ICONE } from '@/lib/actionIcons';
import { PickerField } from '@/components/Picker';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { Camera, ChevronRight, Tag, Trash2, X } from 'lucide-react';
import { StepBar, StepSheet, StepTitle, stepPath } from './Shared';
import { t } from '@/i18n';

/** Durées d'un toucher ; « Autre » laisse taper les minutes. */
const DUREES = [15, 30, 45, 60, 90];
const TEMPS_EN_PLUS = [0, 5, 10, 15, 30];

export function Step6Service() {
  const navigate = useNavigate();
  const { serviceId } = useParams();
  const salon = useProSalon().data?.salon ?? null;
  const { create, update, setPhotos } = useProServiceMutations();
  const existing = serviceId ? salon?.services.find((s) => s.id === serviceId) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [price, setPrice] = useState(existing ? String(existing.priceDa) : '');
  const [duration, setDuration] = useState(existing?.durationMinutes ?? (salon?.genderTarget === 'men' ? 20 : 30));
  const [categoryId, setCategoryId] = useState<string>(existing?.categoryId ?? '');
  const [group, setGroup] = useState(existing?.groupName ?? '');
  const [creating, setCreating] = useState(false);
  const [description] = useState(existing?.description ?? '');
  // L'activation vit ici (plus d'interrupteur dans la liste) ; un enregistrement ne réactive plus une prestation coupée.
  const [isActive, setIsActive] = useState(existing?.isActive ?? true);
  // Prix « à partir de » et suppléments (migration 0076, demande d'une professionnelle).
  const [priceFrom, setPriceFrom] = useState(existing?.priceFrom ?? false);
  const [options, setOptions] = useState<ServiceOption[]>(existing?.options ?? []);
  // Fenêtre « Nouveau supplément » (maquette du 10 déc. 2026, écran 2) : nom, prix en plus, temps en plus.
  const [optOpen, setOptOpen] = useState(false);
  /** Supplément touché dans la liste (modification), sinon ajout. */
  const [optEdit, setOptEdit] = useState<string | null>(null);
  const [optName, setOptName] = useState('');
  const [optPrice, setOptPrice] = useState('');
  const [optMinutes, setOptMinutes] = useState(0);
  const [optAutre, setOptAutre] = useState(false);
  const ouvrirOption = (o?: ServiceOption) => {
    setOptEdit(o?.id ?? null);
    setOptName(o?.name ?? '');
    setOptPrice(o ? String(o.priceDa) : '');
    setOptMinutes(o?.minutes ?? 0);
    setOptAutre(!!o?.minutes && !TEMPS_EN_PLUS.includes(o.minutes));
    setOptOpen(true);
  };
  const addOption = () => {
    const priceDa = Number(optPrice);
    if (!optName.trim() || !(priceDa > 0)) return;
    const o: ServiceOption = { id: optEdit ?? crypto.randomUUID(), name: optName.trim(), priceDa, ...(optMinutes ? { minutes: optMinutes } : {}) };
    setOptions((l) => (optEdit ? l.map((x) => (x.id === optEdit ? o : x)) : [...l, o]));
    setOptOpen(false);
  };
  const [error, setError] = useState<string | null>(null);
  // PHOTO COMME LE LOGO (10 déc. 2026, demande du propriétaire) : « Changer » → recadrage (aperçu) →
  // enregistrée tout de suite ; l'ancienne reste affichée tant que le recadrage n'est pas validé.
  const [cropPhoto, setCropPhoto] = useState<File | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement | null>(null);
  const changePhoto = async (file: File | null) => {
    if (!existing || !salon) return;
    setError(null);
    setPhotoBusy(true);
    try {
      const url = file ? await uploadSalonPhoto(salon.id, file) : null;
      await setPhotos.mutateAsync({ id: existing.id, photos: url ? [{ url }] : [] });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  if (!salon) return <PageLoading />;
  if (serviceId && !existing) return <Navigate to={stepPath(6)} replace />;
  // Catégories Salon DZ : d'abord celles choisies par ce salon à l'inscription, puis les autres de son marché (les deux pour un salon unisexe).
  const { suggested, others } = categoriesForSalon(salon.genderTarget, salon.categoryIds);
  const cats = [...suggested, ...others];
  const first = salon.services.length === 0;
  // Groupes déjà utilisés dans le catalogue : proposés en saisie, un nouveau nom crée un nouveau groupe.
  const groups = [...new Set(salon.services.map((s) => s.groupName?.trim()).filter((g): g is string => !!g))];
  const pick = creating ? '__new__' : group ? `g:${group}` : categoryId ? `c:${categoryId}` : '';
  // Suggestions issues des spécialités choisies à l'inscription : un nom, une durée et un prix courants, à ajuster.
  const templates = existing ? [] : serviceTemplatesFor(salon.categoryIds.length ? salon.categoryIds : cats.map((c) => c.id)).filter((tpl) => !salon.services.some((s) => s.name.toLowerCase() === tpl.name.toLowerCase()));
  const applyTemplate = (tpl: (typeof templates)[number]) => {
    setName(tpl.name);
    setDuration(tpl.minutes);
    setPrice(String(tpl.priceDa));
    setCategoryId(tpl.categoryId);
    setPriceFrom(!!tpl.priceFrom);
    setGroup('');
    setCreating(false);
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const parsed = createServiceSchema.safeParse({ name, durationMinutes: duration, priceDa: Number(price.replace(/\D/g, '')), categoryId: (categoryId || null) as CategoryId | null, groupName: group.trim() || null, description: description.trim() || undefined, isActive, priceFrom, options });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Vérifiez les champs.');
    setError(null);
    try {
      const svc = existing ? await update.mutateAsync({ id: existing.id, ...parsed.data }) : await create.mutateAsync(parsed.data);
      // Une prestation existante a sa photo dans cette fiche (comme le logo) : retour au catalogue.
      navigate(existing ? '/pro/catalogue' : `${stepPath(7)}/${svc.id}`);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Screen bottom={SHEET_PAD} gap={16}>
      <StepBar
        step={6}
        backTo={first ? stepPath(4) : '/pro/catalogue'}
        right={first ? undefined : null}
        title={first ? undefined : existing ? t('Modifier la prestation') : t('Nouvelle prestation')}
      />
      {first && (
        <StepTitle icon={Tag}>
          {t('Votre première prestation')}
        </StepTitle>
      )}
      {templates.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="h3">{t("Suggestions pour votre salon")}</span>
          <div className="pills bleed" aria-label={t("Prestations courantes")}>
            {templates.slice(0, 12).map((tpl) => (
              <Pill key={tpl.name} lg on={name === tpl.name} onClick={() => applyTemplate(tpl)}>
                {tpl.name} · {formatDuration(tpl.minutes)}
              </Pill>
            ))}
          </div>
        </div>
      )}
      <form id="service" onSubmit={submit} className="flex flex-col gap-4">
        {existing && (
          <div className="crd !flex-row items-center gap-4">
            {existing.photos?.[0]?.url ? (
              <Img src={existing.photos[0].url} className="h-20 w-20 flex-none !rounded-[var(--radius-card-sm)]" />
            ) : (
              <span className="flex h-20 w-20 flex-none items-center justify-center rounded-[var(--radius-card-sm)] border border-dashed border-line bg-fill text-subtle">
                <I icon={Camera} size={22} />
              </span>
            )}
            <span className="min-w-0 flex-1 text-[1rem] font-semibold">{t('Photo de la prestation')}</span>
            <div className="flex flex-col items-end gap-1.5">
              <Button auto sm variant="g" onClick={() => photoInput.current?.click()} disabled={photoBusy}>
                <I icon={Camera} size={16} /> {photoBusy ? t('Envoi…') : existing.photos?.[0]?.url ? t('Changer') : t('Ajouter')}
              </Button>
              {existing.photos?.[0]?.url && (
                <button type="button" className="flex items-center gap-1 text-[0.857rem] font-semibold text-danger" disabled={photoBusy} onClick={() => void changePhoto(null)}>
                  <I icon={Trash2} size={12} /> {t('Retirer')}
                </button>
              )}
            </div>
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setCropPhoto(f);
                e.target.value = '';
              }}
            />
          </div>
        )}
        {cropPhoto && (
          <ImageCropper
            file={cropPhoto}
            aspect={1}
            title={t('Recadrer la photo')}
            onCancel={() => setCropPhoto(null)}
            onDone={(f) => {
              setCropPhoto(null);
              void changePhoto(f);
            }}
          />
        )}
        <Field label={t("Nom")} htmlFor="svc-name">
          <Input id="svc-name" lg className={name ? 'f' : ''} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={salon.genderTarget === 'men' ? t("Coupe + barbe") : t("Pose gel")} />
        </Field>
        <Field label={t('Prix')} htmlFor="svc-price">
          <div className="flex flex-col gap-2">
            {/* Deux moitiés égales, comme la maquette (« Fixe » | « À partir de »). */}
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('Type de prix')}>
              <Pill lg role="radio" aria-checked={!priceFrom} on={!priceFrom} className="w-full justify-center" onClick={() => setPriceFrom(false)}>
                {t('Fixe')}
              </Pill>
              <Pill lg role="radio" aria-checked={priceFrom} on={priceFrom} className="w-full justify-center" onClick={() => setPriceFrom(true)}>
                {t('À partir de')}
              </Pill>
            </div>
            <div className="g2">
              <div className="relative">
                <Input id="svc-price" lg inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} placeholder="2 500" className="!pe-12" aria-label={t('Prix')} />
                <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-[0.857rem]">DA</span>
              </div>
              <div className="relative">
                <Input id="svc-duration" lg inputMode="numeric" value={String(duration || '')} onChange={(e) => setDuration(Math.min(480, Number(e.target.value.replace(/\D/g, '')) || 0))} placeholder="45" className="!pe-14" aria-label={t('Durée (minutes)')} />
                <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-[0.857rem]">{t("min")}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2" aria-label={t('Durées courantes')}>
              {DUREES.map((d) => (
                <Pill key={d} lg on={duration === d} onClick={() => setDuration(d)}>
                  {formatDuration(d)}
                </Pill>
              ))}
              <Pill
                lg
                on={!DUREES.includes(duration)}
                onClick={() => {
                  const el = document.getElementById('svc-duration') as HTMLInputElement | null;
                  el?.focus();
                  el?.select();
                }}
              >
                {t('Autre')}
              </Pill>
            </div>
          </div>
        </Field>
        <Field label={t("Catégorie")} htmlFor="svc-cat">
          <PickerField
            label={t("Catégorie")}
            value={pick}
            placeholder={t("Sans catégorie")}
            display={creating ? 'Nouvelle catégorie' : undefined}
            options={[
              { value: '', label: t("Sans catégorie") },
              ...groups.map((g) => ({ value: `g:${g}`, label: g, group: 'Mes catégories' })),
              ...suggested.map((c) => ({ value: `c:${c.id}`, label: t(c.labelFr), group: 'Suggérées pour votre salon' })),
              ...others.map((c) => ({ value: `c:${c.id}`, label: t(c.labelFr), group: 'Autres catégories Salon DZ' })),
              ...(categoryId && !cats.some((c) => c.id === categoryId) ? [{ value: `c:${categoryId}`, label: CATEGORY_BY_ID.get(categoryId)?.labelFr ?? categoryId, group: 'Autres catégories Salon DZ' }] : []),
            ]}
            onChange={(v) => {
              setCreating(false);
              if (v.startsWith('g:')) {
                setGroup(v.slice(2));
                setCategoryId('');
              } else if (v.startsWith('c:')) {
                setCategoryId(v.slice(2));
                setGroup('');
              } else {
                setGroup('');
                setCategoryId('');
              }
            }}
            action={{
              label: t("Créer une nouvelle catégorie"),
              onClick: () => {
                setCreating(true);
                setGroup('');
                setCategoryId('');
              },
            }}
          />
          {creating && <Input id="svc-group" lg className="mt-2" value={group} onChange={(e) => setGroup(e.target.value)} maxLength={40} placeholder={t("Nom de la nouvelle catégorie (ex. Soins de la barbe)")} aria-label={t("Nouvelle catégorie")} />}
        </Field>
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="h3">{t('Suppléments')}</span>
            <span className="text-[0.857rem] text-muted">{t('facultatifs')}</span>
          </div>
          <div className="crd !gap-0 !py-1">
            {options.map((o) => (
              <button key={o.id} type="button" className="li !py-3 text-start" onClick={() => ouvrirOption(o)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[1rem] font-semibold">{o.name}</span>
                  {!!o.minutes && <span className="block text-[0.857rem] text-muted">+ {formatDuration(o.minutes)}</span>}
                </span>
                <span className="flex-none text-[1rem] font-semibold" dir="ltr">+ {formatDA(o.priceDa)}</span>
                <I icon={ChevronRight} size={18} className="flex-none text-disabled" />
              </button>
            ))}
            {options.length < 10 && (
              <button type="button" className="li !justify-start !gap-2.5 !py-3 text-start text-[1rem] font-semibold" onClick={() => ouvrirOption()}>
                <I icon={ICONE.ajouter} size={18} />
                <span className="flex-1 text-start">{t('Ajouter un supplément')}</span>
              </button>
            )}
          </div>
        </div>
        {existing && (
          <div className="crd !flex-row !items-center !gap-3 !py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[1rem] font-semibold">{t('Réservable sur ma page')}</span>
            </span>
            <Toggle on={isActive} onChange={setIsActive} label={t('Réservable sur ma page')} />
          </div>
        )}
        {error && (
          <p className="text-[1rem] text-danger" role="alert">
            {error}
          </p>
        )}
      </form>
      {optOpen && (
        <>
          <Dim onClose={() => setOptOpen(false)} />
          <BottomSheet modal>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <b className="text-[1.143rem]">{optEdit ? t('Modifier le supplément') : t('Nouveau supplément')}</b>
                <button type="button" className="rcp-x" aria-label={t('Fermer')} onClick={() => setOptOpen(false)}>
                  <I icon={X} size={18} />
                </button>
              </div>
              <Field label={t('Nom')} htmlFor="svc-opt-name">
                <Input id="svc-opt-name" lg value={optName} onChange={(e) => setOptName(e.target.value)} maxLength={40} placeholder={t('Avec motif')} />
              </Field>
              <Field label={t('Prix en plus')} htmlFor="svc-opt-price">
                <div className="relative">
                  <Input id="svc-opt-price" lg inputMode="numeric" value={optPrice} onChange={(e) => setOptPrice(e.target.value.replace(/\D/g, ''))} placeholder="500" className="!pe-12" />
                  <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-[0.857rem]">DA</span>
                </div>
              </Field>
              <Field label={t('Temps en plus')} htmlFor="svc-opt-min">
                <div className="flex flex-wrap gap-2" id="svc-opt-min">
                  {TEMPS_EN_PLUS.map((m) => (
                    <Pill
                      key={m}
                      lg
                      on={!optAutre && optMinutes === m}
                      onClick={() => {
                        setOptAutre(false);
                        setOptMinutes(m);
                      }}
                    >
                      {m ? formatDuration(m) : t('Aucun')}
                    </Pill>
                  ))}
                  <Pill lg on={optAutre} onClick={() => setOptAutre(true)}>
                    {t('Autre')}
                  </Pill>
                </div>
                {optAutre && (
                  <div className="relative mt-2">
                    <Input
                      lg
                      inputMode="numeric"
                      value={optMinutes ? String(optMinutes) : ''}
                      onChange={(e) => setOptMinutes(Math.min(240, Number(e.target.value.replace(/\D/g, '')) || 0))}
                      placeholder="20"
                      className="!pe-14"
                      aria-label={t('Temps en plus')}
                    />
                    <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-[0.857rem]">{t('min')}</span>
                  </div>
                )}
              </Field>
              <div className="sheet-cta">
                <Button icon={optEdit ? ICONE.valider : ICONE.ajouter} disabled={!optName.trim() || !Number(optPrice)} onClick={addOption}>
                  {optEdit ? t('Enregistrer') : t('Ajouter')}
                </Button>
              </div>
              {optEdit && (
                <button
                  type="button"
                  className="self-center text-[1rem] font-semibold text-danger"
                  onClick={() => {
                    setOptions((l) => l.filter((x) => x.id !== optEdit));
                    setOptOpen(false);
                  }}
                >
                  {t('Supprimer ce supplément')}
                </button>
              )}
            </div>
          </BottomSheet>
        </>
      )}
      <StepSheet label={existing ? t('Enregistrer') : t("Ajouter une photo")} onClick={() => void submit()} busy={create.isPending || update.isPending} disabled={!name.trim() || !price || duration < 5} />
    </Screen>
  );
}
