/**
 * PHOTO DE PROFIL DU SALON (19 déc. 2026, demande du propriétaire : « un seul : photo de profil OU logo »).
 * Un seul nom (« Photo de profil ») et un seul rendu partout dans l'espace pro — Paramètres, Mon salon, Photos :
 * la photo si elle existe, sinon un emplacement photo en pointillés avec un « + » qui invite à l'ajouter.
 * Donnée : `salon.logoUrl`.
 */
import type { MouseEventHandler } from 'react';
import { Link } from 'react-router';
import { Camera, Plus } from 'lucide-react';
import { I } from '@/components/ui';
import { t } from '@/i18n';

export function PhotoProfil({ src, size = 52, to, onClick }: { src?: string | null; size?: number; to?: string; onClick?: MouseEventHandler }) {
  const style = { width: size, height: size };
  if (src) return <span className="ppf" style={style}><img src={src} alt="" /></span>;
  const corps = (
    <>
      <I icon={Camera} size={Math.round(size * 0.4)} strokeWidth={1.9} />
      <i>
        <I icon={Plus} size={11} strokeWidth={3} />
      </i>
    </>
  );
  const cls = 'ppf vide';
  if (to) return <Link to={to} className={cls} style={style} aria-label={t('Ajouter une photo de profil')}>{corps}</Link>;
  if (onClick) return <button type="button" className={cls} style={style} aria-label={t('Ajouter une photo de profil')} onClick={onClick}>{corps}</button>;
  return <span className={cls} style={style} aria-hidden>{corps}</span>;
}
