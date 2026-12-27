/**
 * Confiance d'un salon (27 déc. 2026, maquette /maquettes/avis validée) : la note, et À CÔTÉ les
 * rendez-vous honorés. Un client silencieux compte dans le second chiffre, jamais dans la note.
 * Rien ne s'affiche tant qu'il n'y a ni avis ni rendez-vous honoré.
 */
import { Check, Star } from 'lucide-react';
import { useSalonTrust } from '@salondz/api-client';
import type { SalonPublic } from '@salondz/types';
import { formatRating } from '@/lib/clientPrefs';
import { I } from './ui';
import { t } from '@/i18n';

export function SalonConfiance({ salon, onAvis }: { salon: Pick<SalonPublic, 'id' | 'ratingAvg' | 'ratingCount'>; onAvis: () => void }) {
  const trust = useSalonTrust(salon.id).data;
  const honored = trust?.honored ?? 0;
  if (!salon.ratingCount && !honored) return null;
  return (
    <section className="cfi">
      <div className="cfi-n">
        {salon.ratingCount > 0 && (
          <button type="button" onClick={onAvis}>
            <b dir="ltr">{formatRating(salon.ratingAvg)}</b>
            <span>
              <I icon={Star} size={13} className="fill-current" /> {t('{n} avis', { n: salon.ratingCount })}
            </span>
          </button>
        )}
        {honored > 0 && (
          <div>
            <b dir="ltr">{honored}</b>
            <span>{honored === 1 ? t('rendez-vous honoré') : t('rendez-vous honorés')}</span>
          </div>
        )}
      </div>
      {trust?.noIssue && (
        <p className="cfi-ok">
          <I icon={Check} size={16} /> {t('Aucun problème signalé')}
        </p>
      )}
    </section>
  );
}
