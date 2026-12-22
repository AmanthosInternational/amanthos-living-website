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
