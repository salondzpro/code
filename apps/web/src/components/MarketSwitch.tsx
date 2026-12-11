/**
 * Bascule « Femmes | Hommes » de la place de marché (11 déc. 2026, demande du propriétaire :
 * comprendre d'un coup d'œil dans quel côté on est, et passer de l'un à l'autre d'un glissé).
 * Deux faces côte à côte, la pastille blanche se pose sur le côté affiché ; toucher l'autre face
 * ou glisser le doigt dessus change de côté. Visages de l'inscription (`GenderFaces`).
 */
import { useRef } from 'react';
import { VisageFemme, VisageHomme } from '@/components/GenderFaces';
import { t } from '@/i18n';

type Market = 'men' | 'women';

export function MarketSwitch({ market, onChange }: { market: Market; onChange: (m: Market) => void }) {
  const depart = useRef<number | null>(null);
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

  const fin = (x: number) => {
    if (depart.current == null) return;
    const dx = (x - depart.current) * (rtl ? -1 : 1);
    depart.current = null;
    if (dx > 28) onChange('men');
    else if (dx < -28) onChange('women');
  };

  return (
    <div
      className={`mk-sw ${market === 'women' ? 'is-f' : 'is-h'}`}
      role="tablist"
      aria-label={t('Sélectionnez un professionnel')}
      onPointerDown={(e) => (depart.current = e.clientX)}
      onPointerUp={(e) => fin(e.clientX)}
      onPointerCancel={() => (depart.current = null)}
    >
      <span className="mk-sw-pastille" aria-hidden />
      <button
        type="button"
        role="tab"
        aria-selected={market === 'women'}
        className={market === 'women' ? 'on' : ''}
        onClick={() => onChange('women')}
      >
        <span className="mk-sw-v">
          <VisageFemme size={30} />
        </span>
        {t('Femmes')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={market === 'men'}
        className={market === 'men' ? 'on' : ''}
        onClick={() => onChange('men')}
      >
        <span className="mk-sw-v">
          <VisageHomme size={30} />
        </span>
        {t('Hommes')}
      </button>
    </div>
  );
}
