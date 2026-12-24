/**
 * CARTE WALLET (11 déc. 2026, demande du propriétaire) — « Ajouter à Apple Wallet » sur la confirmation
 * d'un rendez-vous et dans « Ma fidélité ».
 *
 * La carte (une par cliente et par salon) porte les tampons ou les points du programme fidélité, le
 * prochain rendez-vous, le message du salon et un QR code que le pro scanne au comptoir ; elle se met
 * à jour toute seule et ses changements s'affichent sur l'écran verrouillé (`apps/api/src/lib/wallet/`).
 *
 * Où le bouton apparaît : iPhone (site, Safari, application Salon DZ) et Mac Safari pour Apple ;
 * Android pour Google Wallet, SEULEMENT quand le serveur l'annonce (compte émetteur ouvert — Google
 * Wallet n'est pas proposé en Algérie à ce jour). Ailleurs : rien, la carte reste dans « Ma fidélité ».
 *
 * Badges : Apple et Google imposent LEURS badges. Ceux-ci les reproduisent (version française) ; à
 * remplacer par les fichiers officiels du compte développeur si l'un d'eux le demande.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, Gift, QrCode } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { useApi, useLoyaltyPrograms, useMyLoyaltyAt, useWalletAvailable } from '@salondz/api-client';
import { loyaltyHeadline, loyaltyReward, type LoyaltyPublic } from '@salondz/constants';
import { Wordmark } from './Wordmark';
import { errorText } from './ErrorMessage';
import { mobileOS, navigateurIntegre, ouvrirNavigateur } from '@/lib/appLinks';
import { openExternal } from '@/lib/openExternal';
import { t } from '@/i18n';

type Plateforme = 'ios' | 'android' | 'mac' | null;

/** Sur quoi la cliente regarde-t-elle l'écran ? (application comprise) */
export function plateformeWallet(): Plateforme {
  if (Capacitor.isNativePlatform()) {
    const p = Capacitor.getPlatform();
    return p === 'ios' ? 'ios' : p === 'android' ? 'android' : null;
  }
  const os = mobileOS();
  if (os) return os;
  const ua = navigator.userAgent;
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua)) return 'mac';
  return null;
}

/** Ouvre la carte : feuille « Ajouter » d'Apple (Safari), page Google Wallet (Android). */
function ouvrir(url: string, apple: boolean) {
  if (Capacitor.isNativePlatform()) {
    // L'application ne sait pas lire un .pkpass : Safari par-dessus le sait (feuille « Ajouter »).
    void openExternal(url);
    return;
  }
  if (apple && navigateurIntegre()) {
    // Instagram, TikTok… : leur navigateur ignore les cartes, Safari les ouvre.
    ouvrirNavigateur(url);
    return;
  }
  window.location.href = url;
}

/** Les boutons visibles ici, ou `null`. */
export function useWalletChoice(): 'apple' | 'google' | null {
  const avail = useWalletAvailable();
  const p = plateformeWallet();
  if (avail.data?.apple && (p === 'ios' || p === 'mac')) return 'apple';
  if (avail.data?.google && p === 'android') return 'google';
  return null;
}

