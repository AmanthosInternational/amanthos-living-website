/*
 * Befund 10 des Stresstests (Rest, F3): booking.js wird verkleinert ausgeliefert und
 * jedes lokale Skript traegt einen Versionsschluessel aus seinem Inhalt. Gebaut wird
 * mit `node scripts/build-assets.mjs`; diese Tests werden rot, sobald eine Datei unter
 * js/ sich aendert und der Lauf vergessen wurde.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { relative } from 'node:path';
import vm from 'node:vm';
import { seite, quelle, ruhe, WURZEL, LINK } from './zahlung-stub.mjs';
import { BANNER, SKRIPT, seiten, schluessel } from '../scripts/build-assets.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const MIN = quelle('js/booking.min.js');
const BUCHUNGSSEITEN = ['index.html', 'zurich/index.html', 'solothurn/index.html', 'nyon/index.html', 'appartements-nyon/index.html'];

test('booking.min.js ist aus dem aktuellen js/booking.js gebaut und laeuft', () => {
  assert.ok(MIN.startsWith(BANNER(sha(quelle('js/booking.js')))), 'node scripts/build-assets.mjs laufen lassen');
  assert.doesNotThrow(() => new vm.Script(MIN));
  assert.ok(MIN.length < quelle('js/booking.js').length * 0.7, 'verkleinert');
  for (const marke of ['translationsApplied', 'calendar.tonight', 'booking.upgrade_btn', 'amBuchung', 'popstate', 'error_try_later']) {
    assert.ok(MIN.includes(marke), marke);
  }
});

test('jedes lokale Skript jeder Seite traegt den Schluessel aus seinem Inhalt', () => {
  let zahl = 0;
  for (const datei of seiten()) {
    const html = quelle(relative(WURZEL, datei));
    for (const m of html.matchAll(/<script\b[^>]*\bsrc="(?:\.\.\/|\.\/|\/)*js\/([a-z0-9.-]+)\.js([^"]*)"/g)) {
      zahl += 1;
      assert.equal(m[2], '?v=' + schluessel(m[1]), relative(WURZEL, datei) + ' ' + m[1]);
    }
    assert.doesNotMatch(html, /js\/booking\.js[?"]/, relative(WURZEL, datei) + ' laedt noch den Quelltext');
  }
  assert.ok(zahl > 100, 'Skript-Tags gefunden: ' + zahl);
  for (const s of BUCHUNGSSEITEN) assert.match(quelle(s), /js\/booking\.min\.js\?v=[0-9a-f]{8}" defer><\/script>/, s);
  assert.ok(SKRIPT.global);
});

// Echter Code auf echten Code: die ausgelieferte Datei, nicht der Quelltext, nimmt
// einen Deeplink an, fragt die Angebote ab und zeigt die Upgrade-Karte.
test('booking.min.js fuehrt den Deeplink bis zur Upgrade-Karte wie booking.js', async () => {
  const angebote = JSON.parse(quelle('tests/fixtures/offers-nyal.json'));
  const erstes = angebote.offers[0];
  const s = seite({
    suche: `?arrival=2027-02-14&departure=2027-02-17&adults=2&room=${erstes.unitGroupId}&rate=${erstes.ratePlanCode}&property=NYAL`,
    antwort: (pfad) => (pfad === '/api/offers' ? { status: 200, daten: angebote }
      : pfad === '/api/bookings' ? { status: 201, daten: { success: true, confirmationId: 'TEST-0003', paymentRequired: true, paymentLink: LINK } }
        : { status: 200, daten: {} }),
  });
  s.fenster.amMeta = { event: () => {}, tracking: () => null };
  s.fenster.history.pushState = () => {};
  s.laden('js/deeplink.js', 'js/zahlung.js', 'js/booking.min.js');
  await ruhe();
  assert.equal(s.spur.gets.filter((g) => g.url.includes('/api/offers')).length, 1);
  const karten = s.doc.getElementById('upsellUpgradeCards').innerHTML;
  assert.match(karten, /upsell-upgrade-rate">Non-Refundable</);
  assert.doesNotMatch(karten, /RO_IBE/);
});
