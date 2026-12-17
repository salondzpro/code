/**
 * CONTACTER LE PROFESSIONNEL (5 déc. 2026, demande du propriétaire) — fiche d'un salon dans
 * l'administration. Un message PRÉDÉFINI (`PRO_MESSAGES`, `packages/constants`) personnalisé avec le
 * prénom du pro et le nom du salon, envoyé par e-mail (expéditeur contact@salondz.com, réponse au même
 * endroit) et/ou par notification sur son téléphone (application Salon DZ Pro). Aperçu exact de ce qui
 * part ; le résultat dit ce qui est réellement arrivé (pas d'adresse, pas d'appareil inscrit).
 * « Personnalisé » (8 déc. 2026) : titre et texte écrits par le super admin, en notification
 * (`NotifierCompte`, sur le compte du propriétaire).
 */
import { useState } from 'react';
import { PRO_MESSAGES, fillProMessage } from '@salondz/constants';
import { useAdminActions } from '@salondz/api-client';
import { Button, Checkbox } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';
import type { AdminAppliEtat } from '@salondz/api-client';
import { appliPhrase } from './AppliPro';
import { NotifierCompte, PERSO } from './NotifierCompte';

export function ContacterPro({ salonId, salonName, ownerId, ownerName, ownerEmail, appli }: { salonId: string; salonName: string; ownerId: string | null; ownerName: string | null; ownerEmail: string | null; appli?: AdminAppliEtat | null }) {
  const { messageSalon } = useAdminActions();
  const [id, setId] = useState(PRO_MESSAGES[0]!.id);
  const [email, setEmail] = useState(true);
  const [push, setPush] = useState(true);
  const perso = id === PERSO;
  const m = PRO_MESSAGES.find((x) => x.id === id) ?? PRO_MESSAGES[0]!;
  const v = { prenom: (ownerName ?? '').trim().split(/\s+/)[0] || null, salon: salonName };
  const r = messageSalon.data;

  const envoyer = () => messageSalon.mutate({ id: salonId, message: id, email, push });

  return (
    <div className="crd !gap-3.5">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Message')}>
        {PRO_MESSAGES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={x.id === id}
            className={`cp-chip${x.id === id ? ' on' : ''}`}
            onClick={() => {
              setId(x.id);
              messageSalon.reset();
            }}
          >
            {t(x.label)}
          </button>
        ))}
        {ownerId && (
          <button type="button" role="radio" aria-checked={perso} className={`cp-chip${perso ? ' on' : ''}`} onClick={() => setId(PERSO)}>
            {t('Personnalisé')}
          </button>
        )}
      </div>

      {perso && ownerId ? (
        <NotifierCompte profileId={ownerId} role="pro" prenom={ownerName} salon={salonName} modeles={false} />
      ) : (
        <>

      {/* Aperçu : la notification telle qu'elle s'affiche, puis l'objet de l'e-mail. */}
      <div className="rounded-[var(--radius-card)] bg-fill px-3.5 py-3">
        <span className="block text-[0.857rem] text-muted">{t('Notification')}</span>
        <b className="block text-[1rem]">{fillProMessage(m.pushTitle, v)}</b>
        <span className="block text-[0.929rem] text-muted">{fillProMessage(m.pushBody, v)}</span>
        <span className="mt-2.5 block text-[0.857rem] text-muted">{t('E-mail')}</span>
        <b className="block text-[1rem]">{fillProMessage(m.subject, v)}</b>
      </div>

      <label className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[1rem]">{t('E-mail')}</span>
          <span className="block truncate text-[0.857rem] text-muted">{ownerEmail ?? t('Aucune adresse')}</span>
        </span>
        <Checkbox on={email} onChange={setEmail} label={t('E-mail')} />
      </label>
      <label className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-[1rem]">{t('Notification sur son téléphone')}</span>
          {appli && <span className="block text-[0.857rem] text-muted">{appliPhrase(appli)}</span>}
        </span>
        <Checkbox on={push} onChange={setPush} label={t('Notification sur son téléphone')} />
      </label>

      <Button icon={ICONE.envoyer} onClick={envoyer} loading={messageSalon.isPending} disabled={!email && !push}>
        {t('Envoyer')}
      </Button>
      {messageSalon.error && <ErrorMessage error={messageSalon.error} />}
      {r && (
        <p className="p text-[0.929rem]" role="status">
          {[
            r.email === 'sent' ? t('E-mail envoyé.') : r.email === 'no_address' ? t('Pas d’adresse e-mail réelle : e-mail non envoyé.') : null,
            r.push === 'queued'
              ? t('Notification envoyée sur {n} téléphone(s).', { n: r.devices })
              : r.push === 'no_device'
                ? [t('Aucun téléphone ne la recevra : elle attend dans son application.'), appliPhrase(r.appli ?? appli)].filter(Boolean).join(' ')
                : null,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
        </>
      )}
    </div>
  );
}
