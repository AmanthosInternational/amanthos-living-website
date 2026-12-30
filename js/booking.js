(function () {
'use strict';

var API_BASE = window.AMANTHOS_API_BASE || 'https://amanthos-website-api.onrender.com';
var PROPERTIES = {
  'GBAL': { name: 'Zurich Airport', short: 'Zurich', parking: 10 },
  'GNBE': { name: 'Solothurn / Grenchen', short: 'Solothurn', parking: 20 },
  'NYAL': { name: 'Nyon / Duillier', short: 'Nyon', parking: 10 },
};

/**
 * Preis des Parkplatzes pro Nacht, je Standort verschieden. Die Werte stammen aus den
 * Apaleo-Dienstleistungen (Code PCOMP), am 10.09.2026 abgelesen: Zuerich und Nyon je
 * CHF 10, Grenchen CHF 20. Vorher verrechnete die Buchungsstrecke ueberall CHF 7.50,
 * waehrend die Ausstattung und die Fragen der Seite CHF 10 nannten. Der Standardwert
 * greift nur, wenn kein Standort gewaehlt ist.
 */
function parkpreis() {
  var p = PROPERTIES[searchParams.propertyId];
  return (p && typeof p.parking === 'number') ? p.parking : 10;
}

var selectedOffer = null;
var currentOffers = [];
var searchParams = {};
var angebotsAntwort = null;   // letzte Antwort von /api/offers, sie sagt, ob in der Seite bezahlt wird
var wieder = null;            // Auswahl und Angaben der letzten Zahlung (js/zahlung-angaben.js)
var lande = window.location.search;  // Adresse, aus der Suche und Kampagne kommen
var selectedExtras = { parking: false, towels: false, pillows: false };

// Deep Link (Kontrakt K1b). Bleibt null, solange js/deeplink.js nicht geladen
// ist; die Seite verhaelt sich dann exakt wie bisher.
var deepLink = null;
var deepLinkDone = false;
var deepLinkPreselectIndex = -1;
var deepLinkMismatchDone = false;

// Die Buchungsquelle haengt an genau drei Ereignissen (K4). Sie wird kopiert
// und nicht in das uebergebene Objekt geschrieben, damit kein Aufrufer sie
// unbemerkt weitertraegt.
var SOURCE_EVENTS = ['search_availability', 'view_offers', 'booking_confirmed'];
function withBookingSource(event, data) {
  if (!deepLink || !deepLink.source || SOURCE_EVENTS.indexOf(event) === -1) return data;
  var out = {};
  for (var k in data) {
    if (Object.prototype.hasOwnProperty.call(data, k)) out[k] = data[k];
  }
  out.source = deepLink.source;
  return out;
}

// dataLayer helper for GTM
window.dataLayer = window.dataLayer || [];
// Plausible: dieselbe Event-Taxonomie wie GTM, aber ausschliesslich mit einer
// abschliessenden Merkmals-Whitelist. Keine IDs, keine Namen, keine E-Mail --
// booking_id, reservation_id, promo_code und error_message bleiben draussen.
function plausibleEvent(name, data) {
  try {
    window.plausible = window.plausible || function () {
      (window.plausible.q = window.plausible.q || []).push(arguments);
    };
    var props = {};
    ['location', 'nights', 'step'].forEach(function (k) {
      if (data && data[k] !== undefined) props[k] = data[k];
    });
    var opts = { props: props };
    // Kein Umsatz mehr im Browser, an keinem Ereignis (Bauplan kauf-nach-zahlung,
    // K1/K7): eine bestaetigte, aber nie bezahlte Buchung zaehlte hier bisher
    // schon als Erloes. Der bezahlte Betrag zaehlt jetzt ausschliesslich serverseitig,
    // erst nach der Zahlung, im Worker aus payment_conversions.py.
    window.plausible(name, opts);
  } catch (e) { /* Analytics darf die Buchungsstrecke nie brechen */ }
}

// GA4: dieselbe Event-Taxonomie, gemappt auf die GA4-E-Commerce-Standardnamen,
// mit einer abschliessenden Parameter-Whitelist je Ereignis. Draussen bleiben
// Namen, E-Mail, Telefon, Reisedaten (check_in/check_out/children), promo_code
// und error_message. Einzige zulaessige Kennung ist transaction_id. GA4 sendet
// nirgends einen Betrag, der Kauf zaehlt serverseitig (Bauplan kauf-nach-zahlung, K1/K7).
function ga4Event(name, data) {
  try {
    if (typeof window.gtag !== 'function') return;
    var d = data || {};
    var evt = name;
    var p = {};
    function put(key, value) { if (value !== undefined && value !== null) p[key] = value; }
    if (name === 'search_availability') {
      put('location', d.location);
      put('guests', d.guests);
      put('booking_source', d.source);
    } else if (name === 'view_offers') {
      evt = 'view_item_list';
      put('item_list_name', d.location);
      put('offer_count', d.offer_count);
      put('booking_source', d.source);
    } else if (name === 'deeplink_applied') {
      put('booking_source', d.source);
    } else if (name === 'deeplink_price_mismatch') {
      put('delta', d.delta);
    } else if (name === 'select_offer') {
      evt = 'select_item';
      put('currency', d.currency || 'CHF');
      p.items = [{
        item_name: d.rate_name || '',
        item_category: d.unit_type || '',
        item_variant: d.category || '',
        price: d.total_price || 0,
        quantity: 1
      }];
    } else if (name === 'begin_checkout') {
      put('currency', 'CHF');
      put('value', (d.total_price || 0) + (d.extras_total || 0));
      p.items = [{ item_name: d.rate_name || '', quantity: 1 }];
    } else if (name === 'submit_booking') {
      put('location', d.location);
      put('rate_name', d.rate_name);
    } else if (name === 'booking_confirmed') {
      // Kein Kauf-Ereignis mehr hier (Bauplan kauf-nach-zahlung, K1/K7): eine
      // bestaetigte, aber unbezahlte Buchung ist kein Kauf. Eigener
      // Ereignisname, ohne Betrag; der Kauf zaehlt erst bei payment_completed.
      put('transaction_id', d.booking_id || '');
      put('booking_source', d.source);
    } else if (name === 'payment_initiated' || name === 'payment_completed' ||
               name === 'booking_cancelled_no_payment') {
      put('transaction_id', d.booking_id || '');
    } else if (name === 'booking_error') {
      put('step', d.step);
    } else if (name === 'promo_code_applied') {
      p = {};
    } else {
      return; // nicht auf der Whitelist: nichts senden
    }
    window.gtag('event', evt, p);
  } catch (e) { /* Analytics darf die Buchungsstrecke nie brechen */ }
}

// Google Ads: eigene Kennung, eigener Transport, unabhaengig von GA4. Die
// Conversion haengt seit dem Bauplan kauf-nach-zahlung (K1/K7) an
// payment_completed statt an booking_confirmed: eine bestaetigte, aber nie
// bezahlte Buchung ist kein Kauf, 31 % der Buchungen storniert unbezahlt
// (Messung 18.08. bis 17.09.2026). Die Tag-Aktion hier bleibt sekundaer neben
// dem Klick-Conversion-Upload aus dem Worker (Segment 6 desselben Plans).
var ADS_CONVERSION_ID = 'AW-702540316';
var ADS_CONVERSION_LABEL = 'u6kvCMyg1PgbEJzU_84C';

var kaufHaus = '';   // Haus einer Zahlung in der Seite, nur waehrend ihrer Meldung gesetzt

function adsEvent(name, data) {
  try {
    if (typeof window.gtag !== 'function') return;
    if (name !== 'payment_completed') return;
    var d = data || {};
    window.gtag('event', 'conversion', {
      send_to: ADS_CONVERSION_ID + '/' + ADS_CONVERSION_LABEL,
      value: d.total_price || 0,
      currency: d.currency || 'CHF',
      transaction_id: d.booking_id || '',
      // Googles optionaler Hotel-Parameter: der Apaleo-Property-Code, zugleich
      // die Hotel-ID des Feeds. Reisedaten bleiben bewusst draussen.
      id: kaufHaus || searchParams.propertyId || ''
    });
  } catch (e) { /* Analytics darf die Buchungsstrecke nie brechen */ }
}

function gtmPush(event, data) {
  // plausibleEvent bleibt unveraendert: seine Whitelist kennt source nicht.
  data = withBookingSource(event, data);
  try { plausibleEvent(event, data); } catch (e) { /* nie die Buchung brechen */ }
  try { ga4Event(event, data); } catch (e) { /* nie die Buchung brechen */ }
  try { adsEvent(event, data); } catch (e) { /* nie die Buchung brechen */ }
  // dataLayer.push entfernt: gtag.js nutzt denselben dataLayer, ein {event:...}-Push
  // wuerde Ereignisse doppelt ausloesen (GTM ist weg, der Transport ist tot).
  try { if (window.amMeta) window.amMeta.event(event, data); } catch (e) { /* nie die Buchung brechen */ }
}

// Promo code configuration
var PROMO_CODES = {
  'DM23102901TEST100BBPR': { discount: 1.0, label: '100%' },
  'EMAILTEST050': { discount: 0, label: 'Test (CHF 0.50)', fixedPrice: 0.50 },
};
var appliedPromo = null;

var searchBtn = document.getElementById('bookingSearchBtn');
var bookingSection = document.getElementById('booking');
var offersGrid = document.getElementById('offersGrid');
var offersLoading = document.getElementById('offersLoading');
var guestForm = document.getElementById('guestForm');
var confirmBtn = document.getElementById('confirmBookingBtn');
var cancelBtn = document.getElementById('cancelBookingBtn');
var bookingStatus = document.getElementById('bookingStatus');

// ========== CUSTOM CALENDAR ==========
var checkinEl = document.getElementById('bb-checkin');
var checkoutEl = document.getElementById('bb-checkout');
var nightsBadge = document.getElementById('nightsBadge');
var daterangeWrap = document.getElementById('daterangeWrap');
var daterangeLabel = document.getElementById('daterangeLabel');

function pad(n) { return n < 10 ? '0' + n : '' + n; }
function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function epoch(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

var MONTHS_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
var MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var DAYS_HEAD = ['Mo','Tu','We','Th','Fr','Sa','Su'];
var DAYS_NAME = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// Kalender in der Seitensprache (Rest von Befund 5 des Stresstests): Englisch bleibt
// wie bisher aus den Listen oben, alle anderen Sprachen kommen aus Intl. Wirft
// Intl, gilt wieder das Englische.
function kalenderSprache() {
  var lang = window.getLang ? window.getLang() : 'en';
  return lang && lang !== 'en' ? lang : null;
}
function fmtDate(d) {
  var lang = kalenderSprache();
  if (lang) {
    try { return d.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' }); } catch (e) { /* englisch */ }
  }
  return DAYS_NAME[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()];
}
function monatsTitel(month, year) {
  var lang = kalenderSprache();
  if (lang) {
    try {
      var s = new Date(year, month, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' });
      return s.charAt(0).toUpperCase() + s.slice(1);
    } catch (e) { /* englisch */ }
  }
  return MONTHS_FULL[month] + ' ' + year;
}
function wochentagKoepfe() {
  var lang = kalenderSprache();
  if (lang) {
    try {
      var cjk = /^(ja|ko|zh)/.test(lang);
      var out = [];
      for (var i = 0; i < 7; i++) {
        // 01.01.2024 war ein Montag; der Kalender beginnt am Montag.
        var s = new Date(2024, 0, 1 + i).toLocaleDateString(lang, { weekday: cjk ? 'narrow' : 'short' }).replace('.', '');
        out.push(cjk ? s : s.charAt(0).toUpperCase() + s.slice(1, 2));
      }
      return out;
    } catch (e) { /* englisch */ }
  }
  return DAYS_HEAD;
}

var cal = {
  checkin: null, checkout: null,
  selecting: null,
  month: new Date().getMonth(),
  year: new Date().getFullYear(),
  hoverDate: null,
  el: null
};

function buildCalendar() {
  var div = document.createElement('div');
  div.id = 'calDropdown';
  div.className = 'cal-dropdown';
  div.innerHTML =
    '<div class="cal-picks">' +
      '<button class="cal-pick" data-pick="tonight" data-i18n="calendar.tonight">Tonight</button>' +
      '<button class="cal-pick" data-pick="weekend" data-i18n="calendar.this_weekend">This Weekend</button>' +
      '<button class="cal-pick" data-pick="next-weekend" data-i18n="calendar.next_weekend">Next Weekend</button>' +
      '<button class="cal-pick" data-pick="week" data-i18n="calendar.one_week">1 Week</button>' +
    '</div>' +
    '<div class="cal-nav">' +
      '<button class="cal-nav-btn cal-prev" aria-label="Previous month" data-i18n-aria="calendar.prev_month">\u2039</button>' +
      '<span class="cal-title"></span>' +
      '<button class="cal-nav-btn cal-next" aria-label="Next month" data-i18n-aria="calendar.next_month">\u203A</button>' +
    '</div>' +
    '<div class="cal-head">' + wochentagKoepfe().map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div>' +
    '<div class="cal-body"></div>' +
    '<div class="cal-foot"><span class="cal-info"></span></div>';
  document.body.appendChild(div);
  cal.el = div;

  div.querySelector('.cal-prev').addEventListener('click', function (e) {
    e.stopPropagation();
    cal.month--;
    if (cal.month < 0) { cal.month = 11; cal.year--; }
    renderCal();
  });
  div.querySelector('.cal-next').addEventListener('click', function (e) {
    e.stopPropagation();
    cal.month++;
    if (cal.month > 11) { cal.month = 0; cal.year++; }
    renderCal();
  });

  div.querySelectorAll('.cal-pick').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      quickPick(this.dataset.pick);
    });
  });

  div.querySelector('.cal-body').addEventListener('click', function (e) {
    var btn = e.target.closest('button.cal-day');
    if (!btn || btn.classList.contains('disabled') || btn.classList.contains('empty')) return;
    e.preventDefault();
    e.stopPropagation();
    var d = parseInt(btn.dataset.day);
    pickDate(new Date(cal.year, cal.month, d, 12, 0, 0));
  });

  div.querySelector('.cal-body').addEventListener('mouseover', function (e) {
    var btn = e.target.closest('button.cal-day');
    if (!btn || btn.classList.contains('disabled') || btn.classList.contains('empty')) return;
    if (cal.selecting !== 'checkout') return;
    var d = parseInt(btn.dataset.day);
    var hDate = new Date(cal.year, cal.month, d, 12, 0, 0);
    if (cal.checkin && epoch(hDate) <= epoch(cal.checkin)) return;
    if (cal.hoverDate && epoch(cal.hoverDate) === epoch(hDate)) return;
    cal.hoverDate = hDate;
    updateRangeHighlight();
  });
  div.querySelector('.cal-body').addEventListener('mouseleave', function () {
    if (cal.hoverDate) {
      cal.hoverDate = null;
      updateRangeHighlight();
    }
  });

  document.addEventListener('click', function (e) {
    if (!cal.el || !cal.el.classList.contains('open')) return;
    if (cal.el.contains(e.target)) return;
    if (daterangeWrap && (e.target === daterangeWrap || daterangeWrap.contains(e.target))) return;
    closeCal();
  });

  window.addEventListener('scroll', function () {
    if (cal.el && cal.el.classList.contains('open') && cal.selecting) positionCal(cal.selecting);
  }, { passive: true });
  window.addEventListener('resize', function () {
    if (cal.el && cal.el.classList.contains('open') && cal.selecting) positionCal(cal.selecting);
  });
}

function positionCal(mode) {
  if (!cal.el) return;
  var wrap = daterangeWrap;
  if (!wrap) return;
  var rect = wrap.getBoundingClientRect();
  var calW = 320;
  var calH = cal.el.offsetHeight || 400;
  var left = rect.left + (rect.width / 2) - (calW / 2);
  var top = rect.bottom + 10;
  if (left + calW > window.innerWidth - 16) left = window.innerWidth - calW - 16;
  if (left < 16) left = 16;
  if (top + calH > window.innerHeight - 16) top = rect.top - calH - 10;
  cal.el.style.left = left + 'px';
  cal.el.style.top = top + 'px';
}

function openCal(mode) {
  if (!cal.el) buildCalendar();
  // Close other dropdowns
  if (guestsDropdown && guestsDropdown.classList.contains('open')) guestsDropdown.classList.remove('open');
  if (locationDropdown && locationDropdown.classList.contains('open')) locationDropdown.classList.remove('open');
  cal.selecting = mode;
  var ref = mode === 'checkin' ? cal.checkin : (cal.checkout || cal.checkin);
  if (ref) { cal.month = ref.getMonth(); cal.year = ref.getFullYear(); }
  renderCal();
  positionCal(mode);
  cal.el.classList.add('open');
}

function closeCal() {
  if (cal.el) cal.el.classList.remove('open');
  cal.hoverDate = null;
}

function pickDate(date) {
  var today = new Date(); today.setHours(0, 0, 0, 0);
  if (date < today) return;

  if (cal.selecting === 'checkin') {
    cal.checkin = date;
    if (cal.checkout && epoch(cal.checkout) <= epoch(date)) cal.checkout = null;
    cal.selecting = 'checkout';
    syncInputs();
    renderCal();
  } else {
    if (!cal.checkin || epoch(date) <= epoch(cal.checkin)) {
      cal.checkin = date;
      cal.checkout = null;
      cal.selecting = 'checkout';
      syncInputs();
      renderCal();
    } else {
      cal.checkout = date;
      syncInputs();
      closeCal();
    }
  }
}

function quickPick(type) {
  var today = new Date(); today.setHours(12, 0, 0, 0);
  var dow = today.getDay();
  if (type === 'tonight') {
    cal.checkin = new Date(today);
    cal.checkout = new Date(today.getTime() + 86400000);
  } else if (type === 'weekend') {
    var d2f = (5 - dow + 7) % 7;
    if (d2f === 0 && dow === 5) d2f = 0; else if (d2f === 0) d2f = 7;
    var fri = new Date(today); fri.setDate(today.getDate() + d2f);
    cal.checkin = fri;
    cal.checkout = new Date(fri.getTime() + 2 * 86400000);
  } else if (type === 'next-weekend') {
    var d2f2 = (5 - dow + 7) % 7; if (d2f2 <= 0) d2f2 += 7; d2f2 += 7;
    var fri2 = new Date(today); fri2.setDate(today.getDate() + d2f2);
    cal.checkin = fri2;
    cal.checkout = new Date(fri2.getTime() + 2 * 86400000);
  } else if (type === 'week') {
    var d2f3 = (5 - dow + 7) % 7; if (d2f3 < 2) d2f3 += 7;
    var fri3 = new Date(today); fri3.setDate(today.getDate() + d2f3);
    cal.checkin = fri3;
    cal.checkout = new Date(fri3.getTime() + 7 * 86400000);
  }
  syncInputs();
  closeCal();
}

// Befund 9: Vorleser hoeren das volle Datum statt nur "17".
function tagBeschriftung(date) {
  var lang = window.getLang ? window.getLang() : 'en';
  try {
    return date.toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) {
    return toISO(date);
  }
}

function renderCal() {
  if (!cal.el) return;
  cal.el.querySelector('.cal-title').textContent = monatsTitel(cal.month, cal.year);
  cal.el.querySelector('.cal-info').textContent = cal.selecting === 'checkin'
    ? (window.t ? window.t('calendar.select_checkin') : 'Select check-in date')
    : (window.t ? window.t('calendar.select_checkout') : 'Select check-out date');

  var first = new Date(cal.year, cal.month, 1);
  var daysInMonth = new Date(cal.year, cal.month + 1, 0).getDate();
  var startDow = (first.getDay() + 6) % 7;
  var today = new Date(); today.setHours(0, 0, 0, 0);

  var html = '';
  for (var i = 0; i < startDow; i++) html += '<span class="cal-day empty"></span>';

  for (var d = 1; d <= daysInMonth; d++) {
    var date = new Date(cal.year, cal.month, d, 12, 0, 0);
    var t = epoch(date);
    var cls = 'cal-day';
    if (date < today) cls += ' disabled';
    if (d === today.getDate() && cal.month === today.getMonth() && cal.year === today.getFullYear()) cls += ' today';
    if (cal.checkin && t === epoch(cal.checkin)) cls += ' selected';
    if (cal.checkout && t === epoch(cal.checkout)) cls += ' selected';
    var rangeEnd = cal.checkout || cal.hoverDate;
    if (cal.checkin && rangeEnd && t > epoch(cal.checkin) && t < epoch(rangeEnd)) cls += ' in-range';
    html += '<button type="button" class="' + cls + '" data-day="' + d + '" aria-label="' + escapeHtml(tagBeschriftung(date)) + '"' + (date < today ? ' aria-disabled="true"' : '') + '>' + d + '</button>';
  }
  cal.el.querySelector('.cal-body').innerHTML = html;

  var prevBtn = cal.el.querySelector('.cal-prev');
  var now = new Date();
  prevBtn.style.opacity = (cal.year === now.getFullYear() && cal.month === now.getMonth()) ? '.2' : '';
  prevBtn.style.pointerEvents = (cal.year === now.getFullYear() && cal.month === now.getMonth()) ? 'none' : '';
}

function updateRangeHighlight() {
  if (!cal.el) return;
  var days = cal.el.querySelectorAll('.cal-day[data-day]');
  var rangeEnd = cal.checkout || cal.hoverDate;
  for (var i = 0; i < days.length; i++) {
    var d = parseInt(days[i].dataset.day);
    var t = epoch(new Date(cal.year, cal.month, d, 12, 0, 0));
    if (cal.checkin && rangeEnd && t > epoch(cal.checkin) && t < epoch(rangeEnd)) {
      days[i].classList.add('in-range');
    } else {
      days[i].classList.remove('in-range');
    }
  }
}

function syncInputs() {
  if (checkinEl) {
    checkinEl.dataset.date = cal.checkin ? toISO(cal.checkin) : '';
  }
  if (checkoutEl) {
    checkoutEl.dataset.date = cal.checkout ? toISO(cal.checkout) : '';
  }
  if (daterangeLabel) {
    if (cal.checkin && cal.checkout) {
      daterangeLabel.textContent = fmtDate(cal.checkin) + '  \u2192  ' + fmtDate(cal.checkout);
      daterangeLabel.classList.add('has-value');
    } else if (cal.checkin) {
      daterangeLabel.textContent = fmtDate(cal.checkin) + '  \u2192  ...';
      daterangeLabel.classList.add('has-value');
    } else {
      daterangeLabel.textContent = window.t ? window.t('booking_bar.set_dates') : 'Set Dates';
      daterangeLabel.classList.remove('has-value');
    }
  }
  updateNightsBadge();
}

function updateNightsBadge() {
  if (!nightsBadge) return;
  if (cal.checkin && cal.checkout) {
    var nights = Math.round((epoch(cal.checkout) - epoch(cal.checkin)) / 86400000);
    if (nights > 0) {
      nightsBadge.textContent = nights + ' ' + (nights === 1 ? _polT('booking.night', 'night') : _polT('booking.nights', 'nights'));
      nightsBadge.classList.add('visible');
      return;
    }
  }
  nightsBadge.classList.remove('visible');
}

// Attach date range click handler
if (daterangeWrap) {
  daterangeWrap.addEventListener('click', function (e) {
    e.stopPropagation();
    if (guestsDropdown && guestsDropdown.classList.contains('open')) guestsDropdown.classList.remove('open');
    if (locationDropdown && locationDropdown.classList.contains('open')) locationDropdown.classList.remove('open');
    if (cal.el && cal.el.classList.contains('open')) {
      closeCal();
      return;
    }
    var mode = (cal.checkin && !cal.checkout) ? 'checkout' : 'checkin';
    if (cal.checkin && cal.checkout) {
      cal.checkin = null;
      cal.checkout = null;
      syncInputs();
      mode = 'checkin';
    }
    openCal(mode);
  });
}

buildCalendar();

// Schnellwahl, Wochentage, Monat und Datumszeile folgen der Sprache, sobald sie
// angewandt ist (erste Anwendung und jeder Wechsel).
function kalenderUebersetzen() {
  try {
    if (!cal.el) return;
    cal.el.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = _polT(el.getAttribute('data-i18n'), el.textContent);
    });
    cal.el.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      el.setAttribute('aria-label', _polT(el.getAttribute('data-i18n-aria'), el.getAttribute('aria-label')));
    });
    var koepfe = wochentagKoepfe();
    cal.el.querySelectorAll('.cal-head span').forEach(function (el, i) { el.textContent = koepfe[i]; });
    renderCal();
    syncInputs();
  } catch (e) { /* nie die Seite brechen */ }
}
document.addEventListener('translationsApplied', kalenderUebersetzen);
document.addEventListener('languageChanged', kalenderUebersetzen);

