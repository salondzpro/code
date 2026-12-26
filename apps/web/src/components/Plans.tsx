/**
 * OFFRES DES PROFESSIONNELS (20 nov. 2026, demande du propriétaire) — une seule source pour le site
 * pro (`/professionnels`) et l'espace pro (`/pro/abonnement`) : trois cartes (Gratuit, Pro, Max),
 * prix de lancement Black Friday −40 % à vie avec le prix normal barré, et le choix d'une offre par
 * WhatsApp (`SUPPORT_WHATSAPP`) — le super admin pose ensuite l'offre dans `/admin/abonnements`.
 * Aussi : le tag d'offre du compte (`PlanTag`, « Free » pour Gratuit) et le bouton d'aide WhatsApp.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Check, CreditCard, Crown, Gift, ShieldCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useApi, usePublicPlans } from '@salondz/api-client';
import { PLANS, PLAN_FEATURE_MARKETING_IA, PLAN_GARANTIE_MAX, PLAN_PROMO_END, PLAN_PROMO_UNLIMITED, PLAN_TRIAL_MONTHS, formatDA, planById, supportWhatsAppUrl, type PlanId } from '@salondz/constants';
import { WhatsAppLogo } from './BrandIcons';
import { I } from './ui';
import { EtincellesIA } from '@/lib/customIcons';
import { t } from '@/i18n';

/** Jours restants du tarif de lancement (0 = dernier jour, null = terminé). */
function joursRestants(): number | null {
  const fin = new Date(`${PLAN_PROMO_END}T23:59:59+01:00`).getTime();
  const reste = fin - Date.now();
  if (reste < 0) return null;
  return Math.floor(reste / 86_400_000);
}

/** Offres, prix et conditions réglés par le super admin (repli sur les constantes avant la réponse). */
export function useOffres() {
  const pp = usePublicPlans();
  return {
    plans: pp.data?.plans ?? PLANS,
    promo: pp.data ? pp.data.promoActive : PLAN_PROMO_UNLIMITED || joursRestants() !== null,
    trialMonths: pp.data?.trialMonths ?? PLAN_TRIAL_MONTHS,
  };
}

export function usePlan(enabled = true) {
  const { api } = useApi();
  return useQuery({ queryKey: ['pro', 'plan'], queryFn: () => api.pro.plan(), enabled, staleTime: 5 * 60_000 });
}

/** Tag de l'offre du compte : « Free » pour Gratuit, sinon le nom de l'offre (« · Essai » pendant l'essai offert). */
export function PlanTag({ plan, trial, className = '' }: { plan: PlanId | undefined; trial?: boolean; className?: string }) {
  if (!plan) return null;
  const nom = plan === 'free' ? t('Free') : t(planById(plan).name);
  return <span className={`plan-tag ${plan} ${className}`}>{trial && plan !== 'free' ? t('{offre} · Essai', { offre: nom }) : nom}</span>;
}

/** Bouton « Une question ? WhatsApp » — le contact direct du support pro. */
export function SupportWhatsApp({ text, label }: { text?: string; label?: string }) {
  return (
    <a className="plan-wa" href={supportWhatsAppUrl(text ?? t('Bonjour, j’ai une question sur Salon DZ Pro.'))} target="_blank" rel="noopener noreferrer">
      <WhatsAppLogo size={20} />
      {label ?? t('Une question ? Écrivez-nous sur WhatsApp')}
    </a>
  );
}

/** « Satisfait ou remboursé si 0 RDV » sur Max : un toucher ouvre les conditions (CGU § 10). */
function GarantieMax() {
  return (
    <Link to="/cgu#garantie-max" className="plan-garantie">
      <I icon={ShieldCheck} size={17} />
      {t(PLAN_GARANTIE_MAX)}
    </Link>
  );
}

/**
 * Les trois offres. `current` = l'offre du salon (espace pro) ; sans elle (site), « Gratuit »
 * mène à l'inscription. `salonName` complète le message WhatsApp.
 */
