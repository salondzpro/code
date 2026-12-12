/**
 * PASSAGE AU COMPTOIR (12 déc. 2026, demande du propriétaire : « continuer l'idée du scan : incrémenter le
 * passage ou la promotion selon le programme et les conditions du pro ; confirmer le passage sur place
 * même sans rendez-vous pris sur l'application »). Serveur : `apps/api/src/lib/comptoir.ts`.
 *
 * Ouvert par le scanner dès que la carte est reconnue — UN écran, UNE décision (façon caisse Uber Eats /
 * Apple Store) :
 *   1. qui est là : nom, visites chez vous, lien vers la fiche ;
 *   2. sa carte chez vous, avec VOS règles (tampons, points, code promo) — la même carte que la sienne ;
 *   3. son rendez-vous du jour s'il y en a un (il sera passé en « Terminé ») ;
 *   4. le montant encaissé quand il compte (points, achat minimum du cadeau), pré-rempli au prix du
 *      rendez-vous ; le cadeau à déduire, calculé en direct ;
 *   5. UN bouton noir : « Valider le passage » (ou « Appliquer le code »).
 * Puis la confirmation : coche dessinée, ce que la visite a rapporté (« +1 visite », « Cadeau débloqué »),
 * la carte à jour, la somme à déduire ; « Scanner une autre carte » ; « Annuler ce passage » 15 minutes.
 * La cliente reçoit la notification et sa carte Wallet se met à jour (serveur).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { useApi, type Comptoir as CarteComptoir, type PassageResultat } from '@salondz/api-client';
import { formatDA, formatDateShortDZ, formatTimeDZ, loyaltyCondition, loyaltyDiscount, loyaltyHeadline, loyaltyReward } from '@salondz/constants';
import { Avatar, Button, I, Input } from './ui';
import { LoyaltyCardView } from './Loyalty';
import { errorText } from './ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

export function ComptoirSheet({ carte: initiale, onClose, onRescan }: { carte: CarteComptoir; onClose: () => void; onRescan: () => void }) {
  const { api } = useApi();
  const navigate = useNavigate();
  const [carte, setCarte] = useState(initiale);
  const [montant, setMontant] = useState(initiale.today?.priceDa ? String(initiale.today.priceDa) : '');
  const [envoi, setEnvoi] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fait, setFait] = useState<(PassageResultat & { promo?: { reward: string; discount: number } }) | null>(null);
  const [annule, setAnnule] = useState(false);

  const p = carte.program;
  const amount = Math.max(0, Math.round(Number(montant.replace(/\s/g, '')) || 0));
  const promo = p?.mode === 'promo';
  const besoinMontant = !!p && (p.mode === 'points' || (carte.giftAvailable && p.minSpend > 0) || (promo && p.minSpend > 0));
  const cadeauOk = !!p && carte.giftAvailable && amount >= p.minSpend;
  const rdv = carte.today && carte.today.status !== 'completed' ? carte.today : null;

  const fiche = () => {
    onClose();
    navigate(`/pro/clients/${encodeURIComponent(carte.clientKey)}`);
  };
  const vibrer = () => {
    try {
      navigator.vibrate?.([14, 60, 22]);
    } catch {
      /* pas de vibreur */
    }
  };

  const valider = async () => {
    setErr(null);
    setEnvoi(true);
    try {
      if (promo) {
        const r = await api.pro.walletPromo({ serial: carte.serial, amount });
        setFait({ carte: r.carte, giftUsed: null, unlocked: false, gain: null, stampId: null, promo: { reward: r.reward, discount: r.discount } });
        setCarte(r.carte);
      } else {
        const r = await api.pro.walletCheckin({ serial: carte.serial, amount, bookingId: rdv?.id ?? null });
        setFait(r);
        setCarte(r.carte);
      }
      vibrer();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setEnvoi(false);
    }
  };

  const annuler = async () => {
    if (!fait?.stampId) return;
    setErr(null);
    try {
      await api.pro.walletUndo(fait.stampId);
      setAnnule(true);
    } catch (e) {
      setErr(errorText(e));
    }
  };

  return (
    <div className="ck" role="dialog" aria-modal="true" aria-label={t('Passage au comptoir')}>
      <div className="ck-hd">
        <button type="button" className="ck-rond" aria-label={t('Fermer')} onClick={onClose}>
          <X size={20} strokeWidth={2} />
        </button>
        <b>{t('Passage au comptoir')}</b>
        <button type="button" className="ck-rond" aria-label={t('Scanner une autre carte')} onClick={onRescan}>
          <I icon={ICONE.scannerCarte} size={19} strokeWidth={1.9} />
        </button>
      </div>

      <div className="ck-corps">
        {/* Qui est là */}
        <button type="button" className="ck-qui" onClick={fiche}>
          <Avatar name={carte.name || '?'} size={48} />
          <span className="min-w-0 flex-1 text-start">
            <b className="block truncate">{carte.name || t('Cliente')}</b>
            <small className="block">{carte.visits === 0 ? t('Première visite chez vous') : t('{n} visite(s) chez vous', { n: carte.visits })}</small>
          </span>
          <span className="ck-fiche">
            <I icon={ICONE.fiche} size={16} strokeWidth={2} /> {t('Fiche')}
          </span>
        </button>

        {fait && !annule ? (
          // ------------------------------------------------------------------ confirmation
          <div className="ck-ok" role="status">
            <span className="cf ok ck-badge" aria-hidden>
              <span className="cf-badge">
                <i className="cf-wave" />
                <svg viewBox="0 0 24 24" width="30" height="30">
                  <path className="cf-draw" d="M5 12.5l4.2 4.2L19 7" pathLength={24} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </span>
            <h2 className="ck-titre">
              {fait.promo ? t('Code appliqué') : fait.unlocked ? t('Cadeau débloqué') : t('Passage enregistré')}
            </h2>
            {fait.gain && <p className="ck-gain">{fait.gain}</p>}
            {(fait.giftUsed || fait.promo) && (
              <div className="ck-deduire">
                <span>{fait.promo ? t('Code {recompense}', { recompense: fait.promo.reward }) : t('Cadeau {recompense}', { recompense: fait.giftUsed!.reward })}</span>
                <b dir="ltr">−{formatDA((fait.promo ?? fait.giftUsed)!.discount)}</b>
              </div>
            )}
            {p && p.mode !== 'promo' && (
              <LoyaltyCardView program={p} progress={carte.progress} giftAvailable={carte.giftAvailable} giftExpiresAt={carte.giftExpiresAt} title={t('Sa carte')} />
            )}
          </div>
        ) : (
          // ------------------------------------------------------------------ avant de valider
          <>
            {annule && <p className="ck-note">{t('Passage annulé.')}</p>}
            {p && p.mode !== 'promo' && (
              <LoyaltyCardView program={p} progress={carte.progress} giftAvailable={carte.giftAvailable} giftExpiresAt={carte.giftExpiresAt} title={t('Sa carte chez vous')} />
            )}
            {promo && carte.promo && (
              <div className="ck-bloc fid-c-promo">
                <span className="ck-l">{t('Code promo')}</span>
                <b className="mono">
                  {carte.promo.code} · {loyaltyReward(p!)}
                </b>
                <small>{!carte.promo.valid ? t('Code expiré') : carte.promo.used ? t('Déjà utilisé par cette cliente') : (loyaltyCondition(p!) ?? t('Une fois par cliente'))}</small>
              </div>
            )}
            {!p && (
              <div className="ck-bloc">
                <span className="ck-l">{t('Programme fidélité')}</span>
                <b>{t('Aucun programme en cours')}</b>
                <button
                  type="button"
                  className="ck-lien"
                  onClick={() => {
                    onClose();
                    navigate('/pro/profil/fidelite');
                  }}
                >
                  {t('Lancer mon programme')}
                </button>
              </div>
            )}

            {rdv && (
              <div className="ck-bloc">
                <span className="ck-l">{t('Rendez-vous d’aujourd’hui')}</span>
                <b>
                  <span dir="ltr">{formatTimeDZ(rdv.startsAt)}</span> · {rdv.service}
                </b>
                <small dir="ltr">
                  {rdv.priceFrom ? t('à partir de {prix}', { prix: formatDA(rdv.priceDa) }) : formatDA(rdv.priceDa)}
                </small>
              </div>
            )}

            {!carte.alreadyToday && (besoinMontant || rdv?.priceFrom) && (
              <label className="ck-montant">
                <span className="ck-l">{t('Montant encaissé')}</span>
                <span className="ck-champ">
                  <Input
                    lg
                    inputMode="numeric"
                    value={montant}
                    onChange={(e) => setMontant(e.target.value.replace(/[^\d]/g, '').slice(0, 7))}
                    placeholder="0"
                    aria-label={t('Montant encaissé')}
                    dir="ltr"
                  />
                  <em>DA</em>
                </span>
              </label>
            )}

            {p && p.mode !== 'promo' && carte.giftAvailable && !carte.alreadyToday && (
              <div className={`ck-deduire${cadeauOk ? '' : ' attente'}`}>
                <span>
                  {cadeauOk
                    ? t('Cadeau {recompense} à déduire', { recompense: loyaltyReward(p) })
                    : t('Cadeau {recompense} {condition}', { recompense: loyaltyReward(p), condition: loyaltyCondition(p) ?? '' })}
                  {carte.giftExpiresAt ? ` · ${t('jusqu’au {date}', { date: formatDateShortDZ(carte.giftExpiresAt) })}` : ''}
                </span>
                {cadeauOk && <b dir="ltr">−{formatDA(loyaltyDiscount(p, amount))}</b>}
              </div>
            )}
            {promo && carte.promo && !carte.promo.used && carte.promo.valid && amount > 0 && amount >= p!.minSpend && (
              <div className="ck-deduire">
                <span>{t('Code {recompense} à déduire', { recompense: loyaltyReward(p!) })}</span>
                <b dir="ltr">−{formatDA(loyaltyDiscount(p!, amount))}</b>
              </div>
            )}
            {carte.alreadyToday && <p className="ck-note">{t('Passage déjà enregistré aujourd’hui.')}</p>}
            {p && p.mode !== 'promo' && !carte.alreadyToday && <p className="ck-regle">{loyaltyHeadline(p)}</p>}
          </>
        )}
        {err && (
          <p className="ck-err" role="alert">
            {err}
          </p>
        )}
      </div>

      <div className="ck-bas">
        {fait && !annule ? (
          <>
            <Button icon={ICONE.scannerCarte} onClick={onRescan}>
              {t('Scanner une autre carte')}
            </Button>
            {fait.stampId && (
              <button type="button" className="ck-annuler" onClick={() => void annuler()}>
                {t('Annuler ce passage')}
              </button>
            )}
          </>
        ) : promo ? (
          <Button icon={ICONE.promo} loading={envoi} disabled={!carte.promo || carte.promo.used || !carte.promo.valid || (p!.minSpend > 0 && amount < p!.minSpend)} onClick={() => void valider()}>
            {t('Appliquer le code')}
          </Button>
        ) : (
          <Button
            icon={ICONE.valider}
            loading={envoi}
            disabled={carte.alreadyToday || (!p && !rdv) || (p?.mode === 'points' && amount <= 0)}
            onClick={() => void valider()}
          >
            {rdv ? t('Valider le rendez-vous') : t('Valider le passage')}
          </Button>
        )}
      </div>
    </div>
  );
}
