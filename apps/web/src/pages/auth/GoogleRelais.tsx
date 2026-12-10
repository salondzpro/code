/**
 * RELAIS GOOGLE (10 déc. 2026, demande du propriétaire : Google sur « Presque fini » même depuis Instagram).
 * Google refuse la connexion dans le navigateur INTÉGRÉ d'Instagram / TikTok / Facebook (« 403
 * disallowed_useragent »). Le bouton y rouvre donc cette page dans Safari ou Chrome
 * (`ouvrirNavigateur`), avec le brouillon de réservation (`d`, qui vit dans le stockage de l'autre
 * navigateur) ; elle le repose puis lance Google, qui revient sur `next` (« Confirmer »).
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { connexionOAuth } from '@/lib/oauth';
import { writeAuthFlow } from '@/lib/authFlow';
import { navigateurIntegre } from '@/lib/appLinks';
import { PageLoading } from '@/components/PageLoading';
import { AuthError } from '@/components/AuthShell';
import { t } from '@/i18n';

/** Brouillons transportables : seulement ceux de la réservation. */
export const CLE_BROUILLON = 'salondz:booking:';

export function encoderBrouillons(): string {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(CLE_BROUILLON)) out[k] = localStorage.getItem(k) ?? '';
    }
  } catch {
    /* stockage indisponible */
  }
  return btoa(unescape(encodeURIComponent(JSON.stringify(out))));
}

function poserBrouillons(d: string | null) {
  if (!d) return;
  try {
    const obj = JSON.parse(decodeURIComponent(escape(atob(d)))) as Record<string, string>;
    for (const [k, v] of Object.entries(obj)) if (k.startsWith(CLE_BROUILLON) && typeof v === 'string') localStorage.setItem(k, v);
  } catch {
    /* brouillon illisible : la connexion se fait quand même */
  }
}

export function GoogleRelais() {
  const [params] = useSearchParams();
  const [err, setErr] = useState<string | null>(null);
  const role = params.get('role') === 'pro' ? 'pro' : 'client';
  const next = params.get('next') ?? '/';
  const sur = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  useEffect(() => {
    if (navigateurIntegre()) {
      setErr(t('Touchez « ⋯ » en haut, puis « Ouvrir dans le navigateur », et choisissez Google.'));
      return;
    }
    poserBrouillons(params.get('d'));
    writeAuthFlow({ role, next: sur, identifier: '', channel: 'email' });
    connexionOAuth('google', role, sur).catch(() => setErr(t('Connexion avec Google impossible pour le moment. Réessayez.')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (err)
    return (
      <div className="p-6">
        <AuthError texte={err} />
      </div>
    );
  return <PageLoading />;
}
