/**
 * « MONTANT ENCAISSÉ » (maquette du 10 déc. 2026, écran 5) : « Terminé » d'un rendez-vous à prix
 * « à partir de ». Le montant est prérempli au minimum (suppléments compris) ; la pro l'ajuste, puis
 * « Encaisser » termine le rendez-vous avec le vrai montant — ses statistiques restent justes.
 */
import { useState } from 'react';
import { useProBookingMutations } from '@salondz/api-client';
import { BottomSheet, Button, Dim, Field, Input } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

export function EncaisserSheet({ booking, onClose, onDone }: { booking: { id: string; priceDa: number }; onClose: () => void; onDone?: () => void }) {
  const { setStatus } = useProBookingMutations();
  const [montant, setMontant] = useState(String(booking.priceDa));
  const priceDa = Math.min(1_000_000, Number(montant) || 0);
  return (
    <>
      <Dim onClose={onClose} />
      <BottomSheet modal>
        <div className="flex flex-col gap-3">
          <b className="text-[1.143rem]">{t('Montant encaissé')}</b>
          <Field label={t('Montant')} htmlFor="enc-montant">
            <div className="relative">
              <Input id="enc-montant" lg inputMode="numeric" dir="ltr" value={montant} onChange={(e) => setMontant(e.target.value.replace(/\D/g, ''))} className="!pe-12" />
              <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-[0.857rem]">DA</span>
            </div>
          </Field>
          <ErrorMessage error={setStatus.error} />
          <div className="sheet-cta">
            <Button
              icon={ICONE.credit}
              loading={setStatus.isPending}
              disabled={!priceDa}
              onClick={() =>
                void setStatus
                  .mutateAsync({ id: booking.id, status: 'completed', priceDa })
                  .then(() => {
                    onClose();
                    onDone?.();
                  })
                  .catch(() => undefined)
              }
            >
              {t('Encaisser')}
            </Button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
