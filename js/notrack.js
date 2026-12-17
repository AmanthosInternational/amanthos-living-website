/**
 * Amanthos Living -- Testschalter ohne Messung (Befund 11 des Stresstests vom
 * 17.12.2026; Kontrakt in den drei Websites gleich).
 *
 * ?notrack=1 setzt localStorage amNotrack = '1' und plausible_ignore = 'true',
 * ?notrack=0 entfernt beide. Ist der Schalter an, geht kein Ereignis an
 * Plausible (dessen Skript liest plausible_ignore selbst), an Google (gtag.js
 * wird nicht geladen, dazu die ga-disable-Schalter) oder an Meta (meta.js laedt
 * das Pixel nicht und gibt dem Server keine Klick-IDs mit).
 *
 * Laedt synchron als erstes Skript, also vor jedem Analytics-Aufruf. Zeigt
 * nichts an und laesst Einwilligung und Banner, wie sie sind. Ohne Speicher
 * gilt der Schalter nur fuer den Aufruf mit ?notrack=1.
 */
(function () {
  'use strict';
  var an = false;
  var m = /[?&]notrack=([01])(?:&|#|$)/.exec(window.location.search || '');
  try {
    var s = window.localStorage;
    if (m && m[1] === '1') { s.setItem('amNotrack', '1'); s.setItem('plausible_ignore', 'true'); }
    if (m && m[1] === '0') { s.removeItem('amNotrack'); s.removeItem('plausible_ignore'); }
    an = s.getItem('amNotrack') === '1';
  } catch (e) {
    an = !!(m && m[1] === '1');
  }
  window.amNotrack = an;
  if (an) {
    // consent.js setzt den Google-Schalter bei Zustimmung auf false; mit Testschalter
    // bleibt er true, ohne dass die Einwilligungslogik sich aendert.
    ['G-8LPLG0BPJ6', 'AW-702540316'].forEach(function (id) {
      try {
        Object.defineProperty(window, 'ga-disable-' + id, { get: function () { return true; }, set: function () {}, configurable: true });
      } catch (e) { window['ga-disable-' + id] = true; }
    });
  }
})();
