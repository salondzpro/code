import './styles/index.css';
import './styles/planity.css';
import './styles/claude.css';
import './styles/portes.css';
import { env } from './lib/env';
import { startUpdateCheck } from './lib/updateCheck';
import { getLocale, loadDictionary } from './i18n';

if (env.sentryDsn) {
  // Chargé à la demande : ne pèse pas sur le bundle initial
  void import('@sentry/react').then((Sentry) => {
    Sentry.init({
      dsn: env.sentryDsn,
      environment: env.isDev ? 'development' : 'production',
      tracesSampleRate: 0.05,
    });
  });
}

// L'ancienne adresse Render reste servie, mais tout le monde bascule sur le domaine officiel : liens
// partagés, QR, e-mails et sessions ne vivent qu'à un seul endroit.
if (!env.isDev && /\.onrender\.com$/.test(window.location.hostname)) {
  window.location.replace(env.siteUrl + window.location.pathname + window.location.search + window.location.hash);
}

// Sur l'adresse dédiée du portail, la racine EST l'administration : `admin.salondz.com` ouvre le
// tableau de bord, pas la place de marché. On réécrit le chemin avant que le routeur ne démarre —
// pas de rechargement, donc pas d'aller-retour visible. Les autres chemins sont laissés tels quels :
// un lien profond (une fiche, le journal) doit continuer de s'ouvrir là où il pointe.
if (env.adminHost && window.location.pathname === '/') {
  window.history.replaceState(null, '', '/admin' + window.location.search + window.location.hash);
}

startUpdateCheck();
void import('./lib/keyboard').then((m) => m.watchKeyboard());

// Ordre voulu : dictionnaire de la langue courante (rien en français), PUIS le code de l'application,
// dont certains modules traduisent au chargement. Le rendu vient en dernier.
// Application mobile : le logo s'affiche PENDANT le chargement, pas après — il masque l'attente au
// lieu de s'y ajouter. La coque injecte `window.Capacitor` avant le code de l'application, ce qui
// évite d'importer le paquet ici : son chargement coûterait justement ce qu'on cherche à masquer.
const inNativeShell = Boolean((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

/**
 * PASSATION À L'APPLICATION, avant tout le reste. Un lien d'e-mail atterrit dans le navigateur ;
 * si l'application est installée sur ce téléphone, c'est elle qui doit recevoir la session — sinon
 * la personne est connectée d'un côté et pas de l'autre, et l'application ne sert plus à rien.
 * Appelé ICI parce que Supabase efface le fragment dès qu'il l'a lu, et les jetons avec.
 */
if (!inNativeShell) void import('./lib/appHandoff').then((m) => m.handOffToApp());
// Lien de campagne (`?src=tiktok&c=…`) : retenu pour compter l'inscription qui suivra (23 nov. 2026).
void import('./lib/acquisition').then((m) => m.retenirProvenance());
if (inNativeShell) void import('./lib/launchAnimation').then((m) => m.startLaunchAnimation());
// Applications embarquées : cherche et télécharge la dernière version du site dès l'ouverture
// (`lib/liveUpdate.ts`), pendant l'animation, au lieu d'attendre la fin de l'initialisation.
if (inNativeShell) void import('./lib/liveUpdate').then((m) => m.initLiveUpdate()).catch(() => undefined);
// Appareils déconnectés hors réseau : les faire oublier des notifications dès que le réseau est là
// (`lib/pushOubli.ts`, 4 déc. 2026). Au démarrage puis à chaque retour du réseau.
{
  const oublier = () =>
    void Promise.all([import('./lib/pushOubli'), import('./lib/api')])
      .then(([o, { api }]) => o.oublierEnAttente(api))
      .catch(() => undefined);
  setTimeout(oublier, 3000);
  window.addEventListener('online', oublier);
}

void loadDictionary(getLocale())
  .catch(() => undefined)
  .then(() => import('./app/boot'))
  .then((m) => m.render())
  .then(async () => {
    // L'interface est rendue : la version en cours est bonne, on la garde (voir `confirmBundleReady`).
    if (inNativeShell) void import('./lib/liveUpdate').then((m) => m.confirmBundleReady()).catch(() => undefined);
    if (inNativeShell) void import('./lib/launchAnimation').then((m) => m.endLaunchAnimation());
    // Coque native (application mobile) : position, partage, bouton retour, liens profonds, barre d'état.
    // Sans effet — et sans téléchargement — pour un visiteur du site.
    const { isNative, initNative } = await import('./lib/native');
    if (!isNative()) return;
    const { router } = await import('./app/router');
    const go = (path: string) => void router.navigate(path);
    await initNative(go);
    // Rechargé par une mise à jour juste après le toucher d'une notification : on rouvre son écran.
    const { reprendreEcran } = await import('./lib/reprise');
    reprendreEcran(go);
    const { wireNativePushTaps } = await import('./lib/nativePush');
    await wireNativePushTaps(go);
  });
