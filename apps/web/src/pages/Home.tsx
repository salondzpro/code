/**
 * `/home` — SITE DES CLIENTES, DANS L'ERGONOMIE DE L'APPLICATION (10 déc. 2026, demande du propriétaire :
 * « uniformise, inspire-toi de Salon DZ applicative »). Remplace la page du 8 déc.
 *
 * Même colonne et mêmes briques que l'entrée de l'application (`SiteApp.tsx`, `.ch-*`) : photo de
 * l'onglerie avec « Rendez-vous confirmé », titre Lora, carte encre « Trouver un salon » (entrée de
 * l'application : Femme / Homme puis la place de marché), carte blanche vers l'application. Puis les
 * métiers en tuiles photo (celles de « Vous êtes… »), FEMMES d'abord, l'onglerie en tête, et la porte
 * des professionnels.
 */
import { Search, Smartphone, Store } from 'lucide-react';
import { SiteCarte, SiteEcran, SitePhoto, SiteTitre } from '@/components/SiteApp';
import { I } from '@/components/ui';
import { t } from '@/i18n';
import { Link } from 'react-router';

const FEMMES = [
  { nom: 'Ongles', q: 'ongles', photo: 'ongles' },
  { nom: 'Nail art', q: 'nail art', photo: 'nail-art' },
  { nom: 'Coiffure', q: 'coiffure', photo: 'coiffure' },
  { nom: 'Cils', q: 'cils', photo: 'cils' },
  { nom: 'Sourcils', q: 'sourcils', photo: 'sourcils' },
  { nom: 'Soins du visage', q: 'soin visage', photo: 'soin-visage' },
  { nom: 'Maquillage', q: 'maquillage', photo: 'maquillage' },
  { nom: 'Henné', q: 'henné', photo: 'henne' },
];
const HOMMES = [
  { nom: 'Coupe', q: 'coupe', photo: 'h-salon' },
  { nom: 'Barbe', q: 'barbe', photo: 'h-barbe' },
];

function Tuiles({ marche, liste }: { marche: 'women' | 'men'; liste: typeof FEMMES }) {
  return (
    <div className="sa-tuiles">
      {liste.map((m) => (
        <Link key={m.nom} className="ch-g" to={`/salons?market=${marche}&q=${encodeURIComponent(m.q)}`}>
          <img className="ch-g-ph" src={`/site/${m.photo}.webp`} alt="" loading="lazy" />
          <span className="ch-g-l">{t(m.nom)}</span>
        </Link>
      ))}
    </div>
  );
}

export function Home() {
  return (
    <SiteEcran connexion="/acces">
      <SitePhoto photo="/site/ongles-salon.webp" titre={t('Rendez-vous confirmé')} detail={t('Pose gel · Aujourd’hui · 14:30')} />
      <h1 className="ch-h1">{t('Votre beauté, réservée en 3 taps.')}</h1>
      <div className="ch-cards">
        <SiteCarte
          main
          to="/recherche"
          titre={t('Trouver un salon')}
          detail={t('Ongles, coiffure, cils…')}
          visuel={
            <span className="ch-stack" aria-hidden>
              {['ongles', 'cils', 'coiffure'].map((v) => (
                <img key={v} src={`/site/${v}.webp`} alt="" />
              ))}
              <span className="ch-stack-i">
                <I icon={Search} size={13} strokeWidth={2.4} />
              </span>
            </span>
          }
        />
        <SiteCarte href="/app?audience=client" icon={Smartphone} titre={t('Télécharger l’application')} detail={t('App Store · Google Play')} />
      </div>

      <section className="sa-sec">
        <SiteTitre>{t('Femmes')}</SiteTitre>
        <Tuiles marche="women" liste={FEMMES} />
      </section>
      <section className="sa-sec">
        <SiteTitre>{t('Hommes')}</SiteTitre>
        <Tuiles marche="men" liste={HOMMES} />
      </section>

      <section className="sa-sec">
        <div className="ch-cards">
          <SiteCarte to="/professionnels" icon={Store} badge={t('Gratuit')} titre={t('Vous êtes professionnel ?')} detail={t('Découvrir Salon DZ Pro')} />
        </div>
      </section>
    </SiteEcran>
  );
}
