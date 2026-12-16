/**
 * Amanthos Living — i18n (Internationalization) Engine
 * Lightweight translation system for static sites
 * Supports: EN, DE, FR, IT, ZH, JA, KO
 */
(function () {
  'use strict';

  var SUPPORTED_LANGS = {
    en: { name: 'English', native: 'EN', flag: '' },
    de: { name: 'German', native: 'DE', flag: '' },
    fr: { name: 'French', native: 'FR', flag: '' },
    it: { name: 'Italian', native: 'IT', flag: '' },
    zh: { name: 'Chinese', native: '\u4E2D\u6587', flag: '' },
    ja: { name: 'Japanese', native: '\u65E5\u672C\u8A9E', flag: '' },
    ko: { name: 'Korean', native: '\uD55C\uAD6D\uC5B4', flag: '' },
  };

  var DEFAULT_LANG = 'en';
  var STORAGE_KEY = 'amanthos_lang';
  var currentLang = DEFAULT_LANG;
  var translations = {};
  var basePath = '';

  // Fester Sprachmodus (Kontrakt K6): traegt <html> das Attribut data-i18n-fixed,
  // ist das lang-Attribut der Seite die Sprache. ?lang=, localStorage und
  // Browsersprache werden dann weder gelesen noch geschrieben, und lang, Titel
  // und Meta-Description bleiben stehen: auf einer einsprachigen Seite wie
  // appartements-nyon/ stimmen sie im HTML, und meta.* der Sprachdatei
  // beschreibt die Startseite. Seiten ohne das Attribut verhalten sich wie bisher.
  function isFixedLanguage() {
    try {
      return document.documentElement.getAttribute('data-i18n-fixed') !== null;
    } catch (e) { return false; }
  }

  // Detect base path (handles subpages like /zurich/)
  function detectBasePath() {
    var scripts = document.querySelectorAll('script[src*="i18n.js"]');
    if (scripts.length > 0) {
      var src = scripts[0].getAttribute('src');
      basePath = src.replace(/js\/i18n\.js.*$/, '');
    }
  }

  // Detect user language: (0) URL param, (1) localStorage, (2) navigator.language, (3) default EN
  function detectLanguage() {
    // Feste Seitensprache (K6): nur das lang-Attribut zaehlt, sonst en.
    if (isFixedLanguage()) {
      var pageLang = (document.documentElement.getAttribute('lang') || '').trim().slice(0, 2).toLowerCase();
      return SUPPORTED_LANGS[pageLang] ? pageLang : DEFAULT_LANG;
    }

    // 0. URL parameter ?lang=xx (highest priority, also saves to localStorage).
    // Ein vorhandenes, aber unbekanntes ?lang= faellt auf EN und nicht mehr auf
    // Storage oder Browsersprache zurueck (Kontrakt K1): wer aus einem Deep Link
    // kommt, soll die Sprache sehen, die im Link steht, sonst gar keine Wahl.
    // Gewertet werden die ersten zwei Zeichen, damit auch de-CH greift.
    try {
      var urlParams = new URLSearchParams(window.location.search);
      var urlLang = urlParams.get('lang');
      if (urlLang) {
        var lang = urlLang.trim().slice(0, 2).toLowerCase();
        if (!SUPPORTED_LANGS[lang]) return DEFAULT_LANG;
        try { localStorage.setItem(STORAGE_KEY, lang); } catch (e2) { /* Storage gesperrt */ }
        return lang;
      }
    } catch (e) { /* URLSearchParams not supported */ }

    // 1. User preference from localStorage
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored && SUPPORTED_LANGS[stored]) return stored;
    } catch (e) { /* Storage gesperrt */ }

    // 2. Browser language
    var browserLang = (navigator.language || navigator.userLanguage || '').toLowerCase();
    var shortLang = browserLang.split('-')[0];
    if (SUPPORTED_LANGS[shortLang]) return shortLang;

    // 3. Default
    return DEFAULT_LANG;
  }

  // Load translation JSON file
  function loadTranslation(lang, callback) {
    if (translations[lang]) {
      callback(translations[lang]);
      return;
    }

    var url = basePath + 'locales/' + lang + '.json';
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.onreadystatechange = function () {
      if (xhr.readyState === 4) {
        if (xhr.status === 200) {
          try {
            translations[lang] = JSON.parse(xhr.responseText);
          } catch (e) {
            translations[lang] = {};
          }
        } else {
          translations[lang] = {};
        }
        callback(translations[lang]);
      }
    };
    xhr.send();
  }

  // Apply translations to DOM
  function applyTranslations(dict) {
    var elements = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < elements.length; i++) {
      var el = elements[i];
      var key = el.getAttribute('data-i18n');
      var value = getNestedValue(dict, key);
      if (value) {
        // Check for attribute translations (e.g., data-i18n-placeholder)
        if (el.hasAttribute('data-i18n-attr')) {
          var attr = el.getAttribute('data-i18n-attr');
          el.setAttribute(attr, value);
        } else {
          el.textContent = value;
        }
      }
    }

    // Update placeholder attributes
    var placeholders = document.querySelectorAll('[data-i18n-placeholder]');
    for (var p = 0; p < placeholders.length; p++) {
      var pel = placeholders[p];
      var pkey = pel.getAttribute('data-i18n-placeholder');
      var pval = getNestedValue(dict, pkey);
      if (pval) pel.setAttribute('placeholder', pval);
    }

    // Update aria-label attributes
    var ariaLabels = document.querySelectorAll('[data-i18n-aria]');
    for (var a = 0; a < ariaLabels.length; a++) {
      var ael = ariaLabels[a];
      var akey = ael.getAttribute('data-i18n-aria');
      var aval = getNestedValue(dict, akey);
      if (aval) ael.setAttribute('aria-label', aval);
    }

    // lang, Meta-Description und Titel gehoeren der Seite, wenn sie fest
    // einsprachig ist (K6); sonst wie bisher aus der Sprachdatei.
    if (!isFixedLanguage()) {
      // Update html lang attribute
      document.documentElement.setAttribute('lang', currentLang);

      // Update meta description
      var metaDesc = document.querySelector('meta[name="description"]');
      var descValue = getNestedValue(dict, 'meta.description');
      if (metaDesc && descValue) {
        metaDesc.setAttribute('content', descValue);
      }

      // Update page title
      var titleValue = getNestedValue(dict, 'meta.title');
      if (titleValue) {
        document.title = titleValue;
      }
    }

    // Load CJK fonts if needed
    if (currentLang === 'zh' || currentLang === 'ja' || currentLang === 'ko') {
      loadCJKFont(currentLang);
    }
  }

  // Get nested value from object (supports "nav.book_now" notation)
  function getNestedValue(obj, key) {
    var parts = key.split('.');
    var current = obj;
    for (var i = 0; i < parts.length; i++) {
      if (current === undefined || current === null) return null;
      current = current[parts[i]];
    }
    return current;
  }

  // Load CJK font only when needed
  var cjkFontLoaded = false;
  function loadCJKFont(lang) {
    if (cjkFontLoaded) return;
    cjkFontLoaded = true;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    if (lang === 'zh') {
      link.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap';
    } else if (lang === 'ja') {
      link.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap';
    } else if (lang === 'ko') {
      link.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&display=swap';
    }
    document.head.appendChild(link);
    document.body.classList.add('lang-cjk');
  }

  // Switch language
  function switchLanguage(lang) {
    if (!SUPPORTED_LANGS[lang]) return;
    currentLang = lang;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) { /* Storage gesperrt */ }
    loadTranslation(lang, function (dict) {
      applyTranslations(dict);
      updateSelector();
      // Dispatch event so other JS can react
      melde('languageChanged', lang);
    });
  }

  // Meldet, dass Texte gesetzt sind. Fehlt die Ereignis-Schnittstelle, bleibt die
  // Seite, wie sie ist: das Anwenden der Sprache bricht daran nie.
  function melde(name, lang) {
    try {
      var event;
      try {
        event = new CustomEvent(name, { detail: { lang: lang } });
      } catch (e) {
        event = document.createEvent('CustomEvent');
        event.initCustomEvent(name, true, true, { lang: lang });
      }
      document.dispatchEvent(event);
    } catch (e) { /* ohne Ereignisse */ }
  }

  // Build language selector UI
  function buildSelector() {
    if (isFixedLanguage()) return; // kein Umschalter auf festen Seiten (K6)
    var container = document.getElementById('langSelector');
    if (!container) return;

    // Kein aria-label: der Name kommt aus dem sichtbaren Sprachnamen (axe
    // label-content-name-mismatch), die Rolle des Menues sagt aria-haspopup.
    var html = '<button class="lang-toggle" aria-haspopup="listbox" aria-expanded="false">';
    html += '<span class="lang-current">' + SUPPORTED_LANGS[currentLang].native + '</span>';
    html += '<svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 1l4 4 4-4"/></svg>';
    html += '</button>';
    html += '<div class="lang-dropdown" role="listbox" aria-label="Language selection">';

    var langs = Object.keys(SUPPORTED_LANGS);
    for (var i = 0; i < langs.length; i++) {
      var code = langs[i];
      var info = SUPPORTED_LANGS[code];
      var isActive = code === currentLang ? ' active' : '';
      html += '<button class="lang-option' + isActive + '" data-lang="' + code + '" role="option"';
      html += code === currentLang ? ' aria-selected="true"' : ' aria-selected="false"';
      html += '>' + info.native + '</button>';
    }
    html += '</div>';
    container.innerHTML = html;

    // Event handlers
    var toggle = container.querySelector('.lang-toggle');
    var dropdown = container.querySelector('.lang-dropdown');

    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      var isOpen = dropdown.classList.toggle('open');
      toggle.setAttribute('aria-expanded', isOpen);
    });

    var options = container.querySelectorAll('.lang-option');
    for (var j = 0; j < options.length; j++) {
      options[j].addEventListener('click', function () {
        var lang = this.getAttribute('data-lang');
        switchLanguage(lang);
        dropdown.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      });
    }

    // Close on outside click
    document.addEventListener('click', function () {
      dropdown.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  }

  // Update selector highlight
  function updateSelector() {
    if (isFixedLanguage()) return;
    var container = document.getElementById('langSelector');
    if (!container) return;
    var currentEl = container.querySelector('.lang-current');
    if (currentEl) {
      currentEl.textContent = SUPPORTED_LANGS[currentLang].native;
    }
    var options = container.querySelectorAll('.lang-option');
    for (var i = 0; i < options.length; i++) {
      var isActive = options[i].getAttribute('data-lang') === currentLang;
      options[i].classList.toggle('active', isActive);
      options[i].setAttribute('aria-selected', isActive);
    }
  }

  // Global translate function for JS files
  window.t = function (key, replacements) {
    var dict = translations[currentLang] || translations[DEFAULT_LANG] || {};
    var value = getNestedValue(dict, key);
    if (!value) {
      // Fallback to English
      var enDict = translations[DEFAULT_LANG] || {};
      value = getNestedValue(enDict, key);
    }
    if (!value) return key;
    // Apply replacements
    if (replacements) {
      var keys = Object.keys(replacements);
      for (var i = 0; i < keys.length; i++) {
        value = value.replace(new RegExp('\\{' + keys[i] + '\\}', 'g'), replacements[keys[i]]);
      }
    }
    return value;
  };

  // Get current language
  window.getLang = function () {
    return currentLang;
  };

  // Welche Sprachen die Site kennt. booking.js gibt die Liste an den
  // Deep-Link-Parser weiter, damit sie nur an einer Stelle gepflegt wird.
  window.amLangs = Object.keys(SUPPORTED_LANGS);

  // Initialize
  function init() {
    detectBasePath();
    currentLang = detectLanguage();

    // Englisch (Rueckfall) und die Seitensprache gleichzeitig laden statt
    // nacheinander (Befund 10: am Handy mit langsamer Leitung eine Runde weniger).
    // Angewendet wird erst, wenn beide da sind, wie bisher.
    var offen = currentLang !== DEFAULT_LANG ? 2 : 1;
    var geladen = function () {
      offen -= 1;
      if (offen > 0) return;
      applyTranslations(translations[currentLang] || translations[DEFAULT_LANG]);
      buildSelector();
      // Das erste Anwenden eigens melden: languageChanged gilt nur fuer den Wechsel
      // durch den Gast. Texte, die Skripte selbst setzen (Gaestezeile), hoeren hierauf.
      melde('translationsApplied', currentLang);
    };
    loadTranslation(DEFAULT_LANG, geladen);
    if (currentLang !== DEFAULT_LANG) loadTranslation(currentLang, geladen);
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
