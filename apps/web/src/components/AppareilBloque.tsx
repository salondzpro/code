/**
 * APPAREIL BLOQUÉ (11 déc. 2026, bouclier anti-fraude, serveur `lib/appareils.ts`) : dès qu'une
 * réponse dit `DEVICE_BLOCKED`, la session est fermée et cet écran couvre TOUTE l'application, y
 * compris au prochain lancement et hors réseau (`salondz:appareil:bloque`). Il relit l'état au
 * démarrage : un blocage levé par l'administration rend l'application d'elle-même.
 * L'administration n'est jamais couverte (le serveur ne la bloque pas non plus).
 */
import { useEffect, useState } from 'react';
import { Ban } from 'lucide-react';
import { I } from './ui';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { appareilBloque, EVT_BLOQUE, marquerBloque } from '@/lib/appareil';

export function AppareilBloque() {
  const [bloque, setBloque] = useState(appareilBloque);

  useEffect(() => {
    const ecoute = (e: Event) => setBloque(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener(EVT_BLOQUE, ecoute);
    if (appareilBloque()) {
      void api
        .request<{ blocked: boolean }>('GET', '/device/status', { auth: false })
        .then((r) => !r.blocked && marquerBloque(false))
        .catch(() => undefined);
    }
    return () => window.removeEventListener(EVT_BLOQUE, ecoute);
  }, []);

  useEffect(() => {
    if (bloque) void supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }, [bloque]);

  if (!bloque || window.location.pathname.startsWith('/admin')) return null;
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-3 bg-bg px-8 text-center" role="alertdialog" aria-modal="true">
      <I icon={Ban} size={40} />
      <span className="h2">{t('Accès refusé')}</span>
      <p className="p text-muted">{t('L’accès à Salon DZ est refusé sur cet appareil.')}</p>
    </div>
  );
}
