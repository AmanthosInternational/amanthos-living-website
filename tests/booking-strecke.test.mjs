// Buchungsstrecke Living: Befunde 5, 7, 8, 9, 10 und 12 aus dem Stresstest vom
// 17.12.2026 (amanthos-platform docs/research/buchungsstrecke-stresstest-2026-12-17.md).
// Laeuft mit node --test tests/, ohne Abhaengigkeiten; echter Code im Seiten-Stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import vm from 'node:vm';
import { join } from 'node:path';
import { quelle, seite, ruhe, LINK, WURZEL } from './zahlung-stub.mjs';

const SPRACHEN = ['de', 'en', 'fr', 'it', 'ja', 'ko', 'zh'];
const SEITEN = ['index.html', 'zurich/index.html', 'solothurn/index.html', 'nyon/index.html', 'appartements-nyon/index.html'];
const BOOKING = quelle('js/booking.js');
const wert = (o, k) => k.split('.').reduce((a, p) => (a ? a[p] : undefined), o);
const ANGEBOTE = JSON.parse(quelle('tests/fixtures/offers-nyal.json'));
const ERSTES = ANGEBOTE.offers[0];
const DEEPLINK = `?arrival=2027-02-14&departure=2027-02-17&adults=2&room=${ERSTES.unitGroupId}&rate=${ERSTES.ratePlanCode}&property=NYAL`;

// booking.js ist gekapselt: einzelne Funktionen fuer Einheitstests herausschneiden.
function schneide(name) {
  const i = BOOKING.indexOf('function ' + name + '(');
  let tiefe = 0;
  for (let k = BOOKING.indexOf('{', i); k < BOOKING.length; k += 1) {
    if (BOOKING[k] === '{') tiefe += 1;
    else if (BOOKING[k] === '}' && (tiefe -= 1) === 0) return BOOKING.slice(i, k + 1);
  }
  throw new Error(name);
}

// Seite mit Angebots-Antwort; gets zaehlt die Angebotsabfragen.
function strecke({ suche = '', offers = () => ({ status: 200, daten: ANGEBOTE }), buchung } = {}) {
  const s = seite({
    suche,
    antwort: (pfad, body) => {
      if (pfad === '/api/offers') return offers();
      if (pfad === '/api/bookings') return buchung ? buchung(body) : { status: 201, daten: { success: true, confirmationId: 'TEST-0003', paymentRequired: true, paymentLink: LINK } };
      return { status: 200, daten: {} };
    },
  });
  s.fenster.amMeta = { event: () => {}, tracking: () => null };
  s.verlauf = [];
  s.fenster.history.pushState = (z) => s.verlauf.push(['push', z.amBuchung, z.index]);
  const ersetzen = s.fenster.history.replaceState;
  s.fenster.history.replaceState = (z, t, adresse) => {
    if (z && z.amBuchung) s.verlauf.push(['ersetzen', z.amBuchung, z.index]);
    else ersetzen(z, t, adresse);
  };
  s.angebotsfragen = () => s.spur.gets.filter((g) => g.url.includes('/api/offers')).length;
  s.suchen = (anreise = '2027-02-14', abreise = '2027-02-17') => {
    s.doc.getElementById('bb-location').value = 'NYAL';
    s.doc.getElementById('bb-checkin').dataset.date = anreise;
    s.doc.getElementById('bb-checkout').dataset.date = abreise;
    s.doc.getElementById('bb-guests').value = '2';
    s.doc.getElementById('bookingSearchBtn').click();
  };
  s.zurueck = (zustand) => (s.fenster.hoerer.popstate || []).forEach((f) => f({ state: zustand }));
  s.bereit = () => (s.doc.hoerer.DOMContentLoaded || []).forEach((f) => f());
  s.fenster_ = (id) => s.doc.body.kinder.find((k) => k.id === id);
  return s;
}

// ---------- Befund 5: Schluessel und Ratencode ----------

