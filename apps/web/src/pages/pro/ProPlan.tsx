/**
 * `/pro/abonnement` — MON ABONNEMENT.
 *
 * REFAIT LE 7 DÉC. 2026 (demande du propriétaire : « trop zoomé, qu'il comprenne qu'il y a trois
 * offres, ce que contient chacune, et qu'il puisse redescendre ») : en haut l'offre actuelle, puis
 * les TROIS offres empilées (côte à côte sur ordinateur), chacune avec son prix, ce qu'elle donne
 * et UN bouton qui dit le sens : « Passer à Max » (monter) ou « Descendre à Pro » / « Revenir au
 * Gratuit » (descendre, confirmé dans une fenêtre). Plus de défilant gauche ⇄ droite.
 *
 * Monter : pendant l'essai, tout de suite et gratuitement ; sinon paiement en ligne (Chargily, carte
 * CIB ou Edahabia, prix donnés par le serveur) ou, tant qu'il n'est pas ouvert, WhatsApp.
 * Descendre : `POST /pro/plan/change`, tout de suite (le serveur garde l'échéance de Max → Pro).
 * Retour de paiement (`?paiement=<id>`) : l'écran relit l'état chez le serveur jusqu'à la réponse.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Check, Gift } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi, useProSalon } from '@salondz/api-client';
import { PLAN_TRIAL_MONTHS, formatDA, formatDateShortDZ, planById, supportWhatsAppUrl, type PlanId } from '@salondz/constants';
import { Screen } from '@/components/AppFrame';
import { BottomSheet, Button, Dim, I, TopBar } from '@/components/ui';
import { RANG, SupportWhatsApp, useOffres, usePlan } from '@/components/Plans';
import { WhatsAppLogo } from '@/components/BrandIcons';
import { errorText } from '@/components/ErrorMessage';
import { TrialReveal } from '@/components/TrialReveal';
import { ICONE } from '@/lib/actionIcons';
import { isNative } from '@/lib/native';
import { openExternal } from '@/lib/openExternal';
import { t } from '@/i18n';

type Offre = 'pro' | 'salon';

export function ProPlan() {
  const { api } = useApi();
  const qc = useQueryClient();
  const salon = useProSalon().data?.salon ?? null;
  const plan = usePlan(!!salon);
  const { plans, promo, trialMonths } = useOffres();
  const id = plan.data?.plan;
  const essai = plan.data?.trial === true;
  const prix = useQuery({ queryKey: ['pro', 'plan-prices'], queryFn: () => api.pro.planPrices(), enabled: !!salon, staleTime: 60_000 });
  const enLigne = prix.data?.available === true;

  // Paiement (fenêtre 1 mois / 12 mois).
  const [choix, setChoix] = useState<Offre | null>(null);
  const [mois, setMois] = useState<1 | 12>(1);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Changement sans paiement : monter pendant l'essai, descendre toujours (confirmé).
  const [reveal, setReveal] = useState(false);
  const [descente, setDescente] = useState<PlanId | null>(null);
  const [change, setChange] = useState<PlanId | null>(null);
  const [changeErr, setChangeErr] = useState<string | null>(null);

  const changer = async (o: PlanId) => {
    setChangeErr(null);
    setChange(o);
    try {
      const p = await api.pro.planChange(o);
      qc.setQueryData(['pro', 'plan'], p);
      setDescente(null);
    } catch (e) {
      setChangeErr(errorText(e));
    } finally {
      setChange(null);
    }
  };

  const joursEssai = essai && plan.data?.until ? Math.max(0, Math.ceil((Date.parse(`${plan.data.until}T23:59:59+01:00`) - Date.now()) / 86_400_000)) : 0;
  const totalEssai = PLAN_TRIAL_MONTHS * 30.4;

  // Retour de la page de paiement : `?paiement=<id>` (et `&echec=1` si Chargily renvoie sur l'échec).
  const [params, setParams] = useSearchParams();
  const paiementId = params.get('paiement');
  const retourEchec = params.get('echec') === '1';
  const suivi = useQuery({
    queryKey: ['pro', 'plan-payment', paiementId],
    queryFn: () => api.pro.planPayment(paiementId!),
    enabled: !!paiementId,
    refetchInterval: (q) => (q.state.data?.status === 'pending' && q.state.dataUpdateCount < 30 ? 2000 : false),
  });
  useEffect(() => {
    if (suivi.data?.status === 'paid') void qc.invalidateQueries({ queryKey: ['pro', 'plan'] });
  }, [suivi.data?.status, qc]);
  const etat = suivi.data?.status;

  const payer = async () => {
    if (!choix) return;
    setErreur(null);
    setEnvoi(true);
    try {
      const r = await api.pro.planCheckout({ plan: choix, months: mois });
      if (isNative()) {
        await openExternal(r.checkoutUrl);
        setChoix(null);
        setParams({ paiement: r.paymentId }, { replace: true });
      } else window.location.assign(r.checkoutUrl);
    } catch (e) {
      setErreur(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };
  const ouvrirPaiement = (o: Offre) => {
    setErreur(null);
    setMois(1);
    setChoix(o);
  };
  const montant = choix && prix.data ? prix.data[choix][mois === 12 ? '12' : '1'] : null;

  const nomDe = (o: PlanId) => t(planById(o).name);
  const waMsg = (o: Offre) => {
    const p = plans.find((x) => x.id === o) ?? planById(o);
    return t('Bonjour, je veux l’offre {offre} à {prix} par mois{salon}.', {
      offre: t(p.name),
      prix: formatDA(promo ? p.promo : p.price),
      salon: salon?.name ? ` — ${salon.name}` : '',
    });
  };

  /** Le bouton d'une offre : rien pour l'actuelle, « Passer à » pour monter, « Descendre à » pour descendre. */
  const action = (o: PlanId) => {
    if (!id || o === id) return null;
    if (RANG[o] < RANG[id])
      return (
        <Button variant="g" icon={ICONE.descendreOffre} disabled={!!change} onClick={() => { setChangeErr(null); setDescente(o); }}>
          {o === 'free' ? t('Revenir au Gratuit') : t('Descendre à {offre}', { offre: nomDe(o) })}
        </Button>
      );
    const haut = o as Offre;
    if (essai)
      return (
        <Button icon={ICONE.monterOffre} loading={change === haut} disabled={!!change} onClick={() => void changer(haut)}>
          {t('Passer à {offre}', { offre: nomDe(haut) })}
        </Button>
      );
    if (enLigne)
      return (
        <Button icon={ICONE.monterOffre} onClick={() => ouvrirPaiement(haut)}>
          {t('Passer à {offre}', { offre: nomDe(haut) })}
        </Button>
      );
    return (
      <a className="btn ab-wa" href={supportWhatsAppUrl(waMsg(haut))} target="_blank" rel="noopener noreferrer">
        <WhatsAppLogo size={18} />
        {t('Passer à {offre}', { offre: nomDe(haut) })}
      </a>
    );
  };

  // Offre payante en cours (ou essai) : la garder au-delà de l'échéance.
  const garder = id && id !== 'free' ? (id as Offre) : null;

  return (
    <Screen gap={16} width="page">
      <TopBar backTo="/pro" title={t('Mon abonnement')} />

      {paiementId && (
        <div className={`crd ${etat === 'paid' ? 'pay-ok' : etat && etat !== 'pending' ? 'pay-ko' : ''}`} role="status">
          <span className="text-[1rem] font-semibold">
            {etat === 'paid'
              ? t('Paiement reçu. Merci !')
              : etat && etat !== 'pending'
                ? t('Paiement non abouti. Aucun montant n’a été débité.')
                : retourEchec
                  ? t('Paiement interrompu.')
                  : t('Vérification du paiement…')}
          </span>
          {etat === 'paid' && suivi.data?.until && (
            <span className="text-[0.929rem] text-muted">
              {t('{offre} jusqu’au {date}', { offre: nomDe(suivi.data.plan as Offre), date: formatDateShortDZ(suivi.data.until) })}
            </span>
          )}
        </div>
      )}

      {plan.data?.trialAvailable && salon && (
        <div className="tr-banner">
          <b>{t('{n} mois offerts', { n: trialMonths })}</b>
          <span className="text-[0.938rem]">{t('Pro et Max gratuits, sans engagement')}</span>
          <Button icon={ICONE.essaiOffert} onClick={() => setReveal(true)}>
            {t('Activer mes {n} mois offerts', { n: trialMonths })}
          </Button>
        </div>
      )}

      {/* L'offre actuelle */}
      <section className="ab-now">
        <div>
          <span className="block min-w-0">
            <span className="plan-now-l">{essai ? t('Essai offert') : t('Votre offre')}</span>
            <span className="plan-now-n">{id ? nomDe(id) : '…'}</span>
            {essai && plan.data?.until ? (
              <span className="block text-[0.929rem] text-muted">
                {t('Encore {n} jours · jusqu’au {date}', { n: joursEssai, date: formatDateShortDZ(plan.data.until) })}
              </span>
            ) : (
              plan.data?.until && (
                <span className="block text-[0.929rem] text-muted">{t('Puis Gratuit le {date}, sauf renouvellement', { date: formatDateShortDZ(plan.data.until) })}</span>
              )
            )}
          </span>
        </div>
        {essai && (
          <div className="tr-bar" aria-hidden>
            <i style={{ width: `${Math.min(100, Math.max(4, 100 - (joursEssai / totalEssai) * 100))}%` }} />
          </div>
        )}
        {garder &&
          (enLigne ? (
            <Button variant="g" sm icon={ICONE.payer} onClick={() => ouvrirPaiement(garder)}>
              {essai ? t('Garder {offre} après l’essai', { offre: nomDe(garder) }) : t('Prolonger')}
            </Button>
          ) : (
            <a className="btn g sm ab-wa-g" href={supportWhatsAppUrl(waMsg(garder))} target="_blank" rel="noopener noreferrer">
              <WhatsAppLogo size={16} />
              {essai ? t('Garder {offre} après l’essai', { offre: nomDe(garder) }) : t('Prolonger')}
            </a>
          ))}
      </section>

      {changeErr && !descente && (
        <p className="text-[0.938rem] text-danger" role="alert">
          {changeErr}
        </p>
      )}

      {/* Les trois offres */}
      <h2 className="ab-h">{t('Les 3 offres')}</h2>
      <div className="ab-list">
        {plans.map((p) => {
          const actuel = p.id === id;
          const conseil = p.id === 'pro' && id === 'free';
          return (
            <article key={p.id} className={`ab-o${actuel ? ' on' : ''}`}>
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
              {plan.data?.trialAvailable && p.id !== 'free' && (
                <span className="plan-gift">
                  <I icon={Gift} size={15} />
                  {t('{n} mois offerts', { n: trialMonths })}
                </span>
              )}
              <ul>
                {p.features.map((f) => (
                  <li key={f} className={f.startsWith('Tout ') ? 'all' : ''}>
                    <I icon={Check} size={15} strokeWidth={2.4} />
                    {t(f)}
                  </li>
                ))}
              </ul>
              {action(p.id)}
            </article>
          );
        })}
      </div>

      <p className="ab-note">
        {enLigne ? t('Paiement sécurisé par carte CIB ou Edahabia. Les clientes ne paient jamais.') : t('Paiement par BaridiMob ou CCP. Les clientes ne paient jamais.')}
      </p>
      <SupportWhatsApp />

      {reveal && salon && <TrialReveal salonId={salon.id} mode="offre" onClose={() => setReveal(false)} />}

      {/* Descendre d'offre : une fenêtre, une décision. */}
      {descente && id && (
        <>
          <Dim onClose={() => !change && setDescente(null)} />
          <BottomSheet modal>
            <h2 className="text-[1.25rem] font-semibold">{descente === 'free' ? t('Revenir au Gratuit ?') : t('Descendre à {offre} ?', { offre: nomDe(descente) })}</h2>
            <p className="text-[0.938rem] text-muted">
              {descente === 'free'
                ? essai
                  ? t('Versement, fidélité et promotions s’arrêtent tout de suite. L’essai offert ne pourra pas être repris.')
                  : t('Versement, fidélité et promotions s’arrêtent tout de suite. Le temps payé restant n’est pas remboursé.')
                : plan.data?.until
                  ? t('Votre équipe ne pourra plus s’agrandir. Pro jusqu’au {date}.', { date: formatDateShortDZ(plan.data.until) })
                  : t('Votre équipe ne pourra plus s’agrandir.')}
            </p>
            {changeErr && (
              <p className="text-[0.938rem] text-danger" role="alert">
                {changeErr}
              </p>
            )}
            <Button variant="d" icon={ICONE.descendreOffre} loading={change === descente} onClick={() => void changer(descente)}>
              {descente === 'free' ? t('Revenir au Gratuit') : t('Descendre à {offre}', { offre: nomDe(descente) })}
            </Button>
            <Button variant="g" icon={ICONE.garder} disabled={!!change} onClick={() => setDescente(null)}>
              {t('Garder {offre}', { offre: nomDe(id) })}
            </Button>
          </BottomSheet>
        </>
      )}

      {choix && prix.data && (
        <>
          <Dim onClose={() => !envoi && setChoix(null)} />
          <BottomSheet modal>
            <h2 className="text-[1.25rem] font-semibold">{t('Payer {offre}', { offre: nomDe(choix) })}</h2>
            {essai && plan.data?.until && <p className="text-[0.938rem] text-muted">{t('Commence le {date}, après vos mois offerts', { date: formatDateShortDZ(plan.data.until) })}</p>}
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t('Durée')}>
              {([1, 12] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mois === m}
                  className={`li w-full rounded-[var(--radius-btn)] border text-start ${mois === m ? 'border-ink' : 'border-line'}`}
                  onClick={() => setMois(m)}
                >
                  <span className="min-w-0">
                    <span className="block text-[1rem] font-semibold">{m === 12 ? t('12 mois') : t('1 mois')}</span>
                    {m === 12 && <span className="block text-[0.857rem] text-muted">{t('2 mois offerts')}</span>}
                  </span>
                  <b dir="ltr">{formatDA(prix.data[choix][m === 12 ? '12' : '1'])}</b>
                </button>
              ))}
            </div>
            {erreur && (
              <p className="text-[0.938rem] text-danger" role="alert">
                {erreur}
              </p>
            )}
            <Button icon={ICONE.payer} loading={envoi} onClick={() => void payer()}>
              {montant != null ? t('Payer {prix}', { prix: formatDA(montant) }) : t('Payer')}
            </Button>
            <p className="text-center text-[0.857rem] text-muted">{t('Carte CIB ou Edahabia · page sécurisée Chargily')}</p>
          </BottomSheet>
        </>
      )}
    </Screen>
  );
}
