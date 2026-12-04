/**
 * Adaptation du SITE à la coque native (Capacitor). L'application mobile n'est pas une seconde base de
 * code : c'est ce site, embarqué. Ce fichier est le SEUL endroit qui connaît le natif.
 *
 * Principe : on ne modifie pas les écrans. Au démarrage, on REMPLACE les fonctions du navigateur qui ne
 * marchent pas dans une WebView (position, partage) par leurs équivalents natifs, et le reste du code
 * continue d'appeler `navigator.geolocation` ou `navigator.share` sans rien savoir.
 *
 * Les greffons sont importés À LA DEMANDE : un visiteur du site ne télécharge rien de tout cela.
 */
import { Capacitor } from '@capacitor/core';
import { portailDe } from './portail';
import { APPLI } from './flavor';

export const isNative = (): boolean => Capacitor.isNativePlatform();

/** Position : la WebView ne demande pas la permission Android toute seule, le greffon si. */
async function patchGeolocation(): Promise<void> {
  const { Geolocation } = await import('@capacitor/geolocation');
  // Le greffon rend des coordonnées simples ; les écrans n'en lisent que les champs usuels.
  const toPosition = (p: { coords: { latitude: number; longitude: number; accuracy: number }; timestamp: number }): GeolocationPosition =>
    ({ coords: p.coords, timestamp: p.timestamp }) as unknown as GeolocationPosition;
  /**
   * Le CODE compte autant que le message : les écrans s'en servent pour distinguer un refus (plus
   * rien à tenter) d'un relevé qui a expiré (on garde la position précédente et on réessaie). Tout
   * renvoyer en « permission refusée », comme avant, faisait disparaître le point bleu de la carte
   * au premier relevé manqué.
   */
  const toError = (e: unknown): GeolocationPositionError => {
    const message = e instanceof Error ? e.message : String(e ?? 'position indisponible');
    const code = /denied|permission|refus/i.test(message) ? 1 : /timeout|expir|délai/i.test(message) ? 3 : 2;
    return { code, message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError;
  };

  /** `natif` arrive APRÈS coup : le greffon ne rend son identifiant de veille qu'en promesse. */
  const watches = new Map<number, { natif: string | null; annule: boolean }>();
  let nextId = 1;

  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition(ok: PositionCallback, fail?: PositionErrorCallback, opts?: PositionOptions) {
        Geolocation.getCurrentPosition({
          enableHighAccuracy: opts?.enableHighAccuracy ?? false,
          timeout: opts?.timeout ?? 10_000,
        })
          .then((p) => ok(toPosition(p)))
          .catch((e) => fail?.(toError(e)));
      },
      watchPosition(ok: PositionCallback, fail?: PositionErrorCallback, opts?: PositionOptions): number {
        const id = nextId++;
        const veille = { natif: null as string | null, annule: false };
        watches.set(id, veille);
        Geolocation.watchPosition(
          { enableHighAccuracy: opts?.enableHighAccuracy ?? false, timeout: opts?.timeout ?? 20_000 },
          (p, err) => (err || !p ? fail?.(toError(err)) : ok(toPosition(p))),
        )
          .then((watchId) => {
            veille.natif = watchId;
            // `clearWatch` a pu passer AVANT que le greffon ne rende son identifiant : sans ce
            // rattrapage la veille GPS restait allumée pour toujours, et chaque aller-retour sur la
            // carte en empilait une de plus — batterie vidée, et des relevés qui continuaient
            // d'arriver dans un écran démonté.
            if (veille.annule) void Geolocation.clearWatch({ id: watchId }).finally(() => watches.delete(id));
          })
          .catch((err) => {
            watches.delete(id);
            fail?.(toError(err));
          });
        return id;
      },
      clearWatch(id: number) {
        const veille = watches.get(id);
        if (!veille) return;
        veille.annule = true;
        if (veille.natif) {
          void Geolocation.clearWatch({ id: veille.natif });
          watches.delete(id);
        }
      },
    },
  });
}

