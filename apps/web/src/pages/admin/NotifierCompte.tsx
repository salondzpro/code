/**
 * NOTIFICATION À UNE PERSONNE (7 déc. 2026, puis 8 déc. : modèles prédéfinis ET texte libre, demande
 * du propriétaire) — fiche d'un compte dans l'administration, et « Personnalisé » de la fiche d'un
 * salon. Un MODÈLE (`PRO_MODELES` / `CLIENT_MODELES`, `packages/constants/src/notifModels.ts`)
 * remplit titre, texte et destination, qui restent modifiables ; « Personnalisé » part d'une page
 * blanche. Envoyé au téléphone de CETTE personne (Salon DZ pour un client, Salon DZ Pro pour un pro) :
 * `POST /v1/admin/profiles/:id/notify` (owner). Le résultat dit si un téléphone l'a reçue.
 */
import { useState } from 'react';
import { CLIENT_MODELES, PRO_MODELES, fillModele, type NotifModele } from '@salondz/constants';
import { useAdminActions } from '@salondz/api-client';
import { Button, Field, Input, Textarea } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { ICONE } from '@/lib/actionIcons';
import { DEST_CLIENT, DEST_PRO, Destination } from './AdminCampaigns';
import { t } from '@/i18n';
import { appliPhrase } from './AppliPro';

export const PERSO = '__perso';

/** Puces de modèles, « Personnalisé » en dernier. */
export function ModelesNotif({ modeles, value, onPick }: { modeles: readonly NotifModele[]; value: string; onPick: (m: NotifModele | null) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Modèle')}>
      {modeles.map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={m.id === value} className={`cp-chip${m.id === value ? ' on' : ''}`} onClick={() => onPick(m)}>
          {t(m.label)}
        </button>
      ))}
      <button type="button" role="radio" aria-checked={value === PERSO} className={`cp-chip${value === PERSO ? ' on' : ''}`} onClick={() => onPick(null)}>
        {t('Personnalisé')}
      </button>
    </div>
  );
}

export function NotifierCompte({
  profileId,
  role,
  prenom,
  salon,
  modeles = true,
}: {
  profileId: string;
  role: 'client' | 'pro';
  prenom?: string | null;
  salon?: string | null;
  /** `false` : texte libre seulement (« Personnalisé » de la fiche d'un salon). */
  modeles?: boolean;
}) {
  const { notifyProfile } = useAdminActions();
  const pro = role === 'pro';
  const liste = pro ? PRO_MODELES : CLIENT_MODELES;
  const v = { prenom: (prenom ?? '').trim().split(/\s+/)[0] || null, salon };
  const [choix, setChoix] = useState(PERSO);
  const [titre, setTitre] = useState('');
  const [texte, setTexte] = useState('');
  const [url, setUrl] = useState('');
  const r = notifyProfile.data;
  const pret = titre.trim().length >= 2 && texte.trim().length >= 2;

  const choisir = (m: NotifModele | null) => {
    notifyProfile.reset();
    setChoix(m?.id ?? PERSO);
    setTitre(m ? fillModele(t(m.title), v).slice(0, 65) : '');
    setTexte(m ? fillModele(t(m.body), v).slice(0, 240) : '');
    setUrl(m?.path ?? '');
  };

  const envoyer = () => notifyProfile.mutate({ id: profileId, title: titre.trim(), body: texte.trim(), url: url.trim() || undefined });

  return (
    <div className="crd !gap-3.5">
      {modeles && <ModelesNotif modeles={liste} value={choix} onPick={choisir} />}
      <Field label={t('Titre')} htmlFor={`nc-t-${profileId}`}>
        <Input
          id={`nc-t-${profileId}`}
          maxLength={65}
          value={titre}
          onChange={(e) => {
            setTitre(e.target.value);
            notifyProfile.reset();
          }}
        />
        <small className="cp-cpt">{titre.length}/65</small>
      </Field>
      <Field label={t('Message')} htmlFor={`nc-b-${profileId}`}>
        <Textarea
          id={`nc-b-${profileId}`}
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
            : [t('Aucun téléphone ne la recevra : elle attend dans son application.'), appliPhrase(r.appli)].filter(Boolean).join(' ')}
        </p>
      )}
    </div>
  );
}