// ========== LOCATION DROPDOWN ==========
var locationWrap = document.getElementById('locationWrap');
var locationLabel = document.getElementById('locationLabel');
var locationInput = document.getElementById('bb-location');
var locationDropdown = null;

function buildLocationDropdown() {
  var div = document.createElement('div');
  div.id = 'locationDropdown';
  div.className = 'location-dropdown';
  var keys = Object.keys(PROPERTIES);
  var html = '';
  for (var i = 0; i < keys.length; i++) {
    html += '<button type="button" class="location-option" data-value="' + keys[i] + '">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>' +
      '<span>' + PROPERTIES[keys[i]].name + '</span>' +
    '</button>';
  }
  div.innerHTML = html;
  document.body.appendChild(div);
  locationDropdown = div;

  div.querySelectorAll('.location-option').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var val = this.dataset.value;
      selectLocation(val);
      closeLocationDropdown();
    });
  });

  document.addEventListener('click', function (e) {
    if (!locationDropdown || !locationDropdown.classList.contains('open')) return;
    if (locationDropdown.contains(e.target)) return;
    if (locationWrap && (e.target === locationWrap || locationWrap.contains(e.target))) return;
    closeLocationDropdown();
  });

  window.addEventListener('scroll', function () {
    if (locationDropdown && locationDropdown.classList.contains('open')) positionLocationDropdown();
  }, { passive: true });
  window.addEventListener('resize', function () {
    if (locationDropdown && locationDropdown.classList.contains('open')) positionLocationDropdown();
  });
}

function selectLocation(val) {
  if (locationInput) locationInput.value = val;
  if (typeof clampGuestsToMax === 'function') clampGuestsToMax();
  if (locationLabel) {
    locationLabel.textContent = PROPERTIES[val] ? PROPERTIES[val].name : val;
    locationLabel.classList.add('has-value');
  }
  // Highlight selected option
  if (locationDropdown) {
    locationDropdown.querySelectorAll('.location-option').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.value === val);
    });
  }
}

function positionLocationDropdown() {
  if (!locationDropdown || !locationWrap) return;
  var rect = locationWrap.getBoundingClientRect();
  var ddW = 280;
  var left = rect.left + (rect.width / 2) - (ddW / 2);
  var top = rect.bottom + 10;
  if (left + ddW > window.innerWidth - 16) left = window.innerWidth - ddW - 16;
  if (left < 16) left = 16;
  if (top + locationDropdown.offsetHeight > window.innerHeight - 16) top = rect.top - locationDropdown.offsetHeight - 10;
  locationDropdown.style.left = left + 'px';
  locationDropdown.style.top = top + 'px';
}