/** Partage : `navigator.share` n'existe pas dans la WebView Android, le greffon ouvre la feuille système. */
async function patchShare(): Promise<void> {
  const { Share } = await import('@capacitor/share');
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: async (data: ShareData) => {
      await Share.share({ title: data.title, text: data.text, url: data.url });
    },
  });
}

/**
 * Bouton RETOUR d'Android : sans cela il ferme l'application, même au milieu d'une réservation.
 * On rejoue l'historique du routeur ; seule la racine ferme réellement l'application.
 */
async function wireBackButton(): Promise<void> {
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack || window.history.length > 1) window.history.back();
    else void App.exitApp();
  });
}

/**
 * Liens salondz.com ouverts depuis l'extérieur (partage WhatsApp, e-mail) : ils doivent s'ouvrir DANS
 * l'application, sur la bonne page, et non dans le navigateur.
 */
async function wireDeepLinks(navigate: (path: string) => void): Promise<void> {
  const { App } = await import('@capacitor/app');
  let dernier = '';
  const ouvrir = (url: string) => {
    // Le même lien peut arriver deux fois (lancement + événement) : on ne le suit qu'une fois.
    if (!url || url === dernier) return;
    dernier = url;
    // Revenu d'une page ouverte dans le navigateur du système (connexion Google) : on le referme.
    void import('@capacitor/browser').then(({ Browser }) => Browser.close()).catch(() => undefined);
    try {
      const target = new URL(url);
      /**
       * PASSATION depuis le navigateur (`salondz://reprise?d=…`) : la destination complète, jetons
       * de session compris, est encodée dans un seul paramètre. Voir `lib/appHandoff.ts` — une
       * adresse `intent://` porte déjà son propre fragment, le nôtre ne pouvait pas y tenir.
       */
      const reprise = target.searchParams.get('d');
      if (reprise && reprise.startsWith('/')) {
        /**
         * PAGE DE L'AUTRE PORTAIL (26 nov. 2026, vu sur iPhone) : une ANCIENNE application Pro répond
         * encore au lien `salondz://` de l'application cliente — iOS peut donc lui remettre une page
         * cliente (`/salons`, « Page introuvable ») avec la session d'un compte client. On ne la suit
         * pas et on n'utilise pas cette session : l'application ouvre son propre accueil.
         */
        const autre = (APPLI === 'pro' && portailDe(reprise) === 'client') || (APPLI === 'client' && portailDe(reprise) === 'pro');
        return navigate(autre ? (APPLI === 'pro' ? '/pro' : '/') : reprise);
      }
      if (target.protocol === 'https:' || target.protocol === 'http:') navigate(`${target.pathname}${target.search}${target.hash}`);
    } catch {
      /* lien illisible : on reste où l'on est */
    }
  };
  await App.addListener('appUrlOpen', ({ url }) => ouvrir(url));
  /**
   * APPLICATION FERMÉE (21 nov. 2026) : quand c'est le lien qui LANCE l'application (retour de Google,
   * lien d'e-mail), l'événement ci-dessus part avant que la page ne l'écoute — l'application s'ouvrait
   * sur l'accueil, déconnectée. Le lien de lancement est relu ici.
   */
  const lancement = await App.getLaunchUrl().catch(() => undefined);
  // Une seule fois par lien : après un rechargement (mise à jour automatique), le système redonne
  // le même lien de lancement — on ne le rejoue pas.
  const deja = (() => {
    try {
      return sessionStorage.getItem('salondz:lancement');
    } catch {
      return null;
    }
  })();
  if (lancement?.url && lancement.url !== deja && !/^https?:\/\/(localhost|salondz\.com\/?$)/.test(lancement.url)) {
    try {
      sessionStorage.setItem('salondz:lancement', lancement.url);
    } catch {
      /* stockage indisponible */
    }
    ouvrir(lancement.url);
  }
}

