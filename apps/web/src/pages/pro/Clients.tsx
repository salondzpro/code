/**
 * Espace pro — Clients : liste (compte, sinon numéro, sinon nom) calculée en base ; chaque ligne ouvre la fiche
 * client complète (/pro/clients/:key) : compteurs, notes privées, historique, blocage.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Download, Search } from 'lucide-react';
import { pagesItems, useApi, useProClientsInfinite, useProSalon } from '@salondz/api-client';
import type { ProClient } from '@salondz/types';
import { LoadMore } from '@/components/LoadMore';
import { formatDA, formatDZPhone, toLocalDateKey } from '@salondz/constants';
import { getLocale } from '../../i18n';

/** « Sam. 19 » comme sur la maquette. */
function jourCourt(iso: string): string {
  const d = new Date(iso);
  const loc = getLocale() === 'ar' ? 'ar-DZ' : getLocale() === 'en' ? 'en-GB' : 'fr-FR';
  const j = d.toLocaleDateString(loc, { weekday: 'short', timeZone: 'Africa/Algiers' });
  const n = d.toLocaleDateString(loc, { day: 'numeric', timeZone: 'Africa/Algiers' });
  return `${j.charAt(0).toUpperCase()}${j.slice(1)} ${n}`;
}

/** À partir de combien de rendez-vous TERMINÉS un client est un habitué. */
const LOYAL_VISITS = 4;
import { I, IconButton, Skeleton } from '@/components/ui';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { t } from '@/i18n';

