/**
 * RÈGLES DE RÉSERVATION (Paramètres) — réduites à l'essentiel le 15 nov. 2026 (demande du propriétaire :
 * « supprime définitivement tous les paramètres pas utiles »). Trois lignes, une carte :
 *   Je valide chaque demande · Réserver au plus tard · Annulation gratuite jusqu'à.
 * BOUCLIER (26 nov. 2026, demande du propriétaire) : + Prestations par rendez-vous (3 par défaut depuis le 5 déc.) et
 *   Rendez-vous à venir par client (2 par défaut) — un client ne remplit plus la journée du pro.
 * 22 déc. 2026 (demande du propriétaire) : + Photo d'exemple (la cliente en joint une ou non) et Entre deux
 *   rendez-vous (0 min = enchaîner). Délai et annulation : deux choix rapides et « Autre » à saisir (`ValueSheet`).
 * + Heures proposées (0088) : toutes les 15 min, ou au rythme de la prestation.
 * Retirés de l'affichage, partout : rendez-vous en même temps, pas des
 * créneaux, réservable jusqu'à, report par le client, et les blocs d'information. Leurs valeurs en base
 * restent celles d'aujourd'hui (défauts du salon) ; rien n'est remis à zéro.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useBookingGuard, useContactSettings, useProSalon, useProSalonMutations, useSaveBookingGuard, useSaveContactSettings } from '@salondz/api-client';
import { BUFFER_CHOICES, BUFFER_MAX, CANCEL_HOURS_CHOICES, CANCEL_HOURS_MAX, BOOKING_GUARD_DEFAULT, BOOKING_GUARD_SERVICES_CHOICES, BOOKING_GUARD_UPCOMING_CHOICES, reglesConseillees } from '@salondz/constants';
import { errorText } from '@/components/ErrorMessage';
import { I, Toggle } from '@/components/ui';
import { ValueSheet } from '@/components/ValueSheet';
import { PickerField } from '@/components/Picker';
import { Screen, SHEET_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { CalendarCheck, CalendarDays, CalendarX, Check, ChevronDown, Clock, Hourglass, ImagePlus, Layers, Phone, Timer } from 'lucide-react';
import { Carte, CapsuleBas, Ligne, Tete, TitreSection } from '@/components/SousPage';
import { t } from '@/i18n';

const LEAD = [
  { v: 30, l: '30 min' },
  { v: 60, l: '1 h' },
  { v: 120, l: '2 h' },
  { v: 240, l: '4 h' },
  { v: 1440, l: '24 h' },
];

/** Valeur à droite d'une ligne, qui ouvre sa fenêtre (même dessin que `PickerField` inline). */
function Valeur({ label, children, onClick }: { label: string; children: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={`${label} : ${children}`} aria-haspopup="dialog" onClick={onClick} className="flex max-w-[60%] items-center gap-1 text-end text-[1rem]">
      <span className="truncate">{children}</span>
      <I icon={ChevronDown} size={16} className="flex-none text-subtle" />
    </button>
  );
}

