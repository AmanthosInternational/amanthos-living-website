// Die gezeigte Summe gegen die Summe des Servers: stimmen sie nicht auf den Rappen, lehnt der Server
// mit 409 betrag ab und der Gast muss neu suchen. Die Sollwerte hat die Rechnung des Servers erzeugt
// (Zimmer und Extras, ohne Kurtaxe), hier rechnen die echten Funktionen aus js/booking.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { quelle } from './zahlung-stub.mjs';

const SRC = quelle('js/booking.js');

// Fall, Haus, Zimmer, Kurtaxe, Abreise (Anreise 2027-03-26), Extras, Soll in Rappen
const FAELLE = [
  ["GBAL ohne Extra", "GBAL", 240.0, 0, "2027-03-28", [], 24000],
  ["GBAL alle Extras, zwei Naechte", "GBAL", 240.0, 0, "2027-03-28", ["parking", "towels", "pillows"], 29000],
  ["GBAL ueber die Sommerzeit, sieben Naechte", "GBAL", 1033.35, 0, "2027-04-02", ["parking"], 110335],
  ["GBAL dreissig Naechte", "GBAL", 2489.95, 0, "2027-04-25", ["towels", "pillows"], 293995],
  ["NYAL ohne Extra, Kurtaxe separat", "NYAL", 180.0, 18.0, "2027-03-28", [], 18000],
  ["NYAL mit Extras, Kurtaxe separat", "NYAL", 624.95, 27.0, "2027-03-29", ["parking", "towels"], 66995],
  ["GNBE Parkplatz 20", "GNBE", 133.1, 0, "2027-03-29", ["parking"], 19310],
];
function funktion(name) {
  const a = SRC.indexOf('\nfunction ' + name + '(');
  assert.ok(a >= 0, name);
  return SRC.slice(a, SRC.indexOf('\n}', a) + 2);
}

test('gezeigte Summe gleich Summe des Servers, in ganzen Rappen, je Haus', () => {
  const haeuser = /var PROPERTIES = \{[\s\S]*?\n\};/.exec(SRC)[0];
  const c = vm.createContext({ selectedOffer: null, searchParams: {}, selectedExtras: {}, appliedPromo: null });
  vm.runInContext(haeuser + ['parkpreis', 'getExtrasTotal', 'getDiscountedTotal', 'payTotal'].map(funktion).join('\n'), c);
  for (const [fall, haus, zimmer, kurtaxe, abreise, extras, soll] of FAELLE) {
    Object.assign(c, { selectedOffer: { totalGrossAmount: { amount: zimmer, currency: 'CHF' }, cityTax: { amount: kurtaxe, currency: 'CHF', included: false } },
      searchParams: { propertyId: haus, arrival: '2027-03-26', departure: abreise }, selectedExtras: Object.fromEntries(extras.map((k) => [k, true])) });
    assert.equal(Math.round(c.payTotal() * 100), soll, fall);
  }
});
