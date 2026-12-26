/**
 * LES OFFRES EN GLISSANT (26 déc. 2026, demande du propriétaire : « bien glissant, animation très fluide, pour que
 * tout le monde comprenne »). Un seul composant pour salondz.com et `/professionnels`.
 *
 *   - défilement NATIF du doigt, arrêt net sur chaque carte ; le trait des onglets et la taille des cartes suivent
 *     le doigt en continu (`--p`, `--e`, transformations seulement) ;
 *   - à l'arrivée, les cartes font un petit aller-retour, une fois : on voit que ça glisse ;
 *   - les avantages de la carte au centre s'affichent l'un après l'autre.
 *
 * Assez large (≥ 1000 px) : les trois cartes côte à côte, sans onglets.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { formatDA, supportWhatsAppUrl } from '@salondz/constants';
import { WhatsAppLogo } from '@/components/BrandIcons';
import { OffreCarte, useOffres } from '@/components/Plans';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

/** Position de défilement (toujours positive, même en arabe) où chaque carte est au centre. */
function arrets(el: HTMLElement): number[] {
  const max = Math.max(1, el.scrollWidth - el.clientWidth);
  const c = [...el.children] as HTMLElement[];
  return c.map((x) => Math.min(max, Math.max(0, Math.abs(x.offsetLeft + x.offsetWidth / 2 - (c[0]!.offsetLeft + c[0]!.offsetWidth / 2)) - (el.clientWidth - c[0]!.offsetWidth) / 2 + parseFloat(getComputedStyle(el).paddingInlineStart || '0'))));
}

export function OffresGlissantes({ creer, onCreer, cadeau }: { creer: string; onCreer?: () => void; cadeau?: number }) {
  const { plans, promo } = useOffres();
  const racine = useRef<HTMLDivElement>(null);
  const piste = useRef<HTMLDivElement>(null);
  const [vue, setVue] = useState(0);

  useEffect(() => {
    const el = piste.current;
    const r = racine.current;
    if (!el || !r) return;
    let raf = 0;
    let pts = arrets(el);
    const mesure = () => {
      pts = arrets(el);
      demander();
    };
    const suivre = () => {
      raf = 0;
      // En arabe, `scrollLeft` est négatif : seule la distance compte.
      const x = Math.abs(el.scrollLeft);
      let i0 = 0;
      while (i0 < pts.length - 2 && x > pts[i0 + 1]!) i0 += 1;
      const p = pts.length < 2 ? 0 : Math.min(pts.length - 1, Math.max(0, i0 + (x - pts[i0]!) / Math.max(1, pts[i0 + 1]! - pts[i0]!)));
      r.style.setProperty('--p', p.toFixed(3));
      [...el.children].forEach((c, i) => (c as HTMLElement).style.setProperty('--e', Math.min(1, Math.abs(i - p)).toFixed(3)));
      setVue(Math.round(p));
    };
    const demander = () => {
      if (!raf) raf = requestAnimationFrame(suivre);
    };
    suivre();
    el.addEventListener('scroll', demander, { passive: true });
    const ro = new ResizeObserver(mesure);
    ro.observe(el);
    const obs = new IntersectionObserver(
      // Plusieurs mesures peuvent arriver ensemble (saut direct à `#offres`) : une seule suffit.
      (vues) => {
        if (!vues.some((v) => v.isIntersecting)) return;
        r.classList.add('vu');
        obs.disconnect();
      },
      { threshold: 0.2 },
    );
    obs.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('scroll', demander);
      ro.disconnect();
      obs.disconnect();
    };
  }, [plans.length]);

  const aller = (i: number) => {
    const el = piste.current;
    if (!el) return;
    const sens = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
    el.scrollTo({ left: sens * (arrets(el)[i] ?? 0), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <div className="og" ref={racine} style={{ '--n': plans.length } as CSSProperties}>
      <div className="og-on" role="tablist" aria-label={t('Offres')}>
        {plans.map((p, i) => (
          <button key={p.id} type="button" role="tab" aria-selected={i === vue} className={i === vue ? 'on' : ''} onClick={() => aller(i)}>
            {t(p.name)}
          </button>
        ))}
        <i aria-hidden />
      </div>
      <div className="og-pi" ref={piste}>
        {plans.map((p, i) => (
          <div key={p.id} className={`og-ca${i === vue ? ' on' : ''}`}>
            <OffreCarte plan={p} promo={promo} conseil={p.id === 'salon'} cadeau={cadeau}>
              {p.id === 'free' ? (
                <Link to={creer} className="btn g" onClick={onCreer}>
                  <I icon={ICONE.creerEspace} size={18} />
                  {t('Commencer gratuitement')}
                </Link>
              ) : (
                <a
                  className="btn g"
                  href={supportWhatsAppUrl(t('Bonjour, je veux l’offre {offre} à {prix} par mois{salon}.', { offre: t(p.name), prix: formatDA(promo ? p.promo : p.price), salon: '' }))}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppLogo size={18} />
                  {t('Choisir {offre}', { offre: t(p.name) })}
                </a>
              )}
            </OffreCarte>
          </div>
        ))}
      </div>
      <p className="ab-note">{t('Paiement par BaridiMob ou CCP. Vos clients ne paient jamais.')}</p>
    </div>
  );
}