function openLocationDropdown() {
  if (!locationDropdown) buildLocationDropdown();
  // Close other dropdowns
  if (cal.el && cal.el.classList.contains('open')) closeCal();
  if (guestsDropdown && guestsDropdown.classList.contains('open')) guestsDropdown.classList.remove('open');
  positionLocationDropdown();
  locationDropdown.classList.add('open');
}

function closeLocationDropdown() {
  if (locationDropdown) locationDropdown.classList.remove('open');
}

if (locationWrap) {
  locationWrap.addEventListener('click', function (e) {
    e.stopPropagation();
    if (locationDropdown && locationDropdown.classList.contains('open')) {
      closeLocationDropdown();
    } else {
      openLocationDropdown();
    }
  });
}

// ========== GUESTS DROPDOWN (Adults + Children) ==========
var guestsWrap = document.getElementById('guestsWrap');
var guestsLabel = document.getElementById('guestsLabel');
var guestInput = document.getElementById('bb-guests');
var childInput = document.getElementById('bb-children');
var guestsDropdown = null;

function buildGuestsDropdown() {
  var div = document.createElement('div');
  div.id = 'guestsDropdown';
  div.className = 'guests-dropdown';
  div.innerHTML =
    '<div class="guests-row">' +
      '<span class="guests-row-label" data-i18n="booking_bar.adults">Adults</span>' +
      '<div class="guests-stepper">' +
        '<button type="button" class="guests-step" id="adultMinus" aria-label="Less">\u2212</button>' +
        '<span class="guests-count" id="adultCount">2</span>' +
        '<button type="button" class="guests-step" id="adultPlus" aria-label="More">+</button>' +
      '</div>' +
    '</div>' +
    '<div class="guests-row">' +
      '<span class="guests-row-label" data-i18n="booking_bar.children">Children</span>' +
      '<div class="guests-stepper">' +
        '<button type="button" class="guests-step" id="childMinus" aria-label="Less">\u2212</button>' +
        '<span class="guests-count" id="childCount">0</span>' +
        '<button type="button" class="guests-step" id="childPlus" aria-label="More">+</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(div);
  guestsDropdown = div;

  div.querySelectorAll('[data-i18n]').forEach(function (el) {
    var key = el.getAttribute('data-i18n');
    var val = window.t ? window.t(key) : null;
    if (val && val !== key) el.textContent = val;
  });

  document.addEventListener('languageChanged', function () {
    if (!guestsDropdown) return;
    guestsDropdown.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      var val = window.t ? window.t(key) : null;
      if (val && val !== key) el.textContent = val;
    });
    updateGuestsLabel();
  });

  div.querySelector('#adultMinus').addEventListener('click', function (e) { e.stopPropagation(); updateGuestCount('adults', -1); });
  div.querySelector('#adultPlus').addEventListener('click', function (e) { e.stopPropagation(); updateGuestCount('adults', 1); });
  div.querySelector('#childMinus').addEventListener('click', function (e) { e.stopPropagation(); updateGuestCount('children', -1); });
  div.querySelector('#childPlus').addEventListener('click', function (e) { e.stopPropagation(); updateGuestCount('children', 1); });

  document.addEventListener('click', function (e) {
    if (!guestsDropdown || !guestsDropdown.classList.contains('open')) return;
    if (guestsDropdown.contains(e.target)) return;
    if (guestsWrap && (e.target === guestsWrap || guestsWrap.contains(e.target))) return;
    closeGuestsDropdown();
  });

  window.addEventListener('scroll', function () {
    if (guestsDropdown && guestsDropdown.classList.contains('open')) positionGuestsDropdown();
  }, { passive: true });
  window.addEventListener('resize', function () {
    if (guestsDropdown && guestsDropdown.classList.contains('open')) positionGuestsDropdown();
  });
}

// Max. Belegung je Liegenschaft (Apaleo). Immer mind. 1 Erwachsener;
// Kinder = Max - Erwachsene; Total <= Max.
// GBAL (Zurich Airport) = 3, NYAL (Nyon) = 4, GNBE (Solothurn/Grenchen) = 4 (zu bestaetigen).
var MAX_GUESTS = { GBAL: 3, GNBE: 4, NYAL: 4 };
function getMaxGuests() {
  var pid = locationInput ? locationInput.value : '';
  return MAX_GUESTS[pid] || 4;
}
function clampGuestsToMax() {
  var max = getMaxGuests();
  var adults = parseInt(guestInput.value) || 1;
  var children = parseInt(childInput.value) || 0;
  if (adults < 1) adults = 1;
  if (adults > max) adults = max;
  if (adults + children > max) children = Math.max(0, max - adults);
  guestInput.value = adults; childInput.value = children;
  var a = document.getElementById('adultCount'); if (a) a.textContent = adults;
  var c = document.getElementById('childCount'); if (c) c.textContent = children;
  if (typeof updateGuestsLabel === 'function') updateGuestsLabel();
}
function updateGuestCount(type, dir) {
  var max = getMaxGuests();
  var adults = parseInt(guestInput.value) || 1;
  var children = parseInt(childInput.value) || 0;
  if (type === 'adults') {
    var na = Math.max(1, Math.min(max, adults + dir));
    if (na + children > max) na = Math.max(1, max - children);
    guestInput.value = na;
    var el = document.getElementById('adultCount');
    if (el) el.textContent = na;
  } else {
    var nc = Math.max(0, Math.min(max - adults, children + dir));
    childInput.value = nc;
    var el2 = document.getElementById('childCount');
    if (el2) el2.textContent = nc;
  }
  updateGuestsLabel();
}

function updateGuestsLabel() {
  if (!guestsLabel) return;
  var adults = parseInt(guestInput.value) || 1;
  var children = parseInt(childInput.value) || 0;
  var label = adults + ' ' + (adults === 1 ? (window.t ? window.t('booking.adult_singular') : 'Adult') : (window.t ? window.t('booking.adults_plural') : 'Adults'));
  if (children > 0) {
    label += ', ' + children + ' ' + (children === 1 ? (window.t ? window.t('booking.child_singular') : 'Child') : (window.t ? window.t('booking.children_plural') : 'Children'));
  }
  guestsLabel.textContent = label;
  guestsLabel.classList.add('has-value');
}

// Befund 5: die Gaestezeile steht im HTML englisch ("2 Adults"), und setzt der Deeplink
// die Gaeste, bevor die Sprache geladen ist, stuende dort der Schluessel. Sobald die
// Sprache angewendet ist (erstes Laden oder Wechsel), neu schreiben; ob die Zeile als
// gewaehlt gilt, bleibt, wie es war.
function gaestezeileUebersetzen() {
  if (!guestsLabel) return;
  var gewaehlt = guestsLabel.classList.contains('has-value');
  updateGuestsLabel();
  if (!gewaehlt) guestsLabel.classList.remove('has-value');
}
document.addEventListener('translationsApplied', gaestezeileUebersetzen);
document.addEventListener('languageChanged', gaestezeileUebersetzen);

function positionGuestsDropdown() {
  if (!guestsDropdown || !guestsWrap) return;
  var rect = guestsWrap.getBoundingClientRect();
  var ddW = 260;
  var left = rect.left + (rect.width / 2) - (ddW / 2);
  var top = rect.bottom + 10;
  if (left + ddW > window.innerWidth - 16) left = window.innerWidth - ddW - 16;
  if (left < 16) left = 16;
  if (top + guestsDropdown.offsetHeight > window.innerHeight - 16) top = rect.top - guestsDropdown.offsetHeight - 10;
  guestsDropdown.style.left = left + 'px';
  guestsDropdown.style.top = top + 'px';
}

function openGuestsDropdown() {
  if (!guestsDropdown) buildGuestsDropdown();
  // Close other dropdowns
  if (cal.el && cal.el.classList.contains('open')) closeCal();
  if (locationDropdown && locationDropdown.classList.contains('open')) locationDropdown.classList.remove('open');
  positionGuestsDropdown();
  guestsDropdown.classList.add('open');
}

function closeGuestsDropdown() {
  if (guestsDropdown) guestsDropdown.classList.remove('open');
}

if (guestsWrap) {
  guestsWrap.addEventListener('click', function (e) {
    e.stopPropagation();
    if (guestsDropdown && guestsDropdown.classList.contains('open')) {
      closeGuestsDropdown();
    } else {
      openGuestsDropdown();
    }
  });
}


// ========== TASTATUR UND VORLESER (Befund 9) ==========
// Ort, Daten und Gaeste sind div-Felder. Sie gelten als Knopf, oeffnen mit Enter
// oder Leertaste und setzen den Fokus ins Auswahlfenster; Escape schliesst es,
// der Fokus kehrt aufs Feld zurueck.
var tastaturFelder = [
  { feld: locationWrap, fenster: function () { return locationDropdown; }, zu: closeLocationDropdown },
  { feld: daterangeWrap, fenster: function () { return cal.el; }, zu: closeCal },
  { feld: guestsWrap, fenster: function () { return guestsDropdown; }, zu: closeGuestsDropdown }
];
tastaturFelder.forEach(function (f) {
  if (!f.feld) return;
  f.feld.setAttribute('role', 'button');
  f.feld.setAttribute('tabindex', '0');
  f.feld.setAttribute('aria-haspopup', 'dialog');
  f.feld.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    f.feld.click();
    var fenster = f.fenster();
    var ziel = fenster && fenster.classList.contains('open') ? fenster.querySelector('button') : null;
    if (ziel) ziel.focus();
  });
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  tastaturFelder.forEach(function (f) {
    var fenster = f.fenster();
    if (f.feld && fenster && fenster.classList.contains('open')) {
      f.zu();
      f.feld.focus();
    }
  });
});

function showValidation(el, msg) {
  if (!el) return;
  var existing = el.parentElement.querySelector('.validation-msg');
  if (existing) existing.remove();
  var span = document.createElement('span');
  span.className = 'validation-msg';
  span.textContent = msg;
  span.style.cssText = 'color:var(--color-error);font-size:.78rem;font-weight:500;margin-top:.25rem;display:block;';
  span.setAttribute('role', 'alert');
  el.parentElement.appendChild(span);
  el.style.borderColor = 'var(--color-error)';
  el.focus();
  el.addEventListener('input', function handler() {
    el.style.borderColor = '';
    var m = el.parentElement.querySelector('.validation-msg');
    if (m) m.remove();
    el.removeEventListener('input', handler);
  });
}

// Wake backend on idle — keep retrying until warm
var backendWarm = false;
function wakeBackend() {
  fetch(API_BASE + '/health', { mode: 'cors' })
    .then(function (res) { if (res.ok) backendWarm = true; else throw new Error(); })
    .catch(function () { setTimeout(wakeBackend, 2000); });
}
// Fire immediately, then also on idle
wakeBackend();
if ('requestIdleCallback' in window) {
  requestIdleCallback(wakeBackend);
}

// Inline validation on blur
['guest-first', 'guest-last', 'guest-email'].forEach(function (id) {
  var field = document.getElementById(id);
  if (!field) return;
  field.addEventListener('blur', function () {
    var val = this.value.trim();
    var existing = this.parentElement.querySelector('.validation-msg');
    if (existing) existing.remove();
    this.style.borderColor = '';
    if (!val) {
      showValidation(this, window.t ? window.t('booking.validation_required') : 'This field is required.');
    } else if (id === 'guest-email' && !isValidEmail(val)) {
      showValidation(this, window.t ? window.t('booking.validation_valid_email') : 'Please enter a valid email address.');
    } else {
      this.style.borderColor = 'var(--color-success)';
    }
  });
});

// Promo code
var applyPromoBtn = document.getElementById('applyPromoBtn');
if (applyPromoBtn) {
  applyPromoBtn.addEventListener('click', applyPromoCode);
}
var promoInput = document.getElementById('promoCodeInput');
if (promoInput) {
  promoInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); applyPromoCode(); }
  });
}

// Search button
if (searchBtn) {
  searchBtn.addEventListener('click', function () {
    if (!schrittVomDeeplink) wieder = null;  // eine Suche von Hand: gemerkte Angaben gelten nicht mehr
    var locationVal = locationInput ? locationInput.value : '';
    var checkin = document.getElementById('bb-checkin');
    var checkout = document.getElementById('bb-checkout');
    var guests = document.getElementById('bb-guests');
    var childrenEl = document.getElementById('bb-children');
    var checkinVal = checkin ? (checkin.dataset.date || '') : '';
    var checkoutVal = checkout ? (checkout.dataset.date || '') : '';
    var guestsVal = guests ? guests.value : '2';
    var childrenVal = childrenEl ? childrenEl.value : '0';

    // Validate location
    if (!locationVal) {
      if (locationWrap) locationWrap.click();
      return;
    }

    // Validate dates
    if (!checkinVal || !checkoutVal) {
      if (daterangeWrap) daterangeWrap.click();
      return;
    }
    if (checkoutVal <= checkinVal) {
      cal.checkin = null; cal.checkout = null; syncInputs();
      if (daterangeWrap) daterangeWrap.click();
      return;
    }

    // Befund 8: ein zweiter Tipp mit denselben Werten, waehrend die Abfrage
    // laeuft, loest keine zweite aus.
    var suchSchluessel = [locationVal, checkinVal, checkoutVal, guestsVal, childrenVal].join('|');
    if (offersLauf.laeuft && offersLauf.schluessel === suchSchluessel) return;
    offersLauf.schluessel = suchSchluessel;

    searchParams = {
      propertyId: locationVal,
      arrival: checkinVal,
      departure: checkoutVal,
      adults: guestsVal,
      children: childrenVal,
    };

    gtmPush('search_availability', {
      location: PROPERTIES[locationVal] ? PROPERTIES[locationVal].name : locationVal,
      check_in: checkinVal,
      check_out: checkoutVal,
      guests: guestsVal,
      children: childrenVal
    });

    fetchOffers();
  });
}

