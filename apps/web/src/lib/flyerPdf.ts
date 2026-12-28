/**
 * FICHIER IMPRIMEUR D'UN LOT DE FLYERS (27 déc. 2026, impression à données variables).
 *
 * Un PDF recto-verso : recto, verso n° 1, recto, verso n° 2… au format A6 avec 3 mm de fond perdu
 * (111 × 154 mm, zone de coupe déclarée dans TrimBox). Les deux faces sont les fonds fabriqués à
 * ~480 ppp (`public/flyers/base/`, verso sans QR) ; chaque verso reçoit son QR VECTORIEL
 * (`salondz.com/f/<code>`) et son numéro « <lot>-<numéro> » en tout petit et gris clair, VERTICAL, dans le coin en bas
 * à droite (28 déc. 2026, demande du propriétaire), lu de bas en haut. Les images ne sont
 * écrites qu'une fois dans le fichier : 1 000 flyers ≈ 10 Mo.
 *
 * Écrit à la main (aucune bibliothèque PDF) : catalogue, pages, deux images JPEG (DCTDecode),
 * police standard Helvetica-Bold, table des positions.
 */
import QRCode from 'qrcode';

type Modele = 'hommes' | 'femmes';
interface Gabarit {
  page: { largeur: number; hauteur: number; fondPerdu: number };
  hommes: Face;
  femmes: Face;
}
interface Face {
  qr: { x: number; y: number; taille: number };
  lien: { x: number; y: number; largeur: number };
}

const PT = 72 / 25.4;
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();
export const lienFlyer = (code: string) => `https://salondz.com/f/${code}`;
export const numeroFlyer = (lot: number, n: number) => `${lot}-${String(n).padStart(4, '0')}`;

/** Largeur et hauteur d'un JPEG, lues dans son en-tête SOF. */
function tailleJpeg(b: Uint8Array): { w: number; h: number } {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1]!;
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: (b[i + 5]! << 8) | b[i + 6]!, w: (b[i + 7]! << 8) | b[i + 8]! };
    }
    i += 2 + len;
  }
  throw new Error('Image de fond illisible.');
}

/** Modules noirs d'un QR, regroupés en bandes horizontales (moins de traits, fichier plus léger). */
function bandesQr(texte: string): { n: number; bandes: [number, number, number][] } {
  const q = QRCode.create(texte, { errorCorrectionLevel: 'M' });
  const n = q.modules.size;
  const d = q.modules.data;
  const bandes: [number, number, number][] = [];
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!d[r * n + c]) {
        c++;
        continue;
      }
      const debut = c;
      while (c < n && d[r * n + c]) c++;
      bandes.push([r, debut, c - debut]);
    }
  }
  return { n, bandes };
}

async function octets(url: string): Promise<Uint8Array> {
  const r = await fetch(url, { cache: 'force-cache' });
  if (!r.ok) throw new Error('Fond du flyer introuvable.');
  return new Uint8Array(await r.arrayBuffer());
}

export interface FlyerAImprimer {
  code: string;
  numero: number;
}

