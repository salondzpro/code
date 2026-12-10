/** C-F 06 — Prestations illustrées : vignette, nom, durée · nombre de photos, prix, chevron vers le détail. */
import { Link, useParams } from 'react-router';
import { PromoPrice } from '@/components/PromoPrice';
import { ChevronRight } from 'lucide-react';
import { useSalon } from '@salondz/api-client';
import { groupServices } from '@salondz/constants';
import { formatDuration } from '@/lib/format';
import { I, Img, TopBar } from '@/components/ui';
import { Screen } from '@/components/AppFrame';
import { SalonNotFound } from '@/pages/NotFound';
import { ErrorMessage, isNotFound } from '@/components/ErrorMessage';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

export function SalonServices() {
  const { slug = '' } = useParams();
  const salon = useSalon(slug);
  if (salon.isPending) return <PageLoading />;
  // Lien qui ne mène à aucun salon : une page qui le dit et ramène à la marketplace.
  if (isNotFound(salon.error)) return <SalonNotFound />;
  if (salon.isError) return <ErrorMessage error={salon.error} retry={() => salon.refetch()} />;
  const s = salon.data;
  return (
    <Screen className="h-app" gap={16}>
      <TopBar backTo={`/s/${s.slug}`} right={s.name} title={t("Prestations")} />
      {groupServices(s.services).map((g) => (
      <div key={g.name} className="flex flex-col gap-3.5">
        <span className="h3">{g.name}</span>
        {g.services.map((sv) => {
          const photos = sv.photos ?? [];
          return (
            <Link key={sv.id} to={`/s/${s.slug}/prestation/${sv.id}`} className="crd !flex-row items-center gap-4">
              <Img src={photos[0]?.url ?? s.coverUrl} className="h-[7rem] w-[7rem] flex-none !rounded-[var(--radius-card-sm)]" />
              <span className="min-w-0 flex-1">
                <span className="block text-[1.143rem] font-semibold tracking-[-0.3px]">{sv.name}</span>
                <span className="block text-[0.857rem] text-muted">
                  {formatDuration(sv.durationMinutes)}
                  {photos.length ? ` · ${photos.length} photo${photos.length > 1 ? 's' : ''}` : ''}
                </span>
                <span className="mt-1.5 block text-[1rem] font-semibold"><PromoPrice salonId={s.id} serviceId={sv.id} priceDa={sv.priceDa} from={sv.priceFrom} /></span>
              </span>
              <I icon={ChevronRight} size={20} className="text-disabled" />
            </Link>
          );
        })}
      </div>
      ))}
      {s.services.length === 0 && <p className="p">{t("Aucune prestation pour le moment.")}</p>}
    </Screen>
  );
}
