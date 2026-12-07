/**
 * NOTIFICATION PERSONNALISÉE (7 déc. 2026, demande du propriétaire) — fiche d'un compte dans
 * l'administration. Le super admin écrit lui-même le titre et le message, choisit où mène le
 * toucher, et l'envoie au téléphone de CETTE personne (application Salon DZ pour un client,
 * Salon DZ Pro pour un pro). `POST /v1/admin/profiles/:id/notify` (owner). Le résultat dit si un
 * téléphone l'a reçue ou si elle attend dans la liste des notifications de son application.
 */
import { useState } from 'react';
import { useAdminActions } from '@salondz/api-client';
import { Button, Field, Input, Textarea } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { DEST_CLIENT, DEST_PRO, Destination } from './AdminCampaigns';
import { t } from '@/i18n';

export function NotifierCompte({ profileId, role }: { profileId: string; role: 'client' | 'pro' }) {
  const { notifyProfile } = useAdminActions();
  const [titre, setTitre] = useState('');
  const [texte, setTexte] = useState('');
  const [url, setUrl] = useState('');
  const pro = role === 'pro';
  const r = notifyProfile.data;
  const pret = titre.trim().length >= 2 && texte.trim().length >= 2;

  const envoyer = () =>
    notifyProfile.mutate(
      { id: profileId, title: titre.trim(), body: texte.trim(), url: url.trim() || undefined },
      {
        onSuccess: () => {
          setTitre('');
          setTexte('');
        },
      },
    );

  return (
    <div className="crd !gap-3.5">
      <Field label={t('Titre')} htmlFor="nc-t">
        <Input
          id="nc-t"
          maxLength={65}
          value={titre}
          onChange={(e) => {
            setTitre(e.target.value);
            notifyProfile.reset();
          }}
        />
        <small className="cp-cpt">{titre.length}/65</small>
      </Field>
      <Field label={t('Message')} htmlFor="nc-b">
        <Textarea
          id="nc-b"
          maxLength={240}
          rows={3}
          value={texte}
          onChange={(e) => {
            setTexte(e.target.value);
            notifyProfile.reset();
          }}
        />
        <small className="cp-cpt">{texte.length}/240</small>
      </Field>
      <Destination
        label={pro ? t('Dans l’application Salon DZ Pro') : t('Dans l’application Salon DZ')}
        value={url}
        onChange={setUrl}
        options={pro ? DEST_PRO : DEST_CLIENT}
        prefix={pro ? '/pro/' : '/'}
      />

      {/* Aperçu : la notification telle qu'elle s'affiche. */}
      <div className="rounded-[var(--radius-card)] bg-fill px-3.5 py-3">
        <span className="block text-[0.857rem] text-muted">{pro ? t('Salon DZ Pro') : t('Salon DZ')}</span>
        <b className="block text-[1rem]">{titre || t('Titre de la notification')}</b>
        <span className="block text-[0.929rem] text-muted">{texte || t('Le message apparaît ici, sur deux lignes au plus.')}</span>
      </div>

      <Button icon={ICONE.envoyer} onClick={envoyer} loading={notifyProfile.isPending} disabled={!pret}>
        {t('Envoyer la notification')}
      </Button>
      {notifyProfile.error && <ErrorMessage error={notifyProfile.error} />}
      {r && (
        <p className="p text-[0.929rem]" role="status">
          {r.devices > 0
            ? t('Notification envoyée sur {n} téléphone(s).', { n: r.devices })
            : t('Aucun téléphone inscrit : la notification attend dans son application.')}
        </p>
      )}
    </div>
  );
}
