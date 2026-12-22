/**
 * RÉEL EN COLLABORATION INSTAGRAM (22 déc. 2026, demande du propriétaire, maquette `maquettes/reel-collab`).
 * @salondz.officiel a publié le Réel du pro et invité son compte : cette fenêtre (gabarit `NouveauteReel`)
 * l'amène à accepter — les deux comptes se rejoignent, l'audience réunie monte, les étapes se cochent.
 * Au retour d'Instagram, et depuis la notification ensuite : ses résultats et son lien à mettre en bio.
 * Instagram ne dit pas s'il a accepté : on n'écrit donc jamais « accepté ».
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowUpRight, CalendarCheck, Check, Copy, Eye, Heart, MousePointerClick } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@salondz/api-client';
import { REEL_COMPTE, type ReelCollab as Reel } from '@salondz/constants';
import type { SalonOwnerView } from '@salondz/types';
import { Fenetre } from './Fenetre';
import { I } from './ui';
import { InstagramLogo } from './BrandIcons';
import { Wordmark } from './Wordmark';
import { openExternal } from '@/lib/openExternal';
import { useCopy } from '@/lib/publicLinks';
import { getLocale, t } from '@/i18n';

const CLE = ['pro', 'reel-collab'] as const;

export function useReelCollab(actif: boolean) {
  const { api } = useApi();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: CLE, queryFn: () => api.pro.reelCollab(), staleTime: 60_000, retry: false, enabled: actif });
  const agir = async (action: 'ouvert' | 'plus_tard') => {
    const r = await api.pro.reelCollabAction(action).catch(() => null);
    if (r) qc.setQueryData(CLE, r);
  };
  return { reel: q.data?.reel ?? null, pret: q.isFetched, agir };
}

const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Un vrai nombre qui monte jusqu'à sa valeur, une seule fois. */
function Compteur({ n, attente = 0 }: { n: number; attente?: number }) {
  const [v, setV] = useState(() => (calme() ? n : 0));
  useEffect(() => {
    if (calme()) return setV(n);
    let raf = 0;
    const debut = performance.now() + attente;
    const pas = (now: number) => {
      const x = Math.min(1, Math.max(0, (now - debut) / 1300));
      setV(Math.round(n * (1 - (1 - x) ** 4)));
      if (x < 1) raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, [n, attente]);
  return <b dir="ltr">{v.toLocaleString(getLocale() === 'en' ? 'en-GB' : 'fr-FR')}</b>;
}

export function ReelCollabFenetre({ reel, salon, lien, agir, onClose }: { reel: Reel; salon: SalonOwnerView; /** Lien court du salon. */ lien: string; agir: (a: 'ouvert' | 'plus_tard') => Promise<void>; onClose: () => void }) {
  const [copie, copier] = useCopy();
  const photo = salon.logoUrl ?? salon.coverUrl ?? null;
  const ouvrir = () => {
    void openExternal(reel.lien);
    void agir('ouvert');
  };

  if (reel.etat === 'ouvert')
    return (
      <Fenetre label={t('Votre Réel')} className="nr rc" onClose={onClose}>
        {() => (
          <>
            <div className="nr-txt rc-res">
              {reel.vues != null ? (
                <>
                  <Compteur n={reel.vues} />
                  <p>{t('vues sur votre Réel')}</p>
                </>
              ) : (
                <>
                  <h3>{t('Votre lien dans votre bio')}</h3>
                  <p>{t('C’est là que vos clients réservent.')}</p>
                </>
              )}
            </div>
            <div className="rc-l">
              <div>
                <i aria-hidden>
                  <I icon={MousePointerClick} size={16} />
                </i>
                <span>{t('Visites depuis Instagram')}</span>
                <Compteur n={reel.visites} />
              </div>
              <div>
                <i aria-hidden>
                  <I icon={CalendarCheck} size={16} />
                </i>
                <span>{t('Rendez-vous depuis Instagram')}</span>
                <Compteur n={reel.rendezVous} />
              </div>
            </div>
            <div className="nr-act">
              <button type="button" className="nr-go" onClick={() => copier(lien)}>
                <I icon={copie ? Check : Copy} size={18} />
                {copie ? t('Copié') : t('Copier mon lien pour ma bio')}
              </button>
              <button type="button" className="nr-tard rc-voir" onClick={() => void openExternal(reel.lien)}>
                <I icon={ArrowUpRight} size={16} />
                {t('Voir sur Instagram')}
              </button>
            </div>
          </>
        )}
      </Fenetre>
    );

  const chiffre = reel.audience ?? reel.vues;
  const etapes = [t('Réel publié par @{compte}', { compte: REEL_COMPTE }), t('Invitation envoyée à @{compte}', { compte: reel.compte })];
  const plusTard = () => {
    void agir('plus_tard');
    onClose();
  };
  return (
    <Fenetre label={t('Acceptez l’invitation')} className="nr rc" onClose={plusTard}>
      {(fermer) => (
        <>
          <div className={`nr-scene rc-scene${chiffre == null ? ' sans' : ''}`} aria-hidden={chiffre == null}>
            <span className="rc-onde" aria-hidden />
            <div className="rc-duo" aria-hidden>
              <span style={photo ? { backgroundImage: `url("${photo}")` } : undefined}>{photo ? null : salon.name.slice(0, 1).toUpperCase()}</span>
              <span>
                <Wordmark forme="symbole" size={0.62} light />
              </span>
            </div>
            {[0, 1, 2].map((k) => (
              <span key={k} className="rc-coeur" style={{ ['--k' as string]: k } as CSSProperties} aria-hidden>
                <Heart size={24} fill="currentColor" strokeWidth={0} />
              </span>
            ))}
            {chiffre != null && (
              <div className="rc-aud">
                <Compteur n={chiffre} attente={400} />
                <small>
                  {reel.audience == null && <I icon={Eye} size={14} />}
                  {reel.audience != null ? t('abonnés réunis autour de votre Réel') : t('vues sur votre Réel')}
                </small>
              </div>
            )}
          </div>
          <div className="nr-txt">
            <h3>{t('Acceptez l’invitation')}</h3>
            <p>{t('Et gagnez plus de vues sur Instagram.')}</p>
          </div>
          <div className="rc-l rc-et">
            {etapes.map((e, k) => (
              <div key={k} className="ok" style={{ ['--k' as string]: k } as CSSProperties}>
                <i aria-hidden>
                  <I icon={Check} size={16} strokeWidth={3} />
                </i>
                <span dir="auto">{e}</span>
              </div>
            ))}
            <div className="der" style={{ ['--k' as string]: 2 } as CSSProperties}>
              <i aria-hidden>
                <InstagramLogo size={16} />
              </i>
              <span>{t('Il ne manque que votre accord')}</span>
            </div>
          </div>
          <div className="nr-act">
            <button type="button" className="nr-go rc-appel" onClick={ouvrir}>
              <I icon={Check} size={18} strokeWidth={2.6} />
              {t('Accepter sur Instagram')}
            </button>
            <button type="button" className="nr-tard" onClick={fermer}>
              {t('Plus tard')}
            </button>
          </div>
        </>
      )}
    </Fenetre>
  );
}
