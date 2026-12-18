/**
 * PROGRAMME FIDÉLITÉ DU SALON (18 nov. 2026, demandes du propriétaire : « le plus simple possible »,
 * puis « tout personnalisable, quantités et prix, au design actuel, premium »).
 *
 * Charte : un interrupteur, un sélecteur segmenté (Passages · Points · Code promo), puis UNE liste de
 * réglages (`.lst` + `SettingRow`) dont chaque ligne montre sa valeur et s'ouvre dans une fenêtre du
 * bas (`ValueSheet`) : choix rapides en pastilles ET « Autre » pour saisir sa propre valeur.
 *   - Cadeau après : 3, 5, 8, 10 visites — ou autre (2 à 20) ; points : 50, 100, 200 — ou autre ;
 *   - Le cadeau : % du total (10, 20, 30 — ou autre) ou montant en DA (500, 1 000, 2 000 — ou autre) ;
 *   - Dès un achat de : aucun, 1 000, 2 000, 5 000 DA — ou autre ;
 *   - Cadeau valable : 1 à 6 mois ;
 *   - Code (mode code promo).
 * Puis l'aperçu (ce que voit le client) et « Bientôt récompensés ».
 */
import { PlanLock } from '@/components/Plans';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { CalendarClock, Coins, Gift, Hash, Repeat, ShoppingBag, Target, Ticket, type LucideIcon } from 'lucide-react';
import { useProLoyalty, useProLoyaltyClients, useSaveProLoyalty } from '@salondz/api-client';
import { LOYALTY_DA_PER_POINT, formatDA, formatDateShortDZ, loyaltyReward, type LoyaltyMode, type LoyaltyRewardKind } from '@salondz/constants';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { Avatar, BottomSheet, Button, Dim, Input } from '@/components/ui';
import { CapsuleBas, Carte, Ligne, Onglets, PiluleEtat, Tete, TitreSection } from '@/components/SousPage';
import { PageLoading } from '@/components/PageLoading';
import { errorText } from '@/components/ErrorMessage';
import { LoyaltyCardView } from '@/components/Loyalty';
import { ValueSheet } from '@/components/ValueSheet';
import { WalletProSection } from '@/components/WalletProSection';
import { ICONE } from '@/lib/actionIcons';
import { t } from '@/i18n';

type Sheet = null | 'seuil' | 'cadeau' | 'minimum' | 'validite' | 'code' | 'remplacer';

const MODES: { value: LoyaltyMode; label: string; icon: LucideIcon }[] = [
  { value: 'visits', label: 'Passages', icon: Repeat },
  { value: 'points', label: 'Points', icon: Coins },
  { value: 'promo', label: 'Code promo', icon: Ticket },
];
const TON: Record<LoyaltyMode, string> = { visits: 'fid-b', points: 'fid-o', promo: 'fid-r' };
const MODE_LABEL: Record<LoyaltyMode, string> = { visits: 'Passages', points: 'Points', promo: 'Code promo' };

