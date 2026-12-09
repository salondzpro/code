/**
 * « Démonstration Test » de la porte professionnelle (10 déc. 2026) : un lien discret qui déplie les
 * salons de démonstration (barbier, salon de beauté) à ouvrir sans compte. Les comptes viennent de
 * `DEMO_ACCOUNTS`, la session est factice (`demoLogin`) : rien n'est écrit sur le serveur.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { DEMO_ACCOUNTS } from '@salondz/constants';
import { useAuth } from '@/lib/auth';
import { writeAuthFlow } from '@/lib/authFlow';
import { I } from '@/components/ui';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

export function DemoPro() {
  const { demoLogin } = useAuth();
  const navigate = useNavigate();
  const [ouvert, setOuvert] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const ouvrir = async (email: string) => {
    setBusy(email);
    try {
      writeAuthFlow({ role: 'pro', next: '/pro', identifier: email, channel: 'email' });
      await demoLogin(email);
      navigate('/connexion/retour?next=%2Fpro', { replace: true });
    } finally {
      setBusy(null);
    }
  };

  const demos = DEMO_ACCOUNTS.filter((a) => a.role === 'pro' && a.login);

  if (!ouvert)
    return (
      <button type="button" className="pa-lien centre" onClick={() => setOuvert(true)}>
        <I icon={ICONE.apercu} size={16} />
        {t('Démonstration Test')}
      </button>
    );

  return (
    <div className="pt-demos">
      {demos.map((a) => (
        <button key={a.key} type="button" className="pa-btn g" disabled={busy !== null} onClick={() => void ouvrir(a.email)}>
          <I icon={ICONE.apercu} size={18} />
          {busy === a.email ? t('Ouverture…') : a.key === 'hommes' ? t('Démonstration · Barbier') : t('Démonstration · Salon de beauté')}
        </button>
      ))}
    </div>
  );
}
