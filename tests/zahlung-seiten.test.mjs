// js/zahlung.js auf den fuenf Seiten mit Buchungsmaske und in allen sieben Sprachen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { quelle, eingerichtet, rueckkehr, WURZEL } from './zahlung-stub.mjs';

function htmlDateien(ordner = '') {
  return readdirSync(join(WURZEL, ordner), { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith('.') || ['tests', 'node_modules'].includes(e.name)) return [];
    const pfad = join(ordner, e.name);
    if (e.isDirectory()) return htmlDateien(pfad);
    return e.name.endsWith('.html') ? [pfad] : [];
  });
}

test('genau fuenf Seiten laden booking.js, jede laedt zahlung.js davor', () => {
  const mitMaske = htmlDateien().filter((f) => /<script src="[^"]*js\/booking\.js"/.test(quelle(f)));
  const davor = mitMaske.filter((f) => /<script src="(\.\.?)\/js\/zahlung\.js" defer><\/script>[\s\S]*<script src="\1\/js\/booking\.js" defer><\/script>/.test(quelle(f)));
  assert.deepEqual(mitMaske.sort(), ['appartements-nyon/index.html', 'index.html', 'nyon/index.html', 'solothurn/index.html', 'zurich/index.html']);
  assert.deepEqual(davor.sort(), mitMaske);
});

test('sieben Sprachen, jeder Dialog in der Sprache der Buchung, ohne Platzhalterrest', async () => {
  const texte = eingerichtet().modul.KONFIG.texte;
  assert.deepEqual(Object.keys(texte).sort(), ['de', 'en', 'fr', 'it', 'ja', 'ko', 'zh']);
  for (const sprache of Object.keys(texte)) {
    const dank = eingerichtet({ suche: '?payment=return', sprache });
    assert.ok(dank.dialog.textContent.includes(texte[sprache].titel_dank), sprache);
    const erste = await rueckkehr({ suche: '' });
    erste.lager.m.set('amZahlung.v1', JSON.stringify({ ...erste.gemerkt, sprache }));
    const s = await rueckkehr({ suche: '', lager: erste.lager, uhr: erste.uhr });
    assert.equal(s.ansicht, 'offen');
    assert.ok(s.dialog.textContent.includes(texte[sprache].titel_offen), sprache);
    const sichtbar = s.dialog.firstChild.textContent;
    assert.ok(sichtbar.includes('90') && !/[{}]/.test(sichtbar), sprache);
  }
});

test('eine unbekannte Sprache faellt auf Englisch', () => {
  const s = eingerichtet({ suche: '?payment=return', sprache: 'pt' });
  assert.ok(s.dialog.textContent.includes(s.modul.KONFIG.texte.en.titel_dank));
});
