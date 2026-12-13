/**
 * La fenêtre des ronds de l'accueil pro (13 déc. 2026, demande du propriétaire) : Ma story, Ma pub,
 * Conseils, Nouveautés, Fidélité s'ouvrent tous ainsi. Elle monte du bas sur le fond de l'accueil
 * (#fafafb + les deux halos), ses blocs arrivent l'un après l'autre ; on la referme en glissant la
 * poignée vers le bas, en touchant le voile, par la croix ou Échap — elle redescend avant de disparaître.
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@/i18n';

export function Fenetre({
  label,
  className,
  onClose,
  children,
}: {
  label: string;
  className?: string;
  onClose: () => void;
  /** Reçoit `fermer`, la fermeture animée, pour les boutons de la fenêtre. */
  children: (fermer: () => void) => ReactNode;
}) {
  const [sortie, setSortie] = useState(false);
  const sortieRef = useRef(false);
  const fermer = () => {
    if (sortieRef.current) return;
    sortieRef.current = true;
    setSortie(true);
    window.setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
  };

  // La page ne défile plus derrière, Échap referme.
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && fermer();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Glisser la poignée vers le bas : au-delà de 110 px la fenêtre part, sinon elle revient en place.
  const panneau = useRef<HTMLDivElement | null>(null);
  const glisse = useRef<{ y: number; dy: number } | null>(null);
  const lacher = () => {
    const g = glisse.current;
    const el = panneau.current;
    glisse.current = null;
    if (!g || !el) return;
    el.style.transition = '';
    el.style.transform = g.dy > 110 ? 'translateY(105%)' : '';
    if (g.dy > 110) fermer();
  };
  const tirer = {
    onPointerDown: (e: RPointerEvent) => {
      glisse.current = { y: e.clientY, dy: 0 };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: RPointerEvent) => {
      const g = glisse.current;
      const el = panneau.current;
      if (!g || !el) return;
      g.dy = Math.max(0, e.clientY - g.y);
      el.style.transition = 'none';
      el.style.transform = `translateY(${g.dy}px)`;
    },
    onPointerUp: lacher,
    onPointerCancel: lacher,
  };

  return createPortal(
    <>
      <button type="button" className={`fen-voile${sortie ? ' out' : ''}`} aria-label={t('Fermer')} onClick={fermer} />
      <div ref={panneau} className={`fen${className ? ` ${className}` : ''}${sortie ? ' out' : ''}`} role="dialog" aria-modal="true" aria-label={label}>
        <div className="fen-poignee" {...tirer} aria-hidden>
          <i />
        </div>
        {children(fermer)}
      </div>
    </>,
    document.body,
  );
}
