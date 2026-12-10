/**
 * « Continuer avec Apple » et « Continuer avec Google » (21 nov. 2026) — UN composant pour tous les
 * endroits où l'on se connecte : écrans d'accès client et pro (`pages/auth/Acces.tsx`) et étape
 * « 3. Identification » de la réservation (`BookingWhen`). Chaque bouton n'apparaît que si son
 * fournisseur est activé sur Supabase. Apple en premier (bouton noir), Google ensuite.
 * WhatsApp (23 nov. 2026) : en dernier, SEULEMENT si le serveur peut livrer un code (modèle approuvé
 * par Meta, `useWhatsAppDispo`, 24 nov. 2026) — code à 6 chiffres reçu sur WhatsApp (`AccesWhatsApp`).
 */
import { navigateurIntegre, ouvrirNavigateur } from '@/lib/appLinks';
import { encoderBrouillons } from '@/pages/auth/GoogleRelais';
import { useState } from 'react';
import { Link } from 'react-router';
import { AppleLogo, GoogleLogo, WhatsAppLogo } from './BrandIcons';
import { AuthError } from './AuthShell';
import { connexionOAuth, useFournisseursEtat, type Fournisseur } from '@/lib/oauth';
import { useWhatsAppDispo } from '@/lib/whatsappDispo';
import { writeAuthFlow } from '@/lib/authFlow';
import { t } from '@/i18n';
import { etape } from '@/lib/audience';

/**
 * Navigateur INTÉGRÉ d'une application (TikTok, Instagram, Facebook, Snapchat) : Google y refuse la
 * connexion (« 403 disallowed_useragent »). Le bouton n'y est pas proposé : l'adresse e-mail suffit
 * (8 déc. 2026, campagne TikTok).
 */
const NAVIGATEUR_INTEGRE = navigateurIntegre();

/**
 * `separateur` (9 déc. 2026) : boutons placés EN TÊTE d'un formulaire d'inscription, suivis de « OU ».
 * Le séparateur n'existe que si au moins un bouton s'affiche — dans TikTok, où Google est impossible,
 * le formulaire vient directement, sans « OU » orphelin.
 */
/**
 * `sansWhatsApp` (10 déc. 2026) : page d'un salon, avant le choix de la prestation — Apple et Google
 * en un toucher (Apple dès qu'il est activé sur Supabase), pas WhatsApp ; la connexion ramène sur le
 * même salon.
 */
export function OAuthButtons({
  role,
  next,
  separateur,
  sansWhatsApp,
}: {
  role: 'client' | 'pro';
  next: string;
  separateur?: boolean;
  sansWhatsApp?: boolean;
}) {
  const { actifs, pret } = useFournisseursEtat(['apple', 'google']);
  // WhatsApp seulement quand le serveur peut VRAIMENT livrer un code (modèle approuvé par Meta).
  const wa = useWhatsAppDispo();
  const whatsapp = !sansWhatsApp && wa.data?.available === true;
  const [busy, setBusy] = useState<Fournisseur | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = (f: Fournisseur) => {
    setErr(null);
    // Navigateur intégré (Instagram, TikTok…) : Google y est refusé. On rouvre la connexion dans Safari /
    // Chrome avec le brouillon de réservation (`/professionnels/connexion/google`), qui lance Google et revient sur `next`.
    if (f === 'google' && NAVIGATEUR_INTEGRE) {
      etape(`oauth_google_${role}`);
      const u = new URL('/professionnels/connexion/google', window.location.origin);
      u.searchParams.set('role', role);
      u.searchParams.set('next', next);
      u.searchParams.set('d', encoderBrouillons());
      ouvrirNavigateur(u.toString());
      window.setTimeout(() => {
        if (document.visibilityState === 'visible')
          setErr(t('Touchez « ⋯ » en haut, puis « Ouvrir dans le navigateur », et choisissez Google.'));
      }, 1800);
      return;
    }
    setBusy(f);
    // Mesure : quelle connexion rapide est choisie, et par quel portail (comparée aux comptes créés).
    etape(`oauth_${f}_${role}`);
    writeAuthFlow({ role, next, identifier: '', channel: 'email' });
    connexionOAuth(f, role, next)
      .catch(() =>
        setErr(f === 'apple' ? t('Connexion avec Apple impossible pour le moment. Réessayez.') : t('Connexion avec Google impossible pour le moment. Réessayez.')),
      )
      .finally(() => setBusy(null));
  };
  // Réponse pas encore connue (toute première visite) : un squelette À LA PLACE du bouton, pour que
  // rien ne saute quand il arrive (25 nov. 2026).
  // Dans un navigateur intégré, Google ne s'affichera pas : pas de squelette qui ferait sauter l'écran.
  if (!pret)
    return (
      <>
        <span className="pl-btn pl-btn-sk sk" aria-hidden />
        {separateur && <span className="pl-ou">{t('OU')}</span>}
      </>
    );
  const google = actifs.includes('google');
  const apple = actifs.includes('apple');
  if (!apple && !google && !whatsapp) return null;
  return (
    <>
      {apple && (
        <button type="button" className="pl-btn pl-btn-ink pl-google pl-apple" disabled={busy !== null} onClick={() => go('apple')}>
          <AppleLogo size={20} />
          {t('Continuer avec Apple')}
        </button>
      )}
      {google && (
        <button type="button" className="pl-btn pl-btn-out pl-google" disabled={busy !== null} onClick={() => go('google')}>
          <GoogleLogo size={20} />
          {t('Continuer avec Google')}
        </button>
      )}
      {whatsapp && (
        <Link to={`${role === 'pro' ? '/pro/acces' : '/acces'}/whatsapp?next=${encodeURIComponent(next)}`} className="pl-btn pl-btn-out pl-google">
          <WhatsAppLogo size={20} />
          {t('Continuer avec WhatsApp')}
        </Link>
      )}
      {err && <AuthError texte={err} />}
      {separateur && <span className="pl-ou">{t('OU')}</span>}
    </>
  );
}
