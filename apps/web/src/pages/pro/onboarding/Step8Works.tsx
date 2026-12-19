/**
 * PRO-F 10 — Étape 8 / Mon salon → « Réalisations » : les photos du travail réel (coupes, coiffures, barbes,
 * colorations, ongles…), plusieurs à la fois, sans lien avec une prestation. Section séparée des couvertures
 * (Photos du salon) et de l'image unique de chaque prestation. En réglage : section de la page Photos (`RealisationsSection`).
 */
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Images, Plus, X } from 'lucide-react';
import { useProSalon, useProSalonMutations } from '@salondz/api-client';
import { SALON_MAX_WORKS } from '@salondz/constants';
import { uploadSalonPhoto } from '@/lib/upload';
import { errorText } from '@/components/ErrorMessage';
import { I } from '@/components/ui';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { StepBar, StepSheet, StepTitle, stepPath } from './Shared';
import { t } from '@/i18n';

/** Ajout et retrait des réalisations : une seule logique pour l'inscription et la page Photos. */
export function useRealisations() {
  const salon = useProSalon().data?.salon ?? null;
  const { setWorks } = useProSalonMutations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const works = salon?.works ?? [];
  const room = Math.max(0, SALON_MAX_WORKS - works.length);
  const add = async (files: FileList | null) => {
    if (!salon || !files?.length) return;
    setBusy(true);
    setError(null);
    try {
      const urls: string[] = [];
      for (const f of Array.from(files).slice(0, room)) urls.push(await uploadSalonPhoto(salon.id, f));
      await setWorks.mutateAsync([...works.map((p) => ({ url: p.url })), ...urls.map((url) => ({ url }))]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (url: string) => {
    setError(null);
    try {
      await setWorks.mutateAsync(works.filter((p) => p.url !== url).map((p) => ({ url: p.url })));
    } catch (err) {
      setError(errorText(err));
    }
  };
  return { salon, works, room, busy, error, add, remove, pending: setWorks.isPending };
}

/** Section « Réalisations » de la page Photos (19 déc. 2026 : Photos et Réalisations réunies en une page). */
export function RealisationsSection() {
  const { works, room, busy, error, add, remove, pending } = useRealisations();
  const input = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <div className="spx-g3">
        {works.map((w) => (
          <div key={w.id} className="spx-ph3">
            <img src={w.url} alt="" />
            <button type="button" className="spx-x" aria-label={t('Retirer')} onClick={() => void remove(w.url)} disabled={pending}>
              <I icon={X} size={14} />
            </button>
          </div>
        ))}
        {room > 0 && (
          <button type="button" className="spx-ph3 plus" aria-label={t('Ajouter des réalisations')} onClick={() => input.current?.click()} disabled={busy}>
            <I icon={Plus} size={22} />
            {busy && <small>{t('Envoi…')}</small>}
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function Step8Works() {
  const navigate = useNavigate();
  const { salon, works, busy, error, add, remove, room, pending } = useRealisations();
  const input = useRef<HTMLInputElement | null>(null);
  if (!salon) return <PageLoading />;

  return (
    <Screen bottom={SHEET_PAD} gap={16}>
      <StepBar step={8} backTo={stepPath(6)} />
      <StepTitle icon={Images}>{t('Montrez votre travail')}</StepTitle>
      <div className="g3">
        {works.map((w) => (
          <div key={w.id} className="relative aspect-square overflow-hidden rounded-[var(--radius-card-sm)] bg-line">
            <img src={w.url} alt="" className="h-full w-full object-cover" />
            <button
              type="button"
              className="absolute end-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white"
              aria-label={t("Retirer")}
              onClick={() => void remove(w.url)}
              disabled={pending}
            >
              <I icon={X} size={16} />
            </button>
          </div>
        ))}
        {room > 0 && (
          <button
            type="button"
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-[var(--radius-card-sm)] border border-dashed border-line bg-fill text-subtle"
            onClick={() => input.current?.click()}
            disabled={busy}
            aria-label={t("Ajouter des réalisations")}
          >
            <I icon={Plus} size={26} />
            <span className="text-[1rem]">{busy ? t('Envoi…') : t('Ajouter')}</span>
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = '';
        }}
      />
      <p className="p text-[0.857rem]">{t('{n} sur {max}', { n: works.length, max: SALON_MAX_WORKS })}</p>
      {error && (
        <p className="text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}
      <StepSheet label={works.length ? t('Continuer') : t('Continuer sans photo')} hint={t("Modifiable ensuite depuis Mon salon.")} onClick={() => navigate(stepPath(9))} busy={busy} />
    </Screen>
  );
}