function showSkeletonCards() {
  if (!offersGrid) return;
  var html = '';
  for (var s = 0; s < 3; s++) {
    html += '<div class="skeleton-card" aria-hidden="true">';
    html += '<div class="skeleton skeleton-line w-40"></div>';
    html += '<div class="skeleton skeleton-line h-md w-60"></div>';
    html += '<div class="skeleton skeleton-line w-80"></div>';
    html += '<div class="skeleton skeleton-line h-lg w-40"></div>';
    html += '<div class="skeleton skeleton-line w-60"></div>';
    html += '<div class="skeleton skeleton-line h-btn w-100"></div>';
    html += '</div>';
  }
  offersGrid.innerHTML = html;
}

// Befund 8: genau eine Angebotsabfrage zaehlt. Neue Werte brechen die laufende
// ab, Antworten einer abgeloesten Abfrage werden verworfen.
var offersLauf = { nr: 0, laeuft: false, schluessel: '', abbruch: null };

function fetchOffers(retryCount) {
  retryCount = retryCount || 0;
  var MAX_RETRIES = 5;
  var RETRY_DELAYS = [3000, 5000, 7000, 10000, 12000];

  if (!bookingSection || !offersGrid || !offersLoading) return;
  bookingSection.style.display = 'block';
  if (retryCount === 0) {
    offersLauf.nr += 1;
    if (offersLauf.abbruch) { try { offersLauf.abbruch.abort(); } catch (e) {} }
    offersLauf.abbruch = typeof AbortController === 'function' ? new AbortController() : null;
    schrittMerken('angebote');
    offersGrid.innerHTML = '';
    if (guestForm) guestForm.style.display = 'none';
    if (bookingStatus) bookingStatus.style.display = 'none';
    selectedOffer = null;
    angebotsAntwort = null;
    showSkeletonCards();
    var wiederholt = !!wieder;
    setTimeout(function () {
      if (wiederholt && selectedOffer) return;  // die Angaben stehen schon wieder da, dort bleibt der Gast
      bookingSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }

  var query = '';
  var keys = Object.keys(searchParams);
  for (var i = 0; i < keys.length; i++) {
    if (i > 0) query += '&';
    query += encodeURIComponent(keys[i]) + '=' + encodeURIComponent(searchParams[keys[i]]);
  }

  var lauf = offersLauf.nr;
  offersLauf.laeuft = true;
  if (searchBtn) searchBtn.setAttribute('aria-busy', 'true');
  var fertig = function () {
    offersLauf.laeuft = false;
    if (searchBtn) searchBtn.removeAttribute('aria-busy');
  };
  fetch(API_BASE + '/api/offers?' + query, { mode: 'cors', signal: offersLauf.abbruch ? offersLauf.abbruch.signal : undefined })
  .then(function (res) {
    if (!res.ok) {
      return res.json().then(function (errData) {
        throw new Error(errData.error || 'Failed to fetch offers (HTTP ' + res.status + ')');
      }).catch(function () {
        throw new Error('Failed to fetch offers (HTTP ' + res.status + ')');
      });
    }
    return res.json();
  })
  .then(function (data) {
    if (lauf !== offersLauf.nr) return;
    fertig();
    offersLoading.style.display = 'none';
    currentOffers = data.offers || [];
    angebotsAntwort = data;
    backendWarm = true;
    gtmPush('view_offers', {
      location: PROPERTIES[searchParams.propertyId] ? PROPERTIES[searchParams.propertyId].name : searchParams.propertyId,
      offer_count: currentOffers.length
    });
    if (currentOffers.length === 0) {
      // Keine Verfuegbarkeit: ein einziger Offer-Knoten mit SoldOut und ohne
      // priceSpecification, damit Google die Anfrage nicht als Fehler liest.
      var soldOutCode = data.property || searchParams.propertyId;
      var soldOutName = PROPERTIES[soldOutCode] ? PROPERTIES[soldOutCode].name : data.propertyName;
      offersGrid.innerHTML = microdataHotelOpen(soldOutCode, soldOutName) +
        '<div class="offer-soldout" itemprop="makesOffer" itemscope itemtype="https://schema.org/Offer https://schema.org/LodgingReservation">' + metaTag('availability', 'https://schema.org/SoldOut') + offerStayMeta() + '</div>' +
        '<div class="no-offers"><p>' + (window.t ? window.t('booking.no_offers') : 'No availability found for the selected dates. Please try different dates or another location.') + '</p></div></div>';
      return;
    }
    renderOffers(data);
  })
  .catch(function (err) {
    if (lauf !== offersLauf.nr) return;
    var isColdStart = err.message && err.message.indexOf('Failed to fetch') !== -1;

    // Auto-retry on cold start — user never sees the error
    if (isColdStart && retryCount < MAX_RETRIES) {
      // Show friendly waking-up skeleton with progress message
      var wakingMsg = window.t ? window.t('booking.warming_up') : 'Connecting to booking server...';
      if (retryCount >= 1) wakingMsg = window.t ? window.t('booking.almost_ready') : 'Almost ready, loading your rates...';
      var skeletonWrap = offersGrid.querySelector('.skeleton-wrap');
      if (!skeletonWrap) {
        showSkeletonCards();
        skeletonWrap = offersGrid.querySelector('.skeleton-wrap') || offersGrid;
      }
      var existingMsg = offersGrid.querySelector('.waking-msg');
      if (existingMsg) existingMsg.remove();
      var wakingEl = document.createElement('p');
      wakingEl.className = 'waking-msg';
      wakingEl.style.cssText = 'text-align:center;font-size:.85rem;color:var(--color-text-muted);padding:.75rem 0;animation:pulse 1.5s ease-in-out infinite;';
      wakingEl.textContent = wakingMsg;
      offersGrid.insertBefore(wakingEl, offersGrid.firstChild);

      setTimeout(function () { if (lauf === offersLauf.nr) fetchOffers(retryCount + 1); }, RETRY_DELAYS[retryCount]);
      return;
    }

    // Only show error after all retries exhausted
    fertig();
    offersLoading.style.display = 'none';
    var msg = window.t ? window.t('booking.unable_to_check') : 'Unable to check availability right now.';

    var noOffersDiv = document.createElement('div');
    noOffersDiv.className = 'no-offers';
    noOffersDiv.setAttribute('role', 'alert');

    var msgP = document.createElement('p');
    msgP.textContent = msg;
    msgP.style.cssText = 'font-size:.95rem;color:var(--color-text);margin-bottom:.5rem;font-weight:500;';
    noOffersDiv.appendChild(msgP);

    var helpP = document.createElement('p');
    helpP.style.cssText = 'font-size:.82rem;color:var(--color-text-muted);margin-bottom:1rem;';
    helpP.textContent = window.t ? window.t('booking.error_help') : 'Please try again or contact us at info@amanthosliving.com';
    noOffersDiv.appendChild(helpP);

    var retryBtn = document.createElement('button');
    retryBtn.className = 'btn btn-accent';
    retryBtn.style.marginTop = '.5rem';
    retryBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:middle;margin-right:.35rem;"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg> ' + (window.t ? window.t('booking.try_again') : 'Try Again');
    retryBtn.addEventListener('click', function () { fetchOffers(0); });
    noOffersDiv.appendChild(retryBtn);

    offersGrid.innerHTML = '';
    offersGrid.appendChild(noOffersDiv);
    gtmPush('booking_error', { error_message: err.message || 'Unknown error', step: 'fetch_offers' });
    console.error('Offers error:', err);
  });
}

function renderOffers(data) {
  var html = '';
  var nights = data.nights || 1;
  var propName = PROPERTIES[data.property] ? PROPERTIES[data.property].name : data.propertyName;

  var nightLabel = nights === 1 ? (window.t ? window.t('booking.night') : 'night') : (window.t ? window.t('booking.nights') : 'nights');
  var adultLabel = data.adults == 1 ? (window.t ? window.t('booking.adult_singular') : 'adult') : (window.t ? window.t('booking.adults_plural') : 'adults');
  var childrenCount = parseInt(searchParams.children) || 0;
  var guestSummary = data.adults + ' ' + adultLabel;
  if (childrenCount > 0) {
    var childLabel = childrenCount === 1 ? (window.t ? window.t('booking.child_singular') : 'child') : (window.t ? window.t('booking.children_plural') : 'children');
    guestSummary += ', ' + childrenCount + ' ' + childLabel;
  }

  // Microdata-Wurzel (K2): alles Weitere liegt innerhalb dieses Hotel-Knotens.
  html += microdataHotelOpen(data.property, propName);

  html += '<div class="offers-summary">';
  html += '<h3>' + escapeHtml(propName) + '</h3>';
  html += '<div class="offers-summary-dates">' + escapeHtml(data.arrival) + ' &mdash; ' + escapeHtml(data.departure) + '</div>';
  html += '<div class="offers-summary-detail">' + nights + ' ' + nightLabel + ' &middot; ' + guestSummary + '</div>';
  // Hier stand bis zum 09.09.2026 eine Zeile "N Personen schauen sich das gerade an".
  // Die Zahl kam aus Math.random(), nicht aus dem PMS. Eine erfundene Nachfrageangabe
  // unmittelbar vor der Preisauswahl ist nach UWG Art. 3 und der EU-Richtlinie ueber
  // unlautere Geschaeftspraktiken unzulaessig. Wer echte Knappheit zeigen will, nimmt
  // die verfuegbaren Einheiten aus der Angebotsantwort, die stehen je Angebot bereit.
  html += '</div>';

  var refundable = currentOffers.filter(function (o) { return o.category === 'Refundable'; });
  var nonRefundable = currentOffers.filter(function (o) { return o.category === 'Non-Refundable'; });

  if (nonRefundable.length > 0) {
    html += '<h4 class="offers-category-title">' + (window.t ? window.t('booking.best_price_label') : 'Best Price — Non-Refundable') + '</h4>';
    html += '<div class="offers-grid-wrap">';
    nonRefundable.forEach(function (offer) {
      html += renderOfferCard(offer, 'non-refundable', currentOffers.indexOf(offer), true);
    });
    html += '</div>';
  }
  if (refundable.length > 0) {
    html += '<h4 class="offers-category-title">' + (window.t ? window.t('booking.flexible_label') : 'Flexible — Refundable') + '</h4>';
    html += '<div class="offers-grid-wrap">';
    refundable.forEach(function (offer) {
      html += renderOfferCard(offer, 'refundable', currentOffers.indexOf(offer), false);
    });
    html += '</div>';
  }

  html += '</div>';

  offersGrid.innerHTML = html;
  offersGrid.querySelectorAll('.offer-card').forEach(function (card) {
    card.addEventListener('click', function () {
      var idx = parseInt(this.getAttribute('data-index'));
      selectOffer(idx);
    });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        var idx = parseInt(this.getAttribute('data-index'));
        selectOffer(idx);
      }
    });
  });

  applyDeepLinkPreselect();
  if (wieder) angabenEinsetzen();
  checkDeepLinkPrice();
}

// Vorauswahl aus dem Deep Link. Verglichen wird case-insensitiv, mit oder ohne
// Property-Praefix, gegen UnitGroup und Ratenplan.
function stripPropertyPrefix(code) {
  var value = String(code === null || code === undefined ? '' : code).toUpperCase();
  return value.indexOf('-') === -1 ? value : value.slice(value.indexOf('-') + 1);
}
function codeMatches(candidate, wanted) {
  if (!candidate || !wanted) return false;
  var c = String(candidate).toUpperCase();
  var w = String(wanted).toUpperCase();
  return c === w || stripPropertyPrefix(c) === w || c === stripPropertyPrefix(w) || stripPropertyPrefix(c) === stripPropertyPrefix(w);
}
function applyDeepLinkPreselect() {
  if (!deepLink || !deepLink.preselect || deepLinkPreselectIndex !== -1) return;
  var want = deepLink.preselect;
  for (var i = 0; i < currentOffers.length; i++) {
    var offer = currentOffers[i];
    var roomOk = !want.room || codeMatches(offer.unitGroupId, want.room);
    var rateOk = !want.rate || codeMatches(offer.ratePlanId, want.rate) || codeMatches(offer.ratePlanCode, want.rate);
    if (roomOk && rateOk) { deepLinkPreselectIndex = i; selectOffer(i); return; }
  }
}
// Weicht der sichtbare Bruttopreis vom Preis ab, den Google angezeigt hat, wird
// das einmal je Seitenaufruf gemeldet. delta ist IBE minus Google, auf 0.05
// gerundet. Massgeblich ist das vorausgewaehlte, sonst das guenstigste Angebot.
function checkDeepLinkPrice() {
  if (deepLinkMismatchDone || !deepLink || !deepLink.google || !deepLink.google.gtotal || !currentOffers.length) return;
  var offer = currentOffers[deepLinkPreselectIndex] || currentOffers[0];
  if (deepLinkPreselectIndex === -1) {
    for (var i = 1; i < currentOffers.length; i++) {
      if (offerGrossAmount(currentOffers[i]) < offerGrossAmount(offer)) offer = currentOffers[i];
    }
  }
  var delta = offerGrossAmount(offer) - parseFloat(deepLink.google.gtotal);
  if (Math.abs(delta) <= 0.05) return;
  deepLinkMismatchDone = true;
  gtmPush('deeplink_price_mismatch', { step: 'deeplink', delta: Math.round(Math.round(delta / 0.05) * 0.05 * 100) / 100 });
}

