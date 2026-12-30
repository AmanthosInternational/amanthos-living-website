// Own terms and conditions: page, reference above the last button, footer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => readFileSync(join(wurzel, p), 'utf8');

const BUCHUNG = { 'index.html': './', 'zurich/index.html': '../', 'solothurn/index.html': '../', 'nyon/index.html': '../', 'appartements-nyon/index.html': '../' };

test('page names the operating company and carries both languages', () => {
  const s = lies('terms/index.html');
  assert.ok(existsSync(join(wurzel, 'terms/index.html')));
  assert.match(s, /Amanthos Living AG, Früemattli 1, 6404 Greppen/);
  assert.match(s, /<section lang="de" id="de">/);
  assert.equal(s.match(/<h2>\d+\. /g).length, 20, '10 sections in each language');
  assert.doesNotMatch(s, /Datum der Freigabe|\*\*|Fassung A|version A|Ihr Zimmer|your room/);
});

test('reference above the last button on every booking page opens a new tab', () => {
  for (const [p, pfad] of Object.entries(BUCHUNG)) {
    const s = lies(p), i = s.indexOf('id="payTerms"'), knopf = s.indexOf('id="confirmBookingBtn"');
    assert.ok(i > 0 && i < knopf, p);
    assert.match(s.slice(i, knopf), new RegExp(`href="${pfad.replaceAll('.', '\\.')}terms/"[^>]*target="_blank" rel="noopener"`), p);
  }
  for (const l of ['de', 'en', 'fr', 'it', 'ja', 'ko', 'zh']) {
    const j = JSON.parse(lies(`locales/${l}.json`));
    assert.ok(j.booking.terms_note && j.footer.terms, l);
  }
  assert.match(lies('js/booking.js'), /payTermsEl\.hidden = true/);
});

test('terms and privacy describe both ways to pay, in the words of the payment inside the page', () => {
  const agb = lies('terms/index.html'), daten = lies('privacy/index.html');
  assert.equal(agb.match(/Twint/g).length, 2, 'once in each language');
  assert.match(agb, /entsteht die Buchung mit der erfolgreichen Zahlung/);
  assert.match(agb, /the booking is made with the successful payment/);
  assert.equal(agb.match(/90 (minutes|Minuten)/g).length, 2, 'the payment link keeps its 90 minutes');
  for (const wort of ['Adyen N.V. (Netherlands)', 'Apaleo GmbH', 'for one hour at most', 'as a rule after 24 hours', 'as a rule after 14 days', 'kept like any other booking', 'Twint']) assert.ok(daten.includes(wort), wort);
  assert.doesNotMatch(agb + daten, /third-party payment processors/);
});
