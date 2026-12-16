/**
 * APPLICATION WEB DU SUPER ADMIN (16 déc. 2026, demande du propriétaire) : proposée SEULEMENT dans
 * l'administration, sur téléphone, tant qu'elle n'est pas installée. Android (Chrome) : bouton
 * « Installer » qui ouvre la question du navigateur (`beforeinstallprompt`, gardé tôt par
 * `index.html`). iPhone : Safari n'a pas de bouton possible, on dit le geste. La fiche installée
 * (`public/admin.webmanifest`) s'ouvre sur /admin. « Plus tard » = 30 jours sans la revoir.
 */
import { useEffect, useState } from 'react';
import { Button, I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { mobileOS } from '@/lib/appLinks';
import { t } from '@/i18n';

type InviteInstall = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
declare global {
  interface Window {
    __sdzInstall?: InviteInstall;
  }
}

const CLE = 'salondz:admin-appli:plus-tard';
const REPOS_MS = 30 * 24 * 3600 * 1000;

const installee = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const enRepos = () => {
  const v = Number(localStorage.getItem(CLE) ?? 0);
  return v > 0 && Date.now() - v < REPOS_MS;
};

export function AdminInstaller() {
  const os = mobileOS();
  const [invite, setInvite] = useState<InviteInstall | undefined>(() => window.__sdzInstall);
  const [cache, setCache] = useState(() => installee() || enRepos());

  useEffect(() => {
    const prise = () => setInvite(window.__sdzInstall);
    const faite = () => setCache(true);
    window.addEventListener('sdz-install', prise);
    window.addEventListener('appinstalled', faite);
    return () => {
      window.removeEventListener('sdz-install', prise);
      window.removeEventListener('appinstalled', faite);
    };
  }, []);

  if (cache || !os) return null;
  if (os === 'android' && !invite) return null;

  const plusTard = () => {
    localStorage.setItem(CLE, String(Date.now()));
    setCache(true);
  };
  const installer = async () => {
    if (!invite) return;
    await invite.prompt();
    const { outcome } = await invite.userChoice;
    window.__sdzInstall = undefined;
    setInvite(undefined);
    if (outcome === 'accepted') setCache(true);
  };

  return (
    <div className="adx-inst" role="region" aria-label={t('Application Super Admin')}>
      <img src="/admin-app/icon-192.png" alt="" width={44} height={44} />
      <div className="adx-inst-t">
        <b>{t('Installer SDZ Admin')}</b>
        {os === 'ios' && (
          <span>
            {t('Touchez')} <I icon={ICONE.partager} size={14} /> {t('puis « Sur l’écran d’accueil »')}
          </span>
        )}
      </div>
      {os === 'android' && (
        <Button sm auto icon={ICONE.installerAppli} onClick={installer}>
          {t('Installer')}
        </Button>
      )}
      <button type="button" className="adx-inst-x" onClick={plusTard} aria-label={t('Plus tard')}>
        <I icon={ICONE.fermerFenetre} size={18} />
      </button>
    </div>
  );
}
