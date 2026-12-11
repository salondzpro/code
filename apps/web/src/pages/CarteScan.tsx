/**
 * `salondz.com/carte/<numéro>` — l'adresse du QR code des cartes Wallet (11 déc. 2026).
 *
 * Le PRO la scanne avec l'appareil photo au comptoir : connecté à son espace, il arrive directement
 * sur la fiche de la cliente (cadeau à déduire, historique). La carte d'un autre salon ne lui apprend
 * rien (404 du serveur). Pas connecté : connexion pro, puis retour ici. Une cliente qui scanne sa
 * propre carte arrive sur « Ma fidélité ».
 */
import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useApi } from '@salondz/api-client';
import { useAuth } from '@/lib/auth';
import { PageLoading } from '@/components/PageLoading';

export function CarteScan() {
  const { serial = '' } = useParams();
  const { session, loading } = useAuth();
  const { api } = useApi();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (!session) {
      navigate(`/pro/acces?next=${encodeURIComponent(`/carte/${serial}`)}`, { replace: true });
      return;
    }
    let fini = false;
    api.pro
      .walletScan(serial)
      .then((r) => {
        if (!fini) navigate(`/pro/clients/${encodeURIComponent(r.clientKey)}`, { replace: true });
      })
      .catch(() => {
        if (!fini) navigate('/fidelite', { replace: true });
      });
    return () => {
      fini = true;
    };
  }, [api, loading, navigate, serial, session]);
  return <PageLoading />;
}
