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
import { WhatsAppLogo } from '@/components/BrandIcons';
import { LoyaltyCardView } from '@/components/Loyalty';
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

/**
 * Les petits écrans. Les scènes CCP, fidélité, promotions et contacts REPRENNENT les vrais composants de
 * l'application (`dpx` du versement, `LoyaltyCardView`, `badge b-cn` / `promo-old`, `rp-a` / `rp-i`) : même
 * classes, même mise en forme. Les données sont fictives et ne sortent jamais d'ici.
 */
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
      <div className="bs-w">
        <div className="crd bs-dep">
          <section className="dpx">
            <div className="dpx-hd">
              <span>{t('Pour confirmer, versez')}</span>
              <strong dir="ltr">2 400 DA</strong>
              <small>{t('avant {quand}', { quand: t('demain 12:00') })}</small>
            </div>
            <ol className="dpx-steps">
              <li>
                <span className="dpx-n" aria-hidden>
                  1
                </span>
                <div className="min-w-0 flex-1">
                  <b>{t('Versez sur ce CCP')}</b>
                  <div className="dpx-acc">
                    <span className="min-w-0">
                      <b className="mono" dir="ltr">
                        •••• •••• 4821
                      </b>
                      <small dir="auto">{t('Salon Amine')}</small>
                    </span>
                    <span className="dp-copy">{t('Copier')}</span>
                  </div>
                </div>
              </li>
            </ol>
          </section>
        </div>
        {/* Logo officiel en attente : on n'affiche que le nom du moyen, écrit comme dans l'application. */}
        <span className="badge bs-moyen">{t('CCP · BaridiMob')}</span>
      </div>
    );

  if (cle === 'fidelite')
    return (
      <div className="bs-w">
        <LoyaltyCardView
          program={{ mode: 'visits', threshold: 5, rewardKind: 'percent', rewardValue: 10, minSpend: 0 }}
          progress={4}
          title={t('Salon Amine')}
        />
      </div>
    );

  if (cle === 'promo')
    return (
      <div className="bs-w">
        <div className="crd bs-pr-card">
          <div className="flex items-center justify-between gap-2.5">
            <b>{t('Pose gel')}</b>
            <span className="badge b-cn">−20 %</span>
          </div>
          <div className="text-[1.07rem] font-semibold" dir="ltr">
            2 400 DA <span className="promo-old">3 000 DA</span>
          </div>
          <small>{t('Promo une semaine')}</small>
        </div>
      </div>
    );

  if (cle === 'clientes')
    return (
      <div className="bs-w bs-cl">
        {[
          ['A', 'Amina', 'Pose gel'],
          ['Y', 'Yasmine', 'Brushing'],
          ['L', 'Lynda', 'Cils'],
        ].map(([ini, nom, sous], n) => (
          <div key={nom} className="crd bs-cl-l" style={{ ['--n' as string]: n } as CSSProperties}>
            <span className="bs-av">{ini}</span>
            <div className="min-w-0 flex-1">
              <b>{nom}</b>
              <small>{t(sous!)}</small>
            </div>
            <span className="rp-a">
              <span className="rp-i" aria-hidden>
                <WhatsAppLogo size={18} />
              </span>
              <span className="rp-i" aria-hidden>
                <I icon={Phone} size={17} />
              </span>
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