/**
 * BORD À BORD (14 nov. 2026, « comme TikTok et Snapchat ») : barre d'état TRANSPARENTE, texte
 * sombre, et l'application dessine dessous. Le fond de chaque écran passe derrière l'heure, le Wi-Fi
 * et la batterie ; ce sont les marges MESURÉES qui écartent les éléments qu'on touche — `--sat` /
 * `--sab` écrites par `MainActivity` sur Android, `env(safe-area-inset-*)` sur iPhone (où la page
 * passe déjà sous la barre d'état). Aucune valeur fixe : encoche, poinçon, barre gestuelle ou trois
 * boutons, chaque appareil donne ses propres marges.
 */
async function setupChrome(): Promise<void> {
  const [{ StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import('@capacitor/status-bar'),
    import('@capacitor/splash-screen'),
  ]);
  // Icônes de la barre d'état FONCÉES (20 nov. 2026) : plus de fondu noir, le haut clair de l'écran
  // (photo floutée, barres blanches) passe derrière la barre d'état, comme mew3id.
  if (!document.getElementById('sdz-launch')) await StatusBar.setStyle({ style: Style.Light }).catch(() => undefined);
  await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined);
  await StatusBar.setBackgroundColor({ color: '#00000000' }).catch(() => undefined);
  // L'écran de démarrage natif est retiré par `launchAnimation.ts` (dès que l'animation le recouvre, ou
  // au premier rendu quand il n'y a pas d'animation). Filet : retiré de toute façon après 8 s.
  window.setTimeout(() => void SplashScreen.hide().catch(() => undefined), 8000);
}

/**
 * ÉCHELLE FIGÉE DANS L'APPLICATION. Une application ne se zoome pas : ni au toucher d'un champ
 * (iOS agrandit la page sous 16 px et la laisse souvent agrandie), ni au pincement, ni au double
 * toucher. Sur le SITE, on laisse le pincement aux personnes qui en ont besoin — c'est la raison
 * pour laquelle ce verrou n'est posé qu'ici et pas dans `index.html`.
 */
function lockViewport(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) return;
  meta.content = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content';
  // iOS ignore `user-scalable=no` depuis iOS 10 : le pincement de la PAGE passe par les événements
  // `gesture*`, propres à WebKit. On les refuse, sauf sur la carte, qui a son propre pincement.
  // (Les versions récentes de l'application bloquent aussi le zoom côté natif ; ceci couvre les
  // installations plus anciennes.)
  const refuser = (e: Event) => {
    if (!(e.target as Element | null)?.closest?.('.leaflet-container')) e.preventDefault();
  };
  for (const type of ['gesturestart', 'gesturechange'] as const) document.addEventListener(type, refuser, { passive: false });
  // Filet (28 oct. 2026) : si la page est restée agrandie après la saisie dans un champ, réécrire
  // la balise viewport force WebKit à revenir à l'échelle 1. Sans effet quand l'échelle est déjà 1.
  const recadrer = () => {
    window.setTimeout(() => {
      if ((window.visualViewport?.scale ?? 1) <= 1.01) return;
      const contenu = meta.content;
      meta.content = `${contenu}, x=1`;
      requestAnimationFrame(() => (meta.content = contenu));
    }, 250);
  };
  document.addEventListener('focusout', recadrer);
  window.visualViewport?.addEventListener('resize', recadrer);
}

/** À appeler une fois au démarrage. Sans effet sur le site ouvert dans un navigateur. */
export async function initNative(navigate: (path: string) => void): Promise<void> {
  if (!isNative()) return;
  document.documentElement.dataset.native = 'true';
  lockViewport();
  await Promise.all([
    patchGeolocation(),
    patchShare(),
    wireBackButton(),
    wireDeepLinks(navigate),
    setupChrome(),
  ]).catch((err) => console.warn('[natif] initialisation partielle', err));
}
