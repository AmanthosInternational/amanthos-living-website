// js/zahlung-drin-living.js mit js/zahlung-drin.js, echter Code auf echten Code: jede Ansicht in sieben
// Sprachen, Verweise und Kontakt gegen die Seiten dieses Repos, die Kurtaxe neben dem Betrag und die
// Schutzregeln der Zahlung mit den Werten der drei Haeuser. fetch, Drop-in und Bank sind gestellt, alle
// Angaben zum Gast erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { drin, ruhe, quelle, lagerMit, speicher, ok, gebucht, aktion, BODY, API, SITZUNG, VORGANG, NUMMER, MINUTE } from './zahlung-drin-stub.mjs';

const DATEI = 'js/zahlung-drin-living.js';
const SPRACHEN = ['de', 'en', 'fr', 'it', 'ja', 'ko', 'zh'];
const HAEUSER = ['GBAL', 'NYAL', 'GNBE'];
const HAUS = 'NYAL';
const ergebnis = (e, mehr = {}) => ok({ ergebnis: e, ...mehr });
const beiDerBank = ergebnis('pruefung', { bank: true });
const aus = { status: 409, daten: { grund: 'aus' } };
const LAGEN = {
  zahlen: {}, pruefung: { zahlen: ergebnis('pruefung'), stand: ergebnis('pruefung') }, gebucht: {},
  abgelehnt: { zahlen: ergebnis('abgelehnt') }, nicht_verfuegbar: { zahlen: ergebnis('nicht_verfuegbar') },
  klaerung: { zahlen: ergebnis('klaerung') }, geaendert: { start: { status: 409, daten: { grund: 'betrag' } } },
  fehler: { zahlen: { status: 400, daten: {} } }, bank: { zahlen: 'bricht', stand: beiDerBank },
  abgebrochen: { zahlen: 'bricht', stand: (b) => (b.abbrechen ? ergebnis('abgelehnt') : beiDerBank) },
};

function living(opts = {}) {
  const s = drin({ ...opts, einrichten: false }).laden(DATEI);
  s.haus = s.fenster.amZahlungDrinHaus;
  s.drin.einrichten({ api: API, ...s.haus });
  s.buchen = (mehr) => s.starten({ body: { ...BODY(), propertyId: HAUS }, ...mehr });
  return s;
}
async function inAnsicht(name, sprache) {
  const s = living({ routen: LAGEN[name] });
  await s.buchen({ sprache });
  if (!['zahlen', 'geaendert'].includes(name)) await s.zahlen();
  if (['bank', 'abgebrochen'].includes(name)) await s.vor(2500);
  if (name === 'abgebrochen') { s.knopfDrin('abbrechen').click(); await ruhe(); }
  assert.equal(s.sicht, name);
  return s;
}
const links = (s) => s.dialogDrin.alle((k) => k.tagName === 'A').map((k) => k.href);
const absatz = (s) => s.dialogDrin.children[1].children[1].textContent;

const RECHT = { de: ['/terms/#de', '/privacy/'], en: ['/terms/', '/privacy/'] };
const POST = 'info@amanthosliving.com', TELEFON = '+41 41 562 97 00';
const datei = (verweis) => `${verweis.split('#')[0].slice(1)}index.html`;
const flach = (x) => (typeof x === 'object' ? Object.values(x).map(flach).join('\n') : x);
const stellen = (x, pfad = '') => Object.keys(x).flatMap((k) => (typeof x[k] === 'object' ? stellen(x[k], `${pfad}${k}.`) : [`${pfad}${k}`])).sort();

