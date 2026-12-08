/**
 * Où l'on en était dans l'agenda. L'écran est démonté dès qu'on ouvre un formulaire : sans cette
 * mémoire, revenir ramenait à aujourd'hui, en haut de page. Gardée le temps de la session de travail.
 */
export type AgendaView = 'day' | 'week' | 'month' | 'list';

interface Memory {
  date: string;
  view: AgendaView;
  scrollY: number;
  at: number;
}

const MAX_AGE_MS = 30 * 60 * 1000;
let memory: Memory | null = null;
let flash: { id: string; date: string; staffId: string | null } | null = null;

export function readAgendaMemory(): Memory | null {
  return memory && Date.now() - memory.at < MAX_AGE_MS ? memory : null;
}

export function saveAgendaMemory(patch: Partial<Omit<Memory, 'at'>>): void {
  memory = { date: '', view: 'day', scrollY: 0, ...memory, ...patch, at: Date.now() };
}

/** Rendez-vous tout juste ajouté : l'agenda le fera clignoter s'il est sur le jour affiché. */
export function flashInAgenda(id: string, date: string, staffId: string | null): void {
  flash = { id, date, staffId };
}

export function takeAgendaFlash() {
  const f = flash;
  flash = null;
  return f;
}

/**
 * Vue CHOISIE par le pro (8 déc. 2026, demande du propriétaire) : gardée sur l'appareil, sans limite
 * de temps — qui préfère la liste la retrouve à chaque ouverture. Calendrier du jour par défaut.
 * Seul un toucher sur Jour / Semaine / Mois / Liste l'enregistre, jamais l'ouverture d'un jour.
 */
const VUE_KEY = 'salondz:agenda:vue';
const VUES: AgendaView[] = ['day', 'week', 'month', 'list'];

export function readAgendaView(): AgendaView {
  try {
    const v = localStorage.getItem(VUE_KEY) as AgendaView | null;
    return v && VUES.includes(v) ? v : 'day';
  } catch {
    return 'day';
  }
}

export function saveAgendaView(v: AgendaView): void {
  try {
    localStorage.setItem(VUE_KEY, v);
  } catch {
    /* ignore */
  }
}
