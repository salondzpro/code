/**
 * Icônes de l'application mobile (coque Capacitor) : LOGO DÉFINITIF du 4 déc. 2026 (`apps/web/src/lib/logo.ts`),
 * le « S » blanc sur fond d'encre, « PRO » dessous pour l'application professionnelle.
 *
 *   node scripts/make-capacitor-icons.mjs          → l'application grand public
 *   node scripts/make-capacitor-icons.mjs --pro    → la variante PROFESSIONNELLE (res-pro/)
 *
 * Trois jeux d'images, aux cinq densités d'Android :
 *   ic_launcher          icône pleine (appareils anciens)
 *   ic_launcher_round    même image, masque rond
 *   ic_launcher_foreground  premier plan de l'icône ADAPTATIVE : le fond est séparé et la zone sûre
 *                           n'est qu'un disque central de 66 %, d'où un wordmark plus petit.
 */
import fs, { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pw from 'playwright-core';
import { iconeSvg, nomLargeur, nomLigne, proLargeur, proLigne } from '../apps/web/src/lib/logo.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
/**
 * VARIANTE PROFESSIONNELLE. Les deux applications sont voisines sur un écran d'accueil : elles
 * doivent se reconnaître d'un coup d'œil sans qu'on lise. D'où la MÊME marque, et un bandeau clair
 * marqué PRO sous le logo — un contraste inversé se repère plus vite qu'un mot de plus à déchiffrer.
 *
 * Les fichiers vont dans `res-pro/`, que Gradle superpose à `res/` pour cette variante (voir
 * `app/build.gradle`) : rien à échanger ni à remettre en place avant et après chaque compilation.
 */
const PRO = process.argv.includes('--pro');
const RES = path.join(ROOT, 'apps', 'web', 'android', 'app', 'src', 'main', PRO ? 'res-pro' : 'res');
const FONTS = path.join(ROOT, 'apps', 'web', 'public', 'fonts');

const INK = '#111214';
const CAP = 0.7275; // hauteur de capitale d'Inter, en em
/** Tailles Android : mdpi 48, hdpi 72, xhdpi 96, xxhdpi 144, xxxhdpi 192. */
const DENSITIES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };

const font = (weight) =>
  `@font-face{font-family:Inter;font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(
    path.join(FONTS, `inter-${weight}.woff2`),
  ).toString('base64')}) format('woff2')}`;
const FONT_CSS = [400, 600].map(font).join('');

/** Le wordmark, à largeur imposée pour tenir exactement dans la zone voulue quelle que soit la police. */
/**
 * ÉCRAN DE DÉMARRAGE FAÇON PLANITY (3 déc. 2026) : fond gris très clair, « SALON DZ » en capitales
 * espacées, à l'encre — exactement la première image de l'animation d'ouverture (`launchAnimation.ts`).
 */
const CLAIR = '#f6f6f7';
/**
 * LOGO DÉFINITIF (4 déc. 2026, `apps/web/src/lib/logo.ts`) : « SALON DZ » en tracés, capitales de
 * hauteur `cap`, centré — la première image de l'animation d'ouverture. Pro : « PRO » dessous.
 */
const splashMot = (size, cap) => {
  const w = nomLargeur(cap);
  let corps = nomLigne(cap, (size - w) / 2, (size - cap) / 2, '#1d1d20');
  if (PRO) {
    const pc = cap * 0.62;
    corps += proLigne(pc, (size - proLargeur(pc)) / 2, (size + cap) / 2 + cap * 0.6, '#1d1d20');
  }
  return `<rect width="${size}" height="${size}" fill="${CLAIR}"/>${corps}`;
};
const wordmark = (size, fontSize, textWidth) =>
  `<text x="${size / 2}" y="${size / 2 + (CAP * fontSize) / 2}" text-anchor="middle" font-family="Inter" font-size="${fontSize}" textLength="${textWidth}" lengthAdjust="spacingAndGlyphs"><tspan font-weight="600" fill="#fff">Salon </tspan><tspan font-weight="400" fill="#9aa0a6">DZ</tspan></text>`;

/**
 * Bandeau « PRO » : rectangle clair aux arrondis de la marque, texte en encre, lettres espacées.
 * Posé sous le logo, à une taille qui reste lisible à 48 px — la plus petite densité d'Android.
 */
const badgePro = (size) => {
  const w = size * 0.42;
  const h = size * 0.165;
  const x = (size - w) / 2;
  const y = size * 0.6;
  const r = size * 0.035;
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#E8DACB"/>` +
    `<text x="${size / 2}" y="${y + h / 2 + CAP * (h * 0.56) / 2}" text-anchor="middle" font-family="Inter" ` +
    `font-size="${h * 0.56}" font-weight="700" letter-spacing="${size * 0.012}" fill="${INK}" ` +
    `textLength="${w * 0.58}" lengthAdjust="spacingAndGlyphs">PRO</text>`
  );
};