export function Step10Availability() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const { updateSalon } = useProSalonMutations();
  const [manual, setManual] = useState(false);
  const [lead, setLead] = useState(120);
  const [cancel, setCancel] = useState(2);
  const [buffer, setBuffer] = useState(0);
  const [parDuree, setParDuree] = useState(false);
  const [fenetre, setFenetre] = useState<'delai' | 'annulation' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Numéro visible par les clients (26 nov. 2026) : bouton « Appeler » côté client si oui.
  const contactQ = useContactSettings();
  const saveContact = useSaveContactSettings();
  const [showPhone, setShowPhone] = useState(false);
  useEffect(() => {
    if (contactQ.data) setShowPhone(contactQ.data.showPhone);
  }, [contactQ.data]);
  const guardQ = useBookingGuard();
  const saveGuard = useSaveBookingGuard();
  const [maxServices, setMaxServices] = useState<number>(BOOKING_GUARD_DEFAULT.maxServices);
  const [maxUpcoming, setMaxUpcoming] = useState<number>(BOOKING_GUARD_DEFAULT.maxUpcoming);
  const [photos, setPhotos] = useState(BOOKING_GUARD_DEFAULT.clientPhotos);
  useEffect(() => {
    if (!guardQ.data) return;
    setPhotos(guardQ.data.clientPhotos);
    setMaxServices(guardQ.data.maxServices);
    setMaxUpcoming(guardQ.data.maxUpcoming);
  }, [guardQ.data]);

  useEffect(() => {
    if (!salon) return;
    setManual(!salon.autoConfirm);
    setLead(salon.bookingLeadTimeMinutes);
    setCancel(salon.cancelMinHours ?? 2);
    setBuffer(salon.bufferMinutes ?? 0);
    setParDuree(!!salon.slotsByDuration);
  }, [salon]);

  if (!salon) return <PageLoading />;
  const leads = LEAD.some((l) => l.v === lead) ? LEAD : [...LEAD, { v: lead, l: `${lead} min` }].sort((a, b) => a.v - b.v);

  const conseilDuree = reglesConseillees(salon.genderTarget).slotsByDuration;

  const save = async () => {
    setError(null);
    try {
      await Promise.all([
        updateSalon.mutateAsync({ bookingLeadTimeMinutes: lead, cancelMinHours: cancel, autoConfirm: !manual, bufferMinutes: buffer, slotsByDuration: parDuree }),
        saveGuard.mutateAsync({ maxServices, maxUpcoming, clientPhotos: photos }),
        saveContact.mutateAsync({ showPhone }),
      ]);
      navigate('/pro/parametres');
    } catch (err) {
      setError(errorText(err));
    }
  };

  const etat = JSON.stringify([manual, lead, cancel, buffer, parDuree, showPhone, maxServices, maxUpcoming, photos]);
  const initial = contactQ.data && guardQ.data ? JSON.stringify([!salon.autoConfirm, salon.bookingLeadTimeMinutes, salon.cancelMinHours ?? 2, salon.bufferMinutes ?? 0, !!salon.slotsByDuration, contactQ.data.showPhone, guardQ.data.maxServices, guardQ.data.maxUpcoming, guardQ.data.clientPhotos]) : null;
  const busy = updateSalon.isPending || saveGuard.isPending || saveContact.isPending;

  return (
    <Screen bottom={SHEET_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Règles')} retour="/pro/parametres" />
      <Carte className="mt-3">
        <Ligne icone={CalendarCheck} titre={t('Je valide chaque demande')} droite={<Toggle on={manual} onChange={setManual} label={t('Validation manuelle')} />} />
        <Ligne icone={Phone} titre={t('Numéro visible')} droite={<Toggle on={showPhone} onChange={setShowPhone} label={t('Afficher mon numéro aux clients')} />} />
        <Ligne icone={ImagePlus} titre={t('Photo d’exemple')} droite={<Toggle on={photos} onChange={setPhotos} label={t('Accepter une photo d’exemple des clientes')} />} />
      </Carte>
      <TitreSection>{t('Délais')}</TitreSection>
      <Carte>
        <Ligne icone={Clock} titre={t('Créneaux')} droite={<PickerField inline label={t('Heures proposées')} value={parDuree ? 1 : 0} onChange={(v) => setParDuree(v === 1)} options={[{ value: 0, label: t('Toutes les 15 min'), hint: conseilDuree ? undefined : t('Recommandé') }, { value: 1, label: t('Selon la prestation'), hint: `${conseilDuree ? `${t('Recommandé')} · ` : ''}${t('2 h : 9:00, 11:00, 13:00')}` }]} />} />
        <Ligne icone={Timer} titre={t('Entre deux rendez-vous')} droite={<Valeur label={t('Délai entre deux rendez-vous')} onClick={() => setFenetre('delai')}>{`${buffer} min`}</Valeur>} />
        <Ligne icone={Hourglass} titre={t('Au plus tard')} droite={<PickerField inline label={t('Délai minimum de réservation')} value={lead} onChange={setLead} options={leads.map((l) => ({ value: l.v, label: t('{n} avant', { n: l.l }) }))} />} />
        <Ligne icone={CalendarX} titre={t('Annulation gratuite')} droite={<Valeur label={t('Annulation gratuite')} onClick={() => setFenetre('annulation')}>{cancel === 0 ? t('À tout moment') : t('{n} h avant', { n: cancel })}</Valeur>} />
      </Carte>
      <TitreSection>{t('Limites par cliente')}</TitreSection>
      <Carte>
        <Ligne icone={Layers} titre={t('Prestations par rendez-vous')} droite={<PickerField inline label={t('Prestations par rendez-vous')} value={maxServices} onChange={setMaxServices} options={BOOKING_GUARD_SERVICES_CHOICES.map((n) => ({ value: n, label: String(n) }))} />} />
        <Ligne icone={CalendarDays} titre={t('Rendez-vous à venir')} droite={<PickerField inline label={t('Rendez-vous à venir par client')} value={maxUpcoming} onChange={setMaxUpcoming} options={BOOKING_GUARD_UPCOMING_CHOICES.map((n) => ({ value: n, label: String(n) }))} />} />
      </Carte>
      {fenetre === 'delai' && (
        <ValueSheet
          title={t('Délai entre deux rendez-vous')}
          value={buffer}
          choices={BUFFER_CHOICES.map((n) => ({ value: n, label: `${n} min` }))}
          min={0}
          max={BUFFER_MAX}
          unitLabel="min"
          onClose={() => setFenetre(null)}
          onDone={(n) => {
            setBuffer(n);
            setFenetre(null);
          }}
        />
      )}
      {fenetre === 'annulation' && (
        <ValueSheet
          title={t('Annulation gratuite')}
          value={cancel}
          choices={CANCEL_HOURS_CHOICES.map((n) => ({ value: n, label: n === 0 ? t('À tout moment') : t('{n} h avant', { n }) }))}
          min={0}
          max={CANCEL_HOURS_MAX}
          unitLabel={t('h avant')}
          onClose={() => setFenetre(null)}
          onDone={(n) => {
            setCancel(n);
            setFenetre(null);
          }}
        />
      )}
      {error && (
        <p className="mt-3 text-[1rem] text-danger" role="alert">
          {error}
        </p>
      )}
      {initial !== null && etat !== initial && (
        <CapsuleBas icone={Check} onClick={() => void save()} disabled={busy}>
          {busy ? t('Enregistrement…') : t('Enregistrer')}
        </CapsuleBas>
      )}
    </Screen>
  );
}
