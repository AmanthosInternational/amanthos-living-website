// V1 (Auftrag 16.12.2026, wie Mulin PR 66): Der letzte Knopf heisst "Weiter zur Zahlung" mit
// dem Betrag, den die Karte belastet, darueber steht, dass jetzt der volle Betrag per Karte
// bezahlt wird, die Frist von 90 Minuten, bei erstattbarer Rate die kostenlose Stornofrist aus
// dem Angebot und, wo die Kurtaxe separat belastet wird (Nyon), deren Betrag.
// Ohne Browser: die Funktionen werden aus js/booking.js geschnitten und in einem vm-Kontext
// mit gestellten Angeboten ausgefuehrt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const WURZEL = join(dirname(fileURLToPath(import.meta.url)), '..');
const lies = (pfad) => readFileSync(join(WURZEL, pfad), 'utf8');
const SRC = lies('js/booking.js');
const SPRACHEN = ['de', 'en', 'fr', 'it', 'ja', 'ko', 'zh'];
const LOCALES = Object.fromEntries(SPRACHEN.map((l) => [l, JSON.parse(lies('locales/' + l + '.json'))]));
const SEITEN = ['index.html', 'zurich/index.html', 'solothurn/index.html', 'nyon/index.html', 'appartements-nyon/index.html'];
const FUNKTIONEN = ['_polT', 'formatPolicyDate', 'offerCityTax', 'offerRoomAmount', 'offerCurrency', 'getDiscountedTotal',
  'payTotal', 'confirmBtnHtml', 'zahlungDrin', 'payHintText', 'updatePayHint', 'priceSummaryRow', 'updatePriceSummary'];

function schneide(name) {
  const start = SRC.indexOf('\nfunction ' + name + '(');
  assert.ok(start >= 0, 'function ' + name + ' fehlt in js/booking.js');
  let i = SRC.indexOf('{', start);
  let tiefe = 0;
  let quote = null;
  for (; i < SRC.length; i++) {
    const ch = SRC[i];
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (ch === '{') tiefe++;
    else if (ch === '}' && --tiefe === 0) return SRC.slice(start + 1, i + 1);
  }
  throw new Error('Ende von ' + name + ' nicht gefunden');
}

const ICON_ZEILE = SRC.split('\n').find((z) => z.startsWith('var CONFIRM_ICON = '));

// Form der Angebote wie /api/offers (filter_offers in website-backend/server.py).
const angebot = (felder) => ({ unitGroupName: 'Studio', totalGrossAmount: { amount: 216, currency: 'CHF' },
  cityTax: { amount: 0, currency: 'CHF', included: false }, ...felder });
const REFUNDABLE = angebot({ category: 'Refundable', cancellationFee: { dueDateTime: '2027-01-20T15:00:00+01:00' } });
const NONREF = angebot({ category: 'Non-Refundable', cancellationFee: { dueDateTime: '2027-01-01T00:00:00+01:00' } });
const NYON = angebot({ category: 'Refundable', cancellationFee: { dueDateTime: '2027-01-20T15:00:00+01:00' },
  cityTax: { amount: 18, currency: 'CHF', included: false } });