// Translation with a guaranteed fallback (window.t may be absent, or return the raw
// key when a string is missing).
function _polT(key, fb) {
  var v = window.t ? window.t(key) : fb;
  return (!v || v === key) ? fb : v;
}
// Friendly rate-plan label. Apaleo returns raw names ("NON-REFUNDABLE MLBE",
// "STANDARD MLBE"); guests should just see "Non-Refundable" / "Standard".
function friendlyRateName(offer) {
  return offer.category === 'Non-Refundable'
    ? _polT('booking.rate_nonrefundable', 'Non-Refundable')
    : _polT('booking.rate_standard', 'Standard');
}
// Cancellation policy from Apaleo cancellationFee + category, as readable text with
// the actual deadline instead of just "Non-Refundable"/"Free Cancellation".
function formatPolicyDate(iso) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  var day = ('0' + d.getDate()).slice(-2);
  var mon = ('0' + (d.getMonth() + 1)).slice(-2);
  return day + '.' + mon + '.' + d.getFullYear();
}
function getCancellationPolicy(offer) {
  if (!offer) return { free: false, text: '' };
  if (offer.category === 'Non-Refundable') {
    return { free: false, text: _polT('booking.policy_nonref', 'Non-refundable, no free cancellation') };
  }
  var fee = offer.cancellationFee || {};
  var due = fee.dueDateTime ? formatPolicyDate(fee.dueDateTime) : '';
  if (due) {
    return { free: true, text: _polT('booking.policy_free_until', 'Free cancellation until') + ' ' + due };
  }
  return { free: true, text: _polT('booking.policy_free', 'Free cancellation') };
}

// ========== KURTAXE UND MICRODATA (Kontrakt K2) ==========
// Hausregeln Living: Anreise ab 15:00, Abreise bis 11:00. Google verlangt fuer
// checkinTime/checkoutTime ein DateTime, nicht das blosse Datum.
var CHECKIN_TIME = 'T15:00:00';
var CHECKOUT_TIME = 'T11:00:00';

