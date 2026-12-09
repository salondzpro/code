/**
 * Logos que les Algériens reconnaissent d'un coup d'œil (10 déc. 2026, demande du propriétaire) :
 * BaridiMob (CCP d'Algérie Poste) pour le versement. Icône OFFICIELLE de l'application, prise sur sa
 * fiche App Store (éditeur : Algérie Poste, API publique d'Apple) — `public/marques/baridimob.webp`.
 * Jamais redessinée. WhatsApp et Instagram : glyphes officiels de `BrandIcons.tsx`.
 */
export function BaridiMobLogo({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="/marques/baridimob.webp"
      alt="BaridiMob"
      width={size}
      height={size}
      className={`marque-bm ${className}`}
      style={{ width: size, height: size, borderRadius: size * 0.24 }}
      decoding="async"
      draggable={false}
    />
  );
}
