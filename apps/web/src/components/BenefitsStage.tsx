/**
 * LA VITRINE DES AVANTAGES (10 déc. 2026, demande du propriétaire : « une belle animation qui affiche
 * les bénéfices de Salon DZ, bien adaptée à ce que les Algériens cherchent : direct, méfiants, qui
 * n'aiment pas changer leurs habitudes »). Sur salondz.com, sous la phrase d'accroche.
 *
 * Six avantages, chacun avec un petit écran qui s'anime (lien Instagram, versement sur le CCP, carte de
 * fidélité, promotions, clientes et contacts, rappels). Chaque écran est dessiné ici avec les mêmes
 * couleurs et formes que l'application : rien d'inventé, aucune promesse chiffrée. Le texte parle
 * comme un bon commercial du métier : une idée, une phrase, ce que la professionnelle y gagne.
 *
 * Défilement : une barre de progression sous l'avantage affiché fait avancer au suivant (4,8 s) ; un
 * toucher la met en pause, un balayage ou une pastille change d'avantage. Sous `prefers-reduced-motion`
 * rien ne défile seul. Styles : `styles/portes.css`.
 */
import { useRef, useState, type CSSProperties } from 'react';
import { Banknote, Bell, CalendarCheck, Check, Gift, Instagram, Link2, Lock, Percent, Phone, Users, type LucideIcon } from 'lucide-react';
import { I } from '@/components/ui';
import { t } from '@/i18n';

type Couleur = 'rose' | 'bleu' | 'vert' | 'orange';

const AVANTAGES: { cle: string; icone: LucideIcon; couleur: Couleur; titre: string; texte: string }[] = [
  { cle: 'instagram', icone: Instagram, couleur: 'rose', titre: 'Votre lien Instagram', texte: 'Un lien dans votre bio. Elles réservent sans vous écrire.' },
  { cle: 'ccp', icone: Banknote, couleur: 'vert', titre: 'L’acompte sur votre CCP', texte: 'La cliente verse, vous validez le reçu. Vous restez maîtresse.' },
  { cle: 'fidelite', icone: Gift, couleur: 'bleu', titre: 'Carte de fidélité', texte: 'Un cadeau après quelques visites, à votre façon. Elles reviennent.' },
  { cle: 'promo', icone: Percent, couleur: 'orange', titre: 'Promotions', texte: 'Une réduction sur une prestation, pour une semaine. En deux touchers.' },
  { cle: 'clientes', icone: Users, couleur: 'rose', titre: 'Clientes et contacts', texte: 'Leurs numéros, leur historique, vos notes. Tout reste chez vous.' },
  { cle: 'rappels', icone: Bell, couleur: 'bleu', titre: 'Des rappels automatiques', texte: 'Elle est prévenue 1 h puis 30 min avant son rendez-vous.' },
];

const DUREE = 4800;