export function ProLoyalty() {
  const navigate = useNavigate();
  const loyalty = useProLoyalty();
  const save = useSaveProLoyalty();
  const [on, setOn] = useState(false);
  const [mode, setMode] = useState<LoyaltyMode>('visits');
  const [threshold, setThreshold] = useState(5);
  const [kind, setKind] = useState<LoyaltyRewardKind>('percent');
  const [value, setValue] = useState(20);
  const [minSpend, setMinSpend] = useState(0);
  const [months, setMonths] = useState(3);
  const [code, setCode] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [codeTxt, setCodeTxt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const clients = useProLoyaltyClients(!!loyalty.data?.enabled && loyalty.data.mode !== 'promo');

  useEffect(() => {
    const p = loyalty.data;
    if (!p) return;
    setOn(p.enabled);
    setMode(p.mode);
    setThreshold(p.threshold);
    setKind(p.rewardKind);
    setValue(p.rewardValue);
    setMinSpend(p.minSpend);
    setMonths(p.giftMonths);
    setCode(p.code ?? '');
  }, [loyalty.data]);

  if (loyalty.isPending) return <PageLoading />;

  const program = { mode, threshold, rewardKind: kind, rewardValue: value, minSpend };
  const wasOn = !!loyalty.data?.enabled;
  const changeMode = (m: LoyaltyMode) => {
    setMode(m);
    if (m === 'points' && threshold < 10) setThreshold(100);
    if (m === 'visits' && threshold > 20) setThreshold(5);
  };

  const submit = async (remplacer = false) => {
    setError(null);
    // Un programme actif d'un autre type est REMPLACÉ : on le dit avant (un seul programme à la fois).
    if (on && wasOn && loyalty.data && loyalty.data.mode !== mode && !remplacer) return setSheet('remplacer');
    if (on && mode === 'promo' && !/^[A-Z0-9]{3,12}$/.test(code)) {
      setSheet('code');
      return setError(t('Le code promo compte 3 à 12 lettres ou chiffres.'));
    }
    try {
      const r = await save.mutateAsync({ enabled: on, mode, threshold, rewardKind: kind, rewardValue: value, minSpend, giftMonths: months, code: mode === 'promo' ? code : null });
      if (r.announced > 0) setDone(t('Programme activé : {n} client(s) prévenu(s).', { n: r.announced }));
      else navigate('/pro/parametres');
    } catch (err) {
      setError(errorText(err));
    }
  };

  const seuilTxt = mode === 'points' ? t('{n} points', { n: threshold }) : t('{n} visites', { n: threshold });

  return (
    <Screen bottom={NAV_PAD} gap={0} className="spx rfx">
      <Tete titre={t('Fidélité')} retour="/pro/parametres">
        <PiluleEtat on={on} label={t('Actif')} offLabel={t('Désactivé')} onClick={() => setOn(!on)} />
      </Tete>
      <PlanLock need="pro" what={t('Le programme fidélité')} />

      {on && (
        <>
          {mode !== 'promo' && (
            <div className="spx-fid">
              <LoyaltyCardView program={program} progress={mode === 'points' ? Math.round(threshold * 0.4) : Math.min(2, threshold - 1)} />
            </div>
          )}
          {/* UN SEUL PROGRAMME : les onglets choisissent le type, l'ancien est remplacé à l'enregistrement. */}
          <Onglets<LoyaltyMode> value={mode} onChange={changeMode} items={MODES.map((m) => ({ value: m.value, label: t(m.label) }))} />

          <Carte>
            {mode === 'promo' ? (
              <Ligne
                icone={Hash}
                ton={TON.promo}
                titre={t('Le code')}
                onClick={() => {
                  setCodeTxt(code);
                  setSheet('code');
                }}
                valeur={<span className="tracking-[0.06em]">{code || '—'}</span>}
              />
            ) : (
              <Ligne icone={Target} ton={TON[mode]} titre={t('Cadeau après')} sous={mode === 'points' ? t('1 point = {n} DA', { n: LOYALTY_DA_PER_POINT }) : undefined} onClick={() => setSheet('seuil')} valeur={seuilTxt} />
            )}
            <Ligne icone={Gift} ton="fid-g" titre={t('Le cadeau')} onClick={() => setSheet('cadeau')} valeur={<span dir="ltr">{loyaltyReward(program)}</span>} />
            <Ligne icone={ShoppingBag} titre={t('Dès un achat de')} onClick={() => setSheet('minimum')} valeur={minSpend > 0 ? formatDA(minSpend) : t('Aucun minimum')} />
            <Ligne icone={CalendarClock} titre={mode === 'promo' ? t('Code valable') : t('Cadeau valable')} onClick={() => setSheet('validite')} valeur={t('{n} mois', { n: months })} />
          </Carte>

          {wasOn && mode === loyalty.data?.mode && mode !== 'promo' && (clients.data?.length ?? 0) > 0 && (
            <>
              <TitreSection>{t('Bientôt récompensés')}</TitreSection>
              <Carte>
                {clients.data!.map((c) => (
                  <Ligne
                    key={c.key}
                    to={`/pro/clients/${encodeURIComponent(c.key)}`}
                    media={<Avatar name={c.name} size={40} />}
                    titre={<span className="font-serif text-[16px]">{c.name}</span>}
                    sous={c.giftAvailable ? t('Cadeau à utiliser avant le {date}', { date: formatDateShortDZ(c.giftExpiresAt!) }) : undefined}
                    droite={
                      c.giftAvailable ? (
                        <span className="pmx-tg ok"><Gift size={12} strokeWidth={2.4} />{t('Cadeau')}</span>
                      ) : (
                        <span className="pmx-tg p" dir="ltr">{`${c.progress} / ${c.threshold}`}</span>
                      )
                    }
                  />
                ))}
              </Carte>
            </>
          )}
        </>
      )}

      {/* Cartes Apple Wallet des clientes (11 déc. 2026) : nombre et message sur l'écran verrouillé. */}
      <WalletProSection />

      {sheet === 'seuil' && (
        <ValueSheet
          title={t('Cadeau après')}
          value={threshold}
          min={mode === 'points' ? 10 : 2}
          max={mode === 'points' ? 2000 : 20}
          unitLabel={mode === 'points' ? t('points') : t('visites')}
          choices={(mode === 'points' ? [50, 100, 200] : [3, 5, 8, 10]).map((n) => ({ value: n, label: mode === 'points' ? t('{n} points', { n }) : t('{n} visites', { n }) }))}
          onClose={() => setSheet(null)}
          onDone={(n) => {
            setThreshold(n);
            setSheet(null);
          }}
        />
      )}
      {sheet === 'cadeau' && (
        <ValueSheet<LoyaltyRewardKind>
          title={t('Le cadeau')}
          value={value}
          min={kind === 'percent' ? 1 : 50}
          max={kind === 'percent' ? 100 : 100_000}
          unitLabel={kind === 'percent' ? '%' : 'DA'}
          units={[
            { value: 'percent', label: t('% du total') },
            { value: 'amount', label: t('Montant (DA)') },
          ]}
          unit={kind}
          onUnit={(u) => {
            setKind(u);
            setValue(u === 'percent' ? 20 : 1000);
          }}
          choices={(kind === 'percent' ? [10, 20, 30] : [500, 1000, 2000]).map((n) => ({ value: n, label: kind === 'percent' ? `${n} %` : formatDA(n) }))}
          onClose={() => setSheet(null)}
          onDone={(n) => {
            setValue(n);
            setSheet(null);
          }}
        />
      )}
      {sheet === 'minimum' && (
        <ValueSheet
          title={t('Dès un achat de')}
          value={minSpend}
          min={0}
          max={1_000_000}
          unitLabel="DA"
          choices={[0, 1000, 2000, 5000].map((n) => ({ value: n, label: n === 0 ? t('Aucun minimum') : formatDA(n) }))}
          onClose={() => setSheet(null)}
          onDone={(n) => {
            setMinSpend(n);
            setSheet(null);
          }}
        />
      )}
      {sheet === 'validite' && (
        <ValueSheet
          title={mode === 'promo' ? t('Code valable') : t('Cadeau valable')}
          value={months}
          min={1}
          max={6}
          unitLabel={t('mois')}
          choices={[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: t('{n} mois', { n }) }))}
          onClose={() => setSheet(null)}
          onDone={(n) => {
            setMonths(n);
            setSheet(null);
          }}
        />
      )}
      {sheet === 'code' && (
        <>
          <Dim onClose={() => setSheet(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">{t('Le code')}</div>
            <Input
              lg
              className="mono uppercase tracking-[0.06em]"
              value={codeTxt}
              maxLength={12}
              onChange={(e) => setCodeTxt(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="KARIM10"
              aria-label={t('Code promo')}
              autoCapitalize="characters"
            />
            <Button
              icon={ICONE.valider}
              disabled={codeTxt.length < 3}
              onClick={() => {
                setCode(codeTxt);
                setError(null);
                setSheet(null);
              }}
            >
              {t('Valider')}
            </Button>
          </BottomSheet>
        </>
      )}

      {sheet === 'remplacer' && loyalty.data && (
        <>
          <Dim onClose={() => setSheet(null)} />
          <BottomSheet modal>
            <div className="h1 !text-[1.429rem]">
              {t('Remplacer « {ancien} » par « {nouveau} » ?', { ancien: t(MODE_LABEL[loyalty.data.mode]), nouveau: t(MODE_LABEL[mode]) })}
            </div>
            <p className="p">{t('Un seul programme à la fois : l’ancien s’arrête.')}</p>
            <Button
              icon={ICONE.valider}
              loading={save.isPending}
              onClick={() => {
                setSheet(null);
                void submit(true);
              }}
            >
              {t('Remplacer')}
            </Button>
            <Button icon={ICONE.garder} variant="g" onClick={() => setSheet(null)}>
              {t('Garder « {ancien} »', { ancien: t(MODE_LABEL[loyalty.data.mode]) })}
            </Button>
          </BottomSheet>
        </>
      )}

      {done && (
        <p className="mt-3 text-[0.929rem] font-semibold text-ok-fg" role="status">
          {done}
        </p>
      )}
      {error && (
        <p className="mt-3 text-[0.929rem] text-danger" role="alert">
          {error}
        </p>
      )}
      {done ? (
        <CapsuleBas icone={ICONE.retour} onClick={() => navigate('/pro/parametres')}>
          {t('Terminé')}
        </CapsuleBas>
      ) : (
        <CapsuleBas icone={on && !wasOn ? ICONE.envoyer : ICONE.enregistrer} onClick={() => void submit()} disabled={save.isPending}>
          {on && !wasOn ? t('Activer et prévenir mes clients') : t('Enregistrer')}
        </CapsuleBas>
      )}
    </Screen>
  );
}

