/**
 * `salondz.com/telecharger` (7 déc. 2026) — le lien des publicités (TikTok, Instagram, Snapchat).
 *
 * Un seul écran, une seule question : « Vous êtes ? » — Client ou Professionnel. Au toucher, la carte
 * choisie s'avance, l'autre s'efface, puis le téléphone part DIRECTEMENT sur la fiche du bon store
 * (iPhone : App Store, Android : Google Play) et de la bonne application (Salon DZ ou Salon DZ Pro).
 * Sur ordinateur : les deux boutons de store de l'application choisie.
 *
 * Les paramètres `utm_*` de l'annonce sont transmis à Google Play (`referrer`) pour mesurer les
 * installations venues de la publicité.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Scissors, UserRound } from 'lucide-react';
import { LangSwitch } from '@/components/LangSwitch';
import { Wordmark } from '@/components/Wordmark';
import { AppleLogo, GooglePlayLogo } from '@/components/BrandIcons';
import { StoreBadges } from '@/components/StoreBadges';
import { APP_STORE_PRO_URL, APP_STORE_URL, PLAY_STORE_PRO_URL, PLAY_STORE_URL } from '@/lib/appLinks';
import { t } from '@/i18n';
import '@/styles/telecharger.css';

type Profil = 'client' | 'pro';

function telephone(): 'ios' | 'android' | null {
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return null;
}

/** Fiche du store, avec la provenance de l'annonce pour Google Play. */
function lienStore(p: Profil, os: 'ios' | 'android'): string {
  if (os === 'ios') return p === 'pro' ? APP_STORE_PRO_URL : APP_STORE_URL;
  const base = p === 'pro' ? PLAY_STORE_PRO_URL : PLAY_STORE_URL;
  const q = new URLSearchParams(window.location.search);
  const utm = new URLSearchParams();
  for (const [k, v] of q) if (k.startsWith('utm_')) utm.set(k, v);
  if (!utm.has('utm_source')) utm.set('utm_source', 'salondz.com');
  return `${base}&referrer=${encodeURIComponent(utm.toString())}`;
}

export function Telecharger() {
  const os = telephone();
  const [choix, setChoix] = useState<Profil | null>(null);
  const minuterie = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(minuterie.current), []);

  const choisir = (p: Profil) => {
    if (choix) return;
    setChoix(p);
    // Le temps de voir la carte s'avancer et se remplir, puis le store.
    if (os) minuterie.current = window.setTimeout(() => window.location.assign(lienStore(p, os)), 900);
  };
  const retour = () => {
    window.clearTimeout(minuterie.current);
    setChoix(null);
  };

  const carte = (p: Profil, Icone: typeof Scissors, titre: string, sous: string, i: number) => (
    <button
      type="button"
      onClick={() => choisir(p)}
      className={`tl-c ${choix === p ? 'is-on' : choix ? 'is-off' : ''}`}
      style={{ animationDelay: `${180 + i * 110}ms` }}
      aria-pressed={choix === p}
    >
      <span className={`tl-ic tl-ic-${p}`} aria-hidden>
        <Icone size={30} strokeWidth={1.6} />
      </span>
      <span className="min-w-0 flex-1 text-start">
        <b className="block text-[1.214rem] font-semibold leading-tight">{titre}</b>
        <span className="mt-1 block text-[0.929rem] text-muted">{sous}</span>
      </span>
      <ChevronRight size={22} className="tl-fl flex-none rtl:-scale-x-100" aria-hidden />
      <span className="tl-barre" aria-hidden />
    </button>
  );

  return (
    <div className="tl h-app">
      <div className="flex items-center justify-between px-5 pt-4">
        {choix ? (
          <button type="button" onClick={retour} className="tl-ret" aria-label={t('Retour')}>
            <ArrowLeft size={22} className="rtl:-scale-x-100" />
          </button>
        ) : (
          <span />
        )}
        <LangSwitch />
      </div>

      <div className="tl-corps">
        <img src="/icon-192.png" alt="" className="tl-logo" />
        <div className="tl-mot">
          <Wordmark size={1.714} />
        </div>
        <h1 className="tl-q">{t('Vous êtes')}</h1>

        <div className="tl-choix">
          {carte('client', UserRound, t('Client'), t('Je réserve un rendez-vous'), 0)}
          {carte('pro', Scissors, t('Professionnel'), t('Je gère mon salon'), 1)}
        </div>

        {choix && !os && <StoreBadges pro={choix === 'pro'} className="tl-stores" />}
        {choix && os && (
          <p className="tl-part">
            {os === 'ios' ? <AppleLogo size={18} /> : <GooglePlayLogo size={16} />}
            {os === 'ios' ? t('Ouverture de l’App Store') : t('Ouverture de Google Play')}
          </p>
        )}
      </div>
    </div>
  );
}
