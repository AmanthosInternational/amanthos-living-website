/*
 * Testschalter ?notrack (Befund 11 des Stresstests, Kontrakt im Themen-Briefing):
 * ?notrack=1 setzt amNotrack und plausible_ignore, ?notrack=0 entfernt beide; mit
 * Schalter geht nichts an Plausible, Google oder Meta, ohne Schalter bleibt alles,
 * wie es war. Einwilligung und Banner bleiben unberuehrt.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { speicher } from './zahlung-stub.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lies = (...p) => readFileSync(join(root, ...p), 'utf8');
const NOTRACK = lies('js', 'notrack.js');
const META = lies('js', 'meta.js');

// Die 14 Seiten mit Analytik; screen/zurich-airport hat nur Plausible.
const MIT_CONSENT = ['404.html', 'index.html', 'zurich/index.html', 'solothurn/index.html', 'nyon/index.html',
  'appartements-nyon/index.html', 'grenchen-louer/index.html', 'grenchen-mieten/index.html', 'imprint/index.html', 'terms/index.html',
  'privacy/index.html', 'nyon-louer/index.html', 'long-stay-zurich-airport/index.html',
  'longstay-zuerich-flughafen/index.html'];
const NUR_PLAUSIBLE = ['screen/zurich-airport/index.html'];

function lauf(suche, lager = speicher()) {
  const fenster = { location: { search: suche }, localStorage: lager };
  fenster.window = fenster;
  vm.runInNewContext(NOTRACK, fenster);
  return fenster;
}

test('?notrack=1 setzt beide Eintraege, schaltet ein und legt die ga-disable-Schalter um', () => {
  const lager = speicher();
  const w = lauf('?notrack=1', lager);
  assert.equal(lager.getItem('amNotrack'), '1');
  assert.equal(lager.getItem('plausible_ignore'), 'true');
  assert.equal(w.amNotrack, true);
  assert.equal(w['ga-disable-G-8LPLG0BPJ6'], true);
  assert.equal(w['ga-disable-AW-702540316'], true);
  // consent.js setzt den Schalter bei Zustimmung auf false (applyState); er bleibt true.
  w['ga-disable-G-8LPLG0BPJ6'] = false;
  assert.equal(w['ga-disable-G-8LPLG0BPJ6'], true, 'Zustimmung hebt den Testschalter nicht auf');
  // Naechste Seite ohne Parameter: der Schalter bleibt an.
  assert.equal(lauf('?lang=de', lager).amNotrack, true);
});

test('?notrack=0 entfernt beide Eintraege, ohne Parameter und Speicher bleibt alles aus', () => {
  const lager = speicher();
  lauf('?notrack=1', lager);
  const w = lauf('?lang=de&notrack=0', lager);
  assert.equal(lager.getItem('amNotrack'), null);
  assert.equal(lager.getItem('plausible_ignore'), null);
  assert.equal(w.amNotrack, false);
  assert.equal(w['ga-disable-G-8LPLG0BPJ6'], undefined);

  const leer = speicher();
  assert.equal(lauf('', leer).amNotrack, false);
  assert.equal(leer.m.size, 0, 'ohne Schalter schreibt die Datei nichts');
  assert.equal(lauf('?notrack=10', leer).amNotrack, false, 'nur 0 und 1 zaehlen');
});

test('gesperrter Speicher: ?notrack=1 gilt fuer diesen Aufruf, die Datei wirft nie', () => {
  assert.equal(lauf('?notrack=1', speicher(true)).amNotrack, true);
  assert.equal(lauf('', speicher(true)).amNotrack, false);
});

// meta.js mit Einwilligung und gclid in der Adresse: ohne Schalter laedt das Pixel
// und tracking() liefert Klick-IDs, mit Schalter weder noch.
function meta(amNotrack) {
  const geladen = [];
  const dokument = {
    cookie: '',
    createElement: () => ({}),
    getElementsByTagName: () => [{ parentNode: { insertBefore: (t) => geladen.push(t.src) } }],
    addEventListener: () => {},
  };
  const fenster = {
    amNotrack,
    location: { search: '?gclid=TEST-GCLID' },
    localStorage: speicher(),
    amConsent: { get: () => 'granted' },
    document: dokument,
    URLSearchParams,
    Date,
    JSON,
    String,
  };
  fenster.window = fenster;
  vm.runInNewContext(META, fenster);
  return { geladen, tracking: fenster.amMeta.tracking(), fbq: fenster.fbq };
}

test('meta.js: mit Schalter kein Pixel und keine Klick-IDs fuer den Server, ohne Schalter wie bisher', () => {
  const ohne = meta(false);
  assert.deepEqual(ohne.geladen, ['https://connect.facebook.net/en_US/fbevents.js']);
  assert.equal(ohne.tracking.gclid, 'TEST-GCLID');
  const mit = meta(true);
  assert.deepEqual(mit.geladen, []);
  assert.equal(mit.fbq, undefined);
  assert.equal(mit.tracking, null);
});

// Der eingebettete gtag-Lader jeder Seite, so wie er dort steht.
function gtagLader(html, amNotrack, wahl = null) {
  const start = html.lastIndexOf('(function () {', html.indexOf('var geholt = false;'));
  const ende = html.indexOf('})();', start) + 5;
  assert.ok(start > 0 && ende > start, 'Lader gefunden');
  const geholt = [];
  const hoerer = {};
  const dokument = {
    head: { appendChild: (s) => geholt.push(s.src) },
    createElement: () => ({}),
    addEventListener: (n, f) => { hoerer[n] = f; },
  };
  const fenster = { amNotrack, document: dokument, localStorage: { getItem: () => wahl } };
  fenster.window = fenster;
  vm.runInNewContext(html.slice(start, ende), fenster);
  (hoerer['am:consent-change'] || (() => {}))({ detail: { state: 'granted' } });
  return geholt;
}

test('gtag-Lader auf 13 Seiten: mit Schalter wird gtag.js nie geholt, auch nicht nach Zustimmung', () => {
  for (const seite of MIT_CONSENT) {
    const html = lies(seite);
    assert.deepEqual(gtagLader(html, false), ['https://www.googletagmanager.com/gtag/js?id=G-8LPLG0BPJ6'], seite);
    assert.deepEqual(gtagLader(html, true), [], seite);
    assert.deepEqual(gtagLader(html, true, 'denied'), [], seite);
  }
});

test('js/notrack.js laedt synchron vor Consent, Meta, gtag und Plausible auf allen 14 Seiten', () => {
  for (const seite of [...MIT_CONSENT, ...NUR_PLAUSIBLE]) {
    const html = lies(seite);
    const tag = html.match(/<script src="((?:\.\.\/|\.\/|\/)*)js\/notrack\.js(?:\?v=[0-9a-f]{8})?"><\/script>/);
    assert.ok(tag, seite + ': notrack.js synchron eingebunden');
    const pos = tag.index;
    for (const spaeter of ['js/consent.js', 'js/meta.js', "gtag('config'", 'plausible.io/js/pa-']) {
      const p = html.indexOf(spaeter);
      if (p >= 0) assert.ok(pos < p, seite + ': notrack.js vor ' + spaeter);
    }
  }
});

// Befund 12 des Stresstests: ohne die Domain in connect-src scheitert das Laden der
// Sourcemaps des Sentry-Buendels (Konsolenfehler, Lighthouse Best Practices).
test('CSP: jede Seite mit Sentry-Buendel erlaubt browser.sentry-cdn.com in connect-src', () => {
  for (const seite of [...MIT_CONSENT, ...NUR_PLAUSIBLE]) {
    const html = lies(seite);
    assert.match(html, /src="https:\/\/browser\.sentry-cdn\.com\//, seite + ': Sentry-Buendel');
    const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
    const connect = csp.split(';').map((t) => t.trim()).find((t) => t.startsWith('connect-src'));
    assert.ok(connect.split(/\s+/).includes('https://browser.sentry-cdn.com'), seite);
  }
});
