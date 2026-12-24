#!/usr/bin/env node
/**
 * BANC DE TEST LOCAL (24 déc. 2026) : la vraie API sur une base Postgres JETABLE, derrière le même
 * PostgREST que Supabase. Sert aux tests de charge, de concurrence et de panne, qu'on ne fait jamais
 * sur la production. Aucune donnée réelle, aucun secret : clés fabriquées ici, `.env` jamais lu.
 *
 *   BANC_DIR=<dossier> PG_BIN=<…/PostgreSQL/18/bin> node scripts/banc/banc.mjs init    # base + migrations + salons
 *   … node scripts/banc/banc.mjs serve    # PostgREST + passerelle + API (Ctrl+C arrête tout)
 *
 * `BANC_RTT` (ms) ajoute à chaque requête vers la base l'aller-retour réel Render → Supabase.
 * Prérequis dans BANC_DIR : `data/` (initdb) et `postgrest/postgrest.exe`.
 */
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, '../..');
const DIR = process.env.BANC_DIR;
const BIN = process.env.PG_BIN ?? 'C:/Program Files/PostgreSQL/18/bin';
if (!DIR) throw new Error('BANC_DIR manquant');
export const PORTS = { pg: 54391, rest: 54392, passerelle: 54393, api: Number(process.env.BANC_API_PORT ?? 8099) };
export const SECRET = 'banc-de-test-local-aucune-valeur-reelle-0123456789';
const URL_PG = `postgres://postgres@127.0.0.1:${PORTS.pg}/banc`;

const pgctl = (...a) => spawnSync(path.join(BIN, 'pg_ctl'), ['-D', path.join(DIR, 'data'), ...a], { stdio: 'ignore' });
const demarrerPg = () => pgctl('-w', '-l', path.join(DIR, 'log/pg.log'), '-o', `-p ${PORTS.pg} -c listen_addresses=127.0.0.1 -c max_connections=60 -c shared_buffers=224MB`, 'start');

export async function jeton(claims, exp = '12h') {
  const { SignJWT } = await import('jose');
  return new SignJWT(claims).setProtectedHeader({ alg: 'HS256', typ: 'JWT' }).setIssuedAt()
    .setIssuer(`http://127.0.0.1:${PORTS.passerelle}/auth/v1`).setAudience('authenticated').setExpirationTime(exp)
    .sign(new TextEncoder().encode(SECRET));
}

async function init() {
  demarrerPg();
  const root = new pg.Client({ connectionString: URL_PG.replace(/banc$/, 'postgres') });
  await root.connect();
  await root.query('drop database if exists banc with (force)');
  await root.query('create database banc');
  await root.end();
  const c = new pg.Client({ connectionString: URL_PG });
  await c.connect();
  await c.query(await readFile(path.join(ici, 'supabase-local.sql'), 'utf8'));
  await c.query('alter database banc set search_path = public, extensions');
  await c.query('set search_path = public, extensions');
  const dossier = path.join(racine, 'supabase/migrations');
  for (const f of (await readdir(dossier)).filter((x) => x.endsWith('.sql')).sort()) {
    const sql = (await readFile(path.join(dossier, f), 'utf8')).replace(/^create extension if not exists pg_(cron|net).*$/gm, '');
    try {
      await c.query('begin');
      await c.query(sql);
      await c.query('commit');
    } catch (err) {
      await c.query('rollback');
      throw new Error(`${f} : ${err.message}`);
    }
  }
  await c.query(await readFile(path.join(ici, 'volume.sql'), 'utf8'));
  await c.query('analyze');
  await c.end();
  console.log('base prête');
}

async function serve() {
  demarrerPg();
  const service = await jeton({ role: 'service_role' }, '30d');
  await writeFile(path.join(DIR, 'postgrest.conf'), [
    `db-uri = "postgres://authenticator@127.0.0.1:${PORTS.pg}/banc"`, 'db-schemas = "public"', 'db-extra-search-path = "public, extensions"',
    'db-anon-role = "anon"', `jwt-secret = "${SECRET}"`, 'jwt-aud = "authenticated"', `server-port = ${PORTS.rest}`, 'server-host = "127.0.0.1"', 'db-pool = 20', 'log-level = "crit"',
  ].join('\n'));
  const enfants = [spawn(path.join(DIR, 'postgrest/postgrest.exe'), [path.join(DIR, 'postgrest.conf')], { env: { ...process.env, PATH: `${process.env.PATH};${BIN}` }, stdio: 'inherit' })];

  // Passerelle : l'adresse « Supabase » vue par l'API. Compte les requêtes, ajoute l'aller-retour.
  const rtt = Number(process.env.BANC_RTT ?? 0);
  const agent = new http.Agent({ keepAlive: true, maxSockets: 200, timeout: 20_000 });
  const vu = { total: 0, routes: {} };
  http.createServer((req, res) => {
    if (req.url === '/_banc') { res.end(JSON.stringify(vu)); vu.total = 0; vu.routes = {}; return; }
    if (req.url.includes('jwks.json')) { res.setHeader('content-type', 'application/json'); return res.end('{"keys":[]}'); }
    if (!req.url.startsWith('/rest/v1')) { res.statusCode = 404; return res.end('{}'); }
    vu.total++;
    const nom = `${req.method} ${req.url.split('?')[0].slice(8)}`;
    vu.routes[nom] = (vu.routes[nom] ?? 0) + 1;
    setTimeout(() => {
      const p = http.request({ agent, host: '127.0.0.1', port: PORTS.rest, method: req.method, path: req.url.slice(8) || '/', headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      p.on('error', () => { if (!res.headersSent) res.writeHead(503); res.end('{}'); });
      req.pipe(p);
    }, rtt);
  }).listen(PORTS.passerelle, '127.0.0.1');

  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP,
    NODE_ENV: 'production', PORT: String(PORTS.api), HOST: '127.0.0.1', LOG_LEVEL: process.env.BANC_LOG ?? 'error',
    SUPABASE_URL: `http://127.0.0.1:${PORTS.passerelle}`, SUPABASE_PUBLISHABLE_KEY: 'banc-publiable', SUPABASE_SECRET_KEY: service,
    SUPABASE_JWT_SECRET: SECRET, INTERNAL_CRON_TOKEN: 'banc-cron-token', API_PUBLIC_URL: `http://127.0.0.1:${PORTS.api}`, WEB_URL: 'http://localhost:9000', CORS_ORIGINS: 'http://localhost:9000',
  };
  let api;
  const lancer = () => { api = spawn(process.execPath, [path.join(racine, 'apps/api/dist/server.js')], { env, stdio: 'inherit', cwd: path.join(racine, 'apps/api') }); };
  lancer();
  // POST /tuer sur le port de contrôle : coupe l'API net (panne d'hébergeur) puis la relance.
  http.createServer((_q, r) => { api.kill('SIGKILL'); setTimeout(lancer, 300); r.end('ok'); }).listen(PORTS.api + 1, '127.0.0.1');
  const fin = () => { api.kill(); enfants.forEach((e) => e.kill()); pgctl('-m', 'fast', 'stop'); process.exit(0); };
  process.on('SIGINT', fin); process.on('SIGTERM', fin);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await ({ init, serve }[process.argv[2]] ?? (() => { throw new Error('init | serve'); }))();
}