/** Le bouton seul (badge officiel) : crée la carte au premier toucher puis l'ouvre. */
export function AddToWalletButton({ salonId, className = '' }: { salonId: string; className?: string }) {
  const { api } = useApi();
  const choice = useWalletChoice();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!choice) return null;
  const go = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const links = await api.me.walletPass(salonId);
      const url = choice === 'apple' ? links.apple : links.google;
      if (!url) throw new Error(t('La carte n’est pas disponible pour le moment.'));
      ouvrir(url, choice === 'apple');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      // Safari quitte la page pour la feuille d'ajout : le bouton se libère au retour.
      window.setTimeout(() => setBusy(false), 1500);
    }
  };
  return (
    <div className={`wl-act ${className}`}>
      <button type="button" className="wl-badge" onClick={() => void go()} disabled={busy} aria-busy={busy} aria-label={choice === 'apple' ? t('Ajouter à Apple Wallet') : t('Ajouter à Google Wallet')}>
        {choice === 'apple' ? <AppleWalletBadge /> : <GoogleWalletBadge />}
      </button>
      {err && (
        <p className="wl-err" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}

/** Le décor des fêtes, aux mêmes dates que la vraie carte (`saisonWallet` côté serveur). */
function enFetes(now = new Date()): boolean {
  const [m, d] = new Intl.DateTimeFormat('en-CA', { month: 'numeric', day: 'numeric', timeZone: 'Africa/Algiers' })
    .formatToParts(now)
    .filter((x) => x.type === 'month' || x.type === 'day')
    .map((x) => Number(x.value));
  return m === 12 || (m === 1 && d! <= 7);
}

/** « sam. 12 déc. · 09:15 », heure d'Alger (comme sur la vraie carte). */
function rdvCourt(iso: string): string {
  const d = new Date(iso);
  const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Algiers' }).format(d);
  const heure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Algiers' }).format(d);
  return `${jour} · ${heure}`;
}

/** Ce qu'il RESTE à faire pour le cadeau (« Plus que 2 visites pour −20 % »), comme sur la vraie carte. */
export function loyaltyReste(program: Pick<LoyaltyPublic, 'mode' | 'threshold' | 'rewardKind' | 'rewardValue' | 'minSpend'>, progress: number): string {
  const reste = program.threshold - progress;
  if (progress === 0) return loyaltyHeadline(program);
  if (program.mode === 'points') return t('Plus que {n} points pour {recompense}', { n: reste, recompense: loyaltyReward(program) });
  if (reste === 1) return t('Plus qu’une visite pour {recompense}', { recompense: loyaltyReward(program) });
  return t('Plus que {n} visites pour {recompense}', { n: reste, recompense: loyaltyReward(program) });
}

/**
 * La carte de la confirmation (11 déc. 2026, demande du propriétaire : « anime très bien, pour que la
 * cliente comprenne, ultra designé »). Au lieu d'un badge seul, la cliente VOIT ce qu'elle ajoute :
 *   1. un titre en deux tons, comme les visuels de la vitrine ;
 *   2. la carte elle-même, reproduite (logo, nom du salon, ce qu'il reste à faire, tampons, prochain
 *      rendez-vous, QR code), qui entre en 3D, puis ses tampons qui se posent un à un ;
 *   3. le rappel du rendez-vous qui descend au-dessus, comme sur l'écran verrouillé ;
 *   4. le badge d'ajout.
 * L'animation part quand le bloc arrive à l'écran, une seule fois ; ensuite la carte flotte à peine.
 * Sous `prefers-reduced-motion`, tout est posé d'emblée. Rien du tout là où aucun portefeuille n'existe.
 */
export function WalletCard({ salonId, salonName, startsAt }: { salonId: string; salonName: string; startsAt?: string }) {
  const choice = useWalletChoice();
  const programs = useLoyaltyPrograms();
  const mine = useMyLoyaltyAt(salonId, !!choice);
  const ref = useRef<HTMLElement | null>(null);
  const [go, setGo] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || go) return;
    if (typeof IntersectionObserver === 'undefined') return setGo(true);
    const io = new IntersectionObserver(
      (e) => {
        if (e.some((x) => x.isIntersecting)) {
          setGo(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [go, choice]);
  if (!choice) return null;

  const program = programs.data?.find((p) => p.salonId === salonId) ?? null;
  const etat = mine.data ?? null;
  const progress = etat?.progress ?? 0;
  const gift = !!etat?.giftAvailable;
  const sous = !program
    ? t('Carte de fidélité')
    : gift
      ? t('{recompense} offert', { recompense: loyaltyReward(program) })
      : program.mode === 'promo'
        ? t('{recompense} avec votre code', { recompense: loyaltyReward(program) })
        : loyaltyReste(program, progress);
  const entete =
    program && program.mode !== 'promo'
      ? { label: program.mode === 'points' ? t('POINTS') : t('PASSAGES'), value: gift ? t('Cadeau') : `${progress}/${program.threshold}` }
      : program
        ? { label: t('CODE PROMO'), value: loyaltyReward(program) }
        : null;
  const fetes = enFetes();
  const tampons = program?.mode === 'visits' ? Math.min(program.threshold, 10) : 0;

  return (
    <section ref={(n) => void (ref.current = n)} className={`crd wl-card${go ? ' go' : ''}`} aria-label={t('Carte de fidélité')}>
      <h2 className="wl-titre">
        <span>{t('Votre carte fidélité')}</span>
        <span className="g">{choice === 'apple' ? t('dans Apple Wallet.') : t('dans Google Wallet.')}</span>
      </h2>

      <div className="wl-scene" aria-hidden>
        {startsAt && (
          <div className="wl-notif">
            <span className="wl-notif-ic">
              <Wordmark forme="symbole" size={0.32} light />
            </span>
            <span className="min-w-0 flex-1">
              <b>{salonName}</b>
              <small>{t('Rendez-vous {quand}', { quand: rdvCourt(startsAt) })}</small>
            </span>
            <em>{t('maintenant')}</em>
          </div>
        )}

        <div className="wl-pass">
          <div className="wl-p-tete">
            <span className="wl-p-logo">
              <Wordmark forme="symbole" size={0.42} />
              <Wordmark forme="nom" size={0.56} />
            </span>
            {entete && (
              <span className="wl-p-hf">
                <small>{entete.label}</small>
                <b dir="ltr">{entete.value}</b>
              </span>
            )}
          </div>

          <div className="wl-p-bande">
            {fetes && (
              <>
                <Flocon className="wl-fl f1" />
                <Flocon className="wl-fl f2" />
                <Flocon className="wl-fl f3" />
                <i className="wl-p-fetes">{t('Bonnes fêtes')}</i>
              </>
            )}
            <b className="wl-p-nom">{salonName}</b>
            <span className="wl-p-sous">{sous}</span>
            {program?.mode === 'visits' && (
              <span className="wl-p-tampons">
                {Array.from({ length: tampons + 1 }, (_, i) => {
                  const cadeau = i === tampons;
                  const fait = !cadeau && (i < progress || gift);
                  const prochain = !cadeau && !fait && i === progress;
                  return (
                    <i
                      key={i}
                      className={`wl-st${fait ? ' on' : ''}${cadeau ? ' kdo' : ''}${cadeau && gift ? ' ok' : ''}${prochain ? ' next' : ''}`}
                      style={{ ['--i' as string]: i }}
                    >
                      {cadeau ? <Gift size={12} strokeWidth={2.2} /> : fait ? <Check size={12} strokeWidth={3} /> : <span>{i + 1}</span>}
                    </i>
                  );
                })}
              </span>
            )}
            {program?.mode === 'points' && (
              <span className="wl-p-barre">
                <i style={{ ['--p' as string]: `${gift ? 100 : Math.round((progress / Math.max(1, program.threshold)) * 100)}%` }} />
                <span className={`wl-st kdo${gift ? ' ok' : ''}`}>
                  <Gift size={12} strokeWidth={2.2} />
                </span>
              </span>
            )}
          </div>

          <div className="wl-p-bas">
            <span className="min-w-0">
              <small>{t('PROCHAIN RENDEZ-VOUS')}</small>
              <b>{startsAt ? rdvCourt(startsAt) : t('À réserver')}</b>
            </span>
            <span className="wl-p-qr">
              <QrCode size={26} strokeWidth={1.6} />
            </span>
          </div>
        </div>
      </div>

      <p className="wl-s">{t('Tampons, cadeau et rappel du rendez-vous sur votre écran verrouillé.')}</p>
      <AddToWalletButton salonId={salonId} />
    </section>
  );
}

/** Flocon à six branches (décor des fêtes de l'aperçu). */
function Flocon({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M12 5.5l-2-2M12 5.5l2-2M12 18.5l-2 2M12 18.5l2 2" />
    </svg>
  );
}

/** Badge « Ajouter à Apple Wallet » (français) : fond noir, liseré gris, icône Wallet, deux lignes. */
export function AppleWalletBadge() {
  return (
    <svg viewBox="0 0 160 48" role="img" aria-hidden className="wl-svg">
      <rect x="0.5" y="0.5" width="159" height="47" rx="8.5" fill="#000" stroke="#a6a6a6" />
      <g transform="translate(13 11)">
        <rect width="30" height="26" rx="6" fill="#000" stroke="#4a4a4d" strokeWidth="0.75" />
        <rect x="3.5" y="3" width="23" height="13" rx="2.2" fill="#2d9cdb" />
        <rect x="3.5" y="6" width="23" height="13" rx="2.2" fill="#34c759" />
        <rect x="3.5" y="9" width="23" height="13" rx="2.2" fill="#ff9f0a" />
        <rect x="3.5" y="12" width="23" height="11" rx="2.2" fill="#ff453a" />
        <path d="M3.5 15.5h7.2c1.3 0 1.9 2.4 4.3 2.4s3-2.4 4.3-2.4h7.2V21a2.5 2.5 0 0 1-2.5 2.5h-18A2.5 2.5 0 0 1 3.5 21z" fill="#d1d1d6" />
      </g>
      <text x="52" y="20" fill="#fff" fontFamily="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" fontSize="10.5" fontWeight="500">
        Ajouter à
      </text>
      <text x="51.5" y="37.5" fill="#fff" fontFamily="-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" fontSize="17.5" fontWeight="600" letterSpacing="-0.2">
        Apple Wallet
      </text>
    </svg>
  );
}

/** Bouton « Ajouter à Google Wallet » (français) : pilule noire, logo Google Wallet. */
export function GoogleWalletBadge() {
  return (
    <svg viewBox="0 0 220 48" role="img" aria-hidden className="wl-svg">
      <rect x="0.5" y="0.5" width="219" height="47" rx="23.5" fill="#1f1f1f" stroke="#747775" />
      <g transform="translate(18 13)">
        <rect width="26" height="9" rx="3" fill="#4285f4" />
        <rect y="5" width="26" height="9" rx="3" fill="#ea4335" />
        <rect y="10" width="26" height="9" rx="3" fill="#fbbc04" />
        <path d="M0 16c6 0 9 3 13 3s7-3 13-3v3.5a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3z" fill="#34a853" />
      </g>
      <text x="56" y="30" fill="#fff" fontFamily="'Google Sans', Roboto, Arial, sans-serif" fontSize="15" fontWeight="500">
        Ajouter à Google Wallet
      </text>
    </svg>
  );
}