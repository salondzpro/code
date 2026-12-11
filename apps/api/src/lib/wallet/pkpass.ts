/**
 * FABRIQUE D'UN FICHIER .pkpass (Apple Wallet), sans dépendance.
 *
 * Un .pkpass est une archive ZIP : `pass.json`, les images, `manifest.json` (empreinte SHA-1 de chaque
 * fichier) et `signature` — une signature CMS/PKCS#7 DÉTACHÉE du manifeste, faite avec le certificat
 * du type de carte (`pass.dz.salondz.fidelite`) et accompagnée du certificat intermédiaire d'Apple
 * (WWDR G4). Node sait signer en RSA mais ne sait pas écrire de CMS : la structure ASN.1 est écrite
 * ici à la main (une trentaine de lignes), plutôt que d'ajouter une bibliothèque cryptographique
 * entière pour un seul usage. Vérifiée par `openssl cms -verify` (scripts/check-wallet.mjs).
 */
import { createHash, createSign, X509Certificate } from 'node:crypto';
import zlib from 'node:zlib';

// ------------------------------------------------------------------------------------------ DER
function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag: number, ...parts: Buffer[]) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), len(body.length), body]);
};
const seq = (...p: Buffer[]) => tlv(0x30, ...p);
/** SET OF en DER : éléments triés par leur encodage. */
const set = (...p: Buffer[]) => tlv(0x31, ...[...p].sort(Buffer.compare));
const int = (n: number) => tlv(0x02, Buffer.from([n]));
const nul = () => Buffer.from([0x05, 0x00]);
const octets = (b: Buffer) => tlv(0x04, b);
function oid(dotted: string): Buffer {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [a! * 40 + b!];
  for (const n of rest) {
    const chunk: number[] = [n & 0x7f];
    for (let v = n >> 7; v > 0; v >>= 7) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}
function utcTime(d: Date): Buffer {
  const p = (n: number) => String(n).padStart(2, '0');
  const s = `${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
  return tlv(0x17, Buffer.from(s, 'ascii'));
}

/** Lit un élément DER : rend [début du contenu, fin du contenu, fin de l'élément]. */
function read(buf: Buffer, at: number): { start: number; end: number; next: number } {
  let i = at + 1;
  let n = buf[i++]!;
  if (n & 0x80) {
    const k = n & 0x7f;
    n = 0;
    for (let j = 0; j < k; j++) n = (n << 8) | buf[i++]!;
  }
  return { start: i, end: i + n, next: i + n };
}

/** Émetteur (Name, DER brut) et numéro de série (INTEGER, DER brut) d'un certificat. */
function issuerAndSerial(certDer: Buffer): Buffer {
  const cert = read(certDer, 0);
  const tbs = read(certDer, cert.start);
  let at = tbs.start;
  if (certDer[at] === 0xa0) at = read(certDer, at).next; // [0] version
  const serial = read(certDer, at);
  const serialDer = certDer.subarray(at, serial.next);
  const alg = read(certDer, serial.next);
  const issuer = read(certDer, alg.next);
  const issuerDer = certDer.subarray(alg.next, issuer.next);
  return seq(issuerDer, serialDer);
}

const OID = {
  data: '1.2.840.113549.1.7.1',
  signedData: '1.2.840.113549.1.7.2',
  sha256: '2.16.840.1.101.3.4.2.1',
  rsa: '1.2.840.113549.1.1.1',
  contentType: '1.2.840.113549.1.9.3',
  messageDigest: '1.2.840.113549.1.9.4',
  signingTime: '1.2.840.113549.1.9.5',
};

const pemToDer = (pem: string) => Buffer.from(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), 'base64');

export interface PassSigner {
  /** Certificat du type de carte (PEM). */
  cert: string;
  /** Sa clé privée (PEM). */
  key: string;
  /** Certificat intermédiaire Apple WWDR (PEM). */
  wwdr: string;
}

/** Signature CMS détachée de `content` (le manifeste). */
export function signDetached(content: Buffer, s: PassSigner): Buffer {
  const certDer = pemToDer(s.cert);
  const wwdrDer = pemToDer(s.wwdr);
  const sha256 = seq(oid(OID.sha256), nul());
  const attrs = [
    seq(oid(OID.contentType), set(oid(OID.data))),
    seq(oid(OID.signingTime), set(utcTime(new Date()))),
    seq(oid(OID.messageDigest), set(octets(createHash('sha256').update(content).digest()))),
  ];
  const signedAttrs = set(...attrs); // ce qui est signé : l'encodage en SET (0x31)
  const signature = createSign('SHA256').update(signedAttrs).sign(s.key);
  const signerInfo = seq(
    int(1),
    issuerAndSerial(certDer),
    sha256,
    Buffer.concat([Buffer.from([0xa0]), signedAttrs.subarray(1)]), // [0] IMPLICIT, même contenu
    seq(oid(OID.rsa), nul()),
    octets(signature),
  );
  const signedData = seq(int(1), set(sha256), seq(oid(OID.data)), tlv(0xa0, certDer, wwdrDer), set(signerInfo));
  return seq(oid(OID.signedData), tlv(0xa0, signedData));
}

// ------------------------------------------------------------------------------------------ ZIP
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(b: Buffer): number {
  const native = (zlib as unknown as { crc32?: (b: Buffer) => number }).crc32;
  if (native) return native(b) >>> 0;
  let c = 0xffffffff;
  for (const x of b) c = CRC_TABLE[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Archive ZIP compressée (deflate), sans dossier. */
export function zip(files: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const packed = zlib.deflateRawSync(f.data);
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // noms en UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(0, 10); // heure / date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(f.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

/** Le .pkpass complet : fichiers + manifeste + signature. */
export function buildPkpass(passJson: object, images: Record<string, Buffer>, signer: PassSigner): Buffer {
  const files: Record<string, Buffer> = { 'pass.json': Buffer.from(JSON.stringify(passJson), 'utf8'), ...images };
  const manifest: Record<string, string> = {};
  for (const [name, data] of Object.entries(files)) manifest[name] = createHash('sha1').update(data).digest('hex');
  const manifestBuf = Buffer.from(JSON.stringify(manifest), 'utf8');
  const list = Object.entries(files).map(([name, data]) => ({ name, data }));
  list.push({ name: 'manifest.json', data: manifestBuf }, { name: 'signature', data: signDetached(manifestBuf, signer) });
  return zip(list);
}

/** Le certificat est-il lisible et encore valable ? (santé, journaux) */
export function signerExpiry(s: PassSigner): string | null {
  try {
    return new X509Certificate(s.cert).validTo;
  } catch {
    return null;
  }
}