export async function fichierImprimeur(
  lot: { numero: number; modele: Modele; codes: FlyerAImprimer[] },
  avance?: (fait: number, total: number) => void,
): Promise<Blob> {
  const base = '/flyers/base';
  const [g, recto, verso] = await Promise.all([
    fetch(`${base}/gabarit.json`, { cache: 'no-cache' }).then((r) => r.json() as Promise<Gabarit>),
    octets(`${base}/${lot.modele}-recto.jpg`),
    octets(`${base}/${lot.modele}-verso.jpg`),
  ]);
  const face = g[lot.modele];
  const W = g.page.largeur * PT;
  const H = g.page.hauteur * PT;
  const fp = g.page.fondPerdu * PT;
  const enc = new TextEncoder();
  const parts: BlobPart[] = [];
  const decalages: number[] = [];
  let pos = 0;
  const ecrire = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b as BlobPart);
    pos += b.length;
  };
  const objet = (id: number, corps: string | (string | Uint8Array)[]) => {
    decalages[id] = pos;
    ecrire(`${id} 0 obj\n`);
    for (const c of Array.isArray(corps) ? corps : [corps]) ecrire(c);
    ecrire('\nendobj\n');
  };
  const flux = (id: number, dict: string, donnees: string | Uint8Array) => {
    const b = typeof donnees === 'string' ? enc.encode(donnees) : donnees;
    objet(id, [`<< ${dict} /Length ${b.length} >>\nstream\n`, b, '\nendstream']);
  };

  const N = lot.codes.length;
  // 1 catalogue, 2 pages, 3 police, 4-5 images, 6 contenu du recto (partagé), puis 2 objets par verso
  // (page + contenu) et 1 par recto (page).
  const pageIds: number[] = [];
  let prochain = 7;
  const plan = lot.codes.map(() => {
    const r = prochain++;
    const v = prochain++;
    const c = prochain++;
    pageIds.push(r, v);
    return { r, v, c };
  });

  ecrire('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  objet(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objet(2, `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] >>`);
  objet(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  for (const [id, img] of [
    [4, recto],
    [5, verso],
  ] as const) {
    const t = tailleJpeg(img);
    flux(id, `/Type /XObject /Subtype /Image /Width ${t.w} /Height ${t.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, img);
  }
  flux(6, '', `q ${f2(W)} 0 0 ${f2(H)} 0 0 cm /Im1 Do Q`);

  const boites = `/MediaBox [0 0 ${f2(W)} ${f2(H)}] /BleedBox [0 0 ${f2(W)} ${f2(H)}] /TrimBox [${f2(fp)} ${f2(fp)} ${f2(W - fp)} ${f2(H - fp)}]`;
  const ressources = '/Resources << /XObject << /Im1 4 0 R /Im2 5 0 R >> /Font << /F1 3 0 R >> >>';
  const taille = face.qr.taille * PT;
  const qx = face.qr.x * PT;
  const qyHaut = H - face.qr.y * PT;
  // Numéro du flyer, le plus discret possible : 4 pt gris clair, sans « N° », vertical (de bas en haut), le long du bord droit, à 2 mm de la coupe (au milieu de la marge, loin du téléphone)
  // (côté) et 5 mm du bas de la coupe : hors de la zone coupée, dans la marge blanche à droite du téléphone.
  const corps = 4;
  const nx = W - fp - 2 * PT;
  const ny = fp + 5 * PT;

  for (let i = 0; i < N; i++) {
    const f = lot.codes[i]!;
    const p = plan[i]!;
    objet(p.r, `<< /Type /Page /Parent 2 0 R ${boites} ${ressources} /Contents 6 0 R >>`);
    const { n, bandes } = bandesQr(lienFlyer(f.code));
    const m = taille / n;
    let c = `q ${f2(W)} 0 0 ${f2(H)} 0 0 cm /Im2 Do Q\n0.043 0.043 0.047 rg\n`;
    for (const [r, col, l] of bandes) c += `${f2(qx + col * m)} ${f2(qyHaut - (r + 1) * m)} ${f2(l * m + 0.02)} ${f2(m + 0.02)} re\n`;
    c += 'f\n';
    const txt = numeroFlyer(lot.numero, f.numero);
    c += `BT /F1 ${corps} Tf 0.66 0.66 0.68 rg 0 1 -1 0 ${f2(nx)} ${f2(ny)} Tm (${txt.replace('°', '\\260')}) Tj ET`;
    objet(p.v, `<< /Type /Page /Parent 2 0 R ${boites} ${ressources} /Contents ${p.c} 0 R >>`);
    flux(p.c, '', c);
    if (avance && i % 50 === 0) {
      avance(i, N);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const total = prochain;
  const xref = pos;
  let t = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let id = 1; id < total; id++) t += `${String(decalages[id] ?? 0).padStart(10, '0')} 00000 n \n`;
  t += `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  ecrire(t);
  avance?.(N, N);
  return new Blob(parts, { type: 'application/pdf' });
}

/** Aperçu SVG d'un QR (fenêtre « Aperçu » de l'administration, page terrain). */
export function qrSvg(code: string): string {
  const { n, bandes } = bandesQr(lienFlyer(code));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#0b0b0c" d="${bandes
    .map(([r, c, l]) => `M${c} ${r}h${l}v1h-${l}z`)
    .join('')}"/></svg>`;
}