test('Befund 5: jeder Schluessel, den booking.js liest, steht in allen sieben Sprachen', () => {
  const schluessel = new Set([...BOOKING.matchAll(/(?:window\.t|_polT|\bt)\(\s*'([a-z0-9_.]+)'/g)].map((m) => m[1]));
  assert.ok(schluessel.size > 40, 'Schluessel nicht gefunden');
  for (const l of SPRACHEN) {
    const d = JSON.parse(quelle(`locales/${l}.json`));
    const fehlt = [...schluessel].filter((k) => typeof wert(d, k) !== 'string');
    assert.deepEqual(fehlt, [], `${l} fehlt`);
  }
});

test('Befund 5: Buchungsleiste und Formular der fuenf Buchungsseiten sind in allen Sprachen uebersetzt', () => {
  for (const seiteDatei of SEITEN) {
    const html = quelle(seiteDatei);
    const schluessel = [...html.matchAll(/data-i18n(?:-placeholder)?="((?:booking|booking_bar)\.[^"]+)"/g)].map((m) => m[1]);
    for (const l of SPRACHEN) {
      const d = JSON.parse(quelle(`locales/${l}.json`));
      assert.deepEqual(schluessel.filter((k) => typeof wert(d, k) !== 'string'), [], `${seiteDatei} ${l}`);
    }
  }
});

test('Befund 5: Upgrade-Karte zeigt das Etikett der Rate, nie den Ratencode aus Apaleo', () => {
  assert.doesNotMatch(BOOKING, /escapeHtml\(upgrade\.ratePlanName/);
  assert.match(BOOKING, /upsell-upgrade-rate">' \+ escapeHtml\(friendlyRateName\(upgrade\)\)/);
});

test('Befund 5: Upgrade-Karte im Extras-Schritt nennt "Non-Refundable", nicht "NON-REFUNDABLE RO_IBE"', async () => {
  const s = strecke({ suche: DEEPLINK }).laden('js/deeplink.js', 'js/zahlung.js', 'js/booking.js');
  await ruhe();
  const karten = s.doc.getElementById('upsellUpgradeCards').innerHTML;
  assert.match(karten, /upsell-upgrade-rate">Non-Refundable</);
  assert.doesNotMatch(karten, /RO_IBE/);
});

// Sprachdateien ueber ein unechtes XMLHttpRequest; beantwortet wird erst auf Abruf,
// so wie am Handy die Antworten nach dem Deeplink eintreffen.
function mitSprachdateien(s) {
  const anfragen = [];
  s.fenster.XMLHttpRequest = class {
    open(m, url) { this.url = url; anfragen.push(this); }
    send() {}
  };
  // Der Stub kennt keine eigenen Ereignisse; hier wie im Browser an die Hoerer verteilen.
  s.fenster.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } };
  s.doc.dispatchEvent = (e) => (s.doc.hoerer[e.type] || []).forEach((f) => f(e));
  return () => anfragen.splice(0).forEach((a) => {
    a.readyState = 4; a.status = 200; a.responseText = quelle('locales/' + a.url.split('/').pop()); a.onreadystatechange();
  });
}

test('Befund 5: Gaestezeile folgt der Seitensprache beim ersten Laden, ohne als gewaehlt zu gelten', () => {
  // Echter Ablauf: i18n.js laedt die Sprachdateien, booking.js hoert zu. i18n.js meldet
  // languageChanged nur beim Wechsel durch den Gast, deshalb ein eigenes Ereignis.
  const s = strecke();
  const antworten = mitSprachdateien(s);
  s.laden('js/i18n.js', 'js/booking.js');
  const zeile = s.doc.getElementById('guestsLabel');
  s.doc.getElementById('bb-guests').value = '2';
  antworten();
  assert.equal(zeile.textContent, '2 Erwachsene');
  assert.equal(zeile.classList.contains('has-value'), false);
});

test('Befund 5: per Deeplink gesetzte Gaeste zeigen nie den Schluessel, auch wenn die Sprache spaeter kommt', async () => {
  const s = strecke({ suche: DEEPLINK });
  const antworten = mitSprachdateien(s);
  s.laden('js/i18n.js', 'js/deeplink.js', 'js/zahlung.js', 'js/booking.js');
  await ruhe();
  const zeile = s.doc.getElementById('guestsLabel');
  antworten();
  assert.equal(zeile.textContent, '2 Erwachsene');
  assert.doesNotMatch(zeile.textContent, /booking\./);
  assert.equal(zeile.classList.contains('has-value'), true, 'gewaehlt bleibt gewaehlt');
});

// ---------- Befund 8: Doppeltipp auf Suchen ----------

test('Befund 8: zweiter Tipp mit denselben Werten waehrend der Abfrage loest keine zweite aus', async () => {
  const s = strecke({ offers: () => 'offen' }).laden('js/booking.js');
  s.suchen();
  s.suchen();
  await ruhe();
  assert.equal(s.angebotsfragen(), 1);
  assert.equal(s.doc.getElementById('bookingSearchBtn').getAttribute('aria-busy'), 'true');
  s.suchen('2027-02-15', '2027-02-17');
  await ruhe();
  assert.equal(s.angebotsfragen(), 2, 'neue Werte duerfen neu suchen');
});

test('Befund 8: nach der Antwort sucht derselbe Tipp wieder, eine abgeloeste Antwort wird verworfen', async () => {
  let n = 0;
  const s = strecke({
    offers: () => {
      n += 1;
      if (n === 1) return { status: 200, daten: { offers: [] } };
      return { status: 200, daten: ANGEBOTE };
    },
  }).laden('js/booking.js');
  s.suchen();
  await ruhe();
  assert.equal(s.doc.getElementById('bookingSearchBtn').getAttribute('aria-busy'), null);
  s.suchen();
  await ruhe();
  assert.equal(s.angebotsfragen(), 2);
  assert.match(s.doc.getElementById('offersGrid').innerHTML, /class="offer-card/);
  // Abgeloest: Antworten und Fehler einer aelteren Abfrage werden verworfen.
  assert.match(BOOKING, /\.then\(function \(data\) \{\n    if \(lauf !== offersLauf\.nr\) return;/);
  assert.match(BOOKING, /\.catch\(function \(err\) \{\n    if \(lauf !== offersLauf\.nr\) return;/);
});

// ---------- Befund 7: Zurueck-Taste ----------

test('Befund 7: Angebote, Extras und Formular stehen im Verlauf; Zurueck und Vor wechseln den Schritt', async () => {
  const s = strecke({ suche: DEEPLINK }).laden('js/deeplink.js', 'js/zahlung.js', 'js/booking.js');
  await ruhe();
  s.bereit();
  const parken = s.doc.getElementById('extra-parking');
  parken.checked = true;
  parken.ausloesen('change');
  s.doc.getElementById('upsellContinueBtn').click();
  // Per Deeplink ersetzt der erste Schritt den Seiteneintrag: Zurueck von den Angeboten fuehrt zur Herkunft.
  assert.deepEqual(s.verlauf, [['ersetzen', 'angebote', null], ['push', 'extras', 0], ['push', 'formular', null]]);
  const upsell = s.doc.getElementById('upsellSection');
  const formular = s.doc.getElementById('guestForm');
  const buchung = s.doc.getElementById('booking');

  s.zurueck({ amBuchung: 'extras', index: 0 });
  assert.deepEqual([formular.style.display, upsell.style.display], ['none', 'block']);
  s.zurueck({ amBuchung: 'angebote', index: null });
  assert.deepEqual([upsell.style.display, buchung.style.display], ['none', 'block']);
  s.zurueck(null);
  assert.equal(buchung.style.display, 'none');
  s.zurueck({ amBuchung: 'extras', index: 0 });
  assert.deepEqual([buchung.style.display, upsell.style.display], ['block', 'block']);
  assert.equal(parken.checked, true, 'Vor behaelt die Extras');
  assert.match(s.doc.getElementById('priceSummary').innerHTML, /Extras/, 'Extras weiter im Preis');
  assert.equal(s.angebotsfragen(), 1, 'Zurueck und Vor fragen nicht neu');
  assert.equal(s.verlauf.length, 3, 'der Verlauf selbst schreibt keine Eintraege');
});

test('Befund 7: Sprungmarke ohne Buchung bleibt unberuehrt, nach der Buchung bleibt die Zahlungsansicht', async () => {
  const s = strecke().laden('js/booking.js');
  const buchung = s.doc.getElementById('booking');
  buchung.style.display = 'block';
  s.zurueck(null);
  assert.equal(buchung.style.display, 'block');

  const t = strecke({ suche: DEEPLINK }).laden('js/deeplink.js', 'js/zahlung.js', 'js/booking.js');
  await ruhe();
  t.bereit();
  t.doc.getElementById('upsellContinueBtn').click();
  for (const [id, w] of [['guest-first', 'Test'], ['guest-last', 'Gast'], ['guest-email', 'gast@example.com'], ['guest-phone', '']]) {
    t.doc.getElementById(id).value = w;
  }
  t.doc.getElementById('confirmBookingBtn').click();
  await ruhe();
  assert.deepEqual(t.spur.ziele, [LINK]);
  t.zurueck({ amBuchung: 'angebote', index: null });
  assert.deepEqual([t.doc.getElementById('upsellSection').style.display, t.doc.getElementById('guestForm').style.display], ['block', 'block']);
});

test('Befund 7: Zurueck-Knopf im Formular ersetzt den Eintrag statt einen neuen anzulegen', async () => {
  const s = strecke({ suche: DEEPLINK }).laden('js/deeplink.js', 'js/zahlung.js', 'js/booking.js');
  await ruhe();
  s.bereit();
  s.doc.getElementById('upsellContinueBtn').click();
  s.doc.getElementById('cancelBookingBtn').click();
  assert.deepEqual(s.verlauf.at(-1), ['ersetzen', 'angebote', null]);
});

test('Befund 7: eine Suche auf der Seite legt einen eigenen Eintrag an, Zurueck zeigt wieder die Suchleiste', async () => {
  const s = strecke().laden('js/booking.js');
  s.suchen();
  await ruhe();
  assert.deepEqual(s.verlauf, [['push', 'angebote', null]]);
  s.zurueck(null);
  assert.equal(s.doc.getElementById('booking').style.display, 'none');
});

// ---------- Befund 9: Tastatur und Vorleser ----------

test('Befund 9: Ort, Daten und Gaeste sind Knoepfe, Enter oeffnet, Escape schliesst und gibt den Fokus zurueck', () => {
  const s = strecke().laden('js/booking.js');
  for (const id of ['locationWrap', 'daterangeWrap', 'guestsWrap']) {
    const feld = s.doc.getElementById(id);
    assert.deepEqual([feld.getAttribute('role'), feld.getAttribute('tabindex'), feld.getAttribute('aria-haspopup')], ['button', '0', 'dialog'], id);
  }
  const ort = s.doc.getElementById('locationWrap');
  const ev = ort.ausloesen('keydown', { key: 'Enter' });
  assert.equal(ev.defaultPrevented, true);
  const fenster = s.fenster_('locationDropdown');
  assert.ok(fenster && fenster.classList.contains('open'), 'Auswahl offen');
  assert.notEqual(s.doc.activeElement, ort, 'Fokus im Auswahlfenster');
  (s.doc.hoerer.keydown || []).forEach((f) => f({ key: 'Escape' }));
  assert.equal(fenster.classList.contains('open'), false);
  assert.equal(s.doc.activeElement, ort);
  const gast = s.doc.getElementById('guestsWrap');
  gast.ausloesen('keydown', { key: ' ' });
  assert.ok(s.fenster_('guestsDropdown').classList.contains('open'));
  assert.equal(ort.ausloesen('keydown', { key: 'a' }).defaultPrevented, false, 'andere Tasten bleiben frei');
});

test('Befund 9: Kalendertage tragen das volle Datum, Karten und Sprachknopf ohne abweichendes aria-label', () => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(schneide('pad') + schneide('toISO') + schneide('tagBeschriftung'), ctx);
  assert.equal(vm.runInContext('tagBeschriftung(new Date(2027, 1, 14, 12))', ctx), 'Sunday, February 14, 2027');
  ctx.window.getLang = () => 'de';
  assert.equal(vm.runInContext('tagBeschriftung(new Date(2027, 1, 14, 12))', ctx), 'Sonntag, 14. Februar 2027');
  assert.match(BOOKING, /data-day="' \+ d \+ '" aria-label="' \+ escapeHtml\(tagBeschriftung\(date\)\)/);
  assert.doesNotMatch(BOOKING, /role="button" aria-label="Select '/);
  assert.doesNotMatch(quelle('js/i18n.js'), /class="lang-toggle" aria-label=/);
});

test('Befund 9: Etikett "flexibel" erreicht Kontrast 4.5:1 auf seinem Grund', () => {
  const css = quelle('css/style.css');
  const regeln = [...css.matchAll(/\.offer-category\.refundable\{background:rgba\(5,150,105,\.1\);color:(#[0-9A-Fa-f]{6})\}/g)];
  assert.equal(regeln.length, 1);
  const lum = (rgb) => {
    const k = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
  };
  const hex = regeln[0][1];
  const text = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const grund = [5, 150, 105].map((v) => 255 * 0.9 + v * 0.1);
  const kontrast = (lum(grund) + 0.05) / (lum(text) + 0.05);
  assert.ok(kontrast >= 4.5, `Kontrast ${kontrast.toFixed(2)}`);
});

// ---------- Befund 10: Ladezeit ----------

test('Befund 10: Hero hochkant als Ausschnitt, jede Quelle hat ein passendes Vorladen, Dateien vorhanden', () => {
  const html = quelle('index.html');
  const quellen = [...html.matchAll(/<source (?:media="([^"]+)" )?srcset="([^"]+)" sizes="([^"]+)" type="image\/webp">/g)]
    .filter((m) => m[2].includes('landing-hero'));
  assert.equal(quellen.length, 2);
  for (const [, media, srcset, sizes] of quellen) {
    const medium = media || '(orientation: landscape)';
    assert.ok(html.includes(`<link rel="preload" as="image" type="image/webp" media="${medium}" imagesrcset="${srcset}" imagesizes="${sizes}">`), medium);
    for (const teil of srcset.split(', ')) {
      const [datei, breite] = teil.split(' ');
      assert.ok(existsSync(join(WURZEL, datei)), datei);
      assert.match(breite, /^\d+w$/);
    }
  }
  const hoch = quellen.find((m) => m[1] === '(orientation: portrait)');
  for (const teil of hoch[2].split(', ')) assert.ok(statSync(join(WURZEL, teil.split(' ')[0])).size < 40000, teil);
  assert.doesNotMatch(html, /<link rel="preload" href="\.\/images\/landing-hero\.webp"/);
});

test('Befund 10: Englisch und Seitensprache laden gleichzeitig, angewendet wird erst mit beiden', () => {
  const s = seite({ sprache: 'de' });
  const anfragen = [];
  s.fenster.XMLHttpRequest = class {
    open(m, url) { this.url = url; anfragen.push(this); }
    send() {}
  };
  s.laden('js/i18n.js');
  assert.deepEqual(anfragen.map((a) => a.url.split('/').pop()).sort(), ['de.json', 'en.json']);
  const antworten = (a) => { a.readyState = 4; a.status = 200; a.responseText = quelle('locales/' + a.url.split('/').pop()); a.onreadystatechange(); };
  antworten(anfragen.find((a) => a.url.endsWith('en.json')));
  assert.equal(s.fenster.t('booking.flexible'), 'Flexible', 'vor de.json gilt Englisch');
  antworten(anfragen.find((a) => a.url.endsWith('de.json')));
  assert.equal(s.fenster.t('booking.flexible'), 'Flexibel');
});

// ---------- Befund 12: Fehlertexte ----------

async function buchenMit(antwortStatus, error) {
  const erstes = ANGEBOTE.offers[0];
  const s = strecke({
    suche: `?arrival=2027-02-14&departure=2027-02-17&adults=2&room=${erstes.unitGroupId}&rate=${erstes.ratePlanCode}&property=NYAL`,
    buchung: () => ({ status: antwortStatus, daten: { error } }),
  });
  s.laden('js/deeplink.js', 'js/zahlung.js', 'js/booking.js');
  await ruhe();
  for (const [id, w] of [['guest-first', 'Test'], ['guest-last', 'Gast'], ['guest-email', 'gast@example.com'], ['guest-phone', '']]) {
    s.doc.getElementById(id).value = w;
  }
  s.doc.getElementById('confirmBookingBtn').click();
  await ruhe();
  return s.doc.getElementById('bookingStatus').textContent;
}

test('Befund 12: Gaeste lesen nie den Rohtext oder Code des Servers, sondern den Text nach Status', async () => {
  assert.equal(await buchenMit(409, 'gastcode_unbekannt'), 'This offer can no longer be booked online. Please search again or contact us at info@amanthosliving.com.');
  assert.equal(await buchenMit(429, 'Online booking is not possible right now. Please contact x.'), 'Online booking is not possible right now. Please try again in a few minutes or contact us at info@amanthosliving.com.');
  assert.equal(await buchenMit(502, 'Booking could not be created.'), 'Booking failed. Please try again or contact us at info@amanthosliving.com.');
  assert.doesNotMatch(BOOKING, /showStatus\('error', (?:data|linkData)\.error/);
});

// ---------- Befund 5 (Rest, F3): Kalender und Extras in der Seitensprache ----------

test('Befund 5 (Rest): Datumszeile, Monat und Wochentage folgen der Sprache, Englisch bleibt wie bisher', () => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(BOOKING.slice(BOOKING.indexOf('var MONTHS_FULL'), BOOKING.indexOf('var cal = {')), ctx);
  const lauf = (lang, code) => { ctx.window.getLang = () => lang; return vm.runInContext(code, ctx); };
  const sonntag = 'new Date(2027, 1, 14, 12)';
  assert.equal(lauf('en', `fmtDate(${sonntag})`), 'Sun, 14 Feb');
  assert.equal(lauf('en', 'monatsTitel(11, 2026)'), 'December 2026');
  assert.deepEqual([...lauf('en', 'wochentagKoepfe()')], ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
  assert.equal(lauf('de', `fmtDate(${sonntag})`), 'So., 14. Feb.');
  assert.equal(lauf('de', 'monatsTitel(11, 2026)'), 'Dezember 2026');
  assert.deepEqual([...lauf('de', 'wochentagKoepfe()')], ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
  assert.equal(lauf('fr', 'monatsTitel(11, 2026)'), 'Décembre 2026');
  assert.deepEqual([...lauf('fr', 'wochentagKoepfe()')], ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di']);
  assert.deepEqual([...lauf('it', 'wochentagKoepfe()')], ['Lu', 'Ma', 'Me', 'Gi', 'Ve', 'Sa', 'Do']);
  assert.equal(lauf('ja', 'monatsTitel(11, 2026)'), '2026年12月');
  assert.deepEqual([...lauf('zh', 'wochentagKoepfe()')], ['一', '二', '三', '四', '五', '六', '日']);
  assert.deepEqual([...lauf('ko', 'wochentagKoepfe()')], ['월', '화', '수', '목', '금', '토', '일']);
});

test('Befund 5 (Rest): Schnellwahl und Monatsknoepfe tragen Schluessel, die in allen sieben Sprachen stehen', () => {
  const picks = BOOKING.slice(BOOKING.indexOf('function buildCalendar('), BOOKING.indexOf("'<div class=\"cal-body\">"));
  assert.doesNotMatch(picks, /data-pick="[^"]+">/, 'jede Schnellwahl hat einen Schluessel');
  const schluessel = [...BOOKING.matchAll(/data-i18n(?:-aria)?="([a-z_.]+)"/g)].map((m) => m[1]);
  for (const k of ['calendar.tonight', 'calendar.this_weekend', 'calendar.next_weekend', 'calendar.one_week', 'calendar.prev_month', 'calendar.next_month']) {
    assert.ok(schluessel.includes(k), k);
  }
  for (const l of SPRACHEN) {
    const d = JSON.parse(quelle(`locales/${l}.json`));
    assert.deepEqual(schluessel.filter((k) => typeof wert(d, k) !== 'string'), [], l);
  }
  // Uebersetzt wird bei der ersten Anwendung der Sprache und bei jedem Wechsel.
  assert.match(BOOKING, /addEventListener\('translationsApplied', kalenderUebersetzen\)/);
  assert.match(BOOKING, /addEventListener\('languageChanged', kalenderUebersetzen\)/);
});

test('Befund 5 (Rest): im Extras-Block der Buchungsseiten steht kein Text ohne Schluessel', () => {
  for (const seiteDatei of ['index.html', 'zurich/index.html', 'solothurn/index.html', 'nyon/index.html']) {
    const html = quelle(seiteDatei);
    const a = html.indexOf('id="upsellSection"');
    const block = html.slice(a, html.indexOf('</button>', html.indexOf('id="upsellContinueBtn"')) + 9);
    const nackt = [];
    for (const m of block.matchAll(/>([^<]+)</g)) {
      const text = m[1].replace(/&[a-z]+;/g, ' ').trim();
      if (!text || /^CHF [0-9.]+$/.test(text)) continue;
      const tag = block.slice(block.lastIndexOf('<', m.index), m.index + 1);
      if (!/data-i18n="booking\./.test(tag)) nackt.push(text);
    }
    assert.deepEqual(nackt, [], seiteDatei);
    assert.match(block, /CHF [0-9.]+ <span data-i18n="booking\.per_day">\/ day<\/span>/, seiteDatei + ' Parkplatz je Tag');
  }
  assert.match(BOOKING, /_polT\('booking\.upgrade_btn', 'Upgrade'\)/);
  assert.match(BOOKING, /_polT\('booking\.per_day', '\/ day'\)/);
  assert.doesNotMatch(BOOKING, /' \/ day \\u00D7 '/);
});
