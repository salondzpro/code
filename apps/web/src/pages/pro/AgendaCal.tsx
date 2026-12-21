/**
 * AGENDA (18 déc. 2026, maquette validée `maquettes/agenda/`, calquée sur la capture « 3 jours » du
 * propriétaire) : une grande carte arrondie — bandeau aux halos des pages pro avec deux ronds (liste ⇄
 * grille, « + »), date en Lora avec ‹ ›, pilule de vue (Jour · 3 jours · Semaine · Mois), puis la grille
 * horaire (colonne d'aujourd'hui teintée, fil rouge « maintenant », rendez-vous en cartes) ou la liste de
 * la journée (fil, fil rouge, créneaux libres). Équipe : pastilles Tous / membres, couleur par personne,
 * une colonne par membre en vue Jour. Styles `.agx` en fin de `claude.css`.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type TouchEvent } from 'react';
import { useNavigate } from 'react-router';
import { CalendarCheck, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, LayoutGrid, List, Play, Plus } from 'lucide-react';
import { useMe, useProBlocks, useProBookings, useProSalon, useSeenOnDisplay } from '@salondz/api-client';
import {
  addDaysToKey,
  dayOfWeekFromKey,
  formatDA,
  formatLocale,
  formatTimeDZ,
  minutesToTime,
  timeToMinutes,
  toLocalDateKey,
  weekKeys,
} from '@salondz/constants';
import type { BookingWithStaff } from '@salondz/types';
import { Screen, NAV_PAD } from '@/components/AppFrame';
import { PageLoading } from '@/components/PageLoading';
import { ErrorMessage } from '@/components/ErrorMessage';
import { BookingPeekSheet } from '@/components/BookingPeekSheet';
import { BlockedSlotSheet, type BlockedSlot } from '@/components/FreeSlotSheet';
import { useStaffFilter } from '@/lib/proPrefs';
import { statutCle } from '@/lib/statusColors';
import { takeAgendaFlash } from '@/lib/agendaMemory';
import { t } from '@/i18n';

type Vue = 'jour' | '3j' | 'semaine' | 'mois';
const VUES: { id: Vue; label: string }[] = [
  { id: 'jour', label: 'Jour' },
  { id: '3j', label: '3 jours' },
  { id: 'semaine', label: 'Semaine' },
  { id: 'mois', label: 'Mois' },
];
const MEMO = 'salondz:agenda:v3';
const H = 80; // pixels par heure (19 déc. 2026 : heures écartées, demande du propriétaire)
const L = 52; // gouttière des heures (« 09:00 » lisible, 19 déc. 2026)
const MIN_LIBRE = 30;
/** Couleur de chaque membre, dans l'ordre de l'équipe : beige, bleu doux, puis d'autres teintes sobres. */
const TEINTES = ['#c9a27e', '#6a9bcc', '#8fae7e', '#c98fa6', '#a59bd0', '#d0a45f', '#7fb3b0', '#b0897a'];

const localKey = (iso: string) => toLocalDateKey(new Date(iso));
const localMin = (iso: string) => timeToMinutes(formatTimeDZ(iso));
const nowMin = () => timeToMinutes(formatTimeDZ(new Date().toISOString()));
const cap = (s: string) => s.replace(/^\p{L}/u, (c) => c.toUpperCase());
const fmt = (key: string, o: Intl.DateTimeFormatOptions) =>
  cap(new Intl.DateTimeFormat(formatLocale(), { ...o, timeZone: 'UTC' }).format(new Date(`${key}T12:00:00Z`)).replace(/\.$/, ''));