for (const name of Object.keys(LAGEN)) {
  test(`Ansicht ${name}: vollstaendig in sieben Sprachen, mit den Verweisen von Living`, async () => {
    const gesehen = new Set();
    for (const sprache of SPRACHEN) {
      const s = await inAnsicht(name, sprache);
      const alles = s.dialogDrin.children[1].textContent;
      assert.doesNotMatch(alles, /undefined|\bnull\b|\{|mulin|chalet|\u00df|\u2014/i, sprache);
      assert.ok(s.dialogDrin.children[1].children.slice(0, 2).every((k) => k.textContent.length > 3), sprache);
      assert.ok(s.dialogDrin.alle((k) => k.tagName === 'BUTTON' && k.getAttribute('data-knopf')).every((k) => k.textContent));
      const kontakt = ['abgelehnt', 'nicht_verfuegbar', 'klaerung', 'fehler'].includes(name);
      assert.deepEqual(links(s), name === 'zahlen' ? RECHT[sprache] || RECHT.en : kontakt ? [`mailto:${POST}`, `tel:${TELEFON.replace(/ /g, '')}`] : [], sprache);
      gesehen.add(alles);
    }
    assert.equal(gesehen.size, SPRACHEN.length);
  });
}

test('Texte: fuenf Sprachen stehen ganz in der Datei, mit den Stellen der Vorgabe, keine auf Englisch', () => {
  const s = living();
  assert.deepEqual(Object.keys(s.haus.texte), SPRACHEN);
  const soll = stellen(s.drin.TEXTE.de), en = s.drin.TEXTE.en;
  const wert = (x, pfad) => pfad.split('.').reduce((y, k) => y[k], x);
  for (const sprache of ['fr', 'it', 'ja', 'ko', 'zh']) {
    const eigen = s.haus.texte[sprache];
    assert.deepEqual(stellen(eigen), soll, sprache);
    for (const pfad of soll) { // Contact heisst auf Franzoesisch gleich.
      assert.ok(wert(eigen, pfad).trim() && (wert(eigen, pfad) !== wert(en, pfad) || pfad === 'impressum'), `${sprache} ${pfad}`);
    };
    assert.ok(eigen.zahlen[1].includes('{betrag}'), sprache);
  }
  const [de, enEigen] = ['de', 'en'].map((sprache) => stellen(s.haus.texte[sprache]));
  assert.deepEqual(de, ['gebucht.0', 'gebucht.1', 'knopf.andere', 'nicht_verfuegbar.0', 'pruefung.2']);
  assert.deepEqual(enEigen, de);
  assert.doesNotMatch(flach(s.haus.texte), /\bZimmer\b|\broom\b|\bchambre\b|\bcamera\b/i);
});

// Alle sieben Dateien translations/<Kennung>.json der Drop-in-Version 6.51.0 gab es am 30.12.2026.
test('Kennung des Drop-in: je Sprache die eigene, unbekannt wird Englisch', async () => {
  const soll = { de: /^de-/, en: /^en-/, fr: /^fr-FR$/, it: /^it-IT$/, ja: /^ja-JP$/, ko: /^ko-KR$/, zh: /^zh-CN$/, xx: /^en-/ };
  for (const [sprache, muster] of Object.entries(soll)) {
    const s = living({ routen: { zahlen: ergebnis('abgelehnt') } }), gesehen = [];
    await s.buchen({ sprache });
    const echt = s.fenster.AdyenWeb.AdyenCheckout;
    s.fenster.AdyenWeb.AdyenCheckout = (o) => { gesehen.push(o.locale); return echt(o); };
    await s.zahlen();
    s.knopfDrin('nochmals').click();
    await ruhe();
    assert.equal(gesehen.length, 1);
    assert.match(gesehen[0], muster, sprache);
  }
});

test('gebucht und die lange Pruefung sagen, dass die Bestaetigung bis rund eine Stunde braucht', async () => {
  const stunde = { de: /innerhalb rund einer Stunde/, en: /within about an hour/, fr: /environ une heure/, it: /circa un'ora/, ja: /約1時間以内/, ko: /약 1시간 이내/, zh: /大约一小时内/ };
  for (const sprache of SPRACHEN) {
    const s = await inAnsicht('gebucht', sprache);
    assert.match(absatz(s), stunde[sprache]);
    assert.ok(s.dialogDrin.textContent.includes(NUMMER));
    const p = await inAnsicht('pruefung', sprache);
    await p.vor(10 * MINUTE);
    assert.match(absatz(p), stunde[sprache]);
  }
});

test('Haus mit Kurtaxe: der Dialog nennt den Betrag ohne sie und sie separat, in jeder Sprache', async () => {
  for (const sprache of SPRACHEN) {
    const s = living();
    s.drin.einrichten({ api: API, ...s.haus.mitKurtaxe('CHF 18.00') });
    await s.buchen({ sprache });
    const text = s.dialogDrin.children[1].textContent;
    assert.ok(text.includes('CHF 18.00') && /\d[.,]\d\d/.test(text.replace('CHF 18.00', '')), `${sprache}: ${text}`);
    assert.doesNotMatch(text, /[{}]|undefined/);
  }
});

test('Haus ohne Kurtaxe: kein Satz dazu, auch nicht nach einem Haus mit Kurtaxe auf derselben Seite', async () => {
  const s = living(), { haus } = s;
  const vorher = JSON.stringify(haus.texte);
  s.drin.einrichten({ api: API, ...haus.mitKurtaxe('CHF 18.00') });
  assert.equal(JSON.stringify(haus.texte), vorher, 'die Werte bleiben unberuehrt');
  for (const betrag of ['', undefined]) assert.equal(JSON.stringify(haus.mitKurtaxe(betrag).texte), vorher);
  s.drin.einrichten({ api: API, ...haus.mitKurtaxe('') });
  await s.starten({ body: { ...BODY(), propertyId: 'GBAL' }, sprache: 'de' });
  assert.doesNotMatch(s.dialogDrin.textContent, /Kurtaxe|18\.00/);
});

test('ein Vorgang jedes der drei Haeuser wird auf der Startseite fertig', async () => {
  for (const haus of HAEUSER) {
    const s = living({ lager: lagerMit({ haus }) });
    await ruhe();
    assert.deepEqual([[...s.haus.haeuser], s.sicht, s.wege('stand').length], [HAEUSER, 'gebucht', 1], haus);
  }
});

test('Verweise: die Seiten gibt es, Deutsch springt zur deutschen Fassung; Kontakt wie auf der Website', () => {
  const { haus } = living();
  for (const sprache of ['de', 'en']) {
    assert.deepEqual(Object.keys(haus.verweise[sprache]), ['agb', 'datenschutz', 'impressum']);
    for (const seite of Object.values(haus.verweise[sprache])) assert.match(quelle(datei(seite)), /<html lang="en"/, seite);
  }
  assert.match(quelle(datei(haus.verweise.de.agb)), /<section lang="de" id="de">/);
  assert.deepEqual({ ...haus.kontakt }, { postfach: POST, telefon: TELEFON });
  assert.ok(quelle('index.html').includes(`<a href="tel:${TELEFON.replace(/ /g, '')}">${TELEFON}</a>`));
  for (const seite of ['index.html', 'imprint/index.html']) assert.ok(quelle(seite).includes(`mailto:${POST}`), seite);
});

test('ein fremder oder beschaedigter Vorgang wird verworfen', async () => {
  for (const haus of ['MUBRIG', 'HCSI', undefined, null, '', HAUS.slice(0, 3), HAUS.toLowerCase(), [HAUS]]) {
    const s = living({ lager: lagerMit({ haus }) });
    await ruhe();
    assert.deepEqual([s.dialogDrin, s.spur.posts.length, s.lager.m.size], [null, 0, 0], String(haus));
    await s.buchen();
    assert.notEqual(s.wege('start')[0].body.sitzung, SITZUNG, String(haus));
    assert.equal(s.stand.haus, HAUS);
  }
});

test('Zahlungslink als Rueckfall: vor dem ersten Zahlversuch, und dann genau einmal', async () => {
  for (const [name, opts] of [
    ['aus', { routen: { start: aus } }], ['Netzfehler', { routen: { start: 'bricht' } }], ['stumm', { routen: { start: 'offen' } }],
    ['Drop-in laedt nicht', { sdk: 'bricht' }], ['Kartenfelder bleiben aus', { sdk: 'felder' }], ['Speicher gesperrt', { lager: speicher(true) }], ['Wunsch des Gasts', {}],
  ]) {
    const s = living(opts);
    await s.buchen();
    if (name === 'Wunsch des Gasts') { s.knopfDrin('andere').click(); assert.equal(s.dialogDrin, null); }
    await s.vor(30 * MINUTE);
    assert.deepEqual([s.rueckfaelle.length, s.dialogDrin, s.wege('zahlen').length], [1, null, 0], name);
  }
});

test('nach einem Zahlversuch fuehrt nichts mehr auf den Zahlungslink, auch nicht nach dem Neuladen', async () => {
  const ungewiss = { stand: ergebnis('pruefung') };
  for (const [name, routen] of [['Netzfehler', { zahlen: 'bricht' }], ['stumm', { zahlen: 'offen' }], ['Serverfehler', { zahlen: { status: 500, daten: null } }], ['bei der Bank', { zahlen: aktion }], ['Pruefung', { zahlen: ergebnis('pruefung') }]]) {
    const s = living({ routen: { ...ungewiss, ...routen } });
    await s.buchen();
    await s.zahlen();
    await s.vor(30 * MINUTE);
    assert.equal(s.knopfDrin('andere'), undefined, name);
    // Derselbe Browser, die Seite neu geladen, der neue Weg ist inzwischen aus: es bleibt beim offenen Vorgang.
    const t = living({ lager: s.lager, uhr: s.uhr, routen: { ...ungewiss, start: aus } });
    await ruhe();
    assert.equal(t.sicht, 'pruefung', name);
    t.knopfDrin('zu').click();
    await t.buchen();
    await t.vor(30 * MINUTE);
    assert.deepEqual([s.rueckfaelle.length, t.rueckfaelle.length, t.wege('start').length, t.stand.vorgang], [0, 0, 0, VORGANG], name);
  }
});

test('nach drei Ablehnungen kein Rueckfall aus dem laufenden Vorgang', async () => {
  const s = living({ routen: { zahlen: ergebnis('abgelehnt') } });
  await s.buchen();
  for (let i = 0; i < 3; i += 1) {
    await s.zahlen();
    assert.deepEqual([s.sicht, s.knopfDrin('andere')], ['abgelehnt', undefined]);
    if (s.knopfDrin('nochmals')) { s.knopfDrin('nochmals').click(); await ruhe(); await ruhe(); assert.equal(s.knopfDrin('andere'), undefined); }
  }
  assert.deepEqual([s.rueckfaelle.length, s.wege('zahlen').length], [0, 3]);
});

test('faellt nach einem Versuch etwas aus, kommt der Fehlertext und nie der Zahlungslink', async () => {
  // Zweite Karte nach einer Ablehnung, die Kartenfelder bleiben diesmal aus.
  const s = living({ routen: { zahlen: ergebnis('abgelehnt') } });
  await s.buchen();
  await s.zahlen();
  s.fenster.__adyenDoubleStumm = true;
  s.knopfDrin('nochmals').click();
  await ruhe();
  await s.vor(MINUTE);
  assert.deepEqual([s.sicht, s.rueckfaelle.length, s.wege('zahlen').length], ['fehler', 0, 1]);
  // Bei der Bank abgebrochen, dann neu geladen und gebucht: der neue Weg faellt aus, der alte Versuch koennte noch gelten.
  for (const start of [aus, 'bricht', 'offen']) {
    const t = await inAnsicht('abgebrochen', 'de');
    const spaeter = living({ lager: t.lager, uhr: t.uhr, routen: { start } });
    await spaeter.buchen();
    await spaeter.vor(MINUTE);
    assert.deepEqual([spaeter.sicht, spaeter.rueckfaelle.length], ['fehler', 0], JSON.stringify(start));
  }
});

test('eine ganze Zahlung: gebucht, gemeldet genau einmal, im Speicher nichts zur Person', async () => {
  const s = living({ routen: { zahlen: gebucht } });
  await s.buchen({ sprache: 'en' });
  await s.zahlen();
  assert.deepEqual(s.namen().filter((n) => n === 'payment_completed').length, 1);
  assert.deepEqual([s.stand.haus, s.stand.gemeldet, s.rueckfaelle.length], [HAUS, true, 0]);
  assert.doesNotMatch(JSON.stringify([...s.lager.m]), /Testvorname|Testnachname|gast@example/);
});

test('Datei: ES5, kein Zugriff auf Seite, Speicher oder Netz', () => {
  const code = quelle(DATEI);
  assert.equal(/innerHTML|console\.|=>|\b(let|const|document|fetch|localStorage|sessionStorage)\b|\u2014|\u00df/.exec(code.replace(/^\/\*[\s\S]*?\*\//, '')), null);
  assert.deepEqual(Object.keys(living().haus), ['haeuser', 'kontakt', 'verweise', 'kurtaxe', 'texte', 'mitKurtaxe']);
});
