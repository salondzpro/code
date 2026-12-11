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
import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useApi, useLoyaltyPrograms, useWalletAvailable } from '@salondz/api-client';
import { I } from './ui';
import { LoyaltyBadge } from './Loyalty';
import { errorText } from './ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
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

/**
 * La carte « Carte de fidélité » de la confirmation : nom du salon, programme s'il y en a un, et le
 * badge. Rien du tout là où aucun portefeuille n'est proposé.
 */
export function WalletCard({ salonId, salonName }: { salonId: string; salonName: string }) {
  const choice = useWalletChoice();
  const programs = useLoyaltyPrograms();
  if (!choice) return null;
  const program = programs.data?.find((p) => p.salonId === salonId);
  return (
    <div className="crd wl-card">
      <div className="wl-head">
        <span className="wl-ic" aria-hidden>
          <I icon={ICONE.fidelite} size={18} strokeWidth={2} />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block truncate">{t('Ma carte {salon}', { salon: salonName })}</b>
          {program && <LoyaltyBadge program={program} className="mt-1" />}
        </span>
      </div>
      <AddToWalletButton salonId={salonId} />
    </div>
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