const svg = (size, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`;

const browser = await pw.chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();

async function shoot(file, size, body, transparent) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>${FONT_CSS}html,body{margin:0;padding:0;background:${transparent ? 'transparent' : '#fff'};width:${size}px;height:${size}px;overflow:hidden}</style>${body}`,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(100);
  await page.screenshot({ path: file, omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
}

try {
  for (const [density, size] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${density}`);
    mkdirSync(dir, { recursive: true });
    // LOGO DÉFINITIF (4 déc. 2026) : « S » blanc sur encre ; « PRO » dessous pour l'application pro.
    const full = iconeSvg({ taille: size, pro: PRO });
    await shoot(path.join(dir, 'ic_launcher.png'), size, full);
    await shoot(path.join(dir, 'ic_launcher_round.png'), size, full);
    // Premier plan adaptatif : le fond est fourni à part, et seul le disque central est garanti visible.
    await shoot(path.join(dir, 'ic_launcher_foreground.png'), size, iconeSvg({ taille: size, pro: PRO, zone: 0.42, fond: null }), true);
    console.log('✔', `mipmap-${density}`, `${size}px`);
  }
  // Écran de démarrage natif : le fond d'encre et le wordmark, identiques à l'animation d'ouverture,
  // pour qu'on ne voie aucune rupture entre l'écran système et l'application.
  const SPLASH = { mdpi: 320, hdpi: 480, xhdpi: 720, xxhdpi: 960, xxxhdpi: 1280 };
  for (const [density, size] of Object.entries(SPLASH)) {
    const body = svg(size, splashMot(size, size * 0.0381));
    for (const orientation of ['port', 'land']) {
      const dir = path.join(RES, `drawable-${orientation}-${density}`);
      mkdirSync(dir, { recursive: true });
      await shoot(path.join(dir, 'splash.png'), size, body);
    }
  }
  await shoot(path.join(RES, 'drawable', 'splash.png'), 480, svg(480, splashMot(480, 18.3)));
  console.log('✔ écrans de démarrage');

  // iOS : une seule icône de 1024 (Xcode décline les tailles), et l'écran de démarrage en trois
  // densités. Même marque que l'Android, au pixel près.
  /**
   * iOS n'a PAS de variante professionnelle : il n'existe qu'une application iPhone, celle du grand
   * public. Ces visuels sont partagés — les écrire en mode `--pro` donnerait l'icône PRO à
   * l'application iPhone de tout le monde. C'est arrivé une fois ; d'où ce garde.
   */
  const XCASSETS = path.join(ROOT, 'apps', 'web', 'ios', 'App', 'App', 'Assets.xcassets');
  const IOS = PRO ? null : XCASSETS;
  const iconSet = IOS ? path.join(IOS, 'AppIcon.appiconset') : null;
  if (iconSet && fs.existsSync(iconSet)) {
    await shoot(path.join(iconSet, 'AppIcon-512@2x.png'), 1024, iconeSvg({ taille: 1024 }));
    console.log('✔ icône iOS 1024');
  }
  /**
   * Depuis le 10 oct. 2026, l'application PROFESSIONNELLE iPhone existe (`pro.salondz.app`, voir
   * `codemagic.yaml`, flux `ios-pro`). Son icône vit dans un jeu À PART, `AppIcon-Pro.appiconset`,
   * que seul ce flux branche (`ASSETCATALOG_COMPILER_APPICON_NAME`) : le jeu `AppIcon` du grand
   * public n'est jamais touché en mode `--pro` — le garde ci-dessus reste entier.
   */
  if (PRO && fs.existsSync(XCASSETS)) {
    const proSet = path.join(XCASSETS, 'AppIcon-Pro.appiconset');
    mkdirSync(proSet, { recursive: true });
    fs.writeFileSync(
      path.join(proSet, 'Contents.json'),
      JSON.stringify({ images: [{ filename: 'AppIcon-512@2x.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }], info: { author: 'xcode', version: 1 } }, null, 2) + '\n',
    );
    await shoot(
      path.join(proSet, 'AppIcon-512@2x.png'),
      1024,
      iconeSvg({ taille: 1024, pro: true }),
    );
    console.log('✔ icône iOS 1024 (pro, AppIcon-Pro.appiconset)');
  }
  const splashSet = IOS ? path.join(IOS, 'Splash.imageset') : null;
  if (splashSet && fs.existsSync(splashSet)) {
    for (const [nom, taille] of [['splash-2732x2732.png', 2732], ['splash-2732x2732-1.png', 2732], ['splash-2732x2732-2.png', 2732]]) {
      await shoot(path.join(splashSet, nom), taille, svg(taille, splashMot(taille, taille * 0.02)));
    }
    console.log('✔ écran de démarrage iOS');
  }

  // Play Store : icône 512 pleine, même marque.
  const store = path.join(ROOT, 'apps', 'web', 'android', 'store');
  mkdirSync(store, { recursive: true });
  const nomStore = PRO ? 'icone-play-store-512-pro.png' : 'icone-play-store-512.png';
  await shoot(path.join(store, nomStore), 512, iconeSvg({ taille: 512, pro: PRO }));
  console.log('✔ icône Play Store 512', PRO ? '(pro)' : '');
} finally {
  await browser.close();
}