export function PlanCards({
  current,
  salonName,
  signupTo = '/pro/acces/creer',
  rail = false,
  onPay,
  gift = false,
  trial = false,
}: {
  current?: PlanId;
  /** « 3 mois offerts » sur Pro et Max (site pro, et salon qui peut encore ouvrir son essai). */
  gift?: boolean;
  /** L'offre actuelle est l'essai offert : son bouton devient « Garder … ». */
  trial?: boolean;
  /** Espace pro (26 nov. 2026) : payer en ligne (Chargily, CIB / Edahabia) au lieu de passer par WhatsApp. */
  onPay?: (plan: 'pro' | 'salon') => void;
  salonName?: string;
  signupTo?: string;
  /**
   * DÉFILANT GAUCHE ⇄ DROITE (25 nov. 2026, demande du propriétaire, espace pro) : une carte presque
   * pleine largeur, la suivante qui dépasse, arrêt net sur chaque carte, points cliquables. S'ouvre
   * sur l'offre UTILE : Pro pour un compte Gratuit, sinon l'offre actuelle.
   */
  rail?: boolean;
}) {
  const { plans, promo, trialMonths } = useOffres();
  const piste = useRef<HTMLDivElement | null>(null);
  const depart = Math.max(0, plans.findIndex((p) => p.id === (!current || current === 'free' ? 'pro' : current)));
  const [vue, setVue] = useState(depart);
  const aller = (i: number, behavior: ScrollBehavior = 'smooth') => {
    const el = piste.current;
    const carte = el?.children[i] as HTMLElement | undefined;
    if (el && carte) el.scrollTo({ left: carte.offsetLeft - el.offsetLeft - (el.clientWidth - carte.clientWidth) / 2, behavior });
  };
  useEffect(() => {
    if (rail) aller(depart, 'auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rail, depart]);
  const suivre = () => {
    const el = piste.current;
    if (!el) return;
    const milieu = el.scrollLeft + el.clientWidth / 2;
    let i = 0;
    [...el.children].forEach((c, k) => {
      const e = c as HTMLElement;
      if (Math.abs(e.offsetLeft - el.offsetLeft + e.clientWidth / 2 - milieu) < Math.abs((el.children[i] as HTMLElement).offsetLeft - el.offsetLeft + (el.children[i] as HTMLElement).clientWidth / 2 - milieu)) i = k;
    });
    setVue(i);
  };
  return (
    <div className="plan-wrap">
      {/* Bandeau « Black Friday −40 % à vie · Encore N jours » retiré (25 nov. 2026, demande du
          propriétaire) : les prix gardent leur −40 % et le prix normal barré. */}
      <div ref={piste} className={rail ? 'plan-rail' : 'plan-grid'} onScroll={rail ? suivre : undefined}>
        {plans.map((p) => {
          const actuel = current === p.id;
          const prix = promo ? p.promo : p.price;
          const msg = t('Bonjour, je veux l’offre {offre} à {prix} par mois{salon}.', {
            offre: t(p.name),
            prix: formatDA(prix),
            salon: salonName ? ` — ${salonName}` : '',
          });
          return (
            <article key={p.id} className={`plan-card${p.id === 'salon' ? ' top' : ''}${actuel ? ' on' : ''}`}>
              <div className="plan-hd">
                <h3>{t(p.name)}</h3>
                {p.id === 'salon' && <span className="plan-pop">{t('Recommandé')}</span>}
                {actuel && <span className="plan-cur">{t('Votre offre')}</span>}
              </div>
              {gift && p.id !== 'free' && (
                <span className="plan-gift">
                  <I icon={Gift} size={15} />
                  {t('{n} mois offerts', { n: trialMonths })}
                </span>
              )}
              <p className="plan-for">{t(p.tagline)}</p>
              <p className="plan-price">
                {p.price === 0 ? (
                  <>
                    <b dir="ltr">{formatDA(0)}</b>
                    <span>{t('/ mois')}</span>
                  </>
                ) : (
                  <>
                    <b dir="ltr">{formatDA(prix)}</b>
                    <span>{t('/ mois')}</span>
                    {promo && (
                      <>
                        <s dir="ltr">{formatDA(p.price)}</s>
                        <em>−40 %</em>
                      </>
                    )}
                  </>
                )}
              </p>
              {p.yearly > 0 && promo && <p className="plan-year">{t('ou {prix} à l’année (2 mois offerts)', { prix: formatDA(p.yearly) })}</p>}
              <ul>
                {p.features.map((f) => (
                  <li key={f}>
                    <I icon={Check} size={16} strokeWidth={2.4} />
                    {t(f)}
                    {f === PLAN_FEATURE_MARKETING_IA && <I icon={EtincellesIA} size={14} className="ia-etinc" />}
                  </li>
                ))}
              </ul>
              {p.id === 'salon' && <GarantieMax />}
              {onPay && p.id !== 'free' ? (
                <>
                  <button type="button" className="btn plan-btn" onClick={() => onPay(p.id as 'pro' | 'salon')}>
                    <I icon={CreditCard} size={18} />
                    {actuel ? (trial ? t('Garder {offre}', { offre: t(p.name) }) : t('Prolonger')) : t('Payer {offre}', { offre: t(p.name) })}
                  </button>
                  {/* WhatsApp reste proposé, en BLANC (26 nov. 2026, demande du propriétaire). */}
                  <a className="plan-wa plan-btn" href={supportWhatsAppUrl(msg)} target="_blank" rel="noopener noreferrer">
                    <WhatsAppLogo size={18} />
                    {t('Payer sur WhatsApp')}
                  </a>
                </>
              ) : actuel && !trial ? (
                <span className="btn g plan-btn" aria-disabled>
                  {t('Offre actuelle')}
                </span>
              ) : p.id === 'free' ? (
                current ? null : (
                  <Link to={signupTo} className="btn g plan-btn">
                    {t('Commencer gratuitement')}
                  </Link>
                )
              ) : (
                <a className="plan-wa plan-btn" href={supportWhatsAppUrl(msg)} target="_blank" rel="noopener noreferrer">
                  <WhatsAppLogo size={18} />
                  {actuel ? t('Garder {offre}', { offre: t(p.name) }) : t('Choisir {offre}', { offre: t(p.name) })}
                </a>
              )}
            </article>
          );
        })}
      </div>
      {rail && (
        <div className="plan-dots" role="tablist" aria-label={t('Offres')}>
          {plans.map((p, i) => (
            <button key={p.id} type="button" role="tab" aria-selected={i === vue} aria-label={t(p.name)} className={i === vue ? 'on' : ''} onClick={() => aller(i)} />
          ))}
        </div>
      )}
      <p className="plan-note">
        {onPay ? t('Paiement sécurisé par carte CIB ou Edahabia. Les clientes ne paient jamais.') : t('Paiement par BaridiMob ou CCP. Les clientes ne paient jamais.')}
      </p>
    </div>
  );
}

/** UNE offre, dessinée comme dans « Mon abonnement » (`.ab-o`) — partagée avec le site pro (10 déc. 2026). */
export function OffreCarte({
  plan: p,
  promo,
  actuel = false,
  conseil = false,
  cadeau,
  children,
}: {
  plan: ReturnType<typeof useOffres>['plans'][number];
  promo: boolean;
  actuel?: boolean;
  /** « Recommandé » (Max pour tout compte qui ne l'a pas, et sur le site — 11 déc. 2026). */
  conseil?: boolean;
  /** Nombre de mois offerts à afficher sur Pro et Max (essai encore ouvert). */
  cadeau?: number;
  /** Le ou les boutons de l'offre. */
  children?: ReactNode;
}) {
  return (
    <article className={`ab-o${actuel ? ' on' : ''}`}>
      <div className="ab-hd">
        <h3>{t(p.name)}</h3>
        {actuel ? <span className="ab-chip on">{t('Votre offre')}</span> : conseil ? <span className="ab-chip">{t('Recommandé')}</span> : null}
        <span className="ab-px" dir="ltr">
          <b>{formatDA(promo ? p.promo : p.price)}</b>
          <small>{t('/ mois')}</small>
        </span>
      </div>
      <div className="ab-sub">
        <span>{t(p.tagline)}</span>
        {p.price > 0 && promo && <s dir="ltr">{formatDA(p.price)}</s>}
      </div>
      {cadeau && p.id !== 'free' ? (
        <span className="plan-gift">
          <I icon={Gift} size={15} />
          {t('{n} mois offerts', { n: cadeau })}
        </span>
      ) : null}
      <ul>
        {p.features.map((f) => (
          <li key={f} className={f.startsWith('Tout ') ? 'all' : ''}>
            <I icon={Check} size={15} strokeWidth={2.4} />
            {t(f)}
                    {f === PLAN_FEATURE_MARKETING_IA && <I icon={EtincellesIA} size={14} className="ia-etinc" />}
          </li>
        ))}
      </ul>
      {p.id === 'salon' && <GarantieMax />}
      {children}
    </article>
  );
}

export const RANG: Record<PlanId, number> = { free: 0, pro: 1, salon: 2 };

/**
 * Encart « Disponible avec l'offre Pro / Max » en tête d'un écran dont la fonction est payante. Le
 * serveur refuse de toute façon (403 `PLAN_REQUIRED`) : l'encart dit pourquoi AVANT qu'on essaie.
 */
export function PlanLock({ need, what }: { need: 'pro' | 'salon'; what: string }) {
  const plan = usePlan().data?.plan;
  const { plans, promo } = useOffres();
  if (!plan || RANG[plan] >= RANG[need]) return null;
  const def = plans.find((p) => p.id === need) ?? planById(need);
  return (
    <div className="plan-lock">
      <I icon={Crown} size={20} strokeWidth={1.9} />
      <span className="min-w-0 flex-1">
        <b>{t('{what} : disponible avec l’offre {offre}', { what, offre: t(def.name) })}</b>
        <small>{t('{prix} par mois', { prix: formatDA(promo ? def.promo : def.price) })}</small>
      </span>
      <Link to="/pro/abonnement" className="btn sm">
        {t('Voir les offres')}
      </Link>
    </div>
  );
}
