/**
 * « CHOISIR » UNE PRESTATION À SUPPLÉMENTS (maquette du 10 déc. 2026, écran 4) : fenêtre du bas avec la
 * prestation (prix, durée), une case DÉCOCHÉE par supplément, le total qui suit, puis « Choisir un
 * créneau ». Une prestation sans supplément passe directement à l'horaire, comme avant.
 * Un seul crochet pour la page du salon, la liste des prestations et la fiche prestation.
 */
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { formatDA, formatPrix } from '@salondz/constants';
import type { Service } from '@salondz/types';
import { writeDraft } from '@/lib/bookingDraft';
import { formatDuration } from '@/lib/format';
import { ICONE } from '@/lib/actionIcons';
import { BottomSheet, Button, Checkbox, Dim, I } from '@/components/ui';
import { X } from 'lucide-react';
import { t } from '@/i18n';

export function useChoixPrestation(slug: string, services: Service[]): { choisir: (id: string) => void; fenetre: ReactNode } {
  const navigate = useNavigate();
  const [ouverte, setOuverte] = useState<Service | null>(null);
  const aller = (sv: Service, optionIds: string[]) => {
    writeDraft(slug, { serviceIds: [sv.id], optionIds, startsAt: undefined });
    navigate(`/s/${slug}/reserver/quand`);
  };
  const choisir = (id: string) => {
    const sv = services.find((x) => x.id === id);
    if (!sv) return;
    if (sv.options?.length) setOuverte(sv);
    else aller(sv, []);
  };
  const fenetre = ouverte ? (
    <OptionsSheet
      service={ouverte}
      onClose={() => setOuverte(null)}
      onDone={(ids) => {
        const sv = ouverte;
        setOuverte(null);
        aller(sv, ids);
      }}
    />
  ) : null;
  return { choisir, fenetre };
}

function OptionsSheet({ service, onClose, onDone }: { service: Service; onClose: () => void; onDone: (optionIds: string[]) => void }) {
  const [ids, setIds] = useState<string[]>([]);
  const options = service.options ?? [];
  const prises = options.filter((o) => ids.includes(o.id));
  const total = service.priceDa + prises.reduce((a, o) => a + o.priceDa, 0);
  const minutes = service.durationMinutes + prises.reduce((a, o) => a + (o.minutes ?? 0), 0);
  const basculer = (id: string) => setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  return (
    <>
      <Dim onClose={onClose} />
      <BottomSheet modal>
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <b className="block text-[1.143rem]">{service.name}</b>
              <span className="block text-[1rem] text-muted" dir="ltr">
                {formatPrix(service.priceDa, service.priceFrom)} · {formatDuration(service.durationMinutes)}
              </span>
            </span>
            <button type="button" className="rcp-x" aria-label={t('Fermer')} onClick={onClose}>
              <I icon={X} size={18} />
            </button>
          </div>
          <div className="crd !gap-0 !py-1">
            {options.map((o) => {
              const on = ids.includes(o.id);
              return (
                <div key={o.id} className="li !py-3 cursor-pointer" onClick={() => basculer(o.id)}>
                  {/* Le toucher remonte à la ligne : un seul basculement. */}
                  <Checkbox on={on} onChange={() => undefined} label={o.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[1rem] font-semibold">{o.name}</span>
                    {!!o.minutes && <span className="block text-[0.857rem] text-muted">+ {formatDuration(o.minutes)}</span>}
                  </span>
                  <b className="flex-none text-[1rem]" dir="ltr">+ {formatDA(o.priceDa)}</b>
                </div>
              );
            })}
          </div>
          <div className="flex items-baseline justify-between gap-3 text-[1rem]">
            <span className="text-muted">
              {t('Total')} · {formatDuration(minutes)}
            </span>
            <b className="text-[1.143rem]" dir="ltr">{formatPrix(total, service.priceFrom)}</b>
          </div>
          <Button icon={ICONE.autreCreneau} onClick={() => onDone(ids)}>
            {t('Choisir un créneau')}
          </Button>
        </div>
      </BottomSheet>
    </>
  );
}
