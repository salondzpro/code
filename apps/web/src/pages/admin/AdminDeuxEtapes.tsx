/**
 * DOUBLE AUTHENTIFICATION DE L'ADMINISTRATION (14 déc. 2026, demande du propriétaire).
 *
 * Après le mot de passe, le serveur refuse toute l'administration (403 `ADMIN_MFA`) tant que la
 * session n'est pas `aal2` : le code à 6 chiffres de Google Authenticator (TOTP de Supabase Auth).
 * Deux cas :
 *   • première fois : on INSTALLE — QR code à scanner depuis un autre appareil, ou, sur le
 *     téléphone lui-même, bouton qui ouvre Google Authenticator (lien `otpauth://`) et clé à copier ;
 *     puis le premier code confirme l'installation ;
 *   • ensuite : on DEMANDE le code, rien d'autre.
 * Le code bon, Supabase remplace la session par une session `aal2` (gardée au renouvellement) ;
 * on relit `/admin/me` et l'administration s'ouvre. Téléphone perdu :
 * `node --env-file=.env scripts/admin.mjs mfa-reset <e-mail>` (puis réinstaller).
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, LogOut, ShieldCheck } from 'lucide-react';
import { AuthScreen } from '@/components/AuthKit';
import { AuthError } from '@/components/AuthShell';
import { Field, I, Input } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { t } from '@/i18n';

type Etat =
  | { k: 'lecture' }
  | { k: 'code'; factorId: string }
  | { k: 'installer'; factorId: string; qr: string; secret: string; uri: string }
  | { k: 'erreur'; texte: string };

const estTelephone = () => window.matchMedia('(pointer: coarse)').matches;
const enGroupes = (s: string) => s.replace(/(.{4})/g, '$1 ').trim();
/** Supabase rend le QR en SVG brut ou déjà en adresse `data:` selon la version : on refait une adresse sûre. */
function qrSrc(q: string): string {
  const i = q.indexOf('<svg');
  return i < 0 ? q : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(q.slice(i))}`;
}

export function AdminDeuxEtapes({ onSortir }: { onSortir: () => void }) {
  const qc = useQueryClient();
  const [etat, setEtat] = useState<Etat>({ k: 'lecture' });
  const [code, setCode] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [copie, setCopie] = useState(false);
  const fait = useRef(false);

  useEffect(() => {
    if (fait.current) return;
    fait.current = true;
    void (async () => {
      const l = await supabase.auth.mfa.listFactors();
      if (l.error) return setEtat({ k: 'erreur', texte: t('Impossible de lire la double authentification. Réessayez.') });
      const pret = l.data.totp.find((f) => f.status === 'verified');
      if (pret) return setEtat({ k: 'code', factorId: pret.id });
      // Une installation commencée et jamais confirmée se refait : son QR n'est plus affichable.
      for (const f of l.data.all.filter((x) => x.factor_type === 'totp' && x.status !== 'verified')) await supabase.auth.mfa.unenroll({ factorId: f.id });
      const e = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Salon DZ Admin ${new Date().toISOString().slice(0, 10)}`, issuer: 'Salon DZ Admin' });
      if (e.error || !e.data) return setEtat({ k: 'erreur', texte: t('Impossible de préparer Google Authenticator. Réessayez.') });
      setEtat({ k: 'installer', factorId: e.data.id, qr: e.data.totp.qr_code, secret: e.data.totp.secret, uri: e.data.totp.uri });
    })();
  }, []);

  const verifier = async (valeur: string) => {
    if ((etat.k !== 'code' && etat.k !== 'installer') || envoi || valeur.length !== 6) return;
    setEnvoi(true);
    setErreur(null);
    const r = await supabase.auth.mfa.challengeAndVerify({ factorId: etat.factorId, code: valeur });
    setEnvoi(false);
    if (r.error) {
      setCode('');
      setErreur(/invalid|expired/i.test(r.error.message) ? t('Code incorrect ou expiré. Saisissez le code affiché maintenant.') : t('Vérification impossible. Réessayez.'));
      return;
    }
    // Session aal2 posée par Supabase : l'administration se relit avec elle.
    await qc.invalidateQueries({ queryKey: ['admin'] });
  };

  const copier = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 1800);
    } catch {
      /* la clé reste lisible à l'écran */
    }
  };

  const champ = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void verifier(code);
      }}
      noValidate
      className="pa-form pl-auth"
    >
      <Field label={t('Code à 6 chiffres')} htmlFor="ad-2fa-i">
        <Input
          id="ad-2fa-i"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          enterKeyHint="go"
          maxLength={6}
          dir="ltr"
          className="pa-code"
          placeholder="••••••"
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(v);
            setErreur(null);
            if (v.length === 6) void verifier(v);
          }}
        />
      </Field>
      {erreur && <AuthError texte={erreur} />}
      <button type="submit" className="pl-btn pl-btn-ink" disabled={envoi || code.length !== 6}>
        <I icon={ShieldCheck} size={18} /> {envoi ? t('Vérification…') : t('Valider')}
      </button>
      <button type="button" className="adx-2fa-out" onClick={onSortir}>
        <I icon={LogOut} size={16} /> {t('Se déconnecter')}
      </button>
    </form>
  );

  return (
    <AuthScreen
      haut={
        <span className="ad-lock-i mb-3">
          <I icon={ShieldCheck} size={28} strokeWidth={1.6} />
        </span>
      }
      titre={etat.k === 'installer' ? t('Activez la double authentification') : t('Code Google Authenticator')}
    >
      {etat.k === 'lecture' && <p className="adx-2fa-p">{t('Préparation…')}</p>}
      {etat.k === 'erreur' && (
        <div className="pa-form pl-auth">
          <AuthError texte={etat.texte} />
          <button type="button" className="pl-btn pl-btn-ink" onClick={() => window.location.reload()}>
            {t('Réessayer')}
          </button>
        </div>
      )}
      {etat.k === 'code' && champ}
      {etat.k === 'installer' && (
        <div className="adx-2fa">
          <ol className="adx-2fa-etapes">
            <li>{t('Installez Google Authenticator sur votre téléphone.')}</li>
            <li>{estTelephone() ? t('Touchez « Ajouter à Google Authenticator », ou copiez la clé.') : t('Dans l’application, touchez + puis « Scanner un code QR ».')}</li>
            <li>{t('Saisissez le code à 6 chiffres affiché.')}</li>
          </ol>
          {estTelephone() ? (
            <a className="pl-btn pl-btn-ink" href={etat.uri}>
              <I icon={ExternalLink} size={18} /> {t('Ajouter à Google Authenticator')}
            </a>
          ) : (
            <img className="adx-2fa-qr" src={qrSrc(etat.qr)} alt={t('QR code à scanner avec Google Authenticator')} width={184} height={184} />
          )}
          <button type="button" className="adx-2fa-cle" onClick={() => void copier(etat.secret)}>
            <span dir="ltr">{enGroupes(etat.secret)}</span>
            <I icon={Copy} size={16} /> {copie ? t('Copiée') : t('Copier la clé')}
          </button>
          {champ}
        </div>
      )}
    </AuthScreen>
  );
}