// Separat belastete Kurtaxe des Angebots. Ist sie im Preis enthalten oder null,
// gibt es weder eine Zeile auf der Karte noch eine priceComponent.
function offerCityTax(offer) {
  var tax = offer && offer.cityTax;
  if (!tax || tax.included || !(tax.amount > 0)) return 0;
  return tax.amount;
}
function offerRoomAmount(offer) {
  return offer && offer.totalGrossAmount && offer.totalGrossAmount.amount ? offer.totalGrossAmount.amount : 0;
}
// Genau der Betrag, den die Karte sichtbar zeigt. Hotel Center verlangt, dass
// die strukturierten Daten den sichtbaren Elementen entsprechen.
function offerGrossAmount(offer) {
  return Math.round((offerRoomAmount(offer) + offerCityTax(offer)) * 100) / 100;
}
function offerCurrency(offer) {
  return (offer && offer.totalGrossAmount && offer.totalGrossAmount.currency) || 'CHF';
}
function metaTag(prop, content) {
  var text = escapeHtml(String(content === null || content === undefined ? '' : content)).replace(/"/g, '&quot;');
  return '<meta itemprop="' + prop + '" content="' + text + '">';
}
function microdataHotelOpen(propertyCode, propertyName) {
  return '<div itemscope itemtype="https://schema.org/Hotel" data-am-microdata="1">' + metaTag('name', propertyName) + metaTag('identifier', propertyCode);
}
function offerStayMeta() {
  var html = '';
  if (searchParams.arrival) html += metaTag('checkinTime', searchParams.arrival + CHECKIN_TIME);
  if (searchParams.departure) html += metaTag('checkoutTime', searchParams.departure + CHECKOUT_TIME);
  html += metaTag('numAdults', parseInt(searchParams.adults, 10) || 1);
  html += metaTag('numChildren', parseInt(searchParams.children, 10) || 0);
  return html;
}
// Genau eine typisierte Komponente, und nur fuer die separat belastete Kurtaxe.
// Fuer den Zimmerpreis kennt Google keinen Komponententyp.
function offerPriceSpecification(offer) {
  var currency = offerCurrency(offer);
  var tax = offerCityTax(offer);
  var html = '<div itemprop="priceSpecification" itemscope itemtype="https://schema.org/CompoundPriceSpecification">';
  html += metaTag('price', offerGrossAmount(offer).toFixed(2));
  html += metaTag('priceCurrency', currency);
  if (tax > 0) {
    html += '<div itemprop="priceComponent" itemscope itemtype="https://schema.org/UnitPriceSpecification">';
    html += metaTag('name', 'City tax') + metaTag('priceComponentType', 'GenericTax');
    html += metaTag('price', tax.toFixed(2)) + metaTag('priceCurrency', currency) + '</div>';
  }
  return html + '</div>';
}

function renderOfferCard(offer, categoryClass, index, isBestPrice) {
  var total = offer.totalGrossAmount || {};
  var perNight = offer.averagePerNight || {};
  var currency = total.currency || 'CHF';
  var totalAmount = total.amount ? total.amount.toFixed(0) : '\u2014';
  var perNightAmount = perNight.amount ? perNight.amount.toFixed(0) : '\u2014';

  var html = '<div class="offer-card' + (isBestPrice ? ' best-price' : '') + '" data-index="' + index + '" tabindex="0" role="button"' +
    ' itemprop="makesOffer" itemscope itemtype="https://schema.org/Offer https://schema.org/LodgingReservation">';
  html += metaTag('availability', 'https://schema.org/InStock');
  html += offerStayMeta();
  html += offerPriceSpecification(offer);
  html += '<div class="offer-card-top">';
  html += '<div class="offer-unit">' + escapeHtml(offer.unitGroupName || (window.t ? window.t('booking.apartment') : 'Apartment')) + '</div>';
  html += '<span class="offer-category ' + categoryClass + '">' + (categoryClass === 'refundable' ? (window.t ? window.t('booking.flexible') : 'Flexible') : (window.t ? window.t('booking.best_price_tag') : 'Best Price')) + '</span>';
  html += '</div>';
  html += '<div class="offer-rate-name">' + escapeHtml(friendlyRateName(offer)) + '</div>';
  html += '<div class="offer-bottom">';
  html += '<div>';
  html += '<div class="offer-pricing">';
  html += '<div class="offer-price">CHF ' + perNightAmount + ' <small>' + (window.t ? window.t('booking.per_night') : '/ night') + '</small></div>';
  html += '<div class="offer-total">CHF ' + totalAmount + ' ' + (window.t ? window.t('booking.total') : 'total') + '</div>';
  // Separat belastete Kurtaxe sichtbar machen, sonst weichen Karte und
  // Microdata voneinander ab (NYAL).
  var cityTax = offerCityTax(offer);
  if (cityTax > 0) {
    html += '<div class="offer-citytax" style="font-size:.78rem;color:var(--color-text-muted);margin-top:.2rem;">+ ' + currency + ' ' + cityTax.toFixed(2) + ' ' + escapeHtml(_polT('booking.citytax', 'City tax')) + ' (' + escapeHtml(_polT('booking.citytax_separate_note', 'charged separately')) + ')</div>';
    html += '<div class="offer-gross" style="font-size:.9rem;font-weight:700;color:var(--color-text);margin-top:.1rem;">' + currency + ' ' + offerGrossAmount(offer).toFixed(2) + ' ' + escapeHtml(_polT('booking.summary_total', 'Total')) + '</div>';
  }
  html += '</div>';
  if (offer.availableUnits > 0 && offer.availableUnits <= 3) {
    html += '<div class="offer-scarcity">' + (window.t ? window.t('booking.only_left', { n: offer.availableUnits }) : 'Only ' + offer.availableUnits + ' left!') + '</div>';
  }
  var _pol = getCancellationPolicy(offer);
  html += '<div class="offer-trust">';
  html += (_pol.free
    ? '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#2e7d32" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> '
    : '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> ');
  html += escapeHtml(_pol.text);
  html += '</div>';
  html += '</div>';
  html += '<div class="offer-select-btn">' + (window.t ? window.t('booking.select') : 'Select') + ' &rarr;</div>';
  html += '</div>';
  html += '</div>';
  return html;
}

function selectOffer(index) {
  selectedOffer = currentOffers[index];
  if (!selectedOffer) return;

  offersGrid.querySelectorAll('.offer-card').forEach(function (card) {
    card.classList.toggle('selected', parseInt(card.getAttribute('data-index'), 10) === index);
  });

  if (guestForm) guestForm.style.display = 'none';
  if (bookingStatus) bookingStatus.style.display = 'none';

  // Reset extras
  selectedExtras = { parking: false, towels: false, pillows: false };
  var parkingCb = document.getElementById('extra-parking');
  var towelsCb = document.getElementById('extra-towels');
  var pillowsCb = document.getElementById('extra-pillows');
  if (parkingCb) parkingCb.checked = false;
  if (towelsCb) towelsCb.checked = false;
  if (pillowsCb) pillowsCb.checked = false;

  appliedPromo = null;
  var promoMsg = document.getElementById('promoMessage');
  if (promoMsg) promoMsg.textContent = '';
  var promoInp = document.getElementById('promoCodeInput');
  if (promoInp) promoInp.value = '';
  updatePriceDisplay();
  updatePriceSummary();
  // Auf der Startseite haengt der Preis des Parkplatzes am gewaehlten Standort.
  var parkingPrice = document.getElementById('parkingPrice');
  if (parkingPrice && parkingPrice.firstChild) parkingPrice.firstChild.nodeValue = 'CHF ' + parkpreis() + ' ';

  gtmPush('select_offer', {
    rate_name: selectedOffer.ratePlanName || '',
    category: selectedOffer.category || '',
    total_price: selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.amount : 0,
    currency: selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.currency : 'CHF',
    unit_type: selectedOffer.unitGroupName || ''
  });

  // Show upselling section
  schrittMerken('extras', index);
  showUpsellSection(index);
}

function showUpsellSection(selectedIndex) {
  var upsellSection = document.getElementById('upsellSection');
  if (!upsellSection) {
    // Fallback: go straight to guest form if upsell section doesn't exist
    showGuestForm();
    return;
  }

  // Calculate nights
  var nights = 1;
  if (searchParams.arrival && searchParams.departure) {
    var arrDate = new Date(searchParams.arrival);
    var depDate = new Date(searchParams.departure);
    nights = Math.round((depDate - arrDate) / 86400000);
    if (nights < 1) nights = 1;
  }

  // Show room upgrade suggestions (more expensive offers of different unit type)
  var upgradeSection = document.getElementById('upsellUpgrade');
  var upgradeCards = document.getElementById('upsellUpgradeCards');
  if (upgradeSection && upgradeCards) {
    var upgrades = currentOffers.filter(function (o, i) {
      if (i === selectedIndex) return false;
      if (!o.totalGrossAmount || !selectedOffer.totalGrossAmount) return false;
      return o.totalGrossAmount.amount > selectedOffer.totalGrossAmount.amount && o.category === selectedOffer.category;
    });

    if (upgrades.length > 0) {
      var upgradeHtml = '';
      upgrades.slice(0, 2).forEach(function (upgrade, i) {
        var priceDiff = upgrade.averagePerNight.amount - selectedOffer.averagePerNight.amount;
        upgradeHtml += '<div class="upsell-upgrade-card" data-upgrade-index="' + currentOffers.indexOf(upgrade) + '">';
        upgradeHtml += '<div class="upsell-upgrade-info">';
        upgradeHtml += '<strong>' + escapeHtml(upgrade.unitGroupName || 'Premium Room') + '</strong>';
        // Gaesten das Etikett der Rate zeigen, nie den internen Ratencode aus Apaleo (Befund 5).
        upgradeHtml += '<span class="upsell-upgrade-rate">' + escapeHtml(friendlyRateName(upgrade)) + '</span>';
        upgradeHtml += '<span class="upsell-upgrade-price">' + escapeHtml(offerCurrency(upgrade)) + ' ' + upgrade.averagePerNight.amount.toFixed(0) + ' ' + escapeHtml(_polT('booking.per_night', '/ night')) + '</span>';
        upgradeHtml += '</div>';
        upgradeHtml += '<div class="upsell-upgrade-action">';
        upgradeHtml += '<span class="upsell-upgrade-diff">+' + escapeHtml(offerCurrency(upgrade)) + ' ' + priceDiff.toFixed(0) + ' ' + escapeHtml(_polT('booking.per_night', '/ night')) + '</span>';
        upgradeHtml += '<button class="btn btn-outline upsell-upgrade-btn">' + _polT('booking.upgrade_btn', 'Upgrade') + '</button>';
        upgradeHtml += '</div>';
        upgradeHtml += '</div>';
      });
      upgradeCards.innerHTML = upgradeHtml;
      upgradeSection.style.display = 'block';

      // Add upgrade click handlers
      upgradeCards.querySelectorAll('.upsell-upgrade-card').forEach(function (card) {
        card.querySelector('.upsell-upgrade-btn').addEventListener('click', function (e) {
          e.preventDefault();
          var upgradeIdx = parseInt(card.dataset.upgradeIndex);
          selectOffer(upgradeIdx);
        });
      });
    } else {
      upgradeSection.style.display = 'none';
    }
  }

  // Update extras total display
  updateUpsellTotal(nights);

  upsellSection.style.display = 'block';
  upsellSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function updateUpsellTotal(nights) {
  if (!nights) {
    nights = 1;
    if (searchParams.arrival && searchParams.departure) {
      var arrDate = new Date(searchParams.arrival);
      var depDate = new Date(searchParams.departure);
      nights = Math.round((depDate - arrDate) / 86400000);
      if (nights < 1) nights = 1;
    }
  }
  var total = 0;
  if (selectedExtras.parking) total += parkpreis() * nights;
  if (selectedExtras.towels) total += 5 * nights;
  if (selectedExtras.pillows) total += 10 * nights;

  var upsellTotal = document.getElementById('upsellTotal');
  var upsellTotalAmount = document.getElementById('upsellTotalAmount');
  var upsellPerNight = document.getElementById('upsellPerNight');

  if (upsellTotal && upsellTotalAmount) {
    if (total > 0) {
      upsellTotalAmount.textContent = 'CHF ' + total.toFixed(2);
      if (upsellPerNight) {
        var perDay = 0;
        if (selectedExtras.parking) perDay += parkpreis();
        if (selectedExtras.towels) perDay += 5;
        if (selectedExtras.pillows) perDay += 10;
        upsellPerNight.textContent = '(CHF ' + perDay.toFixed(2) + ' ' + _polT('booking.per_day', '/ day') + ' \u00D7 ' + nights + ' ' +
          (nights === 1 ? _polT('booking.night', 'night') : _polT('booking.nights', 'nights')) + ')';
      }
      upsellTotal.style.display = 'block';
    } else {
      upsellTotal.style.display = 'none';
    }
  }
  // Steht die Maske schon offen, folgen Preisuebersicht und letzter Knopf den Extras.
  updatePriceSummary();
}

function getExtrasTotal() {
  var nights = 1;
  if (searchParams.arrival && searchParams.departure) {
    var arrDate = new Date(searchParams.arrival);
    var depDate = new Date(searchParams.departure);
    nights = Math.round((depDate - arrDate) / 86400000);
    if (nights < 1) nights = 1;
  }
  var total = 0;
  if (selectedExtras.parking) total += parkpreis() * nights;
  if (selectedExtras.towels) total += 5 * nights;
  if (selectedExtras.pillows) total += 10 * nights;
  return total;
}

// Preiszusammenfassung vor den Gaesteangaben: Zimmer, Extras, separat belastete
// Kurtaxe und Gesamt (Referral-Policy: Gesamtpreis vor der ersten Eingabe). Der
// Zahlbetrag aendert sich dadurch nicht, die Kurtaxe wird im Haus belastet.
function priceSummaryRow(label, value, extraStyle) {
  return '<div style="display:flex;justify-content:space-between;gap:1rem;padding:.15rem 0;' + (extraStyle || '') + '"><span>' + label + '</span><span>' + value + '</span></div>';
}
function updatePriceSummary() {
  if (!guestForm || !selectedOffer) return;
  var box = document.getElementById('priceSummary');
  if (!box) {
    box = document.createElement('div');
    box.id = 'priceSummary';
    box.className = 'price-summary';
    box.style.cssText = 'border:1px solid var(--color-border);border-radius:var(--radius-sm);padding:.75rem 1rem;margin-bottom:1rem;font-size:.9rem;';
    var anchor = guestForm.querySelector('.form-grid');
    if (anchor) guestForm.insertBefore(box, anchor); else guestForm.appendChild(box);
  }
  var currency = offerCurrency(selectedOffer);
  var room = offerRoomAmount(selectedOffer);
  var tax = offerCityTax(selectedOffer);
  var extras = getExtrasTotal();
  var html = priceSummaryRow(escapeHtml(selectedOffer.unitGroupName || _polT('booking.apartment', 'Apartment')), currency + ' ' + room.toFixed(2));
  if (extras > 0) html += priceSummaryRow(escapeHtml(_polT('booking.extras', 'Extras')), currency + ' ' + extras.toFixed(2));
  if (tax > 0) html += priceSummaryRow(escapeHtml(_polT('booking.citytax', 'City tax')) + ' (' + escapeHtml(_polT('booking.citytax_separate_note', 'charged separately')) + ')', currency + ' ' + tax.toFixed(2));
  html += priceSummaryRow(escapeHtml(_polT('booking.summary_total', 'Total')), currency + ' ' + (Math.round((room + extras + tax) * 100) / 100).toFixed(2), 'font-weight:700;border-top:1px solid var(--color-border);margin-top:.35rem;padding-top:.35rem;');
  box.innerHTML = html;
  updatePayHint();
}

function showGuestForm() {
  if (!guestForm) return;
  guestForm.style.display = 'block';
  if (bookingStatus) bookingStatus.style.display = 'none';
  updatePriceSummary();

  gtmPush('begin_checkout', {
    rate_name: selectedOffer ? selectedOffer.ratePlanName || '' : '',
    total_price: selectedOffer && selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.amount : 0,
    extras_total: getExtrasTotal()
  });

  schrittMerken('formular');
  guestForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Upsell extras event listeners
document.addEventListener('DOMContentLoaded', function () {
  var parkingCb = document.getElementById('extra-parking');
  var towelsCb = document.getElementById('extra-towels');
  var pillowsCb = document.getElementById('extra-pillows');
  if (parkingCb) {
    parkingCb.addEventListener('change', function () {
      selectedExtras.parking = this.checked;
      updateUpsellTotal();
    });
  }
  if (towelsCb) {
    towelsCb.addEventListener('change', function () {
      selectedExtras.towels = this.checked;
      updateUpsellTotal();
    });
  }
  if (pillowsCb) {
    pillowsCb.addEventListener('change', function () {
      selectedExtras.pillows = this.checked;
      updateUpsellTotal();
    });
  }
  var continueBtn = document.getElementById('upsellContinueBtn');
  if (continueBtn) {
    continueBtn.addEventListener('click', function () {
      showGuestForm();
    });
  }
});

// Promo code functions
function applyPromoCode() {
  var input = document.getElementById('promoCodeInput');
  var msg = document.getElementById('promoMessage');
  if (!input || !msg) return;
  var code = input.value.trim().toUpperCase();
  if (!code) { msg.textContent = window.t ? window.t('booking.promo_enter') : 'Please enter a promo code.'; msg.style.color = 'var(--color-error)'; return; }
  if (PROMO_CODES[code]) {
    appliedPromo = { code: code, discount: PROMO_CODES[code].discount, label: PROMO_CODES[code].label, fixedPrice: PROMO_CODES[code].fixedPrice != null ? PROMO_CODES[code].fixedPrice : null };
    msg.textContent = (window.t ? window.t('booking.promo_applied') : 'Promo code applied!') + ' -' + PROMO_CODES[code].label;
    msg.style.color = '#059669';
    gtmPush('promo_code_applied', { promo_code: code, discount: PROMO_CODES[code].label });
    updatePriceDisplay();
  } else {
    appliedPromo = null;
    msg.textContent = window.t ? window.t('booking.promo_invalid') : 'Invalid promo code.';
    msg.style.color = 'var(--color-error)';
    updatePriceDisplay();
  }
}

function getDiscountedTotal() {
  if (!selectedOffer || !selectedOffer.totalGrossAmount) return null;
  var total = selectedOffer.totalGrossAmount.amount + getExtrasTotal();
  if (appliedPromo) {
    if (appliedPromo.fixedPrice != null) {
      total = appliedPromo.fixedPrice;
    } else {
      total = total * (1 - appliedPromo.discount);
    }
  }
  return { amount: Math.round(total * 100) / 100, currency: selectedOffer.totalGrossAmount.currency };
}

function updatePriceDisplay() {
  updatePayHint();
  var display = document.getElementById('promoDiscountDisplay');
  if (!display || !selectedOffer || !selectedOffer.totalGrossAmount) return;
  if (appliedPromo) {
    var orig = selectedOffer.totalGrossAmount;
    var disc = getDiscountedTotal();
    display.innerHTML = '<span style="text-decoration:line-through;color:var(--color-text-muted);font-size:.9rem;">' + orig.currency + ' ' + orig.amount.toFixed(2) + '</span> <span style="color:#059669;font-weight:700;font-size:1.1rem;">' + disc.currency + ' ' + disc.amount.toFixed(2) + '</span>';
    display.style.display = 'block';
  } else {
    display.style.display = 'none';
    display.innerHTML = '';
  }
}

// Betrag, der an den Server geht (totalAmount) und den der Zahlungslink belastet: Zimmer,
// Extras, Promo. Die Kurtaxe gehoert nicht dazu, wo sie separat belastet wird (Nyon).
function payTotal() {
  var discountedTotal = getDiscountedTotal();
  return discountedTotal ? discountedTotal.amount : ((selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.amount : 0) + getExtrasTotal());
}

// Letzter Knopf und Zeile darueber (V1, wie Mulin PR 66): der Gast soll vor dem Klick wissen,
// dass jetzt die Zahlung folgt, was die Karte belastet und wann die Reservierung ohne Zahlung
// verfaellt. Die Frist kommt aus js/zahlung.js, die Stornofrist aus dem Angebot; eine separat
// belastete Kurtaxe nennt die Zeile mit Betrag, weil sie im Gesamt der Uebersicht steht.
var CONFIRM_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg> ';
function confirmBtnHtml() {
  var total = selectedOffer ? payTotal() : 0;
  if (!(total > 0)) return CONFIRM_ICON + escapeHtml(_polT('booking.confirm_reservation', 'Confirm Reservation'));
  // Geschuetzte Leerzeichen: am Handy bricht der Text nach dem Punkt um, nie im Betrag.
  return CONFIRM_ICON + escapeHtml(_polT('booking.pay_continue', 'Continue to payment') + '\u00A0\u00B7 ' + offerCurrency(selectedOffer) + '\u00A0' + total.toFixed(2));
}
// Zahlung in der eigenen Seite (js/zahlung-drin.js): das Modul entscheidet allein, aus der
// Angebotsantwort. Fehlen das Modul, die Werte von Living oder das Feld, laeuft alles ueber
// den Zahlungslink.
function zahlungDrin() {
  return !!window.amZahlungDrin && !!window.amZahlungDrinHaus && window.amZahlungDrin.moeglich(angebotsAntwort);
}
function drinVorgang() {
  try { return JSON.parse(localStorage.getItem('amZahlungDrin.v1')) || {}; } catch (e) { return {}; }
}
function versuchOffen() {
  var z = drinVorgang();
  return !!window.amZahlungDrin && !!window.amZahlungDrinHaus && !!z.vorgang && !z.gemeldet;
}
function payHintText() {
  var total = selectedOffer ? payTotal() : 0;
  if (!(total > 0)) return '';
  var drin = zahlungDrin();
  var frist = (window.amZahlung && window.amZahlung.FRIST_MIN) || 90;
  var text = drin ? _polT('booking.pay_hint_drin', 'You pay the full amount by card or Twint now. Your booking is only made once the payment has gone through.') : _polT('booking.pay_hint', 'You pay the full amount by card now. Without payment the reservation expires after {frist} minutes.').replace('{frist}', String(frist));
  var fee = selectedOffer.cancellationFee || {};
  var due = selectedOffer.category !== 'Non-Refundable' && fee.dueDateTime ? formatPolicyDate(fee.dueDateTime) : '';
  if (due) text += ' ' + _polT('booking.pay_hint_free_until', 'Free cancellation until {datum}.').replace('{datum}', due);
  var tax = offerCityTax(selectedOffer);
  if (tax > 0) text += ' ' + _polT('booking.pay_hint_citytax', 'The city tax of {betrag} is charged separately.').replace('{betrag}', offerCurrency(selectedOffer) + ' ' + tax.toFixed(2));
  if (!drin) text += ' ' + _polT('booking.pay_hint_language', 'The payment page opens in your browser\'s language, you can change it there.');
  return text;
}
function updatePayHint() {
  var hint = document.getElementById('payHint');
  if (hint) {
    var text = payHintText();
    hint.textContent = text;
    hint.hidden = !text;
  }
  if (confirmBtn && !confirmBtn.disabled) confirmBtn.innerHTML = confirmBtnHtml();
}
document.addEventListener('languageChanged', function () {
  try { updatePayHint(); } catch (e) { /* nie die Seite brechen */ }
});

// Confirm booking
if (confirmBtn) {
  confirmBtn.addEventListener('click', function () {
    if (!selectedOffer) return;
    var firstName = document.getElementById('guest-first').value.trim();
    var lastName = document.getElementById('guest-last').value.trim();
    var email = document.getElementById('guest-email').value.trim();
    var phone = document.getElementById('guest-phone').value.trim();

    if (!firstName || !lastName || !email) {
      showStatus('error', window.t ? window.t('booking.validation_fill_required') : 'Please fill in all required fields (First Name, Last Name, Email).');
      return;
    }
    if (!isValidEmail(email)) {
      showStatus('error', window.t ? window.t('booking.validation_valid_email') : 'Please enter a valid email address.');
      return;
    }

    gtmPush('submit_booking', {
      location: PROPERTIES[searchParams.propertyId] ? PROPERTIES[searchParams.propertyId].name : searchParams.propertyId,
      rate_name: selectedOffer.ratePlanName || '',
      promo_code: appliedPromo ? appliedPromo.code : ''
    });

    var finalTotal = payTotal();

    var extrasComment = '';
    if (selectedExtras.parking) extrasComment += ' | Parking (CHF ' + parkpreis() + '/day)';
    if (selectedExtras.towels) extrasComment += ' | Extra Towels (CHF 5/night)';
    if (selectedExtras.pillows) extrasComment += ' | Extra Pillow & Blankets (CHF 10/night)';
    var extrasTotal = getExtrasTotal();
    if (extrasTotal > 0) extrasComment += ' | Extras total: CHF ' + extrasTotal;

    var nights = 1;
    if (searchParams.arrival && searchParams.departure) {
      var arrD = new Date(searchParams.arrival);
      var depD = new Date(searchParams.departure);
      nights = Math.round((depD - arrD) / 86400000);
      if (nights < 1) nights = 1;
    }

    var extras = [];
    if (selectedExtras.parking) extras.push({ name: 'Parking', pricePerUnit: parkpreis(), unit: 'day', quantity: nights, total: parkpreis() * nights });
    if (selectedExtras.towels) extras.push({ name: 'Extra Towels', pricePerUnit: 5, unit: 'night', quantity: nights, total: 5 * nights });
    if (selectedExtras.pillows) extras.push({ name: 'Extra Pillow & Blankets', pricePerUnit: 10, unit: 'night', quantity: nights, total: 10 * nights });

    var payload = {
      propertyId: searchParams.propertyId,
      ratePlanId: selectedOffer.ratePlanId,
      arrival: searchParams.arrival,
      departure: searchParams.departure,
      adults: parseInt(searchParams.adults),
      totalAmount: finalTotal,
      currency: selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.currency : 'CHF',
      booker: {
        firstName: firstName,
        lastName: lastName,
        email: email,
        phone: phone,
      },
      comment: (appliedPromo ? 'Booked via amanthosliving.com | Promo: ' + appliedPromo.code + ' (' + appliedPromo.label + ' off)' : 'Booked via amanthosliving.com') + extrasComment,
      extras: extras,
    };

    // Klick-IDs mitschicken, damit der Server die Buchung der Anzeige

    // zuordnen kann. Ohne Einwilligung liefert tracking() null und das

    // Feld entfaellt — der Server sieht dann nichts und tut nichts.

    try {

      var klickIds = window.amMeta && window.amMeta.tracking();

      if (klickIds) { payload.tracking = klickIds; }

    } catch (e) { /* nie die Buchung brechen */ }

    // Buchungsquelle und Kampagnenkennung des Deep Links. Beides sind
    // Kanalbezeichner ohne Personenbezug, deshalb ohne Consent und nur im
    // Speicher der laufenden Seite.
    if (deepLink && deepLink.source) payload.bookingSource = deepLink.source;
    if (deepLink && deepLink.campaign) payload.campaign = deepLink.campaign;

    // Der Weg ueber den Zahlungslink: erst reservieren, dann zur Zahlungsseite.
    function buchen() {
      confirmBtn.disabled = true;
      confirmBtn.textContent = window.t ? window.t('booking.processing') : 'Processing...';

      fetch(API_BASE + '/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        mode: 'cors',
      })
      .then(function (res) {
        return res.json().then(function (d) {
          if (d && typeof d === 'object' && !res.ok) d.httpStatus = res.status;
          return d;
        });
      })
      .then(function (data) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = confirmBtnHtml();

        if (data.success) {
          buchungAngelegt = true;
          // Aus den bestaetigten Daten (Bauplan kauf-nach-zahlung, K7): total_price
          // und currency werden hier auf data gemerkt, damit payment_completed
          // spaeter denselben Betrag traegt, ohne ihn neu zu berechnen.
          data.total_price = finalTotal;
          data.currency = selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.currency : 'CHF';
          data.gebucht_am = new Date().getTime();
          gtmPush('booking_confirmed', {
            booking_id: data.confirmationId || '',
            total_price: finalTotal,
            currency: data.currency,
            promo_code: appliedPromo ? appliedPromo.code : ''
          });

          guestForm.querySelector('.form-grid').style.display = 'none';
          guestForm.querySelector('.form-actions').style.display = 'none';
          var payHintEl = document.getElementById('payHint');
          if (payHintEl) payHintEl.hidden = true;
          var payTermsEl = document.getElementById('payTerms');
          if (payTermsEl) payTermsEl.hidden = true;
          var promoSection = guestForm.querySelector('.promo-code-section');
          if (promoSection) promoSection.style.display = 'none';

          if (data.paymentRequired === false) {
            showFreeBookingConfirmation(data.confirmationId, email);
          } else if (data.paymentLink) {
            goToPayment(data.paymentLink, email, data);
          } else {
            showPaymentRetry(data.confirmationId, email, data);
          }
        } else {
          gtmPush('booking_error', { error_message: data.error || 'Booking failed', step: 'confirm_booking' });
          showStatus('error', bookingErrorText(data.httpStatus));
        }
      })
      .catch(function (err) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = confirmBtnHtml();
        showStatus('error', window.t ? window.t('booking.error_connection') : 'Connection error. Please try again or contact us at info@amanthosliving.com.');
        console.error('Booking error:', err);
      });
    }

    // Ein offener Zahlversuch geht vor, auch wenn das Backend den Weg inzwischen abgeschaltet hat:
    // erst sein Ausgang, dann fuehrt das Modul von selbst zu buchen().
    if (!zahlungDrin() && !versuchOffen()) {
      if (window.amZahlungAngaben) window.amZahlungAngaben.vergessen();
      buchen();
      return;
    }
    // In der Seite bezahlen: gebucht wird erst nach der Zahlung, der Server vergleicht die
    // gezeigte Summe mit seiner eigenen. buchen() kommt hoechstens einmal und nur, solange
    // kein Zahlversuch hinausging. Extras und Kinder gehen nur hier als eigene Felder mit.
    var body = JSON.parse(JSON.stringify(payload));
    body.upsells = Object.keys(selectedExtras).filter(function (k) { return selectedExtras[k]; });
    body.children = parseInt(searchParams.children, 10) || 0;
    drinGestartet = true;
    angabenMerken([firstName, lastName, email, phone]);
    drinEinrichten(offerCityTax(selectedOffer), offerCurrency(selectedOffer));
    window.amZahlungDrin.starten({
      behaelter: document.body, body: body, anzeige: Math.round(finalTotal * 100),
      sprache: window.getLang ? window.getLang() : document.documentElement.lang, seite: 'start', rueckfall: buchen
    });
  });
}

