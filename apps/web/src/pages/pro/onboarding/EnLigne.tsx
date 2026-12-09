/**
 * FIN D'INSCRIPTION FAÇON UBER EATS (9 déc. 2026, planche « parcours pro » validée par le propriétaire).
 * `/pro/en-ligne`, juste après « Mettre mon salon en ligne » :
 *   1) « Votre salon est en ligne » — son lien COURT (salondz.com/<lien>), à copier ou partager tout
 *      de suite (WhatsApp ; Instagram et TikTok : lien copié pour la bio) ;
 *   2) puis l'APPLICATION : « Recevez chaque réservation sur votre téléphone ». Sur un téléphone, le
 *      bouton ouvre Salon DZ Pro CONNECTÉE (ou son store), comme `ContinuerAppli` ; sur ordinateur,
 *      les boutons des stores. Dans l'application elle-même, cette étape n'a pas lieu.
 */
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Bell, Calendar, Check, Smartphone } from 'lucide-react';
import { useProSalon } from '@salondz/api-client';
import { shortSalonPath } from '@salondz/constants';
import { Button, I } from '@/components/ui';
import { InstagramLogo, TikTokLogo, WhatsAppLogo } from '@/components/BrandIcons';
import { StoreBadges } from '@/components/StoreBadges';
import { oublierContinuerAppli, ouvrirAppliConnecte } from '@/components/ContinuerAppli';
import { PageLoading } from '@/components/PageLoading';
import { ICONE } from '@/lib/actionIcons';
import { NATIF } from '@/lib/flavor';
import { env } from '@/lib/env';
import { etape } from '@/lib/audience';
import { t } from '@/i18n';

const telephone = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent);

export function EnLigne() {
  const navigate = useNavigate();
  const q = useProSalon(true);
  const [phase, setPhase] = useState<'ligne' | 'appli' | null>(null);
  const [copie, setCopie] = useState(false);
  const [ouverture, setOuverture] = useState(false);
  // Cet écran REMPLACE la fenêtre « Continuez dans Salon DZ Pro » : elle ne reviendra pas sur l'accueil.
  useEffect(() => oublierContinuerAppli(), []);

  if (q.isPending) return <PageLoading />;
  const salon = q.data?.salon;
  if (!salon) return <Navigate to="/pro/onboarding/1" replace />;
  // Juste après l'inscription, le salon n'est pas encore en ligne (prestations à ajouter depuis
  // l'accueil) : on passe directement à l'application. Dans l'application elle-même : l'accueil.
  const enLigne = salon.isPublished;
  if (!enLigne && NATIF) return <Navigate to="/pro" replace />;
  const etapeVue = phase ?? (enLigne ? 'ligne' : 'appli');

  const hote = env.siteUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  const court = `${hote}${shortSalonPath(salon.slug)}`;
  const url = `https://${court}`;
  const prestation = salon.services[0]?.name;

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* presse-papiers refusé : le lien reste affiché */
    }
    setCopie(true);
    etape('enligne_copie');
  };
  const whatsapp = () => {
    etape('enligne_whatsapp');
    window.open(`https://wa.me/?text=${encodeURIComponent(t('Réservez chez {salon} : {lien}', { salon: salon.name, lien: url }))}`, '_blank', 'noopener');
  };
  const fin = () => {
    oublierContinuerAppli();
    navigate('/pro', { replace: true });
  };
  const suite = () => (NATIF ? fin() : setPhase('appli'));

  if (etapeVue === 'ligne')
    return (
      <div className="enl h-app">
        <div className="enl-mid">
          <span className="enl-ok" aria-hidden>
            <I icon={Check} size={40} strokeWidth={2.6} />
          </span>
          <h1 className="enl-t">{t('Votre salon est en ligne')}</h1>
          <button type="button" className="enl-lien" onClick={() => void copier()}>
            <span dir="ltr">{court}</span>
            <I icon={copie ? Check : ICONE.copier} size={18} />
          </button>
          {copie && <p className="enl-note">{t('Lien copié : collez-le dans votre bio Instagram ou TikTok.')}</p>}
          <div className="enl-soc">
            <button type="button" className="wa" onClick={whatsapp}>
              <WhatsAppLogo size={18} /> WhatsApp
            </button>
            <button type="button" className="ig" onClick={() => void copier()}>
              <InstagramLogo size={18} /> Instagram
            </button>
            <button type="button" className="tt" onClick={() => void copier()}>
              <TikTokLogo size={18} /> TikTok
            </button>
          </div>
        </div>
        <Button icon={ICONE.continuer} onClick={suite}>
          {t('Continuer')}
        </Button>
      </div>
    );

  return (
    <div className="enl h-app">
      <div className="enl-lock" aria-hidden>
        <span className="enl-h">14:02</span>
        <div className="enl-notif">
          <img src="/logo/app-pro.png" alt="" width={34} height={34} />
          <span>
            <b>Salon DZ Pro</b>
            <br />
            {prestation ? t('Nouvelle réservation · {prestation} · demain 14:30', { prestation }) : t('Nouvelle réservation · demain 14:30')}
          </span>
        </div>
      </div>
      <h1 className="enl-t c">{t('Recevez chaque réservation sur votre téléphone')}</h1>
      <ul className="enl-pts">
        <li>
          <span>
            <I icon={Bell} size={18} />
          </span>
          {t('Une notification à chaque demande')}
        </li>
        <li>
          <span>
            <I icon={Check} size={18} />
          </span>
          {t('Accepter en un geste')}
        </li>
        <li>
          <span>
            <I icon={Calendar} size={18} />
          </span>
          {t('Votre agenda partout')}
        </li>
      </ul>
      <div className="enl-bas">
        {telephone() ? (
          <Button
            icon={Smartphone}
            loading={ouverture}
            onClick={() => {
              setOuverture(true);
              etape('enligne_appli');
              void ouvrirAppliConnecte('pro', '/pro').finally(() => window.setTimeout(() => setOuverture(false), 1600));
            }}
          >
            {t('Télécharger Salon DZ Pro')}
          </Button>
        ) : (
          <StoreBadges pro className="justify-center" />
        )}
        <button type="button" className="enl-tard" onClick={fin}>
          {t('Plus tard')}
        </button>
      </div>
    </div>
  );
}
