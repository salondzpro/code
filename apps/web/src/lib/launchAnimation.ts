/**
 * OUVERTURE DE L'APPLICATION MOBILE — FAÇON PLANITY (3 déc. 2026, demande du propriétaire, d'après
 * l'enregistrement d'écran de Planity), Salon DZ comme Salon DZ Pro :
 *   1. fond gris très clair, « SALON DZ » au centre — le LOGO DÉFINITIF (4 déc. 2026, `lib/logo.ts`) ;
 *   2. les lettres s'effacent une à une, de la dernière vers la deuxième, et le mot se RESSERRE
 *      sur le « S » ;
 *   3. le « S » pivote et devient le symbole du logo (« PRO » dessous dans l'application pro) ;
 *   4. l'écran s'efface : l'application est là.
 *
 * Écrite en HTML et CSS bruts, injectée AVANT React : elle couvre le temps de chargement au lieu de
 * s'y ajouter, et part dès que l'application est prête (après un minimum, pour ne jamais clignoter).
 * Uniquement transform, opacity, filter et la largeur des lettres. Mouvement réduit demandé :
 * le mot reste, sans mouvement. Sans effet sur le site ouvert dans un navigateur.
 */
import { PRO_ONLY } from './flavor';
import { lettresNom, proLargeur, proLigne, symbole, S_RATIO } from './logo';

const FOND = '#f6f6f7';
const TEXTE = '#1d1d20';
/** Hauteur des capitales de « SALON DZ », en px (logo définitif du 4 déc. 2026). */
const CAP = 17;
const ENCRE = '#111214';
/** Le temps de voir tout le geste, même si l'application est prête avant. */
const MIN_VISIBLE_MS = 2750;
const SORTIE_MS = 420;

let startedAt = 0;
let overlay: HTMLElement | null = null;

/** Texte de la barre d'état : blanc sur l'encre pendant l'ouverture, sombre ensuite. */
function barreEtat(clair: boolean): void {
  void import('@capacitor/status-bar')
    .then(({ StatusBar, Style }) => StatusBar.setStyle({ style: clair ? Style.Dark : Style.Light }))
    .catch(() => undefined);
}

/**
 * UNE SEULE ANIMATION PAR OUVERTURE (4 déc. 2026, demande du propriétaire). Au lancement, la mise à
 * jour automatique (`liveUpdate.ts`) applique souvent la nouvelle version en RECHARGEANT l'écran,
 * quelques secondes après l'animation : elle se rejouait aussitôt. Un repère dans la session de la
 * vue web (et l'heure, au cas où le rechargement la viderait) dit qu'elle vient d'être jouée.
 */
const JOUEE = 'salondz:ouverture:jouee';
function dejaJouee(): boolean {
  try {
    // Page rechargée par la mise à jour automatique (repère posé juste avant, `liveUpdate.ts`).
    const maj = Number(localStorage.getItem('salondz:maj:rechargement') ?? 0);
    if (maj) localStorage.removeItem('salondz:maj:rechargement');
    if (Date.now() - maj < 120_000) return true;
    if (sessionStorage.getItem(JOUEE) === '1') return true;
    const t = Number(localStorage.getItem(JOUEE) ?? 0);
    return Date.now() - t < 30_000;
  } catch {
    return false;
  }
}
function marquerJouee(): void {
  try {
    sessionStorage.setItem(JOUEE, '1');
    localStorage.setItem(JOUEE, String(Date.now()));
  } catch {
    /* stockage indisponible : l'animation se jouera, sans plus */
  }
}

/**
 * ÉCRAN NATIF D'AVANT (4 déc. 2026, « toujours deux fois l'animation ») : les versions des boutiques
 * jusqu'à Android 228 / Pro 33 et iPhone 30 / Pro 20 (build) affichent l'ANCIEN écran de démarrage
 * natif (fond noir, logo). Suivi de l'animation claire, cela faisait DEUX intros. Sur ces versions,
 * pas d'animation : l'écran natif reste jusqu'à ce que l'application soit prête — une seule intro.
 * Les versions suivantes ont l'écran natif clair = première image de l'animation : elle s'enchaîne.
 */
