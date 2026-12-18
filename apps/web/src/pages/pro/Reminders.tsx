/**
 * Rappels, version minimaliste : le titre, un crayon pour le message, Aujourd'hui / Demain, puis une
 * ligne par rendez-vous confirmé et pas encore rappelé, avec trois icônes : WhatsApp et SMS (message
 * déjà écrit), appel. Un message envoyé fait quitter la liste ; un appel non,
 * il peut rester sans réponse. Par défaut, les prochains rendez-vous d'aujourd'hui ; demain se prépare
 * d'un toucher.
 */
import { ICONE } from '@/lib/actionIcons';
import { useState } from 'react';
import { Check, Pencil, Send, X } from 'lucide-react';
import { useProSalon } from '@salondz/api-client';
import { addDaysToKey, formatTimeDZ, toLocalDateKey } from '@salondz/constants';
import type { BookingWithStaff, SalonOwnerView } from '@salondz/types';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { PageLoading } from '@/components/PageLoading';
import { BottomSheet, Button, Dim, I, IconButton, Skeleton, Textarea } from '@/components/ui';
import { ClientContact } from '@/components/ClientContact';
import {
  defaultReminderMessage,
  answerReminder,
  fillReminder,
  remindedLabel,
  readReminderMessage,
  saveReminderMessage,
  usePendingReminder,
  useReminded,
  useReminderBookings,
} from '@/lib/reminders';
import { t } from '@/i18n';

type Day = 'today' | 'tomorrow';

const TAGS = [
  { key: 'prenom', label: 'Prénom' },
  { key: 'prestation', label: 'Prestation' },
  { key: 'jour', label: 'Jour' },
  { key: 'heure', label: 'Heure' },
];

function MessageSheet({
  salon,
  sample,
  onClose,
}: {
  salon: SalonOwnerView;
  sample: BookingWithStaff | undefined;
  onClose: () => void;
}) {
  const [text, setText] = useState(() => readReminderMessage(salon.id));
  return (
    <>
      <Dim onClose={onClose} />
      <BottomSheet modal className="max-h-[88vh] overflow-y-auto">
        <div className="h2 !text-[1.286rem]">{t('Modifier le message')}</div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={400} aria-label={t('Modifier le message')} />
        <div className="flex flex-wrap gap-1.5">
          {TAGS.map((x) => (
            <button key={x.key} type="button" className="rp-tag" onClick={() => setText((v) => `${v.trimEnd()} {${x.key}}`)}>
              + {t(x.label)}
            </button>
          ))}
        </div>
        {sample && <p className="rp-prev">{fillReminder(text, sample, salon)}</p>}
        <Button icon={ICONE.enregistrer}
          className="ag9-b"
          onClick={() => {
            saveReminderMessage(salon.id, text);
            onClose();
          }}
        >
          {t('Enregistrer')}
        </Button>
        <button type="button" className="rp-reset" onClick={() => setText(defaultReminderMessage())}>
          {t('Revenir au message d’origine')}
        </button>
      </BottomSheet>
    </>
  );
}

export function Reminders() {
  const salon = useProSalon().data?.salon ?? null;
  const today = toLocalDateKey();
  const tomorrow = addDaysToKey(today, 1);
  const { list, items } = useReminderBookings(!!salon);
  const sent = useReminded();
  const pending = usePendingReminder();
  const [day, setDay] = useState<Day>('today');
  const [editing, setEditing] = useState(false);
  if (!salon) return <PageLoading />;

  const key = day === 'today' ? today : tomorrow;
  const ofDay = items.filter((b) => toLocalDateKey(new Date(b.startsAt)) === key);
  const waiting = ofDay.filter((b) => !sent[b.id]);
  const notified = ofDay.filter((b) => sent[b.id]);
  const team = salon.staff.filter((m) => m.isActive).length > 1;

  const ligne = (b: BookingWithStaff, fait: boolean) => (
    <div key={b.id} className={`rmx-r${fait ? ' dn' : ''}`}>
      <span className="dmx-tb sm" dir="ltr">
        <b>{formatTimeDZ(b.startsAt)}</b>
      </span>
      <span className="min-w-0 flex-1">
        <span className="dmx-n">{b.clientName}</span>
        {fait ? (
          <span className="rmx-ok">
            <I icon={Check} size={13} strokeWidth={3} />
            {remindedLabel(sent[b.id]!)}
          </span>
        ) : (
          <span className="dmx-s">
            {b.serviceName}
            {team && b.staff ? ` · ${b.staff.displayName}` : ''}
          </span>
        )}
      </span>
      {fait ? null : pending?.id === b.id ? (
        <span className="rp-q">
          <span>{pending.via === 'call' ? t('Joint ?') : t('Envoyé ?')}</span>
          <button type="button" className="rp-i" aria-label={t('Non')} title={t('Non')} onClick={() => answerReminder(false)}>
            <I icon={X} size={18} />
          </button>
          <button type="button" className="rp-i yes" aria-label={t('Oui')} title={t('Oui')} onClick={() => answerReminder(true)}>
            <I icon={Check} size={18} />
          </button>
        </span>
      ) : b.clientPhone ? (
        <ClientContact booking={b} salon={salon} sansSms />
      ) : (
        <span className="rp-no">{t('Sans numéro')}</span>
      )}
    </div>
  );
  const compte = (d: Day) =>
    items.filter((b) => toLocalDateKey(new Date(b.startsAt)) === (d === 'today' ? today : tomorrow) && !sent[b.id]).length;

  return (
    <Screen bottom={NAV_PAD} gap={0} className="rmx rfx">
      {/* MAQUETTE VALIDÉE (17 déc. 2026, `maquettes/pages-pro/`) : le nombre est dans l'onglet et
          nulle part ailleurs ; une carte « à prévenir », une carte « déjà prévenues », pâlie. */}
      <div className="mpg-hd">
        <h1>{t('Rappels')}</h1>
        <IconButton aria-label={t('Modifier le message')} title={t('Modifier le message')} onClick={() => setEditing(true)}>
          <I icon={Pencil} size={18} />
        </IconButton>
      </div>
      <div className="rvp-seg dmx-seg" role="tablist" aria-label={t('Jour')}>
        {(['today', 'tomorrow'] as Day[]).map((d) => {
          const n = list.data ? compte(d) : 0;
          return (
            <button key={d} type="button" role="tab" aria-selected={day === d} className={day === d ? 'on' : ''} onClick={() => setDay(d)}>
              {d === 'today' ? t("Aujourd'hui") : t('Demain')}
              {n > 0 && <em className="p">{n}</em>}
            </button>
          );
        })}
      </div>
      {list.isError && <ErrorMessage error={list.error} retry={() => list.refetch()} />}
      {list.isPending && <Skeleton className="mt-4 h-[9rem] w-full !rounded-[14px]" />}
      {list.data && waiting.length === 0 && notified.length === 0 && (
        <div className="rp-empty">
          <I icon={Send} size={28} strokeWidth={1.6} />
          <span>{t('Aucun rappel à envoyer')}</span>
        </div>
      )}
      {waiting.length > 0 && <div className="mpg-card dmx-l rmx-l">{waiting.map((b) => ligne(b, false))}</div>}
      {notified.length > 0 && (
        <>
          <div className="a7-h">
            <b>{t('Déjà prévenus')}</b>
          </div>
          <div className="mpg-card dmx-l">{notified.map((b) => ligne(b, true))}</div>
        </>
      )}
      {editing && <MessageSheet salon={salon} sample={waiting[0] ?? items[0]} onClose={() => setEditing(false)} />}
    </Screen>
  );
}
