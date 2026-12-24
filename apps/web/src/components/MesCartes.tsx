/**
 * UNE CARTE de « Mes cartes fidélité » (24 déc. 2026, maquette validée : maquettes/cartes-fidelite/) :
 * logo du salon, ce qu'il reste avant le cadeau, progression, et le QR code que le professionnel scanne.
 * Un toucher l'ouvre en grand. Carte blanche à trait : le décor reste sur la carte Apple Wallet.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Gift, Maximize2, X } from 'lucide-react';
import { formatDateShortDZ, loyaltyReward, type LoyaltyCard } from '@salondz/constants';
import { Avatar, I, LinkButton } from './ui';
import { AddToWalletButton, loyaltyReste } from './WalletPass';
import { ICONE } from '@/lib/actionIcons';
import { env } from '@/lib/env';
import { useQr } from '@/lib/publicLinks';
import { t } from '@/i18n';

function Tete({ carte }: { carte: LoyaltyCard }) {
  const { salon, program, progress, giftAvailable, giftExpiresAt } = carte;
  return (
    <>
      <Avatar src={salon.logoUrl} name={salon.name} size={54} />
      <span className="mcf-nom">
        <b>
          <bdi>{salon.name}</bdi>
        </b>
        <span className={giftAvailable ? 'ok' : undefined}>
          {!giftAvailable
            ? loyaltyReste(program, progress)
            : giftExpiresAt
              ? t('Cadeau {recompense} jusqu’au {date}', { recompense: loyaltyReward(program), date: formatDateShortDZ(giftExpiresAt) })
              : t('Cadeau {recompense}', { recompense: loyaltyReward(program) })}
        </span>
      </span>
    </>
  );
}

function Progression({ carte }: { carte: LoyaltyCard }) {
  const { program, progress, giftAvailable: gift } = carte;
  const points = program.mode === 'points';
  return (
    <div
      className="mcf-pg"
      role="img"
      aria-label={points ? t('{n} points sur {total}', { n: progress, total: program.threshold }) : t('{n} visites sur {total}', { n: progress, total: program.threshold })}
    >
      {points ? (
        <span className="mcf-br">
          <i style={{ width: `${gift ? 100 : Math.round((progress / Math.max(1, program.threshold)) * 100)}%` }} />
        </span>
      ) : (
        Array.from({ length: program.threshold }, (_, i) => {
          const fait = gift || i < progress;
          return (
            <span key={i} className={`mcf-st${fait ? ' on' : ''}`}>
              {fait ? <Check size={13} strokeWidth={3} /> : i + 1}
            </span>
          );
        })
      )}
      <span className={`mcf-st kdo${gift ? ' ok' : ''}`}>
        <Gift size={14} strokeWidth={2} />
      </span>
    </div>
  );
}

export function CarteFideliteClient({ carte }: { carte: LoyaltyCard }) {
  const [grand, setGrand] = useState(false);
  const { salon, serial } = carte;
  return (
    <article className="crd mcf">
      <div className="mcf-id">
        <Tete carte={carte} />
        {serial && <BoutonQr serial={serial} nom={salon.name} onClick={() => setGrand(true)} />}
      </div>
      <Progression carte={carte} />
      <div className="mcf-ac">
        <LinkButton to={`/s/${salon.slug}`} variant={carte.giftAvailable ? undefined : 'g'} sm icon={ICONE.reserver}>
          {t('Réserver')}
        </LinkButton>
        <AddToWalletButton salonId={salon.id} />
      </div>
      {grand && serial && <QrEnGrand carte={carte} serial={serial} onClose={() => setGrand(false)} />}
    </article>
  );
}

const lienCarte = (serial: string) => `${env.siteUrl}/carte/${serial}`;

function BoutonQr({ serial, nom, onClick }: { serial: string; nom: string; onClick: () => void }) {
  const qr = useQr(lienCarte(serial), 640);
  return (
    <button type="button" className="mcf-qr" onClick={onClick} aria-label={t('Agrandir le QR code de {salon}', { salon: nom })}>
      {qr && <img src={qr} alt="" />}
      <i>
        <Maximize2 size={12} strokeWidth={2.4} />
      </i>
    </button>
  );
}

function QrEnGrand({ carte, serial, onClose }: { carte: LoyaltyCard; serial: string; onClose: () => void }) {
  const qr = useQr(lienCarte(serial), 640);
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKey);
      avant?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div className="mcf-g" role="dialog" aria-modal="true" aria-label={carte.salon.name} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mcf-gc">
        <div className="mcf-id">
          <Tete carte={carte} />
        </div>
        <Progression carte={carte} />
        <div className="mcf-gq">
          {qr ? <img src={qr} alt={t('QR code de la carte')} /> : <span aria-hidden />}
          <b dir="ltr">{serial.match(/.{1,4}/g)!.join(' ')}</b>
        </div>
      </div>
      <button type="button" className="mcf-x" onClick={onClose} aria-label={t('Fermer')} autoFocus>
        <I icon={X} size={24} />
      </button>
    </div>,
    document.body,
  );
}
