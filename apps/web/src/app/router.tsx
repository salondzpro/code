import { Suspense, lazy, type ComponentType } from 'react';
import { PageLoading } from '@/components/PageLoading';
import { createBrowserRouter, Navigate } from 'react-router';
import {
  ClientLayout,
  ClientPlainLayout,
  PlainLayout,
  ProLayout,
  RequireAuth,
  RequireClient,
  RequirePro,
} from './guards';
import { ScrollToTop } from './ScrollToTop';
import { ErrorBoundary } from '@/pages/ErrorBoundary';
import { APPLI, MARCHE, NATIF, PRO_ONLY } from '@/lib/flavor';
import { NotFound } from '@/pages/NotFound';
import { RootSlug } from '@/pages/client/RootSlug';
import { AppRedirect } from '@/pages/AppRedirect';
// Parcours de connexion (design AUTH 01 → 16)
import { Login } from '@/pages/auth/Login';
import { SignUp } from '@/pages/auth/SignUp';
import { EmailSent } from '@/pages/auth/EmailSent';
import { ForgotPassword, NewPassword } from '@/pages/auth/Password';
import { MagicLink } from '@/pages/auth/MagicLink';
import { WelcomeBack } from '@/pages/auth/WelcomeBack';
import { GoogleRelais } from '@/pages/auth/GoogleRelais';
import { ProfileSetup } from '@/pages/auth/ProfileSetup';
import { Market } from '@/pages/auth/Market';
import { ProWelcome } from '@/pages/pro/Welcome';
import { ProCommencer } from '@/pages/pro/Commencer';
import { ProRejoindre } from '@/pages/pro/Rejoindre';
import { AccesCreer, AccesVous, AccesEmail, AccesEnvoye, AccesMotDePasse, AccesOubli, AccesWhatsApp } from '@/pages/auth/Acces';
import { ClientWelcome } from '@/pages/auth/Welcome';
// Client (design C-H / C-F)
import { Marketplace } from '@/pages/client/Marketplace';
import { SearchLanding } from '@/pages/client/SearchLanding';
import { Localisation } from '@/pages/client/Localisation';
import { CategoryRedirect } from '@/pages/client/CategoryRedirect';
import { Salon } from '@/pages/client/Salon';
import { SalonWorks } from '@/pages/client/SalonWorks';
import { SalonReviews } from '@/pages/client/SalonReviews';
import { SalonServices } from '@/pages/client/SalonServices';
import { ServiceDetail } from '@/pages/client/ServiceDetail';
import { BookingServices } from '@/pages/client/BookingServices';
import { BookingWhen } from '@/pages/client/BookingWhen';
import { BookingDetails } from '@/pages/client/BookingDetails';
import { BookingReview } from '@/pages/client/BookingReview';
import { BookingConfirmed } from '@/pages/client/BookingConfirmed';
import { Bookings } from '@/pages/client/Bookings';
import { BookingDetail } from '@/pages/client/BookingDetail';
import { BookingReschedule } from '@/pages/client/BookingReschedule';
import { Rate } from '@/pages/client/Rate';
import { Favorites } from '@/pages/client/Favorites';
import { Loyalty } from '@/pages/client/Loyalty';
import { Profile } from '@/pages/client/Profile';
import { Settings } from '@/pages/client/Settings';
import { AccountInfo } from '@/pages/client/AccountInfo';
import { MesContacts } from '@/pages/MesContacts';
import { AccountNotifications } from '@/pages/AccountNotifications';
// Pro (design PRO-F 01 → 26)


/**
 * Page chargée à la demande : l'espace pro, l'inscription pro, la carte et les pages légales ne font
 * pas partie du premier chargement d'une cliente (4G). Le nom exporté est résolu à l'ouverture.
 */
