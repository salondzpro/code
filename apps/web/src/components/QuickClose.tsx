/**
 * Accueil pro — « Arrêt/Pause » : un bouton icône dans l'en-tête (entre « Votre journée » et le logo) qui ouvre
 * le choix « jusqu'à la fermeture du jour / 1 h / 2 h / 3 h » et pose un blocage tout salon (sans membre) : plus de
 * réservations en ligne immédiatement. Tant qu'il est actif, le bouton passe en rouge (porte ouverte = rouvrir) et
 * une bannière « Fermé jusqu'à … » s'affiche sous les chiffres du jour avec « Rouvrir maintenant ». Le calcul des
 * créneaux (SQL) ignore déjà les blocages : rien d'autre à faire côté client.
 */
import { ICONE } from '@/lib/actionIcons';
import { useEffect, useState } from 'react';
import { PickerSheet } from './Picker';
import { DoorClosed, DoorOpen, Power } from 'lucide-react';
import { ApiError, useProBlockMutations, useProBlocks } from '@salondz/api-client';
import {
  addDaysToKey,
  dayOfWeekFromKey,
  formatTimeDZ,
  isDeviceOnDZTime,
  localDateTimeToISO,
  toLocalDateKey,
} from '@salondz/constants';
import type { OpeningHour } from '@salondz/types';
import { errorText } from './ErrorMessage';
import { BottomSheet, Button, Dim, I, Toast } from './ui';
import { t } from '@/i18n';

const DURATIONS = [1, 2, 3] as const;

/** Blocage « Fermé … » tout salon en cours (posé par ce bouton). */
function useActiveClose() {
  const today = toLocalDateKey();
  const blocks = useProBlocks(today, addDaysToKey(today, 1));
  const now = Date.now();
  return (blocks.data?.items ?? []).find(
    (t) =>
      !t.staffId &&
      new Date(t.startsAt).getTime() <= now &&
      new Date(t.endsAt).getTime() > now &&
      (t.reason ?? '').startsWith('Fermé'),
  );
}

/** Erreur passagère (toast) : l'action est dans l'en-tête, il n'y a pas de place pour un texte. */
function useFlash(): [string | null, (m: string | null) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [msg]);
  return [msg, setMsg];
}

