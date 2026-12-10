/** C-F 07 — Détail de la prestation : photo plein cadre, nom + prix, durée · catégorie, description, réalisations, salon, « Réserver ». */
import { ICONE } from '@/lib/actionIcons';
import { PromoPrice } from '@/components/PromoPrice';
import { useBack } from '@/lib/useBack';
import { useNavigate, useParams } from 'react-router';
import { ChevronLeft, Heart } from 'lucide-react';
import { useFavorites, useSalon, useToggleFavorite } from '@salondz/api-client';
import { categoryLabel } from '@salondz/constants';
import { useAuth } from '@/lib/auth';
import { formatRating } from '@/lib/clientPrefs';
import { formatDuration } from '@/lib/format';
import { Avatar, BottomSheet, Button, I, IconButton, Img } from '@/components/ui';
import { SHEET_PAD } from '@/components/AppFrame';
import { ErrorMessage } from '@/components/ErrorMessage';
import { PageLoading } from '@/components/PageLoading';
import { openingStatus } from './Salon';
import { writeDraft } from '@/lib/bookingDraft';
import { t } from '@/i18n';
import { useChoixPrestation } from '@/components/OptionsSheet';

export function ServiceDetail() {
  const { slug = '', serviceId = '' } = useParams();
  const navigate = useNavigate();
  const back = useBack(`/s/${slug}`);
  const { session } = useAuth();
  const salon = useSalon(slug);
  const { choisir, fenetre: fenetreOptions } = useChoixPrestation(slug, salon.data?.services ?? []);
  const favs = useFavorites(!!session);
  const toggle = useToggleFavorite();
  if (salon.isPending) return <PageLoading />;
  if (salon.isError) return <ErrorMessage error={salon.error} retry={() => salon.refetch()} />;
  const s = salon.data;
  const sv = s.services.find((x) => x.id === serviceId);
  if (!sv) return <ErrorMessage error={new Error('Prestation introuvable')} />;
  const photos = sv.photos ?? [];
  const isFav = !!favs.data?.items.some((x) => x.id === s.id);
  const status = openingStatus(s);

  return (
    <div className="rd h-app" style={{ paddingBottom: SHEET_PAD }}>
      <div className="relative h-[15rem] bg-line">
        {(photos[0]?.url ?? s.coverUrl) && <img src={photos[0]?.url ?? s.coverUrl ?? ''} alt="" className="h-full w-full object-cover" />}
        <div className="absolute start-5 end-5 top-4 flex items-center justify-between">
          <IconButton lg aria-label={t("Retour")} onClick={back}>
            <I icon={ChevronLeft} />
          </IconButton>
          <IconButton lg aria-label={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'} aria-pressed={isFav} disabled={toggle.isPending} onClick={() => (session ? toggle.mutate({ salonId: s.id, on: !isFav }) : navigate(`/connexion?next=${encodeURIComponent(`/s/${s.slug}/prestation/${sv.id}`)}`))}>
            <Heart size={22} strokeWidth={1.6} fill={isFav ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
      </div>
      <div className="relative -mt-5 flex flex-col gap-4 rounded-t-[var(--radius-sheet)] bg-bg px-5 pt-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="h1 !text-[1.714rem]">{sv.name}</h1>
            <p className="mt-1 text-[0.857rem] text-muted">
              {formatDuration(sv.durationMinutes)}
              {sv.categoryId ? ` · ${categoryLabel(sv.categoryId)}` : ''}
            </p>
          </div>
          <span className="text-[1.429rem] font-semibold tracking-[-0.5px]"><PromoPrice salonId={s.id} serviceId={sv.id} priceDa={sv.priceDa} from={sv.priceFrom} /></span>
        </div>
        {sv.description && <p className="p text-[0.857rem]">{sv.description}</p>}
        {photos.length > 1 && (
          <>
            <span className="h3">{t("Réalisations")}</span>
            <div className="flex gap-2.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
              {photos.slice(1).map((p) => (
                <Img key={p.id} src={p.url} className="h-[12.5rem] w-[13.75rem] flex-none" />
              ))}
            </div>
          </>
        )}
        <div className="crd !flex-row items-center gap-3.5">
          <Avatar src={s.logoUrl ?? s.coverUrl} name={s.name} size={64} />
          <span className="min-w-0 flex-1">
            <span className="block text-[1rem] font-semibold tracking-[-0.3px]">{s.name}</span>
            <span className="text-[0.857rem] text-muted">
              {s.zone ?? s.city}
              {s.ratingCount > 0 ? ` · ★ ${formatRating(s.ratingAvg)}` : ''}
            </span>
          </span>
          {/* Vert ouvert, rouge fermé (16 nov. 2026), comme sur la page du salon. */}
          <span className={`badge md !text-[1rem] ${status.open ? 'b-ok' : 'b-cn'}`}>
            <span className="dot" />
            {status.etat}
          </span>
        </div>
      </div>
      <BottomSheet grab={false}>
        {/* Même geste que sur la page du salon : la prestation entre dans le brouillon, puis l'horaire.
            L'ancienne adresse (`?services=`) n'était lue par personne : il fallait la recocher. */}
        <Button icon={ICONE.reserver}
          onClick={() => choisir(sv.id)}
        >
          {t("Réserver")}
        </Button>
      </BottomSheet>
      {fenetreOptions}
    </div>
  );
}