const duree = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`);

function lireMemo(): { vue: Vue; liste: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(MEMO) ?? '{}');
    return { vue: VUES.some((x) => x.id === v.vue) ? v.vue : '3j', liste: v.liste ?? true };
  } catch {
    return { vue: '3j', liste: true };
  }
}

interface Membre { id: string; nom: string; avatar: string | null; teinte: string }
interface Colonne { key: string; date: string; staffId: string | null; tete: ReactNode; tod: boolean }

export function AgendaCal() {
  const navigate = useNavigate();
  const salon = useProSalon().data?.salon ?? null;
  const meId = useMe().data?.profile?.id;
  const today = toLocalDateKey();
  const [memo] = useState(lireMemo);
  const [added] = useState(takeAgendaFlash);
  const [vue, setVue] = useState<Vue>(memo.vue);
  const [liste, setListe] = useState(memo.liste);
  const [date, setDate] = useState(added?.date ?? today);
  const [menu, setMenu] = useState(false);
  const [menuEq, setMenuEq] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<BlockedSlot | null>(null);
  const [flash, setFlash] = useState<string | null>(added?.id ?? null);
  const [staffId, setStaffId] = useStaffFilter();
  const [now, setNow] = useState(nowMin);
  useEffect(() => {
    const id = window.setInterval(() => setNow(nowMin()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => localStorage.setItem(MEMO, JSON.stringify({ vue, liste })), [vue, liste]);
  useEffect(() => {
    if (!flash) return;
    const a = window.setTimeout(() => document.querySelector(`[data-bk="${flash}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 400);
    const b = window.setTimeout(() => setFlash(null), 3000);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, [flash]);

  const moisDebut = `${date.slice(0, 7)}-01`;
  const grilleDebut = addDaysToKey(moisDebut, -dayOfWeekFromKey(moisDebut));
  const from = vue === 'mois' && !liste ? grilleDebut : addDaysToKey(date, -7);
  const to = vue === 'mois' && !liste ? addDaysToKey(grilleDebut, 42) : addDaysToKey(date, 8);
  const bookings = useProBookings({ from, to, limit: 200 }, !!salon);
  const blocks = useProBlocks(from, to);
  const loadError = bookings.isError ? bookings : blocks.isError ? blocks : null;

  const team = useMemo<Membre[]>(
    () =>
      [...(salon?.staff ?? []).filter((m) => m.isActive)]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((m, i) => ({
          id: m.id,
          nom: m.userId && m.userId === meId ? t('Vous') : m.displayName,
          avatar: m.avatarUrl,
          teinte: TEINTES[i % TEINTES.length]!,
        })),
    [salon, meId],
  );
  const equipe = team.length >= 2;
  const filtre = equipe ? staffId : null;
  const choisi = team.find((m) => m.id === filtre) ?? null;
  const items = useMemo(
    () =>
      (bookings.data?.items ?? [])
        .filter((b) => b.status !== 'cancelled' && (!filtre || b.staffId === filtre))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [bookings.data, filtre],
  );
  const parJour = useMemo(() => {
    const m = new Map<string, BookingWithStaff[]>();
    for (const b of items) m.set(localKey(b.startsAt), [...(m.get(localKey(b.startsAt)) ?? []), b]);
    return m;
  }, [items]);

  const jours = liste || vue === 'jour' ? [date] : vue === '3j' ? [addDaysToKey(date, -1), date, addDaysToKey(date, 1)] : vue === 'semaine' ? weekKeys(date) : [];
  const shownIds = useMemo(() => {
    const set = new Set(vue === 'mois' && !liste ? [date] : jours);
    return items.filter((b) => set.has(localKey(b.startsAt))).map((b) => b.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, date, vue, liste]);
  useSeenOnDisplay(shownIds, !!salon && !bookings.isFetching);

  // Glisser la carte vers la gauche ou la droite = période suivante ou précédente.
  const touche = useRef<{ x: number; y: number } | null>(null);

  if (!salon) return <PageLoading />;

  const plages = (d: string) =>
    salon.openingHours
      .filter((h) => h.dayOfWeek === dayOfWeekFromKey(d) && !h.isClosed)
      .map((h) => [timeToMinutes(h.opensAt), timeToMinutes(h.closesAt)] as const)
      .sort((a, b) => a[0] - b[0]);
  const ferme = (d: string) => plages(d).length === 0;
  const membreDe = (id: string | null) => team.find((m) => m.id === id) ?? null;

  const pas = (sens: 1 | -1) => {
    if (vue === 'mois' && !liste) setDate((sens > 0 ? addDaysToKey(moisDebut, 32) : addDaysToKey(moisDebut, -1)).slice(0, 8) + '01');
    else setDate(addDaysToKey(date, sens * (vue === 'semaine' && !liste ? 7 : 1)));
  };
  const nouveau = (d: string, min: number, sid: string | null) =>
    navigate(`/pro/rendez-vous/nouveau?date=${d}&time=${minutesToTime(min)}${sid ? `&staff=${sid}` : ''}`);

  const titre =
    vue === 'mois' && !liste
      ? fmt(date, { month: 'long', year: 'numeric' })
      : vue === 'semaine' && !liste
        ? `${fmt(jours[0]!, { day: 'numeric' })} – ${fmt(jours[6]!, { day: 'numeric', month: 'short' })}`
        : fmt(date, { weekday: 'short', day: 'numeric', month: 'short' });
  const vueLabel = liste ? t('Jour') : t(VUES.find((v) => v.id === vue)!.label);

  /* ---------- Grille horaire ---------- */
  const grille = () => {
    const small = vue === 'semaine';
    const parMembre = vue === 'jour' && equipe && !filtre;
    const cols: Colonne[] = parMembre
      ? team.map((m) => ({
          key: m.id,
          date,
          staffId: m.id,
          tod: date === today,
          tete: (
            <>
              <Avatar m={m} />
              {m.nom}
            </>
          ),
        }))
      : jours.map((d) => ({
          key: d,
          date: d,
          staffId: filtre,
          tod: d === today,
          tete: small ? (
            <>
              {fmt(d, { weekday: 'narrow' })}
              <b>{Number(d.slice(8))}</b>
            </>
          ) : (
            <>
              {fmt(d, { weekday: 'short' })} <b>{Number(d.slice(8))}</b>
            </>
          ),
        }));
    // Plage affichée : de la première ouverture à la dernière fermeture des jours montrés (9 h – 19 h à défaut),
    // élargie aux rendez-vous qui en débordent.
    let a = Infinity, z = -Infinity;
    for (const d of new Set(cols.map((c) => c.date))) {
      for (const [o, f] of plages(d)) { a = Math.min(a, o); z = Math.max(z, f); }
      for (const b of parJour.get(d) ?? []) { a = Math.min(a, localMin(b.startsAt)); z = Math.max(z, localMin(b.endsAt) || 24 * 60); }
    }
    if (!Number.isFinite(a)) { a = 9 * 60; z = 19 * 60; }
    const H0 = Math.floor(a / 60), H1 = Math.max(H0 + 1, Math.ceil(z / 60));
    const y = (m: number) => ((m - H0 * 60) / 60) * H;
    const n = cols.length;
    const colStyle = (i: number): CSSProperties => ({ left: `calc(${L}px + (100% - ${L}px) * ${i} / ${n})`, width: `calc((100% - ${L}px) / ${n})` });
    const todIdx = cols.findIndex((c) => c.tod);
    const enHeures = todIdx >= 0 && now >= H0 * 60 && now <= H1 * 60;

    const toucherVide = (e: MouseEvent<HTMLDivElement>, c: Colonne) => {
      const r = e.currentTarget.getBoundingClientRect();
      const step = salon.slotIntervalMinutes || 15;
      const m = H0 * 60 + Math.floor((((e.clientY - r.top) / H) * 60) / step) * step;
      nouveau(c.date, m, c.staffId);
    };

    return (
      <>
        {n > 1 && (
          <div className={`agx-dh${small ? ' sem' : ''}`} style={{ gridTemplateColumns: `${L - 6}px repeat(${n}, 1fr)` }}>
            <span />
            {cols.map((c) => (
              <span key={c.key} className={c.tod && !parMembre ? 'tod' : ''}>{c.tete}</span>
            ))}
          </div>
        )}
        <div className={`agx-grid${small ? ' sm' : ''}`} style={{ height: (H1 - H0) * H + 14, marginTop: n === 1 ? 18 : 10 }}>
          {cols.map((c, i) => {
            const pl = plages(c.date);
            const off: { s: number; e: number; bloc?: BlockedSlot }[] = [];
            if (!pl.length) off.push({ s: H0 * 60, e: H1 * 60 });
            else {
              if (pl[0]![0] > H0 * 60) off.push({ s: H0 * 60, e: pl[0]![0] });
              for (let k = 1; k < pl.length; k++) off.push({ s: pl[k - 1]![1], e: pl[k]![0] });
              if (pl[pl.length - 1]![1] < H1 * 60) off.push({ s: pl[pl.length - 1]![1], e: H1 * 60 });
            }
            for (const bk of blocks.data?.items ?? []) {
              if (c.staffId && bk.staffId && bk.staffId !== c.staffId) continue;
              if (localKey(bk.startsAt) > c.date || localKey(bk.endsAt) < c.date) continue;
              const s = localKey(bk.startsAt) < c.date ? H0 * 60 : localMin(bk.startsAt);
              const e = localKey(bk.endsAt) > c.date ? H1 * 60 : localMin(bk.endsAt);
              if (e > s) off.push({ s, e, bloc: { id: bk.id, label: bk.reason ?? t('Bloqué'), start: s, end: e, staffName: membreDe(bk.staffId ?? null)?.nom ?? null } });
            }
            const evs = (parJour.get(c.date) ?? []).filter((b) => !parMembre || b.staffId === c.staffId);
            // Couloirs : deux rendez-vous qui se chevauchent se partagent la colonne.
            const lanes: number[] = [];
            const pos = evs.map((b) => {
              const s = localMin(b.startsAt), e = Math.max(s + 15, localMin(b.endsAt) || 24 * 60);
              let lane = lanes.findIndex((fin) => fin <= s);
              if (lane < 0) { lane = lanes.length; lanes.push(e); } else lanes[lane] = e;
              return { b, s, e, lane };
            });
            const nb = Math.max(1, lanes.length);
            return (
              <div key={c.key} className={`agx-col${c.tod && !parMembre ? ' tod' : ''}`} style={colStyle(i)} onClick={(e) => toucherVide(e, c)}>
                {off.map((o, k) =>
                  o.bloc ? (
                    <button key={k} type="button" className="agx-off" style={{ top: y(o.s), height: y(o.e) - y(o.s) }} aria-label={o.bloc.label} onClick={(e) => { e.stopPropagation(); setBlocked(o.bloc!); }} />
                  ) : (
                    <span key={k} className="agx-off" style={{ top: y(o.s), height: y(o.e) - y(o.s) }} />
                  ),
                )}
                {pos.map(({ b, s, e, lane }) => {
                  const k = statutCle(b);
                  const cls = k === 'pd' ? 'p' : k === 'cur' ? 'cur' : k === 'cf' ? '' : 'past';
                  const top = y(s), hh = Math.max(y(e) - top - 3, 24);
                  const m = equipe ? membreDe(b.staffId) : null;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-bk={b.id}
                      className={`agx-ev ${cls}${!small && hh < 52 ? ' xs' : !small && hh < 80 ? ' c' : ''}${flash === b.id ? ' fl' : ''}`}
                      style={{
                        top: top + 1,
                        height: hh,
                        left: `calc(${(100 * lane) / nb}% + 3px)`,
                        width: `calc(${100 / nb}% - 6px)`,
                      }}
                      onClick={(ev) => { ev.stopPropagation(); setPeek(b.id); }}
                    >
                      {small ? (
                        <span className="n">{b.clientName.split(' ')[0]}</span>
                      ) : (
                        <>
                          {/* Carte du jour (19 déc. 2026) : l'heure et l'état d'abord, le nom en grand, la prestation,
                              puis le prix et la durée en bas quand la carte a la place. */}
                          {(() => {
                            // Cartes inspirées de la référence du propriétaire (19 déc. 2026) : aplat pastel par état,
                            // nom en gras + icône d'état en haut à droite, prestation, puis l'heure (horloge) en bas
                            // et la personne de l'équipe ou le prix à droite. Le contenu suit la hauteur de la carte.
                            const large = vue === 'jour';
                            const plage = large ? `${minutesToTime(s)} – ${minutesToTime(e)}` : `${minutesToTime(s)}–${minutesToTime(e)}`;
                            const Ic = k === 'pd' ? Clock : k === 'cur' ? Play : cls === 'past' ? Check : CalendarCheck;
                            const quand = k === 'cur' ? t('En cours · fin {h}', { h: minutesToTime(e) }) : plage;
                            const qui = m && !parMembre ? <Avatar m={m} petit /> : null;
                            if (hh < 52)
                              return (
                                <span className="n">
                                  {b.clientName}
                                  {large && <i className="agx-sv"> · {b.serviceName}</i>}
                                </span>
                              );
                            if (hh < 80)
                              return (
                                <>
                                  <span className="t"><span className="n">{b.clientName}</span>{large && <Ic size={16} strokeWidth={2} className="ic" />}</span>
                                  <small>{large ? `${b.serviceName} · ${quand}` : b.serviceName}</small>
                                </>
                              );
                            return (
                              <>
                                <span className="t"><span className="n">{b.clientName}</span><Ic size={large ? 18 : 15} strokeWidth={2} className="ic" /></span>
                                <small>{b.serviceName}</small>
                                <span className="bas">
                                  <span className="q"><Clock size={large ? 15 : 13} strokeWidth={2} />{large ? quand : minutesToTime(s)}</span>
                                  {large && (qui ?? (n === 1 && hh > 104 && <b>{formatDA(b.priceDa)}</b>))}
                                </span>
                              </>
                            );
                          })()}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
          {Array.from({ length: H1 - H0 + 1 }, (_, k) => (
            <div key={k}>
              <div className="agx-hr" style={{ top: k * H, left: L }} />
              {!(enHeures && Math.abs(now - (H0 + k) * 60) < 20) && <div className="agx-hl" style={{ top: k * H }}>{`${String(H0 + k).padStart(2, '0')}:00`}</div>}
            </div>
          ))}
          {enHeures && (
            <>
              <div className="agx-nowt" style={{ top: y(now) }}>{minutesToTime(now)}</div>
              <div className="agx-nowx" style={{ top: y(now) }}>
                {!parMembre && <i style={{ left: `calc((100% * ${todIdx} / ${n}) - 4px)` }} />}
              </div>
            </>
          )}
        </div>
      </>
    );
  };

  /* ---------- Liste de la journée ---------- */
  const vueListe = () => {
    const evs = parJour.get(date) ?? [];
    const estAuj = date === today;
    const lignes: ReactNode[] = [];
    let rougePose = !estAuj;
    const rouge = () => (
      <div key="rouge" className="agx-rouge"><span>{minutesToTime(now)}</span><i /></div>
    );
    evs.forEach((b, i) => {
      const s = localMin(b.startsAt), e = localMin(b.endsAt) || 24 * 60;
      if (!rougePose && e > now) { lignes.push(rouge()); rougePose = true; }
      const k = statutCle(b);
      const cls = k === 'pd' ? 'p' : k === 'cur' ? 'cur' : k === 'cf' ? '' : 'past';
      const m = equipe ? membreDe(b.staffId) : null;
      const prog = k === 'cur' ? Math.min(100, Math.max(0, ((now - s) / Math.max(1, e - s)) * 100)) : 0;
      lignes.push(
        <div key={b.id} className={`agx-lr ${cls}`}>
          <div className="lh"><b>{minutesToTime(s)}</b><small>{minutesToTime(e)}</small></div>
          <span className="nd" />
          <button type="button" data-bk={b.id} className={`cd${flash === b.id ? ' fl' : ''}`} onClick={() => setPeek(b.id)}>
            <div className="l1">
              <span className="nm">{m && <Avatar m={m} petit />}{b.clientName}</span>
              <span className="pr">{formatDA(b.priceDa)}</span>
            </div>
            <span className="ps">{[b.serviceName, k === 'cur' ? t('fin à {h}', { h: minutesToTime(e) }) : null].filter(Boolean).join(' · ')}</span>
            {k === 'cur' && <div className="lbar"><i style={{ width: `${prog}%` }} /></div>}
            {k === 'pd' && <span className="agx-tg"><Clock size={11} strokeWidth={2.4} />{t('À confirmer')}</span>}
          </button>
        </div>,
      );
      // Créneau libre jusqu'au rendez-vous suivant (au moins 30 min, pas déjà passé).
      const suivant = evs[i + 1];
      if (suivant) {
        const s2 = localMin(suivant.startsAt);
        const debut = estAuj ? Math.max(e, Math.ceil(now / 15) * 15) : e;
        if (date >= today && s2 - debut >= MIN_LIBRE && s2 > e) {
          lignes.push(
            <div key={`libre-${b.id}`} className="agx-lr">
              <div className="lh"><b>{minutesToTime(debut)}</b><small>{minutesToTime(s2)}</small></div>
              <button type="button" className="agx-free" onClick={() => nouveau(date, debut, filtre)}>
                <span>{t('Libre · {d}', { d: duree(s2 - debut) })}</span>
                <span className="pz"><Plus size={15} strokeWidth={2.2} /></span>
              </button>
            </div>,
          );
        }
      }
    });
    if (!rougePose && evs.length) lignes.push(rouge());
    return (
      <div className="agx-lw">
        {evs.length ? (
          lignes
        ) : (
          <div className="agx-lr vide">
            <button type="button" className="agx-free" onClick={() => nouveau(date, plages(date)[0]?.[0] ?? 9 * 60, filtre)} disabled={date < today}>
              <span>{ferme(date) ? t('Fermé') : t('Aucun rendez-vous')}</span>
              {date >= today && <span className="pz"><Plus size={15} strokeWidth={2.2} /></span>}
            </button>
          </div>
        )}
      </div>
    );
  };

  /* ---------- Mois ---------- */
  const vueMois = () => {
    const nbJours = Number(addDaysToKey(addDaysToKey(moisDebut, 32).slice(0, 8) + '01', -1).slice(8));
    const avant = dayOfWeekFromKey(moisDebut);
    const choisis = parJour.get(date) ?? [];
    return (
      <>
        <div className="agx-mh">
          {weekKeys(moisDebut).map((d) => <span key={d}>{fmt(d, { weekday: 'narrow' })}</span>)}
        </div>
        <div className="agx-mg">
          {Array.from({ length: avant }, (_, i) => <span key={`v${i}`} />)}
          {Array.from({ length: nbJours }, (_, i) => {
            const d = addDaysToKey(moisDebut, i);
            const evs = parJour.get(d) ?? [];
            const off = ferme(d);
            const cls = [off ? 'off' : '', d === today ? 'tod' : '', d < today ? 'past' : '', d === date && d !== today ? 'sel' : ''].filter(Boolean).join(' ');
            return (
              <button key={d} type="button" className={cls} onClick={() => setDate(d)} aria-pressed={d === date}>
                {d === today ? <b>{i + 1}</b> : i + 1}
                {evs.length > 0 && <i className={evs.some((b) => b.status === 'pending') ? 'p' : ''} style={{ width: Math.min(30, 5 * evs.length) }} />}
              </button>
            );
          })}
        </div>
        <div className="agx-dl">
          <div className="hh">
            <b>{fmt(date, { weekday: 'long', day: 'numeric' })}{choisis.length ? ` · ${t('{n} rendez-vous', { n: choisis.length })}` : ''}</b>
            {choisis.length > 0 && <span>{formatDA(choisis.reduce((s, b) => s + b.priceDa, 0))}</span>}
          </div>
          {choisis.length ? (
            choisis.map((b) => (
              <button key={b.id} type="button" className="agx-mini" onClick={() => setPeek(b.id)}>
                <b>{minutesToTime(localMin(b.startsAt))}</b>
                <span>{b.clientName}</span>
                <em>{b.serviceName}</em>
              </button>
            ))
          ) : (
            <p className="agx-rien">{ferme(date) ? t('Fermé') : t('Aucun rendez-vous')}</p>
          )}
        </div>
      </>
    );
  };

  const onTouchStart = (e: TouchEvent) => { const p = e.touches[0]!; touche.current = { x: p.clientX, y: p.clientY }; };
  const onTouchEnd = (e: TouchEvent) => {
    const d = touche.current; touche.current = null;
    if (!d) return;
    const p = e.changedTouches[0]!;
    const dx = p.clientX - d.x, dy = p.clientY - d.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) pas(dx < 0 ? 1 : -1);
  };

  return (
    <Screen bottom={NAV_PAD} gap={0} className="agx rfx">
      {loadError && <ErrorMessage error={loadError.error} retry={() => void loadError.refetch()} />}
      <section className="agx-cal">
        <div className="agx-band">
          <span className="agx-halo" aria-hidden><i /><i /></span>
          {equipe && (
            <div className="agx-eq">
              <button type="button" className="agx-eqb" aria-expanded={menuEq} aria-label={t('Équipe')} onClick={() => { setMenuEq((v) => !v); setMenu(false); }}>
                {choisi ? <Avatar m={choisi} /> : <span className="stk">{team.slice(0, 3).map((m) => <Avatar key={m.id} m={m} />)}</span>}
                <span className="nm">{choisi ? choisi.nom : t('Tous')}</span>
                <ChevronDown size={15} strokeWidth={2} />
              </button>
              {menuEq && (
                <div className="agx-menu agx-menu-eq" role="menu">
                  {[null, ...team].map((m) => {
                    const on = (m?.id ?? null) === filtre;
                    return (
                      <button key={m?.id ?? 'tous'} type="button" role="menuitemradio" aria-checked={on} className={on ? 'on' : ''} onClick={() => { setStaffId(m?.id ?? null); setMenuEq(false); }}>
                        <span className="who">
                          {m ? <Avatar m={m} /> : <span className="stk">{team.slice(0, 3).map((x) => <Avatar key={x.id} m={x} />)}</span>}
                          {m ? m.nom : t('Tous')}
                        </span>
                        {on && <Check size={16} strokeWidth={2.4} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <div className="rr">
            <button type="button" className={`agx-rb${liste ? ' on' : ''}`} aria-label={liste ? t('Revenir à la grille') : t('Afficher en liste')} title={liste ? t('Revenir à la grille') : t('Afficher en liste')} onClick={() => { setListe((v) => !v); setMenu(false); }}>
              {liste ? <LayoutGrid size={19} strokeWidth={2} /> : <List size={19} strokeWidth={2} />}
            </button>
            <button type="button" className="agx-rb dk" aria-label={t('Nouveau rendez-vous')} title={t('Nouveau rendez-vous')} onClick={() => navigate(`/pro/rendez-vous/nouveau?date=${date >= today ? date : today}${filtre ? `&staff=${filtre}` : ''}`)}>
              <Plus size={20} strokeWidth={2.2} />
            </button>
          </div>
        </div>
        <div className="agx-sheet" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div className="agx-ph">
            <button type="button" className="agx-t" onClick={() => setDate(today)} aria-label={t("Aujourd'hui")}>{titre}</button>
            <span className="arr">
              <button type="button" aria-label={t('Précédent')} onClick={() => pas(-1)}><ChevronLeft size={20} strokeWidth={2} /></button>
              <button type="button" aria-label={t('Suivant')} onClick={() => pas(1)}><ChevronRight size={20} strokeWidth={2} /></button>
            </span>
            <button type="button" className="agx-vsel" aria-expanded={menu} onClick={() => { setMenu((v) => !v); setMenuEq(false); }}>
              {vueLabel}
              <ChevronDown size={16} strokeWidth={2} />
            </button>
            {menu && (
              <div className="agx-menu" role="menu">
                {VUES.map((v) => {
                  const on = !liste && v.id === vue;
                  return (
                    <button key={v.id} type="button" role="menuitemradio" aria-checked={on} className={on ? 'on' : ''} onClick={() => { setVue(v.id); setListe(false); setMenu(false); }}>
                      {t(v.label)}
                      {on && <Check size={16} strokeWidth={2.4} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {liste ? vueListe() : vue === 'mois' ? vueMois() : grille()}
        </div>
      </section>
      {peek && <BookingPeekSheet id={peek} onClose={() => setPeek(null)} />}
      {blocked && <BlockedSlotSheet slot={blocked} onClose={() => setBlocked(null)} />}
    </Screen>
  );
}

function Avatar({ m, petit, anneau }: { m: Membre; petit?: boolean; anneau?: boolean }) {
  const style = anneau ? ({ ['--mc' as string]: m.teinte } as CSSProperties) : undefined;
  const cls = `agx-av${petit ? ' agx-avp' : ''}`;
  // Un rond en arrière-plan plutôt qu'une image : une règle globale des images étirait la hauteur dans la liste.
  return m.avatar ? (
    <span className={cls} style={{ ...style, backgroundImage: `url("${m.avatar}")` }} aria-hidden />
  ) : (
    <span className={cls} style={{ ...style, background: m.teinte }}>{m.nom.slice(0, 1).toUpperCase()}</span>
  );
}
