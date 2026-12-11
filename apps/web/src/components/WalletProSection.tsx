/**
 * CARTES WALLET CÔTÉ PRO (11 déc. 2026) — dans « Programme fidélité » : combien de clientes ont la
 * carte du salon dans leur téléphone, et un MESSAGE à toutes ces cartes (il s'affiche sur leur écran
 * verrouillé, comme une notification). Un message par semaine : au-delà, ce serait du bruit et les
 * clientes retireraient la carte. Pas de lien dans le message (refusé par le serveur).
 */
import { useState } from 'react';
import { Wallet } from 'lucide-react';
import { useProWallet, useSendWalletMessage } from '@salondz/api-client';
import { formatDateShortDZ } from '@salondz/constants';
import { BottomSheet, Button, Dim, SectionLabel, SettingRow, Textarea } from './ui';
import { errorText } from './ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

const MAX = 120;

export function WalletProSection() {
  const wallet = useProWallet();
  const send = useSendWalletMessage();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!wallet.data) return null;
  const w = wallet.data;
  const bloque = !!w.nextMessageAt;
  const envoyer = async () => {
    setErr(null);
    try {
      const r = await send.mutateAsync(text.trim());
      setOpen(false);
      setText('');
      setDone(t('Message envoyé à {n} carte(s).', { n: r.devices }));
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <>
      <SectionLabel>{t('Cartes Apple Wallet')}</SectionLabel>
      <div className="lst">
        <SettingRow icon={Wallet} title={t('Dans le téléphone de vos clientes')} right={<b className="text-[1rem]">{w.devices}</b>} />
        <SettingRow
          icon={ICONE.envoyer}
          title={t('Écrire à mes cartes')}
          sub={bloque ? t('Prochain message le {date}', { date: formatDateShortDZ(w.nextMessageAt!) }) : w.message ? `« ${w.message.text} »` : undefined}
          onClick={bloque || w.devices === 0 ? undefined : () => setOpen(true)}
        />
      </div>
      {done && (
        <p className="text-[1rem] font-semibold text-ok-fg" role="status">
          {done}
        </p>
      )}
      {open && (
        <>
          <Dim onClose={() => setOpen(false)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Message aux cartes')}</div>
            <Textarea
              value={text}
              maxLength={MAX}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('Samedi, −10 % sur la pose de gel.')}
              aria-label={t('Message aux cartes')}
            />
            <small className="text-muted" dir="ltr">
              {text.length}/{MAX}
            </small>
            {err && (
              <p className="text-[1rem] text-danger" role="alert">
                {err}
              </p>
            )}
            <Button icon={ICONE.envoyer} disabled={text.trim().length < 3} loading={send.isPending} onClick={() => void envoyer()}>
              {t('Envoyer à {n} carte(s)', { n: w.devices })}
            </Button>
          </BottomSheet>
        </>
      )}
    </>
  );
}
