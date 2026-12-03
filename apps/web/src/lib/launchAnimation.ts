/**
 * OUVERTURE DE L'APPLICATION MOBILE — FAÇON PLANITY (3 déc. 2026, demande du propriétaire, d'après
 * l'enregistrement d'écran de Planity), Salon DZ comme Salon DZ Pro :
 *   1. fond gris très clair, « SALON DZ » en capitales espacées au centre ;
 *   2. les lettres s'effacent une à une, de la dernière vers la deuxième, et le mot se RESSERRE
 *      sur le « S » ;
 *   3. le « S » pivote et devient le symbole de l'application (carré d'encre, « S » blanc) ;
 *   4. l'écran s'efface : l'application est là.
 *
 * Écrite en HTML et CSS bruts, injectée AVANT React : elle couvre le temps de chargement au lieu de
 * s'y ajouter, et part dès que l'application est prête (après un minimum, pour ne jamais clignoter).
 * Uniquement transform, opacity, filter et la largeur des lettres. Mouvement réduit demandé :
 * le mot reste, sans mouvement. Sans effet sur le site ouvert dans un navigateur.
 */
import { PRO_ONLY } from './flavor';

const FOND = '#f6f6f7';
const TEXTE = '#1d1d20';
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

export function startLaunchAnimation(): void {
  if (overlay) return;
  startedAt = Date.now();
  // « SALON DZ » lettre par lettre : chacune s'efface et le mot se RESSERRE sur le « S » (gardé),
  // de la dernière vers la deuxième — l'œil suit le mot qui se replie vers son initiale.
  const lettres = [...'SALON DZ'];
  const n = lettres.length;
  const spans = lettres
    .map((c, i) =>
      i === 0
        ? '<span class="l k">S</span>'
        : `<span class="l" style="--d:${(0.95 + (n - 1 - i) * 0.075).toFixed(3)}s">${c === ' ' ? '&nbsp;' : c}</span>`,
    )
    .join('');
  const el = document.createElement('div');
  el.id = 'sdz-launch';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <style>
      @font-face{font-family:SdzJak;font-weight:200 800;font-display:block;src:url(/fonts/jakarta-latin.woff2) format('woff2')}
      @font-face{font-family:SdzInter;font-weight:600;font-display:block;src:url(/fonts/inter-600.woff2) format('woff2')}
      #sdz-launch{position:fixed;inset:0;z-index:2147483000;background:${FOND};overflow:hidden;
        display:flex;align-items:center;justify-content:center;
        font-family:SdzJak,Inter,-apple-system,system-ui,sans-serif;-webkit-font-smoothing:antialiased;
        transition:opacity ${SORTIE_MS}ms cubic-bezier(.4,0,.2,1)}
      #sdz-launch .mot{position:relative;display:flex;align-items:center;justify-content:center;perspective:600px;font-family:SdzInter,Inter,-apple-system,system-ui,sans-serif;
        font-size:1.45rem;font-weight:600;line-height:1;color:${TEXTE};white-space:nowrap}
      /* Chaque lettre porte son espacement (au lieu de letter-spacing) : en s'effaçant, elle rend sa
         place, et le mot se resserre vers le centre. */
      #sdz-launch .l{display:inline-block;overflow:hidden;max-width:1.2em;margin-inline-end:.42em;
        animation:sdz-part .42s cubic-bezier(.4,0,.2,1) var(--d,0s) forwards}
      #sdz-launch .l.k{overflow:visible;margin-inline-end:0;animation:sdz-flip-out .26s cubic-bezier(.4,0,1,1) 1.82s forwards;
        backface-visibility:hidden}
      #sdz-launch .pro{position:absolute;left:100%;top:50%;margin:-.55rem 0 0 .6rem;font-size:.62rem;letter-spacing:.18em;
        color:${TEXTE};opacity:.55;animation:sdz-fade-out .3s ease .9s forwards}
      /* Le « S » pivote et devient le symbole de l'application (carré d'encre, « S » blanc). */
      #sdz-launch .icone{position:absolute;left:50%;top:50%;width:3.1rem;height:3.1rem;margin:-1.55rem 0 0 -1.55rem;
        display:grid;place-items:center;border-radius:.85rem;background:${ENCRE};color:#fff;
        font-family:SdzInter,Inter,-apple-system,system-ui,sans-serif;font-size:1.7rem;font-weight:600;letter-spacing:-.04em;
        opacity:0;transform:rotateY(-90deg) scale(.7);backface-visibility:hidden;
        animation:sdz-flip-in .38s cubic-bezier(.2,.8,.2,1) 2.06s forwards}
      #sdz-launch.out{opacity:0}
      @keyframes sdz-part{to{opacity:0;max-width:0;margin-inline-end:0;filter:blur(3px)}}
      @keyframes sdz-flip-out{to{transform:rotateY(90deg);opacity:0}}
      @keyframes sdz-flip-in{to{transform:none;opacity:1}}
      @keyframes sdz-fade-out{to{opacity:0}}
      @media (prefers-reduced-motion:reduce){
        #sdz-launch .l,#sdz-launch .l.k,#sdz-launch .pro{animation:none}
        #sdz-launch .icone{animation:none;opacity:0}
      }
    </style>
    <div class="mot" dir="ltr">${spans}${PRO_ONLY ? '<span class="pro">PRO</span>' : ''}<span class="icone">S</span></div>`;
  document.body.appendChild(el);
  overlay = el;
  // Fond CLAIR : icônes de la barre d'état en foncé dès l'ouverture.
  barreEtat(false);
}

/** À appeler quand l'application est affichée : l'écran se dissipe, sans jamais clignoter. */
export function endLaunchAnimation(): void {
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