// Cancel button
if (cancelBtn) {
  cancelBtn.addEventListener('click', function () {
    if (guestForm) guestForm.style.display = 'none';
    var upsellSection = document.getElementById('upsellSection');
    if (upsellSection) upsellSection.style.display = 'none';
    selectedOffer = null;
    selectedExtras = { parking: false, towels: false, pillows: false };
    if (offersGrid) {
      offersGrid.querySelectorAll('.offer-card').forEach(function (card) {
        card.classList.remove('selected');
      });
    }
    schrittMerken('angebote', undefined, true);
  });
}

// Befund 12: der Server schreibt seine Fehlertexte englisch und teils als Code
// (etwa gastcode_unbekannt). Gaeste lesen den Text ihrer Sprache, gewaehlt nach
// dem HTTP-Status; der Rohtext geht nur an die Auswertung (booking_error).
function bookingErrorText(status) {
  if (status === 409) return _polT('booking.error_not_available', 'This offer can no longer be booked online. Please search again or contact us at info@amanthosliving.com.');
  if (status === 429) return _polT('booking.error_try_later', 'Online booking is not possible right now. Please try again in a few minutes or contact us at info@amanthosliving.com.');
  return _polT('booking.error_booking_failed', 'Booking failed. Please try again or contact us at info@amanthosliving.com.');
}

