/**
 * SYNCHRONISATION DU CARNET « MES CONTACTS » — logique unique, client ET pro (même route).
 *
 * Le répertoire du téléphone reste la source de vérité du NOM et des NUMÉROS : on les stocke tels
 * quels (jamais reformatés). Seule la COMPARAISON est normalisée (`phoneKey` : indicatif respecté,
 * jamais +213 imposé) pour retrouver un contact déjà présent d'une synchronisation à l'autre. On
 * garde ainsi son identifiant et le nom choisi dans l'application (`custom_name`), et on n'ajoute
 * pas de doublon quand un numéro est écrit autrement (« 0661… » / « +213 661… »).
 */
import { phoneKey } from '@salondz/constants';

export interface IncomingContact {
  name: string;
  phones: string[];
  emails: string[];
  source: 'device' | 'manual';
}
export interface ExistingContact {
  id: string;
  display_name: string;
  phones: string[];
  source: string;
}
export type SyncMode = 'replace' | 'merge' | 'mirror';

export interface SyncPlan {
  /** Lignes existantes à mettre à jour (le nom choisi dans l'application n'y figure jamais). */
  update: { id: string; display_name: string; phones: string[]; emails: string[]; source: string }[];
  insert: IncomingContact[];
  remove: string[];
}

const norm = (s: string) => s.trim().toLowerCase();
const keysOf = (phones: string[], cc: string): string[] => [
  ...new Set(phones.map((p) => phoneKey(p, cc)).filter((k): k is string => k !== null)),
];
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

export function planSync(
  existing: ExistingContact[],
  incoming: IncomingContact[],
  mode: SyncMode,
  defaultCc: string,
): SyncPlan {
  // 1) Le répertoire lui-même peut contenir deux fiches pour la même personne (même nom, même numéro
  //    écrit de deux façons) : on les rassemble. Deux noms différents sur un même numéro restent deux fiches.
  const merged: (IncomingContact & { keys: string[] })[] = [];
  for (const c of incoming) {
    const keys = keysOf(c.phones, defaultCc);
    const twin = merged.find(
      (m) => norm(m.name) === norm(c.name) && (keys.length === 0 ? m.keys.length === 0 : m.keys.some((k) => keys.includes(k))),
    );
    if (twin) {
      const seen = new Set(twin.keys);
      for (const p of c.phones) {
        const k = phoneKey(p, defaultCc);
        if (k === null || !seen.has(k)) {
          twin.phones.push(p);
          if (k !== null) seen.add(k);
        }
      }
      twin.keys = [...seen];
      twin.emails = union(twin.emails, c.emails);
    } else {
      merged.push({ ...c, phones: [...c.phones], emails: [...c.emails], keys });
    }
  }

  // 2) Rapprochement avec le carnet existant, d'abord par numéro (même nom en priorité), puis par nom seul
  //    pour une fiche sans numéro.
  const prior = existing.map((e) => ({ e, keys: keysOf(e.phones, defaultCc), used: false }));
  const plan: SyncPlan = { update: [], insert: [], remove: [] };
  for (const m of merged) {
    const candidates = prior.filter(
      (p) => !p.used && (m.keys.length === 0 ? p.keys.length === 0 && norm(p.e.display_name) === norm(m.name) : p.keys.some((k) => m.keys.includes(k))),
    );
    const hit = candidates.find((p) => norm(p.e.display_name) === norm(m.name)) ?? candidates[0];
    if (!hit) {
      plan.insert.push({ name: m.name, phones: m.phones, emails: m.emails, source: m.source });
      continue;
    }
    hit.used = true;
    // Une saisie à la main qui retombe sur un contact existant ne l'écrase pas.
    if (m.source === 'manual') continue;
    plan.update.push({ id: hit.e.id, display_name: m.name, phones: m.phones, emails: m.emails, source: 'device' });
  }

  // 3) Ce qui disparaît : tout (remplacement) ou seulement ce qui venait du téléphone (miroir).
  if (mode !== 'merge') {
    for (const p of prior) {
      if (p.used) continue;
      if (mode === 'replace' || p.e.source === 'device') plan.remove.push(p.e.id);
    }
  }
  return plan;
}