/** Une cellule de CSV : le point-virgule, le guillemet et le retour à la ligne s'échappent. */
const cell = (v: string | number | null | undefined): string => {
  const t = v == null ? '' : String(v);
  return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function Clients() {
  const navigate = useNavigate();
  const { api } = useApi();
  const salon = useProSalon().data?.salon ?? null;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const [q, setQ] = useState('');
  const [vue, setVue] = useState<'tous' | 'avenir' | 'nouveaux' | 'bloques'>('tous');
  // Recherche côté serveur, après une courte pause de saisie : on ne charge jamais toute la clientèle.
  const [needle, setNeedle] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setNeedle(q.trim()), 300);
    return () => window.clearTimeout(t);
  }, [q]);
  const clients = useProClientsInfinite(needle);
  const rows = pagesItems(clients.data).filter((c) =>
    vue === 'bloques' ? c.blocked : vue === 'avenir' ? !!c.nextAt : vue === 'nouveaux' ? c.bookingsCount === 1 : true,
  );
  const total = clients.data?.pages[0]?.total ?? rows.length;
  // Nombres des onglets « À venir » et « Nouvelles » (maquette Pages pro) : exacts seulement quand toute
  // la clientèle est chargée ; sinon pas de nombre plutôt qu'un nombre faux.
  const tout = pagesItems(clients.data);
  const complet = !!clients.data && !clients.hasNextPage && !needle;
  const nAvenir = complet ? tout.filter((c) => !!c.nextAt).length : 0;
  const nNouvelles = complet ? tout.filter((c) => c.bookingsCount === 1).length : 0;
  const blockedCount = clients.data?.pages[0]?.blockedCount ?? 0;

  /**
   * Export de TOUTE la clientèle, pas seulement des pages déjà affichées : le professionnel qui
   * exporte veut son fichier complet. On parcourt les pages du serveur (jamais de requête qui
   * ramènerait toute la base d'un coup) et on s'arrête à EXPORT_MAX.
   */
  const exportCsv = async () => {
    setExporting(true);
    try {
      const EXPORT_MAX = 5000;
      const tous: ProClient[] = [];
      let cursor: string | undefined;
      do {
        const page = await api.pro.clients.list({ q: needle || undefined, cursor, limit: 100 });
        tous.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor && tous.length < EXPORT_MAX);
      const lignes = [
        ['nom', 'telephone', 'rendez_vous', 'termines', 'annules', 'absences', 'depense_da', 'dernier', 'prochain', 'bloque'],
        ...tous.map((c) => [
          c.name,
          c.phone ?? '',
          c.bookingsCount,
          c.completedCount,
          c.cancelledCount,
          c.noShowCount,
          c.spentDa,
          c.lastAt ? c.lastAt.slice(0, 10) : '',
          c.nextAt ? c.nextAt.slice(0, 10) : '',
          c.blocked ? 'oui' : 'non',
        ]),
      ];
      // BOM : sans lui, Excel lit « Amine BenaÃ¯ » au lieu de « Amine Benaï ».
      const blob = new Blob(['\ufeff' + lignes.map((l) => l.map(cell).join(';')).join('\n')], {
        type: 'text/csv;charset=utf-8',
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `clients-${salon?.slug ?? 'salon'}-${toLocalDateKey()}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      setExportError(err);
    } finally {
      setExporting(false);
    }
  };

  if (!salon) return <PageLoading />;

  const vues = [
    ['tous', t('Toutes'), total],
    ['avenir', t('À venir'), nAvenir],
    ['nouveaux', t('Nouvelles'), nNouvelles],
    ...(blockedCount > 0 ? [['bloques', t('Bloqués'), blockedCount] as const] : []),
  ] as const;

  return (
    <Screen bottom={NAV_PAD} gap={0} className="clx rfx">
      {/* MAQUETTE VALIDÉE (17 déc. 2026, `maquettes/pages-pro/`) : titre Lora à gauche, recherche en
          capsule, onglets soulignés ; le nombre de clients est dans l'onglet « Tous », nulle part ailleurs. */}
      <div className="mpg-hd">
        <h1>{t('Clients')}</h1>
        {total > 0 && (
          <IconButton
            aria-label={t('Exporter la clientèle')}
            title={t('Exporter la clientèle')}
            disabled={exporting}
            onClick={() => void exportCsv()}
          >
            <I icon={Download} size={19} />
          </IconButton>
        )}
      </div>
      <label className="clx-q">
        <I icon={Search} size={18} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Nom ou téléphone')}
          aria-label={t('Rechercher un client')}
        />
      </label>
      <div className="rvp-seg dmx-seg" role="tablist" aria-label={t('Filtrer les clients')}>
        {vues.map(([v, label, n]) => (
          <button key={v} type="button" role="tab" aria-selected={vue === v} className={vue === v ? 'on' : ''} onClick={() => setVue(v)}>
            {label}
            {n > 0 && <em>{n}</em>}
          </button>
        ))}
      </div>
      <ErrorMessage error={exportError} />
      {clients.isError ? (
        <ErrorMessage error={clients.error} retry={() => void clients.refetch()} />
      ) : clients.isPending ? (
        <Skeleton className="mt-4 h-[12.5rem] w-full !rounded-[14px]" />
      ) : rows.length === 0 ? (
        <p className="clx-vide">
          {vue === 'bloques'
            ? t('Aucun client bloqué.')
            : needle
              ? t('Aucun client pour « {q} ».', { q: needle })
              : t('Vos clients apparaîtront ici après leur premier rendez-vous.')}
        </p>
      ) : (
        <div className="mpg-card dmx-l clx-l">
          {rows.map((c) => {
            // Un repère d'un mot : l'habitué se reconnaît, le nouveau aussi.
            const tag = c.completedCount >= LOYAL_VISITS ? 'loyal' : c.bookingsCount === 1 ? 'new' : null;
            const quand = c.nextAt ?? c.lastAt;
            return (
              <button
                key={c.clientKey}
                type="button"
                className="dmx-u"
                onClick={() => navigate(`/pro/clients/${encodeURIComponent(c.clientKey)}`)}
              >
                <span className="clx-av" aria-hidden>
                  {c.name.trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="dmx-n">
                    {c.name}
                    {c.blocked ? (
                      <span className="clx-tg no">{t('Bloqué')}</span>
                    ) : tag === 'new' && vue !== 'nouveaux' ? (
                      <span className="clx-tg ok">{t('Nouvelle')}</span>
                    ) : null}
                  </span>
                  <span className="dmx-s" dir="ltr">
                    {c.phone ? formatDZPhone(c.phone) : t('Sans numéro')}
                  </span>
                </span>
                <span className="clx-rt">
                  {/* Vert = prochain passage, gris = dernier. */}
                  {quand && <b className={c.nextAt ? 'ok' : ''}>{jourCourt(quand)}</b>}
                  <small>
                    {t('{n} rdv', { n: c.bookingsCount })}
                    {c.spentDa > 0 && (
                      <>
                        {' · '}
                        <span dir="ltr">{formatDA(c.spentDa)}</span>
                      </>
                    )}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <LoadMore
        hasMore={clients.hasNextPage}
        loading={clients.isFetchingNextPage}
        onMore={() => void clients.fetchNextPage()}
        label={t("Voir plus de clients")}
      />
    </Screen>
  );
}