export function BenefitsStage() {
  const [i, setI] = useState(0);
  const [pause, setPause] = useState(false);
  const x0 = useRef<number | null>(null);
  const a = AVANTAGES[i]!;
  const aller = (n: number) => setI((n + AVANTAGES.length) % AVANTAGES.length);

  return (
    <section
      className={`bs pt-c-${a.couleur}`}
      aria-roledescription="carousel"
      aria-label={t('Ce que vous gagnez avec Salon DZ')}
      onPointerEnter={() => setPause(true)}
      onPointerLeave={() => setPause(false)}
      onTouchStart={(e) => {
        x0.current = e.touches[0]?.clientX ?? null;
        setPause(true);
      }}
      onTouchEnd={(e) => {
        const d = (e.changedTouches[0]?.clientX ?? 0) - (x0.current ?? 0);
        if (x0.current !== null && Math.abs(d) > 40) aller(i + (d < 0 ? 1 : -1) * (document.dir === 'rtl' ? -1 : 1));
        x0.current = null;
        setPause(false);
      }}
    >
      <div className="bs-vis" aria-hidden>
        <div key={a.cle} className="bs-scene">
          <Scene cle={a.cle} />
        </div>
      </div>

      <div key={`t-${a.cle}`} className="bs-txt" aria-live="polite">
        <h2>{t(a.titre)}</h2>
        <p>{t(a.texte)}</p>
      </div>

      <div className="bs-nav" role="tablist">
        {AVANTAGES.map((v, n) => (
          <button
            key={v.cle}
            type="button"
            role="tab"
            aria-selected={n === i}
            aria-label={t(v.titre)}
            className={`bs-pt pt-c-${v.couleur}`}
            onClick={() => aller(n)}
          >
            <I icon={v.icone} size={18} />
            {n === i && (
              <span
                key={`b-${i}`}
                className="bs-bar"
                style={{ animationDuration: `${DUREE}ms`, animationPlayState: pause ? 'paused' : 'running' } as CSSProperties}
                onAnimationEnd={() => aller(i + 1)}
              />
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Les petits écrans. Chacun rejoue son animation à chaque affichage (la `key` de la scène). */
function Scene({ cle }: { cle: string }) {
  if (cle === 'instagram')
    return (
      <div className="bs-m bs-ig">
        <div className="bs-toast">
          <span>
            <I icon={Bell} size={14} />
          </span>
          <div>
            <b>{t('Nouvelle réservation')}</b>
            <small>{t('Amina · Pose gel')}</small>
          </div>
        </div>
        <div className="bs-ig-top">
          <span className="bs-av">S</span>
          <div>
            <b dir="ltr">votre.salon</b>
            <span className="bs-ln" />
          </div>
        </div>
        <div className="bs-ig-bio">
          <span className="bs-ln" />
          <span className="bs-ln" />
        </div>
        <div className="bs-ig-link" dir="ltr">
          <I icon={Link2} size={15} />
          salondz.com/votre-salon
        </div>
        <div className="bs-ig-res">
          <I icon={CalendarCheck} size={16} />
          <span>{t('Réserver')}</span>
          <small dir="auto">{t('Demain · 15:00')}</small>
        </div>
      </div>
    );

  if (cle === 'ccp')
    return (
      <div className="bs-m bs-ccp">
        <div className="bs-lg">
          <b>{t('Acompte')}</b>
          <span dir="ltr">30 %</span>
        </div>
        <div className="bs-lg">
          <b>CCP</b>
          <span dir="ltr">•••• •••• 4821</span>
        </div>
        <div className="bs-etats">
          <span className="bs-et e1">{t('Versement attendu')}</span>
          <span className="bs-et e2">{t('Reçu à vérifier')}</span>
          <span className="bs-et e3">
            <I icon={Check} size={15} strokeWidth={2.4} />
            {t('Versement validé')}
          </span>
        </div>
      </div>
    );

  if (cle === 'fidelite')
    return (
      <div className="bs-m bs-fid">
        <div className="bs-lg">
          <b>{t('Ma carte')}</b>
          <span>{t('5 passages')}</span>
        </div>
        <div className="bs-tampons">
          {[0, 1, 2, 3, 4].map((n) => (
            <span key={n} className="bs-st" style={{ ['--n' as string]: n } as CSSProperties}>
              <I icon={Check} size={15} strokeWidth={2.6} />
            </span>
          ))}
          <span className="bs-cadeau">
            <I icon={Gift} size={18} />
          </span>
        </div>
        <div className="bs-fid-pied">{t('Cadeau gagné')}</div>
      </div>
    );

  if (cle === 'promo')
    return (
      <div className="bs-m bs-pr">
        <div className="bs-pr-l">
          <div>
            <b>{t('Pose gel')}</b>
            <small>{t('Promo une semaine')}</small>
          </div>
          <div className="bs-pr-p" dir="ltr">
            <s>3 000 DA</s>
            <strong>2 400 DA</strong>
          </div>
        </div>
        <span className="bs-tag" dir="ltr">
          −20 %
        </span>
      </div>
    );

  if (cle === 'clientes')
    return (
      <div className="bs-m bs-cl">
        {[
          ['A', 'Amina', 'Pose gel', 'rose'],
          ['Y', 'Yasmine', 'Brushing', 'bleu'],
          ['L', 'Lynda', 'Cils', 'orange'],
        ].map(([ini, nom, sous, c], n) => (
          <div key={nom} className="bs-cl-l" style={{ ['--n' as string]: n } as CSSProperties}>
            <span className={`bs-av pt-c-${c}`}>{ini}</span>
            <div>
              <b>{nom}</b>
              <small>{t(sous!)}</small>
            </div>
            <span className="bs-tel">
              <I icon={Phone} size={15} />
            </span>
          </div>
        ))}
        <div className="bs-prive">
          <I icon={Lock} size={14} />
          {t('Vos contacts restent à vous')}
        </div>
      </div>
    );

  return (
    <div className="bs-m bs-rap">
      <span className="bs-cloche">
        <I icon={Bell} size={22} />
      </span>
      <div className="bs-rap-l" style={{ ['--n' as string]: 0 } as CSSProperties}>
        <span>{t('Dans 1 h')}</span>
        <I icon={Check} size={16} strokeWidth={2.4} />
      </div>
      <div className="bs-rap-l" style={{ ['--n' as string]: 1 } as CSSProperties}>
        <span>{t('Dans 30 min')}</span>
        <I icon={Check} size={16} strokeWidth={2.4} />
      </div>
    </div>
  );
}