const DERNIER_ANCIEN = { android: { client: 228, pro: 33 }, ios: { client: 30, pro: 20 } } as const;
async function ecranNatifAncien(): Promise<boolean> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    const plateforme = Capacitor.getPlatform();
    if (plateforme !== 'android' && plateforme !== 'ios') return false;
    const { App } = await import('@capacitor/app');
    const build = Number((await App.getInfo()).build) || 0;
    return build > 0 && build <= DERNIER_ANCIEN[plateforme][PRO_ONLY ? 'pro' : 'client'];
  } catch {
    return false;
  }
}

/** L'écran de démarrage natif reste jusqu'à ce que l'animation le recouvre, ou que l'application soit prête. */
let cacherAuRendu = false;
/** L'application est déjà affichée (la décision ci-dessous est asynchrone : elle peut arriver après). */
let appPrete = false;
function cacherEcranNatif(): void {
  void import('@capacitor/splash-screen')
    .then(({ SplashScreen }) => SplashScreen.hide())
    .catch(() => undefined);
}

export async function startLaunchAnimation(): Promise<void> {
  if (overlay || cacherAuRendu) return;
  const sans = dejaJouee() || (await ecranNatifAncien());
  if (appPrete) {
    // Application déjà là : plus rien à couvrir.
    cacherEcranNatif();
    return;
  }
  if (sans) {
    // Pas d'animation : l'écran natif (s'il est là) couvre le chargement et part au premier rendu.
    cacherAuRendu = true;
    barreEtat(false);
    return;
  }
  if (overlay) return;
  marquerJouee();
  startedAt = Date.now();
  // « SALON DZ » lettre par lettre, aux tracés du LOGO (`lib/logo.ts`) : chacune s'efface et le mot
  // se RESSERRE sur le « S », de la dernière vers la deuxième — l'œil suit le mot qui se replie.
  const lettres = lettresNom(CAP);
  const n = lettres.length;
  const spans = lettres
    .map((l, i) =>
      i === 0
        ? `<span class="l k" style="width:${l.pas.toFixed(2)}px;max-width:${l.pas.toFixed(2)}px;--w:${l.w.toFixed(2)}px">${l.svg}</span>`
        : `<span class="l" style="width:${l.pas.toFixed(2)}px;max-width:${l.pas.toFixed(2)}px;--d:${(0.95 + (n - 1 - i) * 0.075).toFixed(3)}s">${l.svg}</span>`,
    )
    .join('');
  const sh = 52;
  const icone = PRO_ONLY
    ? `<svg viewBox="0 0 ${(sh * S_RATIO).toFixed(1)} ${sh + 30}" width="${(sh * S_RATIO).toFixed(1)}" height="${sh + 30}">${symbole(sh, 0, 0, ENCRE)}${proLigne(11, (sh * S_RATIO - proLargeur(11)) / 2, sh + 19, ENCRE)}</svg>`
    : `<svg viewBox="0 0 ${(sh * S_RATIO).toFixed(1)} ${sh}" width="${(sh * S_RATIO).toFixed(1)}" height="${sh}">${symbole(sh, 0, 0, ENCRE)}</svg>`;
  const el = document.createElement('div');
  el.id = 'sdz-launch';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <style>
      #sdz-launch{position:fixed;inset:0;z-index:2147483000;background:${FOND};overflow:hidden;
        display:flex;align-items:center;justify-content:center;
        transition:opacity ${SORTIE_MS}ms cubic-bezier(.4,0,.2,1)}
      #sdz-launch .bloc{position:relative;display:flex;flex-direction:column;align-items:center}
      #sdz-launch .mot{position:relative;display:flex;align-items:center;justify-content:center;perspective:600px;
        height:${CAP}px;color:${TEXTE};white-space:nowrap}
      /* Chaque lettre porte son espacement (sa largeur maximale = chasse + espace) : en s'effaçant, elle
         rend sa place, et le mot se resserre vers le centre. */
      #sdz-launch .l{display:block;flex:none;overflow:hidden;height:${CAP}px;
        animation:sdz-part .42s cubic-bezier(.4,0,.2,1) var(--d,0s) forwards}
      #sdz-launch .l svg{display:block}
      /* Le « S » rend son espace en même temps que le « A » s'efface, puis pivote. */
      #sdz-launch .l.k{overflow:visible;animation:sdz-serre .42s cubic-bezier(.4,0,.2,1) ${(0.95 + (n - 2) * 0.075).toFixed(3)}s forwards,
        sdz-flip-out .26s cubic-bezier(.4,0,1,1) 1.82s forwards;backface-visibility:hidden}
      /* Application professionnelle : « PRO » sous le nom, comme le logo. */
      #sdz-launch .pro{position:absolute;top:calc(100% + 10px);left:50%;transform:translateX(-50%);line-height:0;
        animation:sdz-fade-out .3s ease .9s forwards}
      /* Le « S » pivote et devient le symbole du logo (et « PRO » dessous pour l'application pro). */
      #sdz-launch .icone{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotateY(-90deg) scale(.8);
        line-height:0;opacity:0;backface-visibility:hidden;
        animation:sdz-flip-in .46s cubic-bezier(.2,.8,.2,1) 2.06s forwards}
      #sdz-launch.out{opacity:0}
      @keyframes sdz-part{to{opacity:0;max-width:0;filter:blur(3px)}}
      @keyframes sdz-serre{to{max-width:var(--w)}}
      @keyframes sdz-flip-out{to{transform:rotateY(90deg);opacity:0}}
      @keyframes sdz-flip-in{to{transform:translate(-50%,-50%);opacity:1}}
      @keyframes sdz-fade-out{to{opacity:0}}
      @media (prefers-reduced-motion:reduce){
        #sdz-launch .l,#sdz-launch .l.k,#sdz-launch .pro{animation:none}
        #sdz-launch .icone{animation:none;opacity:0}
      }
    </style>
    <div class="bloc">
      <div class="mot" dir="ltr">${spans}</div>
      ${PRO_ONLY ? `<span class="pro"><svg viewBox="0 0 ${proLargeur(CAP * 0.62).toFixed(1)} ${(CAP * 0.62).toFixed(1)}" width="${proLargeur(CAP * 0.62).toFixed(1)}" height="${(CAP * 0.62).toFixed(1)}">${proLigne(CAP * 0.62, 0, 0, TEXTE)}</svg></span>` : ''}
    </div>
    <span class="icone">${icone}</span>`;
  document.body.appendChild(el);
  overlay = el;
  // L'animation est posée : l'écran natif peut partir, elle prend le relais sans coupure.
  requestAnimationFrame(() => cacherEcranNatif());
  // Fond CLAIR : icônes de la barre d'état en foncé dès l'ouverture.
  barreEtat(false);
}

/** À appeler quand l'application est affichée : l'écran se dissipe, sans jamais clignoter. */
export function endLaunchAnimation(): void {
  appPrete = true;
  if (cacherAuRendu) {
    cacherAuRendu = false;
    cacherEcranNatif();
    return;
  }
  if (!overlay) return;
  const el = overlay;
  overlay = null;
  const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - startedAt));
  setTimeout(() => {
    el.classList.add('out');
    // Icônes FONCÉES une fois l'application affichée (20 nov. 2026) : le haut de chaque écran (photo
    // floutée claire, barres blanches) passe derrière la barre d'état, sans voile noir, comme mew3id.
    barreEtat(false);
    setTimeout(() => el.remove(), SORTIE_MS + 40);
  }, wait);
}

/** Vrai tant que l'ouverture est à l'écran (la barre d'état doit alors rester claire). */
export function launchVisible(): boolean {
  return !!document.getElementById('sdz-launch') && !document.getElementById('sdz-launch')!.classList.contains('out');
}
