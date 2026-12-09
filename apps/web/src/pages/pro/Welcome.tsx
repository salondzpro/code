/**
 * `/pro/bienvenue` : ancienne ouverture de l'espace professionnel (photo floutée + « Commencer »).
 * Remplacée le 10 déc. 2026 par la porte unique `pages/pro/Commencer.tsx` (carrousel Inscription /
 * Connexion + Démonstration Test), sur le site comme dans l'application Pro. Les anciennes adresses et
 * les liens qui portent une destination (`?next=`) arrivent ici et sont renvoyés, paramètres gardés.
 */
import { Navigate, useSearchParams } from 'react-router';

export function ProWelcome() {
  const [params] = useSearchParams();
  const q = params.toString();
  return <Navigate to={`/pro/commencer${q ? `?${q}` : ''}`} replace />;
}
