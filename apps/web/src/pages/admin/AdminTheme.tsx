/**
 * Administration — THÈME DE SAISON (11 déc. 2026, demande du propriétaire : « laisse le droit au super
 * admin de désactiver les modes Noël, et de choisir le thème : l'original ou celui de Noël »).
 *
 * UN réglage pour tout ce qui se décore à Noël — l'espace des professionnels (neige sur l'accueil,
 * « Bonnes fêtes », flocon sur l'Agenda) et les cartes Apple Wallet des clientes (flocons, éclats dorés) :
 *   - Automatique : Noël du 1er décembre au 7 janvier, l'original le reste de l'année (par défaut) ;
 *   - Original : jamais de Noël ;
 *   - Noël : tout de suite, quelle que soit la date.
 * Un toucher enregistre (niveau `owner`, une ligne au journal) ; les cartes Wallet déjà posées se
 * redessinent d'elles-mêmes. Un administrateur `support` voit le réglage sans pouvoir le changer.
 */
import { useState } from 'react';
import { Check } from 'lucide-react';
import { useAdminMe, useAdminTheme, useSaveAdminTheme } from '@salondz/api-client';
import type { ThemeMode } from '@salondz/constants';
import { Badge, Skeleton } from '@/components/ui';
import { Screen } from '@/components/AppFrame';
import { ErrorMessage, errorText } from '@/components/ErrorMessage';
import { t } from '@/i18n';

const CHOIX: { mode: ThemeMode; titre: string; texte: string }[] = [
  { mode: 'auto', titre: 'Automatique', texte: 'Noël du 1er décembre au 7 janvier, l’original le reste de l’année.' },
  { mode: 'original', titre: 'Original', texte: 'Le thème actuel, toute l’année : aucun décor de Noël.' },
  { mode: 'noel', titre: 'Noël', texte: 'Neige sur l’accueil des pros et flocons sur les cartes Wallet, dès maintenant.' },
];

export function AdminTheme() {
  const me = useAdminMe();
  const owner = me.data?.level === 'owner';
  const theme = useAdminTheme();
  const save = useSaveAdminTheme();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const choisir = (mode: ThemeMode) => {
    if (!owner || save.isPending || theme.data?.mode === mode) return;
    setMsg(null);
    save.mutate(mode, {
      onSuccess: () => setMsg({ ok: true, text: t('Thème enregistré : les pros le voient à leur prochaine ouverture, les cartes Wallet se mettent à jour.') }),
      onError: (e) => setMsg({ ok: false, text: errorText(e) }),
    });
  };

  return (
    <Screen gap={14} width="page">
      <div>
        <h1 className="h1">{t('Thème')}</h1>
        <p className="p mt-1">{t('L’espace des professionnels et les cartes Apple Wallet des clientes.')}</p>
      </div>

      {theme.isPending ? (
        <Skeleton className="h-[12rem] w-full" />
      ) : theme.isError ? (
        <ErrorMessage error={theme.error} retry={() => void theme.refetch()} />
      ) : (
        <>
          <section className="crd !gap-0 !py-1" role="radiogroup" aria-label={t('Thème')}>
            {CHOIX.map((c) => {
              const on = theme.data.mode === c.mode;
              return (
                <button
                  key={c.mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!owner || save.isPending}
                  className="li w-full text-start"
                  onClick={() => choisir(c.mode)}
                >
                  <span className="min-w-0">
                    <span className="block text-[1rem] font-semibold">{t(c.titre)}</span>
                    <span className="p block text-[0.857rem]">{t(c.texte)}</span>
                  </span>
                  <span className={`fid-radio${on ? ' on' : ''}`} aria-hidden>
                    {on && <Check size={14} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </section>
          <p className="p flex items-center gap-2" role="status">
            {t('En ce moment')}
            <Badge tone={theme.data.theme === 'noel' ? 'ok' : 'pd'} md>
              {theme.data.theme === 'noel' ? t('Noël') : t('Original')}
            </Badge>
          </p>
          {!owner && <p className="p text-[0.857rem]">{t('Seul un administrateur principal peut changer le thème.')}</p>}
          {msg && (
            <p className={`text-[1rem] ${msg.ok ? 'font-semibold text-ok-fg' : 'text-danger'}`} role={msg.ok ? 'status' : 'alert'}>
              {msg.text}
            </p>
          )}
        </>
      )}
    </Screen>
  );
}