function seite({ offer = REFUNDABLE, extras = 20, promo = null, sprache = 'de', frist = 90, disabled = false } = {}) {
  const hint = { textContent: 'alt', hidden: true };
  const btn = { innerHTML: 'alt', disabled };
  const box = { innerHTML: '' };
  const ctx = {
    selectedOffer: offer,
    appliedPromo: promo,
    confirmBtn: btn,
    guestForm: { querySelector: () => null },
    getExtrasTotal: () => extras,
    escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
    document: { getElementById: (id) => ({ payHint: hint, priceSummary: box })[id] || null },
    window: {
      t: (key) => key.split('.').reduce((o, k) => (o ? o[k] : undefined), LOCALES[sprache]) || key,
      amZahlung: frist === null ? undefined : { FRIST_MIN: frist },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(ICON_ZEILE + '\n' + FUNKTIONEN.map(schneide).join('\n'), ctx);
  ctx.updatePayHint();
  return { hint, btn, box, ctx };
}

const knopftext = (html) => html.replace(/<svg[\s\S]*<\/svg>\s*/, '');
const betragAufKnopf = (html) => Number(knopftext(html).split('\u00A0').pop());
// Letzte Zeile der Preisuebersicht ("Gesamt"), wie sie der Gast sieht.
const gesamtZeile = (s) => { s.ctx.updatePriceSummary(); return Number(s.box.innerHTML.split('CHF ').pop().split('<')[0]); };

test('Knopf: "Weiter zur Zahlung" mit Zimmer und Extras, in allen sieben Sprachen', () => {
  assert.equal(knopftext(seite().btn.innerHTML), 'Weiter zur Zahlung\u00A0· CHF\u00A0236.00');
  assert.equal(knopftext(seite({ sprache: 'en' }).btn.innerHTML), 'Continue to payment\u00A0· CHF\u00A0236.00');
  for (const sprache of SPRACHEN) {
    const text = knopftext(seite({ sprache }).btn.innerHTML);
    assert.equal(text, LOCALES[sprache].booking.pay_continue + '\u00A0· CHF\u00A0236.00', sprache);
  }
  assert.match(seite().btn.innerHTML, /^<svg /);
});

test('Knopfbetrag gleich Gesamt der Preisuebersicht, wo die Kurtaxe nicht separat belastet wird', () => {
  for (const offer of [REFUNDABLE, NONREF]) {
    for (const extras of [0, 20, 60]) {
      const s = seite({ offer, extras });
      assert.equal(betragAufKnopf(s.btn.innerHTML), gesamtZeile(s), offer.category + ' ' + extras);
    }
  }
});

test('Kurtaxe separat (Nyon): Knopf zeigt den Kartenbetrag, die Zeile nennt die Kurtaxe, zusammen das Gesamt', () => {
  const s = seite({ offer: NYON });
  assert.equal(knopftext(s.btn.innerHTML), 'Weiter zur Zahlung\u00A0· CHF\u00A0236.00');
  assert.equal(betragAufKnopf(s.btn.innerHTML), s.ctx.payTotal());
  assert.equal(betragAufKnopf(s.btn.innerHTML) + 18, gesamtZeile(s));
  assert.match(s.hint.textContent, / Die Kurtaxe von CHF 18\.00 wird separat belastet\. Die Zahlungsseite [^.]+\.$/);
  assert.match(seite({ offer: NYON, sprache: 'fr' }).hint.textContent, /La taxe de séjour de CHF 18\.00 est facturée séparément\. La page de paiement [^.]+\.$/);
  assert.ok(!/Kurtaxe/.test(seite().hint.textContent));
});

test('Hinweis bei erstattbarer Rate: volle Zahlung per Karte, 90 Minuten, Stornofrist aus dem Angebot', () => {
  const { hint } = seite();
  assert.equal(hint.hidden, false);
  assert.equal(hint.textContent, 'Sie bezahlen jetzt den vollen Betrag per Karte. Ohne Zahlung verfällt die Reservierung nach 90 Minuten. Kostenlose Stornierung bis 20.01.2027. ' + LOCALES.de.booking.pay_hint_language);
  assert.equal(seite({ sprache: 'en' }).hint.textContent, 'You pay the full amount by card now. Without payment the reservation expires after 90 minutes. Free cancellation until 20.01.2027. ' + LOCALES.en.booking.pay_hint_language);
});

test('Hinweis bei nicht erstattbarer Rate oder ohne Frist im Angebot: keine Stornofrist', () => {
  assert.ok(!/Stornierung/.test(seite({ offer: NONREF }).hint.textContent));
  assert.ok(!/Stornierung/.test(seite({ offer: angebot({ category: 'Refundable' }) }).hint.textContent));
  assert.match(seite({ offer: NONREF }).hint.textContent, /90 Minuten\. Die Zahlungsseite [^.]+\.$/);
});

test('die Frist kommt aus js/zahlung.js, fehlt das Modul, gelten 90 Minuten', () => {
  assert.match(seite({ frist: 75 }).hint.textContent, /nach 75 Minuten/);
  assert.match(seite({ frist: null }).hint.textContent, /nach 90 Minuten/);
});

test('Promo: der Knopf zeigt, was an den Server geht; Gratisbuchung behaelt den alten Knopftext', () => {
  const fest = seite({ promo: { code: 'X', discount: 0, label: 'x', fixedPrice: 0.5 } });
  assert.equal(knopftext(fest.btn.innerHTML), 'Weiter zur Zahlung\u00A0· CHF\u00A00.50');
  const gratis = seite({ promo: { code: 'Y', discount: 1, label: '100%', fixedPrice: null } });
  assert.equal(knopftext(gratis.btn.innerHTML), 'Reservierung bestätigen');
  assert.equal(gratis.hint.hidden, true);
});

test('ohne Angebot oder ohne Betrag: alter Knopftext, kein Hinweis', () => {
  for (const offer of [null, angebot({ totalGrossAmount: { amount: 0, currency: 'CHF' } })]) {
    const { hint, btn } = seite({ offer, extras: 0 });
    assert.equal(hint.hidden, true, String(offer));
    assert.equal(hint.textContent, '');
    assert.equal(knopftext(btn.innerHTML), 'Reservierung bestätigen');
  }
});

test('waehrend die Buchung laeuft, bleibt der Fortschrittstext auf dem Knopf', () => {
  assert.equal(seite({ disabled: true }).btn.innerHTML, 'alt');
});

test('keine Aussage, die der Code nicht kennt: alle Sprachen, keine weiteren Zahlarten', () => {
  for (const lang of SPRACHEN) {
    const b = LOCALES[lang].booking;
    for (const key of ['pay_continue', 'pay_hint', 'pay_hint_free_until', 'pay_hint_citytax', 'pay_hint_language']) assert.ok(b[key], lang + ' ' + key);
    assert.ok(!/twint|paypal|apple|google pay|rechnung|invoice|facture|fattura/i.test(b.pay_hint), lang);
    assert.ok(b.pay_hint.includes('{frist}') && b.pay_hint_free_until.includes('{datum}') && b.pay_hint_citytax.includes('{betrag}'), lang);
  }
});

test('Verdrahtung: Zeile vor dem Knopf auf allen Buchungsseiten, ein Betrag fuer Knopf und Server', () => {
  for (const pfad of SEITEN) {
    const html = lies(pfad);
    const zeile = html.indexOf('id="payHint"');
    const knopf = html.indexOf('id="confirmBookingBtn"');
    assert.ok(zeile > 0 && zeile < knopf, pfad);
    assert.ok(/<p id="payHint" hidden/.test(html), pfad);
  }
  const index = lies('index.html');
  const knopf = index.indexOf('id="confirmBookingBtn"');
  assert.match(index.slice(knopf, knopf + 400), /data-i18n="booking\.pay_continue"/);
  assert.equal((SRC.match(/var finalTotal = payTotal\(\);/g) || []).length, 1);
  // updatePayHint und die zwei Ruecksetzungen nach der Antwort des Servers.
  assert.equal((SRC.match(/confirmBtn\.innerHTML = confirmBtnHtml\(\);/g) || []).length, 3);
  assert.ok(!/confirmBtn\.innerHTML = '<svg/.test(SRC));
  assert.match(schneide('updatePriceSummary'), /box\.innerHTML = html;\n  updatePayHint\(\);\n\}$/);
  assert.match(schneide('updatePriceDisplay'), /^function updatePriceDisplay\(\) \{\n  updatePayHint\(\);/);
  assert.match(schneide('updateUpsellTotal'), /updatePriceSummary\(\);\n\}$/);
});

// Echter Code auf echten Code: js/deeplink.js, js/zahlung.js und js/booking.js laufen zusammen,
// mit den Angeboten von Nyon (Kurtaxe separat). Der Knopf vor dem Klick traegt genau den
// Betrag, der danach als totalAmount an den Server geht.
test('Verdrahtung Nyon: Knopf vor dem Klick = totalAmount der Buchung, Zeile nennt die Kurtaxe', async () => {
  const { quelle, seite, ruhe, LINK } = await import('./zahlung-stub.mjs');
  const ANGEBOTE = JSON.parse(quelle('tests/fixtures/offers-nyal.json'));
  const erstes = ANGEBOTE.offers[0];
  const s = seite({
    suche: `?arrival=2027-02-14&departure=2027-02-17&adults=2&room=${erstes.unitGroupId}&rate=${erstes.ratePlanCode}&property=NYAL`,
    antwort: (pfad) => {
      if (pfad === '/api/offers') return { status: 200, daten: ANGEBOTE };
      if (pfad === '/api/bookings') return { status: 201, daten: { success: true, confirmationId: 'TEST-0002', reservationId: 'TEST-0002-1', propertyId: 'NYAL', paymentRequired: true, paymentLink: LINK } };
      return { status: 200, daten: {} };
    },
  });
  s.fenster.amMeta = { event: () => {}, tracking: () => null };
  s.laden('js/deeplink.js', 'js/zahlung.js', 'js/booking.js');
  await ruhe();
  const knopf = s.doc.getElementById('confirmBookingBtn');
  const vorher = knopftext(knopf.innerHTML);
  const hinweis = s.doc.getElementById('payHint');
  assert.equal(hinweis.hidden, false);
  assert.match(hinweis.textContent, /expires after 90 minutes\..*The city tax of CHF 18\.00 is charged separately\. The payment page [^.]+\.$/);
  for (const [id, wert] of [['guest-first', 'Test'], ['guest-last', 'Gast'], ['guest-email', 'gast@example.com'], ['guest-phone', '']]) {
    s.doc.getElementById(id).value = wert;
  }
  knopf.click();
  await ruhe();
  const betrag = s.spur.posts[0].body.totalAmount;
  assert.equal(vorher, 'Continue to payment\u00A0· CHF\u00A0' + betrag.toFixed(2));
  assert.equal(betrag, erstes.totalGrossAmount.amount);
  assert.deepEqual([s.spur.ziele, hinweis.hidden, s.spur.gefangen], [[LINK], true, []]);
});
