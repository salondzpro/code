/**
 * RÉSEAUX SOCIAUX DU PRO (11 déc. 2026) — règles dans `packages/constants/src/reseaux.ts`.
 * Les COMPTES restent ceux de l'atelier des étiquettes (`label_socials:<salon>`) : une seule saisie
 * pour l'affiche et la page. Le réglage de la page (visible, réseau, fenêtre déjà proposée) vit dans
 * `app_settings` `reseaux_page:<salon>`.
 */
import { nettoyerCompte, reseauAffiche, type ReseauPage, type ReseauPublic, type ReseauxPro } from '@salondz/constants';
import { db } from './supabase';
import { readLabelSocials, writeLabelSocials } from './labelSettings';

const cle = (salonId: string) => `reseaux_page:${salonId}`;

type Page = { visible: boolean; reseau: ReseauPage; demande: boolean };
const PAGE_DEFAUT: Page = { visible: true, reseau: 'instagram', demande: false };

async function lirePage(salonId: string): Promise<Page> {
  const res = await db.from('app_settings').select('value').eq('key', cle(salonId)).maybeSingle();
  if (res.error || !res.data?.value) return { ...PAGE_DEFAUT };
  try {
    const v = JSON.parse(res.data.value as string) as Partial<Page>;
    return {
      visible: v.visible !== false,
      reseau: v.reseau === 'snapchat' ? 'snapchat' : 'instagram',
      demande: v.demande === true,
    };
  } catch {
    return { ...PAGE_DEFAUT };
  }
}

export async function lireReseaux(salonId: string): Promise<ReseauxPro> {
  const [socials, page] = await Promise.all([readLabelSocials(salonId), lirePage(salonId)]);
  const compte = (id: 'instagram' | 'snapchat') => socials.find((s) => s.id === id)?.handle ?? '';
  return { instagram: compte('instagram'), snapchat: compte('snapchat'), ...page };
}

export async function ecrireReseaux(
  salonId: string,
  b: { instagram?: string; snapchat?: string; visible?: boolean; reseau?: ReseauPage; demande?: boolean },
): Promise<ReseauxPro> {
  const avant = await lireReseaux(salonId);
  // Comptes : on ne touche qu'à Instagram et Snapchat, Facebook / TikTok et les cases de l'affiche restent.
  if (b.instagram !== undefined || b.snapchat !== undefined) {
    const socials = await readLabelSocials(salonId);
    const maj = socials.map((s) => {
      if (s.id !== 'instagram' && s.id !== 'snapchat') return s;
      const v = b[s.id];
      if (v === undefined) return s;
      const handle = nettoyerCompte(v);
      // Un compte nouvellement saisi figure aussi sur l'affiche ; un compte déjà là garde son choix.
      return { ...s, handle, shown: handle ? (s.handle ? s.shown : true) : false };
    });
    await writeLabelSocials(salonId, maj);
  }
  const page: Page = {
    visible: b.visible ?? avant.visible,
    reseau: b.reseau ?? avant.reseau,
    demande: b.demande ?? true,
  };
  const res = await db
    .from('app_settings')
    .upsert({ key: cle(salonId), value: JSON.stringify(page), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (res.error) throw res.error;
  return lireReseaux(salonId);
}

/** Pour la page publique : le réseau affiché, ou `null`. */
export async function reseauPublic(salonId: string): Promise<ReseauPublic | null> {
  return reseauAffiche(await lireReseaux(salonId));
}
