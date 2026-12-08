/** Données communes des pages légales, dans toutes les langues (identité de l'éditeur, contacts). */
export const UPDATED = '14 novembre 2026';
export const UPDATED_AR = '14 نوفمبر 2026';
export const UPDATED_EN = '14 November 2026';
export const SUPPORT = 'support@salondz.com';
export const CONTACT = 'contact@salondz.com';
export const PRO_MAIL = 'pro@salondz.com';

/**
 * Identité de l'éditeur : entrepreneur individuel inscrit au Registre national des entreprises (attestation
 * RNE du 8 déc. 2026). Adresse = siège de l'entreprise (domiciliation). Passeport et date de naissance ne
 * figurent pas ici.
 */
export const EDITOR = {
  name: 'Salon DZ',
  owner: 'Toufik Ihedadene',
  legal: 'Toufik Ihedadene, entrepreneur individuel',
  legalAr: 'Toufik Ihedadene، تاجر فردي (Entrepreneur individuel)',
  legalEn: 'Toufik Ihedadene, sole trader (entrepreneur individuel)',
  registrationLabel: 'SIREN (Registre national des entreprises)',
  registrationNumber: '999 253 453',
  address: '8 rue de la République, 13001 Marseille, France (bureau 3)',
  addressAr: '8 شارع الجمهورية، 13001 مرسيليا، فرنسا (المكتب 3)',
  addressEn: '8 rue de la République, 13001 Marseille, France (office 3)',
};

export const Mailto = ({ to }: { to: string }) => (
  <a href={`mailto:${to}`} dir="ltr">
    {to}
  </a>
);