function lazyNamed(loader: () => Promise<Record<string, unknown>>, name: string) {
  const Lazy = lazy(async () => ({ default: (await loader())[name] as ComponentType<Record<string, unknown>> }));
  return function LazyPage(props: Record<string, unknown>) {
    return (
      <Suspense fallback={<PageLoading />}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}
const MapView = lazyNamed(() => import('@/pages/client/MapView'), 'MapView');
const Home = lazyNamed(() => import('@/pages/Home'), 'Home');
const ProSite = lazyNamed(() => import('@/pages/ProSite'), 'ProSite');
const Help = lazyNamed(() => import('@/pages/Legal'), 'Help');
const LegalNotice = lazyNamed(() => import('@/pages/Legal'), 'LegalNotice');
const Privacy = lazyNamed(() => import('@/pages/Legal'), 'Privacy');
const Terms = lazyNamed(() => import('@/pages/Legal'), 'Terms');
const DeleteAccount = lazyNamed(() => import('@/pages/Legal'), 'DeleteAccount');
const Step1Market = lazyNamed(() => import('@/pages/pro/onboarding/Step1Market'), 'Step1Market');
const Step4Address = lazyNamed(() => import('@/pages/pro/onboarding/Step4Address'), 'Step4Address');
const Step6Service = lazyNamed(() => import('@/pages/pro/onboarding/Step6Service'), 'Step6Service');
const Step7ServicePhotos = lazyNamed(() => import('@/pages/pro/onboarding/Step7ServicePhotos'), 'Step7ServicePhotos');
const Step8Works = lazyNamed(() => import('@/pages/pro/onboarding/Step8Works'), 'Step8Works');
const Step9Hours = lazyNamed(() => import('@/pages/pro/onboarding/Step9Hours'), 'Step9Hours');
const ProDeposit = lazyNamed(() => import('@/pages/pro/ProDeposit'), 'ProDeposit');
const ProLoyalty = lazyNamed(() => import('@/pages/pro/ProLoyalty'), 'ProLoyalty');
const EmailLink = lazyNamed(() => import('@/pages/auth/EmailLink'), 'EmailLink');
const ProPlan = lazyNamed(() => import('@/pages/pro/ProPlan'), 'ProPlan');
const AdminPlans = lazyNamed(() => import('@/pages/admin/AdminPlans'), 'AdminPlans');
const AdminMarketing = lazyNamed(() => import('@/pages/admin/AdminMarketing'), 'AdminMarketing');
const AdminAudience = lazyNamed(() => import('@/pages/admin/AdminAudience'), 'AdminAudience');
const AdminMoteur = lazyNamed(() => import('@/pages/admin/AdminMoteur'), 'AdminMoteur');
const ProPromos = lazyNamed(() => import('@/pages/pro/ProPromos'), 'ProPromos');
const ProMarketing = lazyNamed(() => import('@/pages/pro/ProMarketing'), 'ProMarketing');
const ProAide = lazyNamed(() => import('@/pages/pro/ProAide'), 'ProAide');
const ProGagner = lazyNamed(() => import('@/pages/pro/ProGagner'), 'ProGagner');
const ProCredits = lazyNamed(() => import('@/pages/pro/ProCredits'), 'ProCredits');
const StepServices = lazyNamed(() => import('@/pages/pro/onboarding/StepServices'), 'StepServices');
const EnLigne = lazyNamed(() => import('@/pages/pro/onboarding/EnLigne'), 'EnLigne');
const Step10Availability = lazyNamed(() => import('@/pages/pro/onboarding/Step10Availability'), 'Step10Availability');
const ProPhotos = lazyNamed(() => import('@/pages/pro/Photos'), 'ProPhotos');
const ProQr = lazyNamed(() => import('@/pages/pro/Link'), 'ProQr');
const ProHome = lazyNamed(() => import('@/pages/pro/Home'), 'ProHome');
const Revenue = lazyNamed(() => import('@/pages/pro/Revenue'), 'Revenue');
const AgendaCal = lazyNamed(() => import('@/pages/pro/AgendaCal'), 'AgendaCal');
const Clients = lazyNamed(() => import('@/pages/pro/Clients'), 'Clients');
const ClientDetail = lazyNamed(() => import('@/pages/pro/ClientDetail'), 'ClientDetail');
const CarteScan = lazyNamed(() => import('@/pages/CarteScan'), 'CarteScan');
const ProServices = lazyNamed(() => import('@/pages/pro/ProServices'), 'ProServices');
const ProCategories = lazyNamed(() => import('@/pages/pro/ProCategories'), 'ProCategories');
const ProReviews = lazyNamed(() => import('@/pages/pro/ProReviews'), 'ProReviews');
const Parametres = lazyNamed(() => import('@/pages/pro/Parametres'), 'Parametres');
const MonSalon = lazyNamed(() => import('@/pages/pro/MonSalon'), 'MonSalon');
const ProReseaux = lazyNamed(() => import('@/pages/pro/ProReseaux'), 'ProReseaux');
const MaPage = lazyNamed(() => import('@/pages/pro/MaPage'), 'MaPage');
const ProSpecialties = lazyNamed(() => import('@/pages/pro/ProSpecialties'), 'ProSpecialties');
const ProAccount = lazyNamed(() => import('@/pages/pro/ProAccount'), 'ProAccount');
const ProBookingDetail = lazyNamed(() => import('@/pages/pro/ProBookingDetail'), 'ProBookingDetail');
const ProBookingReschedule = lazyNamed(() => import('@/pages/pro/ProBookingDetail'), 'ProBookingReschedule');
const ProBookingNew = lazyNamed(() => import('@/pages/pro/ProBookingNew'), 'ProBookingNew');
const Team = lazyNamed(() => import('@/pages/pro/Team'), 'Team');
const TeamNew = lazyNamed(() => import('@/pages/pro/TeamNew'), 'TeamNew');
const TeamMember = lazyNamed(() => import('@/pages/pro/TeamMember'), 'TeamMember');
const TeamMemberHours = lazyNamed(() => import('@/pages/pro/TeamMember'), 'TeamMemberHours');
const TeamMemberServices = lazyNamed(() => import('@/pages/pro/TeamMember'), 'TeamMemberServices');
const Closures = lazyNamed(() => import('@/pages/pro/Closures'), 'Closures');
const Requests = lazyNamed(() => import('@/pages/pro/Requests'), 'Requests');
// Administration de la place de marché (`docs/ADMIN.md`). Chargée à la demande : une poignée de
// personnes l'ouvrent, elle n'a rien à faire dans le premier chargement d'une cliente en 4G.
const AdminLayout = lazyNamed(() => import('@/pages/admin/AdminShell'), 'AdminLayout');
const AdminLogin = lazyNamed(() => import('@/pages/admin/AdminLogin'), 'AdminLogin');
const AdminOverview = lazyNamed(() => import('@/pages/admin/AdminOverview'), 'AdminOverview');
const AdminSalons = lazyNamed(() => import('@/pages/admin/AdminSalons'), 'AdminSalons');
const AdminSalon = lazyNamed(() => import('@/pages/admin/AdminSalon'), 'AdminSalon');
const AdminProfiles = lazyNamed(() => import('@/pages/admin/AdminProfiles'), 'AdminProfiles');
const AdminProfile = lazyNamed(() => import('@/pages/admin/AdminProfiles'), 'AdminProfile');
const Reminders = lazyNamed(() => import('@/pages/pro/Reminders'), 'Reminders');
const AdminBookings = lazyNamed(() => import('@/pages/admin/AdminBookings'), 'AdminBookings');
const AdminAudit = lazyNamed(() => import('@/pages/admin/AdminBookings'), 'AdminAudit');
const AdminReports = lazyNamed(() => import('@/pages/admin/AdminReports'), 'AdminReports');
const AdminLabels = lazyNamed(() => import('@/pages/admin/AdminLabels'), 'AdminLabels');
const AdminTheme = lazyNamed(() => import('@/pages/admin/AdminTheme'), 'AdminTheme');
const AdminNews = lazyNamed(() => import('@/pages/admin/AdminNews'), 'AdminNews');
const AdminCampaigns = lazyNamed(() => import('@/pages/admin/AdminCampaigns'), 'AdminCampaigns');
const AdminHealth = lazyNamed(() => import('@/pages/admin/AdminHealth'), 'AdminHealth');
const AdminTeam = lazyNamed(() => import('@/pages/admin/AdminTeam'), 'AdminTeam');
const AdminFraude = lazyNamed(() => import('@/pages/admin/AdminFraude'), 'AdminFraude');
const AdminFinances = lazyNamed(() => import('@/pages/admin/AdminFinances'), 'AdminFinances');
const AdminPubs = lazyNamed(() => import('@/pages/admin/AdminPubs'), 'AdminPubs');
const AdminFlyers = lazyNamed(() => import('@/pages/admin/AdminFlyers'), 'AdminFlyers');
const Terrain = lazyNamed(() => import('@/pages/Terrain'), 'Terrain');
const AdminUgc = lazyNamed(() => import('@/pages/admin/AdminUgc'), 'AdminUgc');

/**
 * Routes CLIENT. Dans la variante professionnelle (`VITE_APP_FLAVOR=pro`) elles ne sont pas
 * montées du tout : l'espace client n'existe pas dans ce bundle, aucune adresse tapée à la main
 * ne peut y mener, et le code correspondant n'est même pas livré.
 */
const routesClient = PRO_ONLY
  ? [{ path: '/', element: <Navigate to="/pro" replace /> }]
  : [
      {
        element: <RequireClient />,
        children: [
          {
            element: <ClientLayout />,
            children: [
              // La place de marché : `/salons` partout, et aussi la racine DANS L'APPLICATION. Sur le
              // site, la racine est la page de présentation (14 nov. 2026) — voir `MARCHE` (`lib/flavor.ts`).
              { path: '/salons', element: <Marketplace /> },
              ...(NATIF ? [{ path: '/', element: <Marketplace /> }] : []),
              { path: '/categorie/:category', element: <CategoryRedirect /> },
              { path: '/rendez-vous', element: <Bookings /> },
              { path: '/favoris', element: <Favorites /> },
              { path: '/fidelite', element: <Loyalty /> },
              { path: '/profil', element: <Profile /> },
              { path: '/reglages', element: <Settings /> },
              { path: '/compte/informations', element: <AccountInfo /> },
              { path: '/compte/contacts', element: <MesContacts backTo="/reglages" /> },
              { path: '/notifications', element: <AccountNotifications /> },
            ],
          },
          { path: '/carte', element: <MapView /> },
          // ENTRÉE (9 déc. 2026) : client ou professionnel, puis Femme / Homme et position — plein écran.
          { path: '/recherche', element: <SearchLanding /> },
          {
            element: <ClientPlainLayout />,
            children: [
              { path: '/localisation', element: <Localisation /> },
              { path: '/rendez-vous/:id', element: <BookingDetail /> },
              { path: '/rendez-vous/:id/confirme', element: <BookingConfirmed /> },
              { path: '/rendez-vous/:id/reporter', element: <BookingReschedule /> },
              { path: '/rendez-vous/:id/noter', element: <Rate /> },
              { path: '/s/:slug/reserver/coordonnees', element: <BookingDetails /> },
              { path: '/s/:slug/reserver/recap', element: <BookingReview /> },
            ],
          },
        ],
      },
    ];

/**
 * Pages de salon et parcours de RÉSERVATION : publiques sur le site, retirées de la variante pro —
 * un professionnel n'y réserve pas. Les pages LÉGALES restent : les boutiques les exigent.
 */
const routesPubliques = [
  { path: '/cgu', element: <Terms /> },
  { path: '/confidentialite', element: <Privacy /> },
  { path: '/mentions-legales', element: <LegalNotice /> },
  { path: '/aide', element: <Help /> },
  { path: '/supprimer', element: <DeleteAccount /> },
  ...(PRO_ONLY
    ? []
    : [
        { path: '/s/:slug', element: <Salon /> },
        { path: '/s/:slug/realisations', element: <SalonWorks /> },
        { path: '/s/:slug/avis', element: <SalonReviews /> },
        { path: '/s/:slug/prestations', element: <BookingServices /> },
        { path: '/s/:slug/catalogue', element: <SalonServices /> },
        { path: '/s/:slug/prestation/:serviceId', element: <ServiceDetail /> },
        { path: '/s/:slug/reserver/quand', element: <BookingWhen /> },
        { path: '/s/:slug/reserver', element: <BookingServices /> },
      ]),
];

export const router = createBrowserRouter([
  {
    errorElement: <ErrorBoundary />,
    // Chaque page s'ouvre en haut : le navigateur restaurerait sinon la position de la precedente.
    element: <ScrollToTop />,
    children: [
      // ---- Connexion (sans barre d'onglets) ----
      {
        element: <PlainLayout />,
        children: [
          // Ex-« Intro » + « Bienvenue » : un visiteur non connecté n'a rien d'autre à faire que se
          // connecter, autant l'y amener directement plutôt que deux écrans intermédiaires.
          { path: '/intro', element: APPLI === 'pro' ? <Navigate to="/pro/bienvenue" replace /> : <ClientWelcome /> },
          { path: '/bienvenue', element: <Navigate to="/intro" replace /> },
          { path: '/connexion', element: <Login /> },
          { path: '/inscription', element: <SignUp /> },
          { path: '/connexion/envoye', element: <EmailSent /> },
          { path: '/connexion/oubli', element: <ForgotPassword /> },
          { path: '/connexion/lien', element: <MagicLink /> },
          { path: '/connexion/mot-de-passe', element: <NewPassword /> },
          { path: '/connexion/retour', element: <WelcomeBack /> },
          // Google depuis un navigateur intégré (Instagram…) : relais rouvert dans Safari / Chrome.
          { path: '/professionnels/connexion/google', element: <GoogleRelais /> },
          // Retour de Google / Apple lancé SUR LE SITE (`RETOUR_WEB`, lib/oauth.ts) : adresse qu'aucune
          // application ne réclame, la connexion reste sur le site (26 nov. 2026).
          { path: '/professionnels/connexion', element: <WelcomeBack /> },
          // LIENS D'E-MAIL (20 nov. 2026) : adresses réclamées par l'application concernée, qui s'ouvre
          // directement ; dans un navigateur, la page passe la main à l'application (`EmailLink`).
          ...(APPLI === 'client' ? [] : [{ path: '/pro/lien', element: <EmailLink /> }]),
          ...(APPLI === 'pro' ? [] : [{ path: '/rendez-vous/lien', element: <EmailLink /> }]),
          // SÉPARATION STRICTE (16 nov. 2026) : l'application CLIENT n'a pas la porte pro, l'application
          // PRO n'a pas la porte client — une adresse de l'autre portail ramène à la sienne. Le site
          // garde les deux.
          ...(APPLI === 'client'
            ? []
            : [
                { path: '/pro/bienvenue', element: <ProWelcome /> },
                { path: '/pro/commencer', element: <ProCommencer /> },
                // Arrivée des pubs pros (17 déc. 2026) : un écran, un bouton vers la création du compte.
                { path: '/pro/rejoindre', element: <ProRejoindre /> },
                // Accès professionnel en un seul chemin, l'e-mail d'abord (13 nov. 2026).
                { path: '/pro/acces', element: <AccesEmail /> },
                { path: '/pro/acces/mot-de-passe', element: <AccesMotDePasse /> },
                { path: '/pro/acces/creer', element: <AccesCreer /> },
                { path: '/pro/acces/envoye', element: <AccesEnvoye /> },
                { path: '/pro/acces/oubli', element: <AccesOubli /> },
                { path: '/pro/acces/whatsapp', element: <AccesWhatsApp /> },
              ]),
          ...(APPLI === 'pro'
            ? [
                { path: '/acces/*', element: <Navigate to="/pro/acces" replace /> },
                { path: '/acces', element: <Navigate to="/pro/acces" replace /> },
              ]
            : [
                // Accès client : le même parcours, l'e-mail d'abord (14 nov. 2026).
                { path: '/acces', element: <AccesEmail /> },
                { path: '/acces/mot-de-passe', element: <AccesMotDePasse /> },
                { path: '/acces/creer', element: <AccesCreer /> },
                { path: '/acces/vous', element: <AccesVous /> },
                { path: '/acces/envoye', element: <AccesEnvoye /> },
                { path: '/acces/oubli', element: <AccesOubli /> },
                { path: '/acces/whatsapp', element: <AccesWhatsApp /> },
              ]),
          {
            element: <RequireAuth />,
            children: [
              { path: '/profil/creer', element: <ProfileSetup /> },
              ...(PRO_ONLY ? [] : [{ path: '/marche', element: <Market /> }]),
            ],
          },
        ],
      },
      ...(PRO_ONLY
        ? []
        : [
            // Présentation du site : hors de l'application client, qui s'ouvre sur la place de marché
            // (la page renvoie vers l'espace pro, absent de cette application).
            { path: '/home', element: APPLI === 'client' ? <Navigate to={MARCHE} replace /> : <Home /> },
            // Sur le site, salondz.com EST la page de présentation (14 nov. 2026).
            ...(NATIF ? [] : [{ path: '/', element: <SearchLanding site /> }]),
            // Page d'accueil du site PROFESSIONNEL : sur le web, `/pro/bienvenue` y mène (14 nov. 2026).
            // Absente de l'application client (séparation stricte).
            ...(APPLI === 'client' ? [] : [{ path: '/professionnels', element: <ProSite /> }]),
          ]),
      ...routesClient,
      // ---- Pages légales (et pages salon hors variante pro) ----
      { element: PRO_ONLY ? <PlainLayout /> : <ClientPlainLayout />, children: routesPubliques },
      // ---- Espace pro ---- (absent de l'application client : toute adresse /pro y ramène à l'accueil)
      APPLI === 'client'
        ? { path: '/pro/*', element: <Navigate to={MARCHE} replace /> }
        : {
        path: '/pro',
        element: <RequirePro />,
        children: [
          {
            element: <PlainLayout />,
            children: [
              { path: 'onboarding', element: <Step1Market /> },
              { path: 'onboarding/1', element: <Step1Market /> },
              // Inscription en 3 écrans (15 nov. 2026) : le nom est sur l'écran 1, les photos se règlent ensuite.
              { path: 'onboarding/2', element: <Navigate to="/pro/onboarding/1" replace /> },
              { path: 'onboarding/3', element: <Navigate to="/pro/onboarding/4" replace /> },
              { path: 'onboarding/prestations', element: <StepServices /> },
              // Fin d'inscription façon Uber Eats (9 déc. 2026) : salon en ligne, puis l'application.
              { path: 'en-ligne', element: <EnLigne /> },
              { path: 'onboarding/4', element: <Step4Address /> },
              { path: 'onboarding/5', element: <Navigate to="/pro/onboarding/6" replace /> },
              { path: 'onboarding/6', element: <Step6Service /> },
              { path: 'onboarding/6/:serviceId', element: <Step6Service /> },
              { path: 'onboarding/7/:serviceId', element: <Step7ServicePhotos /> },
              // Anciennes étapes 8 à 10 et « publier » : l'inscription tient en 3 écrans (15 nov. 2026).
              { path: 'onboarding/8', element: <Navigate to="/pro" replace /> },
              { path: 'onboarding/9', element: <Navigate to="/pro" replace /> },
              { path: 'onboarding/10', element: <Navigate to="/pro" replace /> },
              { path: 'onboarding/publier', element: <Navigate to="/pro" replace /> },
            ],
          },
          {
            element: <ProLayout />,
            children: [
              { index: true, element: <ProHome /> },
              // Réglages et fiches (29 oct. 2026) : DANS la coque pro, comme le reste de l'espace. Ils
              // vivaient sous `PlainLayout` (celui de l'inscription) : sur ordinateur, ils s'ouvraient
              // sans le rail ni l'en-tête, comme si l'on avait quitté l'espace pro. Seules les étapes
              // d'inscription restent à part, volontairement concentrées.
              // « Ma page » (lien, QR, règles) supprimée le 19 nov. 2026 : elle recopiait l'accueil et les règles.
              { path: 'lien', element: <Navigate to="/pro/ma-page" replace /> },
              { path: 'qr', element: <ProQr /> },
              { path: 'profil/horaires', element: <Step9Hours settings /> },
              { path: 'profil/regles', element: <Step10Availability /> },
              { path: 'profil/versement', element: <ProDeposit /> },
              { path: 'profil/fidelite', element: <ProLoyalty /> },
              { path: 'abonnement', element: <ProPlan /> },
              { path: 'promotions', element: <ProPromos /> },
              { path: 'marketing', element: <ProMarketing /> },
              { path: 'aide', element: <ProAide /> },
              { path: 'gagner', element: <ProGagner /> },
              { path: 'credits', element: <ProCredits /> },
              { path: 'rendez-vous/nouveau', element: <ProBookingNew /> },
              { path: 'rendez-vous/:id', element: <ProBookingDetail /> },
              { path: 'rendez-vous/:id/reporter', element: <ProBookingReschedule /> },
              { path: 'salon', element: <Step4Address settings /> },
              { path: 'photos', element: <ProPhotos /> },
              { path: 'blocages', element: <Closures /> },
              { path: 'services', element: <Navigate to="/pro/catalogue" replace /> },
              { path: 'realisations', element: <Navigate to="/pro/photos?onglet=realisations" replace /> },
              { path: 'agenda', element: <AgendaCal /> },
              { path: 'chiffre-affaires', element: <Revenue /> },
              { path: 'rappels', element: <Reminders /> },
              { path: 'clients', element: <Clients /> },
              { path: 'clients/:key', element: <ClientDetail /> },
              { path: 'equipe', element: <Team /> },
              { path: 'equipe/nouveau', element: <TeamNew /> },
              { path: 'equipe/:id', element: <TeamMember /> },
              { path: 'equipe/:id/prestations', element: <TeamMemberServices /> },
              { path: 'equipe/:id/horaires', element: <TeamMemberHours /> },
              { path: 'prestations', element: <Navigate to="/pro/catalogue" replace /> },
              { path: 'catalogue', element: <ProServices /> },
              { path: 'categories', element: <ProCategories /> },
              { path: 'avis', element: <ProReviews /> },
              { path: 'reservations', element: <Requests /> },
              { path: 'profil', element: <Navigate to="/pro/parametres" replace /> },
              { path: 'parametres', element: <Parametres /> },
              { path: 'mon-salon', element: <MonSalon /> },
              { path: 'reseaux', element: <ProReseaux /> },
              { path: 'ma-page', element: <MaPage /> },
              { path: 'reglages/rendez-vous', element: <Navigate to="/pro/profil/regles" replace /> },
              { path: 'specialites', element: <ProSpecialties /> },
              { path: 'compte', element: <ProAccount /> },
              { path: 'compte/informations', element: <AccountInfo backTo="/pro/compte" /> },
              { path: 'contacts', element: <MesContacts backTo="/pro/parametres" pro /> },
              { path: 'notifications', element: <AccountNotifications /> },
            ],
          },
        ],
      },
      // ---- Administration de la place de marché ----
      // Le garde est SERVEUR (`requireAdmin`) : `AdminLayout` ne fait que renvoyer à l'accueil, sans
      // message, quand l'API répond 403. Une adresse devinée ne donne donc rien.
      { path: '/admin/connexion', element: <AdminLogin /> },
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <AdminOverview /> },
          { path: 'salons', element: <AdminSalons /> },
          { path: 'salons/:id', element: <AdminSalon /> },
          { path: 'comptes', element: <AdminProfiles /> },
          { path: 'comptes/:id', element: <AdminProfile /> },
          { path: 'rendez-vous', element: <AdminBookings /> },
          { path: 'signalements', element: <AdminReports /> },
          { path: 'etiquettes', element: <AdminLabels /> },
          { path: 'theme', element: <AdminTheme /> },
          { path: 'conseils', element: <AdminNews /> },
          { path: 'notifications', element: <AdminCampaigns /> },
          { path: 'abonnements', element: <AdminPlans /> },
          { path: 'finances', element: <AdminFinances /> },
          { path: 'pubs', element: <AdminPubs /> },
          { path: 'flyers', element: <AdminFlyers /> },
          { path: 'marketing', element: <AdminMarketing /> },
          { path: 'ugc', element: <AdminUgc /> },
          { path: 'statistiques', element: <AdminAudience /> },
          { path: 'moteur', element: <AdminMoteur /> },
          { path: 'sante', element: <AdminHealth /> },
          { path: 'equipe', element: <AdminTeam /> },
          { path: 'fraude', element: <AdminFraude /> },
          { path: 'journal', element: <AdminAudit /> },
        ],
      },
      // QR code des cartes Wallet : scanné par le pro → fiche de la cliente (11 déc. 2026).
      { path: '/carte/:serial', element: <CarteScan /> },
      { path: '/terrain/:jeton', element: <Terrain /> },
      // Lien court des étiquettes : `salondz.com/<slug>` → page du salon (`/s/<slug>`).
      ...(PRO_ONLY ? [] : [{ path: '/app', element: <AppRedirect /> }, { path: '/telecharger', element: <AppRedirect /> }, { path: '/:slug', element: <RootSlug /> }]),
      { path: '*', element: <NotFound /> },
    ],
  },
]);
