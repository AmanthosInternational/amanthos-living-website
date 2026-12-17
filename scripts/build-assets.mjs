#!/usr/bin/env node
/*
 * Verkleinert js/booking.js nach js/booking.min.js und setzt an jedes lokale Skript
 * jeder Seite den Versionsschluessel ?v=<die ersten 8 Zeichen von sha256 der Datei>
 * (Befund 10 des Stresstests: Pages liefert mit max-age 600 aus, ohne Schluessel
 * sieht ein Gast bis zu zehn Minuten altes Skript neben neuem HTML).
 *
 *   node scripts/build-assets.mjs           baut und schreibt
 *   node scripts/build-assets.mjs --check   schreibt nichts, Exit 1 bei Abweichung
 *
 * Nach jeder Aenderung an einer Datei unter js/ laufen lassen; tests/assets.test.mjs
 * wird sonst rot. esbuild ist fest auf eine Version gesetzt, damit derselbe Quelltext
 * dieselbe Datei ergibt.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD = 'esbuild@0.28.2';
const PRUEFEN = process.argv.includes('--check');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const AUSGENOMMEN = new Set(['node_modules', '.git', '.claude', 'tests', 'docs', 'scripts']);

export const BANNER = (quellsha) => `/* js/booking.min.js, gebaut aus js/booking.js sha256 ${quellsha} mit scripts/build-assets.mjs */`;

export function seiten(dir = WURZEL, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!AUSGENOMMEN.has(e.name)) seiten(join(dir, e.name), out); }
    else if (e.name.endsWith('.html')) out.push(join(dir, e.name));
  }
  return out;
}

// Ein lokales Skript-Tag: src="<Praefix>js/<name>.js" mit oder ohne alten Schluessel.
export const SKRIPT = /(<script\b[^>]*\bsrc="((?:\.\.\/|\.\/|\/)*)js\/)([a-z0-9-]+)(\.min)?\.js(?:\?v=[0-9a-f]{8})?"/g;

export function schluessel(name) {
  return sha(readFileSync(join(WURZEL, 'js', name + '.js'))).slice(0, 8);
}

function bauen() {
  const quelle = readFileSync(join(WURZEL, 'js', 'booking.js'));
  const ziel = join(WURZEL, 'js', 'booking.min.js');
  const banner = BANNER(sha(quelle));
  if (PRUEFEN) {
    const ist = existsSync(ziel) ? readFileSync(ziel, 'utf8') : '';
    return ist.startsWith(banner) ? [] : ['js/booking.min.js ist nicht aus dem aktuellen js/booking.js gebaut'];
  }
  execFileSync('npx', ['--yes', ESBUILD, 'js/booking.js', '--minify', '--target=es2017', '--charset=utf8',
    '--banner:js=' + banner, '--outfile=js/booking.min.js', '--log-level=warning'], { cwd: WURZEL, stdio: 'inherit' });
  return [];
}

function stempeln() {
  const abweichend = [];
  for (const datei of seiten()) {
    const alt = readFileSync(datei, 'utf8');
    const neu = alt.replace(SKRIPT, (m, kopf, praefix, name) => {
      const ziel = name === 'booking' ? 'booking.min' : name;
      return `${kopf}${ziel}.js?v=${schluessel(ziel)}"`;
    });
    if (neu !== alt) {
      abweichend.push(relative(WURZEL, datei));
      if (!PRUEFEN) writeFileSync(datei, neu);
    }
  }
  return PRUEFEN ? abweichend.map((d) => d + ': Versionsschluessel veraltet') : [];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fehler = [...bauen(), ...stempeln()];
  for (const f of fehler) console.error(f);
  if (!PRUEFEN) console.log('booking.min.js gebaut, Schluessel gesetzt');
  process.exit(fehler.length ? 1 : 0);
}