function showStatus(type, message) {
  if (!bookingStatus) return;
  bookingStatus.className = 'booking-status ' + type;
  bookingStatus.textContent = message;
  bookingStatus.style.display = 'block';
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeHtml(str) {
  if (!str) return '';
  var div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function getOrCreatePaymentSection() {
  var paymentSection = document.getElementById('paymentStep');
  if (!paymentSection) {
    paymentSection = document.createElement('div');
    paymentSection.id = 'paymentStep';
    paymentSection.className = 'payment-step';
    guestForm.appendChild(paymentSection);
  }
  return paymentSection;
}

function showFreeBookingConfirmation(confirmationId, email) {
  if (bookingStatus) bookingStatus.style.display = 'none';
  var paymentSection = getOrCreatePaymentSection();
  var html = '';
  html += '<div class="payment-step-success" style="border-left:4px solid #059669;background:#ECFDF5;">';
  html += '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
  html += '<div>';
  html += '<h4 style="color:#065F46;">Booking Confirmed — Reference: ' + escapeHtml(confirmationId) + '</h4>';
  html += '<p style="font-size:.82rem;color:#059669;margin-top:.25rem;">' + escapeHtml(email) + '</p>';
  html += '</div>';
  html += '</div>';
  html += '<div class="payment-step-action" style="text-align:center;padding:1.5rem;">';
  html += '<div style="display:inline-flex;align-items:center;gap:.5rem;background:#ECFDF5;color:#059669;padding:.5rem 1rem;border-radius:2rem;font-size:.85rem;font-weight:700;margin-bottom:1rem;">';
  html += '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
  html += ' NO PAYMENT REQUIRED';
  html += '</div>';
  html += '<p style="font-weight:500;color:var(--color-text);margin-bottom:.75rem;">Your promo code covers the full amount. Your reservation is confirmed!</p>';
  html += '<p style="font-size:.85rem;color:var(--color-text-muted);">A confirmation email will be sent to <strong>' + escapeHtml(email) + '</strong>.</p>';
  html += '</div>';
  paymentSection.innerHTML = html;
  paymentSection.style.display = 'block';
  paymentSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ========== ZURUECK-TASTE (Befund 7) ==========
// Angebote, Extras und Formular stehen als eigene Eintraege im Verlauf, mit
// gleicher Adresse (Plausible und GA zaehlen so keinen neuen Seitenaufruf).
// "Zurueck" fuehrt zum vorigen Schritt statt von der Seite weg, "Vor" wieder
// hin, ohne neue Abfrage und ohne die gewaehlten Extras zu verlieren.
var schrittAktuell = null;
var schrittAusVerlauf = false;
var buchungAngelegt = false;
// Kommt der Gast per Deeplink direkt auf die Angebote, ersetzt der erste Schritt
// den Seiteneintrag: "Zurueck" fuehrt dann von den Angeboten zur Herkunft.
var schrittVomDeeplink = false;
function schrittMerken(schritt, index, ersetzen) {
  if (schrittAusVerlauf || !window.history || typeof history.pushState !== 'function') return;
  var zustand = { amBuchung: schritt, index: index === undefined ? null : index };
  try {
    if (ersetzen || schrittVomDeeplink || schrittAktuell === schritt) history.replaceState(zustand, '');
    else history.pushState(zustand, '');
  } catch (e) { return; }
  schrittAktuell = schritt;
}
function schrittZeigen(zustand) {
  var schritt = zustand && zustand.amBuchung;
  var upsell = document.getElementById('upsellSection');
  // Nach der Buchung bleibt die Zahlungsansicht stehen, was der Verlauf auch sagt.
  if (buchungAngelegt) return;
  if (!currentOffers.length) schritt = null;
  // Eintraege der Sprungmarken (#reviews usw.) haben keinen Zustand: lief keine
  // Buchung, bleibt alles, wie der Browser es zeigt.
  if (!schritt && !schrittAktuell) return;
  schrittAusVerlauf = true;
  try {
    if (guestForm && schritt !== 'formular') guestForm.style.display = 'none';
    if (upsell && schritt !== 'extras') upsell.style.display = 'none';
    if (!schritt) {
      if (bookingSection) bookingSection.style.display = 'none';
      var bb = document.getElementById('bookingBar');
      if (bb && !location.hash) bb.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (schritt === 'angebote') {
      bookingSection.style.display = 'block';
      bookingSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (schritt === 'extras') {
      bookingSection.style.display = 'block';
      if (selectedOffer && upsell) {
        upsell.style.display = 'block';
        upsell.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (currentOffers[zustand.index]) {
        selectOffer(zustand.index);
      }
    } else if (schritt === 'formular' && selectedOffer) {
      bookingSection.style.display = 'block';
      showGuestForm();
    }
  } finally {
    schrittAusVerlauf = false;
  }
  schrittAktuell = schritt;
}
window.addEventListener('popstate', function (e) { schrittZeigen(e.state); });

function resetBookingFlow() {
  buchungAngelegt = false;
  selectedOffer = null;
  currentOffers = [];
  appliedPromo = null;
  selectedExtras = { parking: false, towels: false, pillows: false };
  var upsellSection = document.getElementById('upsellSection');
  if (upsellSection) upsellSection.style.display = 'none';
  if (guestForm) guestForm.style.display = 'none';
  if (offersGrid) offersGrid.innerHTML = '';
  if (bookingSection) bookingSection.style.display = 'none';
  if (bookingStatus) bookingStatus.style.display = 'none';
  var paymentStep = document.getElementById('paymentStep');
  if (paymentStep) paymentStep.remove();
  if (guestForm) {
    var formGrid = guestForm.querySelector('.form-grid');
    if (formGrid) formGrid.style.display = '';
    var formActions = guestForm.querySelector('.form-actions');
    if (formActions) formActions.style.display = '';
    var promoSec = guestForm.querySelector('.promo-code-section');
    if (promoSec) promoSec.style.display = '';
  }
  var formFields = guestForm ? guestForm.querySelectorAll('input, select, textarea') : [];
  for (var i = 0; i < formFields.length; i++) {
    if (formFields[i].type === 'checkbox') formFields[i].checked = false;
    else formFields[i].value = '';
  }
  var bb = document.getElementById('bookingBar');
  if (bb) bb.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

var zurZahlung = false;   // diese Seite hat gebucht, die Maske liegt halb ausgefuellt da

// Nach dem Schliessen des Standes. Wer erst gerade auf die Seite kam, etwa ueber den Link der
// Stornomail mit vorausgewaehlten Daten, behaelt seine Suche.
function nachZahlung() {
  if (!zurZahlung) return;
  zurZahlung = false;
  resetBookingFlow();
}

// Direkt zur Zahlung, im selben Tab (js/zahlung.js). Ohne brauchbaren Link bleibt der
// Knopf, der einen neuen Link anfordert.
function goToPayment(paymentLink, email, bookingData) {
  gtmPush('payment_initiated', { booking_id: bookingData.confirmationId });
  zurZahlung = true;
  // Fehlt das Modul (nicht geladen, alte Seite im Zwischenspeicher), geht die Zahlung vor.
  if (!window.amZahlung && /^https:\/\//.test(paymentLink || '')) {
    window.location.assign(paymentLink);
    return;
  }
  var gestartet = window.amZahlung && window.amZahlung.starten({
    res: bookingData.reservationId || '',
    buchung: bookingData.confirmationId || '',
    haus: bookingData.propertyId || searchParams.propertyId || '',
    link: paymentLink,
    betrag: bookingData.total_price,
    waehrung: bookingData.currency,
    zeit: bookingData.gebucht_am
  });
  if (!gestartet) showPaymentRetry(bookingData.confirmationId, email, bookingData);
}

function showPaymentRetry(confirmationId, email, bookingData) {
  if (bookingStatus) bookingStatus.style.display = 'none';
  var paymentSection = getOrCreatePaymentSection();

  var totalText = '';
  var discTotal = getDiscountedTotal();
  if (discTotal) {
    totalText = discTotal.currency + ' ' + discTotal.amount.toFixed(2);
  } else if (selectedOffer && selectedOffer.totalGrossAmount) {
    var fullAmount = selectedOffer.totalGrossAmount.amount + getExtrasTotal();
    totalText = (selectedOffer.totalGrossAmount.currency || 'CHF') + ' ' + fullAmount.toFixed(2);
  }

  var html = '';
  html += '<div class="payment-step-success" style="border-left:4px solid #F59E0B;background:#FFFBEB;">';
  html += '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
  html += '<div>';
  html += '<h4 style="color:#92400E;">' + (window.t ? window.t('booking.payment_confirmed_id', { id: confirmationId }) : 'Reservation created — Reference: ' + confirmationId) + '</h4>';
  html += '<p style="font-size:.82rem;color:#DC2626;font-weight:600;margin-top:.25rem;">' + (window.t ? window.t('booking.payment_link_expired') : 'Payment link could not be generated. Please retry.') + '</p>';
  html += '</div>';
  html += '</div>';
  html += '<div class="payment-step-action">';
  html += '<div style="display:inline-flex;align-items:center;gap:.5rem;background:#FEE2E2;color:#DC2626;padding:.5rem 1rem;border-radius:2rem;font-size:.85rem;font-weight:700;margin-bottom:1rem;">';
  html += '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
  html += ' ' + (window.t ? window.t('booking.payment_pending') : 'PAYMENT REQUIRED');
  html += '</div>';
  html += '<p class="payment-instruction" style="font-weight:500;color:var(--color-text);margin-bottom:.75rem;">' + (window.t ? window.t('booking.payment_instruction') : 'Payment is required to confirm your reservation. Without payment, your booking will be automatically cancelled.') + '</p>';
  if (totalText) {
    html += '<p style="font-size:1.8rem;font-weight:800;color:var(--color-primary);font-family:var(--font-heading);margin:.75rem 0;">' + escapeHtml(totalText) + '</p>';
  }
  html += '<button id="retryPaymentBtn" class="btn btn-accent btn-lg payment-btn" style="font-size:1.1rem;padding:1rem 2.5rem;font-weight:700;cursor:pointer;border:none;">';
  html += '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>';
  html += ' ' + (window.t ? window.t('booking.retry_payment') : 'Retry Payment Link');
  html += '</button>';
  html += '<p style="font-size:.8rem;color:var(--color-text-muted);margin-top:1rem;">Or contact us at <a href="mailto:info@amanthosliving.com" style="color:var(--color-accent);">info@amanthosliving.com</a></p>';
  html += '</div>';
  paymentSection.innerHTML = html;
  paymentSection.style.display = 'block';
  paymentSection.scrollIntoView({ behavior: 'smooth', block: 'center' });

  var retryBtn = document.getElementById('retryPaymentBtn');
  if (retryBtn) {
    retryBtn.addEventListener('click', function () {
      retryBtn.disabled = true;
      retryBtn.textContent = window.t ? window.t('booking.processing') : 'Processing...';

      var retryDiscTotal = getDiscountedTotal();
      var retryTotalAmount = retryDiscTotal ? retryDiscTotal.amount : ((selectedOffer && selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.amount : 0) + getExtrasTotal());

      var retryNights = 1;
      if (searchParams.arrival && searchParams.departure) {
        var rArrD = new Date(searchParams.arrival);
        var rDepD = new Date(searchParams.departure);
        retryNights = Math.round((rDepD - rArrD) / 86400000);
        if (retryNights < 1) retryNights = 1;
      }
      var retryExtras = [];
      if (selectedExtras.parking) retryExtras.push({ name: 'Parking', pricePerUnit: parkpreis(), unit: 'day', quantity: retryNights, total: parkpreis() * retryNights });
      if (selectedExtras.towels) retryExtras.push({ name: 'Extra Towels', pricePerUnit: 5, unit: 'night', quantity: retryNights, total: 5 * retryNights });
      if (selectedExtras.pillows) retryExtras.push({ name: 'Extra Pillow & Blankets', pricePerUnit: 10, unit: 'night', quantity: retryNights, total: 10 * retryNights });

      var retryPayload = {
        bookingId: bookingData.confirmationId,
        reservationId: bookingData.reservationId || '',
        propertyId: bookingData.propertyId || (searchParams ? searchParams.propertyId : ''),
        email: email,
        totalAmount: retryTotalAmount,
        currency: selectedOffer && selectedOffer.totalGrossAmount ? selectedOffer.totalGrossAmount.currency : 'CHF',
        extras: retryExtras,
      };

      fetch(API_BASE + '/api/payment-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(retryPayload),
        mode: 'cors',
      })
      .then(function (res) { return res.json(); })
      .then(function (linkData) {
        if (linkData.paymentLink) {
          goToPayment(linkData.paymentLink, email, bookingData);
        } else {
          retryBtn.disabled = false;
          retryBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg> ' + (window.t ? window.t('booking.retry_payment') : 'Retry Payment Link');
          showStatus('error', _polT('booking.payment_link_expired', 'Payment link generation failed. Please contact info@amanthosliving.com.'));
        }
      })
      .catch(function () {
        retryBtn.disabled = false;
        retryBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg> ' + (window.t ? window.t('booking.retry_payment') : 'Retry Payment Link');
        showStatus('error', window.t ? window.t('booking.error_connection') : 'Connection error. Please try again.');
      });
    });
  }
}

// ========== DEEP LINK (Kontrakt K1b) ==========
// js/deeplink.js kommt erst mit der Verdrahtung in die Seite. Fehlt es, bleibt
// dieser Block wirkungslos und die Seite verhaelt sich wie heute live.
// Mittags, damit ein Sommerzeitwechsel den Tag nicht verschiebt (wie im Kalender).
function deepLinkDate(iso) {
  var p = iso.split('-');
  return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10), 12, 0, 0);
}

var GAST_FELDER = ['guest-first', 'guest-last', 'guest-email', 'guest-phone'];

function angabenMerken(gast) {
  try {
    var felder = {};
    GAST_FELDER.forEach(function (id, i) { felder[id] = gast[i]; });
    var suche = ['arrival', 'departure', 'adults', 'children'].map(function (k) { return k + '=' + encodeURIComponent(searchParams[k] || 0); });
    suche.push('property=' + encodeURIComponent(searchParams.propertyId), 'room=' + encodeURIComponent(selectedOffer.unitGroupId), 'rate=' + encodeURIComponent(selectedOffer.ratePlanId));
    window.amZahlungAngaben.merken('start', {
      suche: '?' + suche.concat(window.amZahlungAngaben.kampagne(lande) || []).join('&'),
      extras: Object.keys(selectedExtras).filter(function (k) { return selectedExtras[k]; }), code: appliedPromo ? appliedPromo.code : ''
    }, felder);
  } catch (e) { /* ohne Merken zahlen */ }
}

// Einmal je Seitenaufruf, auf der Startseite auch fuer eine Zahlung, die auf der Seite eines
// Hauses begann: von der Bank kommt der Gast immer dorthin zurueck.
function angabenEinsetzen() {
  var a = wieder.auswahl, gast = wieder.gast;
  wieder = null;
  GAST_FELDER.forEach(function (id) {
    var feld = document.getElementById(id);
    if (feld && typeof gast[id] === 'string') feld.value = gast[id];
  });
  if (!selectedOffer) return;
  Object.keys(selectedExtras).forEach(function (k) {
    var haken = document.getElementById('extra-' + k);
    selectedExtras[k] = (a.extras || []).indexOf(k) >= 0;
    if (haken) haken.checked = selectedExtras[k];
  });
  updateUpsellTotal();
  var promo = document.getElementById('promoCodeInput');
  if (a.code && promo) { promo.value = a.code; applyPromoCode(); }
  showGuestForm();
}

function applyDeepLink() {
  if (deepLinkDone) return;
  deepLinkDone = true;
  try {
    if (!window.amDeepLink) return;
    // Nach Ablehnung, Zurueck oder Neuladen laeuft die Auswahl der letzten Zahlung wie ein
    // Direktlink: frische Angebote und Preise, danach stehen die Angaben wieder im Formular.
    try { wieder = window.amZahlungAngaben.holen('start'); } catch (e) { wieder = null; }
    if (wieder && wieder.auswahl.suche) lande = String(wieder.auswahl.suche); else wieder = null;
    // Belegungsgrenzen und Sprachen kommen aus dem Bestand, nicht aus dem Parser.
    deepLink = window.amDeepLink.parse(lande, {
      today: new Date(), properties: MAX_GUESTS, langs: window.amLangs || [], defaultProperty: null,
      // Die eigene Suche des Gasts darf laenger sein als ein fremder Link.
      maxNights: wieder ? 730 : 0, maxLeadDays: wieder ? 1095 : 0
    });
  } catch (e) {
    deepLink = null;
    return;
  }
  if (!deepLink.search) return;
  var s = deepLink.search;
  selectLocation(s.property);
  cal.checkin = deepLinkDate(s.arrival);
  cal.checkout = deepLinkDate(s.departure);
  syncInputs();
  if (guestInput && childInput) {
    guestInput.value = s.adults;
    childInput.value = s.children;
    clampGuestsToMax();
  }
  // Die Sprache setzt i18n.js ueber den bestehenden ?lang=-Pfad.
  schrittVomDeeplink = true;
  if (searchBtn) searchBtn.click();
  schrittVomDeeplink = false;
  if (!wieder) gtmPush('deeplink_applied', { step: 'deeplink', source: deepLink.source });
}

// ========== ZAHLUNG IN DER SEITE ==========
var drinGestartet = false;   // dieser Seitenaufruf hat die Zahlung geoeffnet

// Das Modul meldet booking_confirmed und payment_completed selbst, je genau einmal. Hat dieser
// Besuch gebucht, wird die Maske geleert: ein zweiter Klick soll nicht nochmals buchen.
function drinEreignis(name, daten) {
  // Zurueck von Bank oder Twint ist keine Suche ausgefuellt, das Haus steht nur noch im Vorgang.
  if (name === 'payment_completed') {
    kaufHaus = drinVorgang().haus || '';
  }
  gtmPush(name, daten);
  kaufHaus = '';
  if (name === 'booking_confirmed') nachKauf();
}

// Den Kauf kann auch eine andere Seite gemeldet haben: die Rueckkehr von der Bank, waehrend diese
// im Browserspeicher lag, oder ein zweiter Tab.
function nachKauf() {
  if (!drinGestartet || !drinVorgang().gemeldet) return;
  drinGestartet = false;
  resetBookingFlow();
}

// Werte von Living (js/zahlung-drin-living.js), der Dialog nennt eine separat belastete Kurtaxe.
function drinEinrichten(kurtaxe, waehrung) {
  var haus = window.amZahlungDrinHaus;
  haus.api = API_BASE;
  haus.ereignis = drinEreignis;
  window.amZahlungDrin.einrichten(haus.mitKurtaxe(kurtaxe > 0 ? waehrung + ' ' + kurtaxe.toFixed(2) : ''));
}

// Nie zwei Dialoge: ist aus beiden Wegen etwas offen, wartet der Stand des Zahlungslinks
// (js/zahlung.js) verborgen, bis der Dialog der neuen Zahlung zu ist.
function einDialog() {
  nachKauf();
  var alt = document.querySelector('.amz-grund'), neu = document.querySelector('.amzd-grund');
  if (!alt || (alt.style.display === 'none') === !!neu) return;
  alt.style.display = neu ? 'none' : '';
  if (!neu && alt.firstChild) alt.firstChild.focus();
}

try {
  if (window.amZahlungDrin && window.amZahlungDrinHaus) {
    new MutationObserver(einDialog).observe(document.body, { childList: true });
    drinEinrichten(0, '');
  }
} catch (e) { /* der Zahlungslink laeuft auch ohne die Zahlung in der Seite */ }

// Stand einer offenen Zahlung nach der Rueckkehr oder beim naechsten Besuch (js/zahlung.js).
if (window.amZahlung) window.amZahlung.einrichten({ api: API_BASE, ereignis: gtmPush, zurueck: nachZahlung });

if (window.amDeepLink) applyDeepLink();
else document.addEventListener('am:deeplink-ready', applyDeepLink, { once: true });

// Public API for external use (e.g. location card buttons)
window.amanthosBooking = {
  setSearch: function (params) {
    wieder = null;
    searchParams = params;
    fetchOffers();
  },
  selectLocation: function (val) {
    selectLocation(val);
  }
};

})();