/** Bouton icône de l'en-tête : « Arrêt/Pause » (ou « Rouvrir » quand une fermeture est en cours). */
export function QuickCloseButton({ openingHours }: { openingHours: OpeningHour[] }) {
  const today = toLocalDateKey();
  const active = useActiveClose();
  const { create, remove } = useProBlockMutations();
  const [error, setError] = useFlash();
  const [choosing, setChoosing] = useState(false);
  const now = Date.now();
  const closesAt = openingHours
    .filter((h) => h.dayOfWeek === dayOfWeekFromKey(today) && !h.isClosed)
    .map((h) => h.closesAt)
    .sort()
    .pop();
  const untilClose = closesAt ? localDateTimeToISO(today, closesAt) : null;
  const canCloseDay = !!untilClose && new Date(untilClose).getTime() > now + 60_000;
  // Depuis un appareil hors UTC+1, l'heure de réouverture semble fausse d'une heure : on la nomme.
  const dzNote = isDeviceOnDZTime() ? '' : " (heure d'Alger)";

  /**
   * Des rendez-vous tombent dans la fenêtre : l'API refuse (409 `BLOCK_CONFLICT`) tant qu'on ne dit
   * pas quoi en faire. Avant, le professionnel n'avait qu'un message qui s'effaçait en 4 s et aucun
   * moyen d'avancer. On lui pose la question, comme l'écran Fermetures.
   */
  const [conflit, setConflit] = useState<{ endsAt: string; reason: string; n: number } | null>(null);
  const closeFor = async (endsAt: string, reason: string, cancelBookings = false) => {
    setError(null);
    try {
      await create.mutateAsync({ startsAt: new Date(now).toISOString(), endsAt, reason, ...(cancelBookings ? { cancelBookings: true } : {}) });
      setConflit(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'BLOCK_CONFLICT') {
        const n = Array.isArray(err.details) ? err.details.length : 0;
        setConflit({ endsAt, reason, n });
        return;
      }
      setError(errorText(err));
    }
  };
  const reopen = async () => {
    if (!active) return;
    setError(null);
    try {
      await remove.mutateAsync(active.id);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <>
      {/* Pilule blanche de l'en-tête des Paramètres (maquette validée du 17 déc. 2026). */}
      <button
        type="button"
        className={`pmx-pz${active ? ' on' : ''}`}
        aria-label={
          active ? t("Rouvrir (fermé jusqu'à {time})", { time: formatTimeDZ(active.endsAt) }) : t('Arrêt/Pause')
        }
        title={active ? t('Rouvrir maintenant') : t('Arrêt/Pause')}
        disabled={create.isPending || remove.isPending}
        onClick={() => (active ? void reopen() : setChoosing(true))}
        data-testid="quick-close"
      >
        <I icon={active ? DoorOpen : Power} size={17} strokeWidth={2} /> {active ? t('Rouvrir') : t('Pause')}
      </button>
      {error && <Toast>{error}</Toast>}
      {conflit && (
        <>
          <Dim onClose={() => setConflit(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Des rendez-vous tombent dans cette fermeture')}</div>
            <p className="p">
              {t('{n} rendez-vous sont prévus d’ici là. Les annuler préviendra leurs clients ; sinon, laissez le salon ouvert et prévenez-les vous-même.', { n: conflit.n || '…' })}
            </p>
            <Button icon={ICONE.annulerRdv} variant="d" disabled={create.isPending} onClick={() => void closeFor(conflit.endsAt, conflit.reason, true)}>
              {t('Annuler ces rendez-vous et fermer')}
            </Button>
            <Button icon={ICONE.garder} variant="g" onClick={() => setConflit(null)}>{t('Rester ouvert')}</Button>
          </BottomSheet>
        </>
      )}
      <PickerSheet
        open={choosing}
        onClose={() => setChoosing(false)}
        title={t("Fermer jusqu'à quand ?")}
        value={null}
        onChange={(v) => {
          setChoosing(false);
          if (v === 'day' && untilClose) void closeFor(untilClose, `Fermé · jusqu'à ${closesAt}`);
          else if (v !== 'day')
            void closeFor(new Date(now + Number(v) * 3_600_000).toISOString(), `Fermé · ${v} h`);
        }}
        options={[
          ...(canCloseDay
            ? [
                {
                  value: 'day',
                  label: `Jusqu'à la fermeture (${closesAt})`,
                  hint: t("Plus aucune réservation aujourd'hui"),
                },
              ]
            : []),
          ...DURATIONS.map((h) => ({
            value: String(h),
            label: `Pendant ${h} h`,
            hint: `Réouverture à ${formatTimeDZ(new Date(now + h * 3_600_000))}${dzNote}`,
          })),
        ]}
      />
    </>
  );
}

/** Bannière « Fermé jusqu'à … » + « Rouvrir maintenant », visible seulement pendant une fermeture. */
export function QuickCloseBanner() {
  const active = useActiveClose();
  const { remove } = useProBlockMutations();
  const [error, setError] = useState<string | null>(null);
  if (!active) return null;
  const reopen = async () => {
    setError(null);
    try {
      await remove.mutateAsync(active.id);
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <div className="crd !gap-3 !border-danger-line !bg-cancel-bg">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-danger text-white">
          <I icon={DoorClosed} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1rem] font-semibold text-cancel-fg">
            {t("Fermé jusqu'à")}{' '}{formatTimeDZ(active.endsAt)}
          </span>
          <span className="block text-[0.857rem] text-cancel-fg/80">
            {t("Aucune réservation en ligne d'ici là. Vos rendez-vous déjà pris restent en place.")}
          </span>
        </span>
      </div>
      {error && <p className="text-[1rem] text-danger">{error}</p>}
      <Button variant="g" onClick={() => void reopen()} disabled={remove.isPending}>
        <I icon={DoorOpen} size={18} /> {t("Rouvrir maintenant")}
      </Button>
    </div>
  );
}
