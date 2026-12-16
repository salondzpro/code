/**
 * VOCABULAIRE DES ICÔNES D'ACTION (13 nov. 2026, consigne du propriétaire : « une icône sur chaque
 * bouton, très précise »). UNE action = UNE icône, la même partout : reporter est toujours un
 * calendrier à horloge, annuler un rendez-vous toujours un calendrier barré. On choisit ici, jamais
 * au jugé dans un écran.
 *
 *   <Button icon={ICONE.reporter}>Reporter</Button>
 *
 * Bibliothèque : lucide-react (traits fins, comme le reste de l'application). Si aucune icône ne
 * dit exactement l'action, on en DESSINE une dans le même style (24 × 24, trait 1,6, bouts ronds)
 * et on l'ajoute ici — jamais une icône approximative.
 */
import {
  ScanQrCode,
  Keyboard,
  Flashlight,
  ImageUp,
  CircleArrowDown,
  CircleArrowUp,
  Gift,
  CreditCard,
  Globe,
  MoreHorizontal,
  Navigation,
  Contact,
  RefreshCw,
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  AtSign,
  Ban,
  BellRing,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  CalendarPlus,
  CalendarSearch,
  CalendarX2,
  Check,
  ChevronDown,
  Copy,
  Download,
  CalendarSync,
  IdCard,
  Eye,
  EyeOff,
  Images,
  House,
  KeyRound,
  LogIn,
  Mail,
  MapPin,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Send,
  Share,
  Star,
  Store,
  TimerOff,
  Trash2,
  Undo2,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  X,
  type LucideIcon,
  BadgeCheck,
  FileUp,
  FileX2,
  ReceiptText,
  Settings,
  Clock3,
  BadgePercent,
  HandCoins,
} from 'lucide-react';
import { BulleWhatsApp, CarteFidelite, UsersEchange } from './customIcons';

export const ICONE = {
  // Rendez-vous
  accepter: Check,
  refuser: X,
  confier: UsersEchange,
  terminer: UserCheck,
  absent: UserX,
  reporter: CalendarSync,
  validerReport: CalendarCheck,
  annulerRdv: CalendarX2,
  confirmerRdv: CalendarCheck,
  /** Ouvrir la fiche d'un rendez-vous (après la réservation). */
  voirRdv: CalendarDays,
  annulerRetard: TimerOff,
  garder: Undo2,
  reprendre: CalendarPlus,
  reserver: CalendarPlus,
  fiche: IdCard,
  agenda: CalendarDays,
  autreCreneau: CalendarClock,
  prochaineDispo: CalendarSearch,
  alerter: BellRing,
  fermer: CalendarOff,
  impossible: Ban,
  // Formulaires et fenêtres
  valider: Check,
  enregistrer: Check,
  // Abonnement payé en ligne (Chargily, 26 nov. 2026).
  payer: CreditCard,
  // Essai offert de 3 mois (6 déc. 2026) : l'ouvrir, changer d'offre, revenir au Gratuit.
  essaiOffert: Gift,
  changerOffre: ArrowLeftRight,
  retourGratuit: CircleArrowDown,
  // Mon abonnement (7 déc. 2026) : monter ou descendre d'offre.
  monterOffre: CircleArrowUp,
  descendreOffre: CircleArrowDown,
  modifier: Pencil,
  ajouter: Plus,
  continuer: ArrowRight,
  retour: ArrowLeft,
  fermerFenetre: X,
  non: X,
  oui: Check,
  supprimer: Trash2,
  retablir: Undo2,
  classer: Archive,
  reessayer: RotateCw,
  accueil: House,
  plus: ChevronDown,
  // Partage
  partager: Share,
  /** Installer l'application web du super admin sur l'écran d'accueil (16 déc. 2026). */
  installerAppli: Download,
  copier: Copy,
  apercu: Eye,
  /** Mettre sa page en ligne (publier le salon). */
  publier: Globe,
  photos: Images,
  masquer: EyeOff,
  // Compte et accès
  seConnecter: LogIn,
  creerCompte: UserPlus,
  creerEspace: Store,
  motDePasse: KeyRound,
  recevoirLien: Mail,
  renvoyer: Send,
  envoyer: Send,
  autreAdresse: AtSign,
  retirerMembre: UserMinus,
  ajouterMembre: UserPlus,
  // Place de marché
  explorer: Search,
  lieu: MapPin,
  avis: Star,
  changer: ArrowLeftRight,
  // Versement à la réservation (14 nov. 2026)
  joindreJustificatif: FileUp,
  voirJustificatif: ReceiptText,
  validerVersement: BadgeCheck,
  refuserJustificatif: FileX2,
  // Fiche d'un rendez-vous côté client (16 nov. 2026)
  itineraire: Navigation,
  autresActions: MoreHorizontal,
  voirSalon: Store,
  // Notifications (demande à l'ouverture)
  reglages: Settings,
  plusTard: Clock3,
  // Programme fidélité
  fidelite: CarteFidelite,
  // Carte Wallet de la cliente scannée au comptoir (11 déc. 2026)
  scannerCarte: ScanQrCode,
  saisirNumero: Keyboard,
  lampe: Flashlight,
  photoQr: ImageUp,
  // Promotions et crédit client
  promo: BadgePercent,
  credit: HandCoins,
  // Connexion par numéro (code WhatsApp, 23 nov. 2026)
  codeWhatsApp: BulleWhatsApp,
  // Carnet « Mes contacts » (6 déc. 2026)
  contacts: Contact,
  importerContacts: RefreshCw,
} satisfies Record<string, LucideIcon>;

export type ActionIcone = keyof typeof ICONE;
