#!/usr/bin/env python3
"""Test-Harness fuer die Browserpruefung (Deep-Link K7, Grenchen K8, Wohnen auf
Zeit und Nyon FR nach K9 des Plans living-wohnen-nyon-fr, Glattbrugg Longstay
nach K14 des Plans glattbrugg-longstay).

Serviert das Repo-Verzeichnis und schreibt beim Ausliefern ausschliesslich im
Speicher um: API-Host auf die gleiche Origin, Script-Tag fuer deeplink.js vor
booking.js, gtag-Stub mit window.__gtagCalls. Beantwortet /health, /api/offers
aus tests/fixtures/offers-<code>-<nights>.json (wenn vorhanden, sonst
offers-<code>.json), /api/bookings synthetisch mit Zahlungslink sowie
/api/check-payment und /api/cancel-booking (Stand schaltbar mit
?zahlung=offen|bezahlt|storniert|fehler am Aufruf einer Seite).

Fuer die Seiten grenchen-mieten, zurich, appartements-nyon und die Skelette
kommt derselbe Gedanke ein zweites Mal: die Seite bekommt vor </head> einen
Stub, der die API auf die gleiche Origin zeigen laesst und gtag und fbq
mitschreibt (window.__gtagCalls, window.__fbqCalls). Der fbq-Stub verhindert
nebenbei, dass js/meta.js das echte Pixel nachlaedt; dessen Loader bricht ab,
sobald window.fbq existiert. Mit ?contact=fail beziehungsweise ?contact=429
haengt ein fetch-Wrapper fail=502 oder fail=429 an die Anfrage, damit die
Fehlertexte pruefbar sind; mit ?fixture=empty haengt er fixture=empty an
/api/offers, damit der Rueckfall ohne Angebote pruefbar ist. POST /api/contact
antwortet danach mit 502, 429 oder 200 und druckt den Body als CONTACT-BODY.

Zahlung in der eigenen Seite, ohne Zahlungsdienst und ohne echte Zahlung: drin=<modus> am
Seitenaufruf (Start- und Buchungsseiten), ohne Angabe ist der Weg aus und alles wie zuvor. Mit drin traegt
GET /api/offers zuoberst zahlung: 'drin', und /api/zahlung/start|zahlen|details|stand antworten:
  drin=ok             zahlen bucht sofort
  drin=aktion         zahlen schickt auf eine Bankseite des Harness, von dort zurueck auf die
                      Seite mit ?zahlung=<vorgang>&redirectResult=...; "ohne Ergebnis" laesst
                      redirectResult weg. Bis dahin sagt stand pruefung mit bank: true, mit
                      abbrechen: true und der Sitzung abgelehnt
  drin=bank_doch      wie aktion, beim Abbruch ist die Zahlung doch durch: gebucht
  drin=bank_klemmt    wie aktion, der erste Abbruch endet mit 429, erst der zweite gelingt
  drin=abgelehnt | nicht_verfuegbar | klaerung   dieses Ergebnis aus zahlen
  drin=pruefung       zahlen bleibt offen, die dritte Abfrage von stand ist gebucht
  drin=aus | betrag   start lehnt mit 409 und diesem Grund ab
  drin=stumm          start antwortet erst nach 12 Sekunden
Der Modus gilt nach der Rueckkehr von der Bank weiter, ein Vorgang behaelt seinen.
js/zahlung-drin.js holt das Drop-in von gleicher Origin, dort liegt
tests/zahlung-drin-adyen-double.js (nur im Speicher umgeschrieben, samt Pruefsummen).
GET /__mock/log zeigt die Aufrufe der vier Routen, Gast und Zahlungsdaten nur als Schluessel;
/__mock/log?reset=1 leert es.

Legt nie eine Datei an und ist kein Produktivcode.
Aufruf: python3 tests/dev-server.py [port]
"""
import base64
import hashlib
import json
import re
import os
import sys
import threading
import time
import uuid
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIXTURES = os.path.join(ROOT, "tests", "fixtures")
LIVE_API = "https://amanthos-website-api.onrender.com"
# Seit F3 (17.12.2026) laedt die Seite js/booking.min.js mit Versionsschluessel.
BOOKING_TAG = re.compile(r'<script src="\./js/booking(?:\.min)?\.js(?:\?v=[0-9a-f]{8})?" defer></script>')
HARNESS = (
    "<script>"
    "(function(){var prev=window.gtag;window.__gtagCalls=[];"
    "window.gtag=function(){window.__gtagCalls.push(Array.prototype.slice.call(arguments));"
    "if(prev){try{prev.apply(null,arguments);}catch(e){}}};"
    "if(location.search.indexOf('fixture=empty')!==-1){var f=window.fetch;"
    "window.fetch=function(u,o){"
    "return f(typeof u==='string'&&u.indexOf('/api/offers')!==-1?u+'&fixture=empty':u,o);};}"
    "})();</script>\n"
    '  <script src="./js/deeplink.js" defer></script>\n  '
)
# Seiten, die den Stub vor </head> bekommen (K9): URL-Pfad zu Datei im Repo.
STUBBED_PAGES = {
    "/grenchen-mieten/": os.path.join("grenchen-mieten", "index.html"),
    "/grenchen-mieten/index.html": os.path.join("grenchen-mieten", "index.html"),
    "/tests/fixtures/grenchen-skeleton.html": os.path.join("tests", "fixtures", "grenchen-skeleton.html"),
    "/zurich/": os.path.join("zurich", "index.html"),
    "/zurich/index.html": os.path.join("zurich", "index.html"),
    "/tests/fixtures/longstay-skeleton.html": os.path.join("tests", "fixtures", "longstay-skeleton.html"),
    "/appartements-nyon/": os.path.join("appartements-nyon", "index.html"),
    "/appartements-nyon/index.html": os.path.join("appartements-nyon", "index.html"),
    # Glattbrugg Longstay (K14 des Plans glattbrugg-longstay): zwei Seiten und das Skelett.
    "/longstay-zuerich-flughafen/": os.path.join("longstay-zuerich-flughafen", "index.html"),
    "/longstay-zuerich-flughafen/index.html": os.path.join("longstay-zuerich-flughafen", "index.html"),
    "/long-stay-zurich-airport/": os.path.join("long-stay-zurich-airport", "index.html"),
    "/long-stay-zurich-airport/index.html": os.path.join("long-stay-zurich-airport", "index.html"),
    "/tests/fixtures/glattbrugg-skeleton.html": os.path.join("tests", "fixtures", "glattbrugg-skeleton.html"),
}
GRENCHEN_STUB = (
    "<script>"
    "(function(){window.AMANTHOS_API_BASE='';"
    "var g=window.gtag;window.__gtagCalls=[];"
    "window.gtag=function(){window.__gtagCalls.push(Array.prototype.slice.call(arguments));"
    "if(g){try{g.apply(null,arguments);}catch(e){}}};"
    "window.__fbqCalls=[];"
    "window.fbq=function(){window.__fbqCalls.push(Array.prototype.slice.call(arguments));};"
    "window.fbq.loaded=true;window.fbq.version='2.0';window.fbq.queue=[];window._fbq=window.fbq;"
    "var m=/[?&]contact=(fail|429)/.exec(location.search);"
    "var e=/[?&]fixture=empty/.test(location.search);"
    "if(m||e){var f=window.fetch;var q=m?(m[1]==='429'?'fail=429':'fail=502'):'';"
    "window.fetch=function(u,o){"
    "if(typeof u==='string'){"
    "if(m&&u.indexOf('/api/contact')!==-1){u+=(u.indexOf('?')===-1?'?':'&')+q;}"
    "if(e&&u.indexOf('/api/offers')!==-1){u+=(u.indexOf('?')===-1?'?':'&')+'fixture=empty';}}"
    "return f(u,o);};}"
    "})();</script>\n</head>"
)


def read(*parts):
    with open(os.path.join(*parts), encoding="utf-8") as handle:
        return handle.read()


# Zahlungsstand fuer js/zahlung.js, schaltbar am Aufruf einer Seite mit ?zahlung=; der
# Stand gilt ab dann fuer alle Abfragen, denn die Rueckkehr traegt den Parameter nicht.
ZAHLUNG = {
    "offen": {"paid": False, "balance": -240.0},
    "bezahlt": {"paid": True, "balance": 0},
    "storniert": {"paid": False, "reason": "cancelled"},
    "fehler": {"paid": False, "error": "folio_lookup_failed"},
}


DRIN_MODI = ("ok", "aktion", "abgelehnt", "nicht_verfuegbar", "klaerung", "pruefung", "aus",
             "betrag", "stumm", "bank_doch", "bank_klemmt")
DRIN_DOUBLE = os.path.join(ROOT, "tests", "zahlung-drin-adyen-double.js")
DRIN_STIL = ".double-zahlen{width:100%;min-height:48px;font:inherit}\n"
DRIN_SDK = re.compile(r"^/checkoutshopper/sdk/[0-9.]+/adyen\.(js|css)$")
DRIN_DATEN = {"paymentMethod", "browserInfo", "riskData", "origin"}
DRIN_STUMM_S = 12
DRIN_VORGAENGE = {}
DRIN_LOG = []
LOCK = threading.Lock()
UUID4 = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")


def drin_js():
    # Host auf gleiche Origin, Pruefsummen auf die des Doubles: der Browser prueft sie wirklich.
    js = read(ROOT, "js", "zahlung-drin.js")
    js = js.replace("https://checkoutshopper-{umgebung}.cdn.adyen.com/", "/")
    for name, inhalt in (("SRI_JS", read(DRIN_DOUBLE).encode()), ("SRI_CSS", DRIN_STIL.encode())):
        summe = base64.b64encode(hashlib.sha384(inhalt).digest()).decode("ascii")
        js = re.sub(r"var %s = '[^']*';" % name, "var %s = 'sha384-%s';" % (name, summe), js)
    return js


def drin_start(body, modus):
    upsells = body.get("upsells", [])
    if (not UUID4.match(str(body.get("sitzung"))) or body.get("seite") != "start"
            or type(body.get("anzeige")) is not int or not isinstance(body.get("booker"), dict)
            or not isinstance(upsells, list) or not all(isinstance(u, str) for u in upsells)):
        return 400, {"error": "form"}
    if modus in ("aus", "betrag"):
        return 409, {"grund": modus}
    vorgang = str(uuid.uuid4())
    DRIN_VORGAENGE[vorgang] = {"sitzung": body["sitzung"], "modus": modus,
                               "ergebnis": "abgelehnt", "gefragt": 0, "abbrueche": 0}
    return 200, {"vorgang": vorgang, "betrag": body["anzeige"], "waehrung": "CHF",
                 "umgebung": "test", "clientKey": "test_HARNESS",
                 "methoden": {"paymentMethods": [{"type": "scheme", "name": "Cards"},
                                                 {"type": "twint", "name": "TWINT"}]}}


def drin_antwort(weg, body, modus, origin):
    # (Status, Antwort) einer Route; ein unberuehrter Vorgang heisst bei stand abgelehnt.
    if weg == "start":
        return drin_start(body, modus) if modus else (404, {})
    v = DRIN_VORGAENGE.get(body.get("vorgang"))
    if v is None:
        return 404, {"error": "vorgang"}
    if weg == "zahlen":
        daten = body.get("daten")
        if not isinstance(daten, dict) or "paymentMethod" not in daten or set(daten) - DRIN_DATEN:
            return 400, {"error": "form"}
        if body.get("sitzung") != v["sitzung"]:
            return 403, {"error": "sitzung"}
        v["ergebnis"] = {"ok": "gebucht", "stumm": "gebucht", "bank_doch": "aktion",
                         "bank_klemmt": "aktion"}.get(v["modus"], v["modus"])
        if v["ergebnis"] == "aktion":
            return 200, {"ergebnis": "aktion", "action": {
                "type": "redirect", "method": "GET", "paymentMethodType": "scheme",
                "url": origin + "/__mock/bank?vorgang=" + body["vorgang"]}}
    elif weg == "details":
        ergebnis = (body.get("details") or {}).get("redirectResult")
        if not ergebnis:
            return 400, {"error": "form"}
        if v["ergebnis"] == "aktion":
            v["ergebnis"] = "gebucht" if ergebnis == "HARNESS+ok" else "abgelehnt"
    elif v["ergebnis"] == "aktion":  # stand, liegt bei der Bank
        if body.get("abbrechen") is not True or body.get("sitzung") != v["sitzung"]:
            return 200, {"ergebnis": "pruefung", "bank": True}
        v["abbrueche"] += 1
        if v["modus"] == "bank_klemmt" and v["abbrueche"] == 1:
            return 429, {"error": "limit"}
        v["ergebnis"] = "gebucht" if v["modus"] == "bank_doch" else "abgelehnt"
    elif v["ergebnis"] == "pruefung":
        v["gefragt"] += 1
        if v["gefragt"] >= 3:
            v["ergebnis"] = "gebucht"
    if v["ergebnis"] == "gebucht":
        return 200, {"ergebnis": "gebucht", "buchung": "TEST-0001"}
    return 200, {"ergebnis": v["ergebnis"]}


def drin_bank(vorgang):
    ziel = "/?zahlung=" + vorgang
    wege = (("ja", "&redirectResult=" + quote("HARNESS+ok", safe=""), "Freigeben"),
            ("nein", "&redirectResult=" + quote("HARNESS+nein", safe=""), "Ablehnen"),
            ("ohne", "", "Zurueck ohne Ergebnis"))
    return ("<!doctype html><meta charset=utf-8><title>Bank (Harness)</title><h1>Bank (Harness)</h1>"
            + "".join('<p><a id="%s" href="%s%s">%s</a></p>' % (n, ziel, q, t) for n, q, t in wege))


def drin_protokoll(body):
    # Gast und Zahlungsdaten nur als Schluessel, Freitext gar nicht.
    sicher = dict(body)
    for name in ("booker", "daten", "details"):
        if isinstance(sicher.get(name), dict):
            sicher[name] = sorted(sicher[name])
    if sicher.get("comment"):
        sicher["comment"] = "<redacted>"
    return sicher


class Harness(SimpleHTTPRequestHandler):
    zahlung = "offen"
    # Modus der Zahlung in der eigenen Seite, gesetzt am Seitenaufruf; leer heisst aus.
    drin = ""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass  # zu laut; interessant ist allein der Buchungs-Body unten

    def _json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _text(self, body, ctype):
        raw = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)
        stand = (query.get("zahlung") or [""])[0]
        if stand in ZAHLUNG:
            Harness.zahlung = stand
        # Zurueck von der Bank traegt die Adresse den Vorgang, nicht den Modus: der bleibt.
        seite = parsed.path in ("/", "/index.html") or parsed.path in STUBBED_PAGES
        if seite and not UUID4.match(stand):
            drin = (query.get("drin") or [""])[0]
            Harness.drin = drin if drin in DRIN_MODI else ""
        if parsed.path == "/health":
            return self._json({"status": "ok"})
        if parsed.path == "/api/offers":
            return self._offers(query)
        if parsed.path in ("/", "/index.html"):
            html = BOOKING_TAG.sub(lambda m: HARNESS + m.group(0), read(ROOT, "index.html"), count=1)
            return self._text(html, "text/html; charset=utf-8")
        if parsed.path in STUBBED_PAGES:
            return self._stubbed(STUBBED_PAGES[parsed.path])
        if parsed.path in ("/js/booking.js", "/js/booking.min.js"):
            src = read(ROOT, "js", parsed.path.rsplit("/", 1)[1]).replace(LIVE_API, "")
            return self._text(src, "application/javascript; charset=utf-8")
        if parsed.path == "/js/zahlung-drin.js":
            return self._text(drin_js(), "application/javascript; charset=utf-8")
        if DRIN_SDK.match(parsed.path):
            if parsed.path.endswith(".css"):
                return self._text(DRIN_STIL, "text/css")
            return self._text(read(DRIN_DOUBLE), "application/javascript; charset=utf-8")
        if parsed.path == "/__mock/bank":
            vorgang = (query.get("vorgang") or [""])[0]
            if vorgang not in DRIN_VORGAENGE:
                return self._json({"error": "vorgang"}, 404)
            return self._text(drin_bank(vorgang), "text/html; charset=utf-8")
        if parsed.path == "/__mock/log":
            with LOCK:
                if (query.get("reset") or [""])[0] == "1":
                    del DRIN_LOG[:]
                return self._json({"zahlungen": DRIN_LOG})
        return super().do_GET()

    def _zahlung_drin(self, weg, raw):
        try:
            body = json.loads(raw)
        except ValueError:
            body = None
        if not isinstance(body, dict):
            return self._json({}, 400)
        if weg not in ("start", "zahlen", "details", "stand"):
            return self._json({}, 404)
        if weg == "start" and Harness.drin == "stumm":
            time.sleep(DRIN_STUMM_S)
        with LOCK:
            origin = "http://" + (self.headers.get("Host") or "localhost")
            status, antwort = drin_antwort(weg, body, Harness.drin, origin)
            DRIN_LOG.append({"nr": len(DRIN_LOG) + 1, "weg": weg, "status": status,
                             "ergebnis": antwort.get("ergebnis") or antwort.get("grund") or "",
                             "body": drin_protokoll(body)})
        return self._json(antwort, status)

    # Der Stub geht vor </head>, damit AMANTHOS_API_BASE steht, bevor irgendein
    # defer-Skript laeuft. Fehlt die Seite noch (appartements-nyon bis Segment 3),
    # sagt der Harness das deutlich, statt ein Verzeichnis aufzulisten.
    def _stubbed(self, relpath):
        pfad = os.path.join(ROOT, relpath)
        if not os.path.exists(pfad):
            return self.send_error(404, "%s fehlt noch" % relpath)
        html = read(pfad)
        if "</head>" in html:
            html = html.replace("</head>", GRENCHEN_STUB, 1)
        return self._text(html, "text/html; charset=utf-8")

    # Angebote nach Naechten (K9): fuer 30 Naechte bei GBAL liegt
    # offers-gbal-30.json, sonst gilt offers-<code>.json wie bisher. Die Naechte
    # kommen aus arrival und departure der Anfrage.
    def _offers(self, query):
        code = (query.get("propertyId") or [""])[0]
        arrival = (query.get("arrival") or [""])[0]
        departure = (query.get("departure") or [""])[0]
        try:
            nights = (date.fromisoformat(departure) - date.fromisoformat(arrival)).days
        except ValueError:
            nights = None
        path = os.path.join(FIXTURES, "offers-%s-%s.json" % (code.lower(), nights))
        if nights is None or not os.path.exists(path):
            path = os.path.join(FIXTURES, "offers-%s.json" % code.lower())
        data = json.loads(read(path)) if os.path.exists(path) else {"offers": []}
        data["property"] = code.upper()
        data["propertyName"] = data.get("propertyName", code.upper())
        data["arrival"] = arrival or data.get("arrival", "")
        data["departure"] = departure or data.get("departure", "")
        data["adults"] = int((query.get("adults") or ["2"])[0])
        try:
            data["nights"] = (
                date.fromisoformat(data["departure"]) - date.fromisoformat(data["arrival"])
            ).days
        except ValueError:
            data["nights"] = 1
        if "empty" in query.get("fixture", []):
            data["offers"] = []
        if Harness.drin:
            data["zahlung"] = "drin"
        return self._json(data)

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length).decode("utf-8") if length else "{}"
        parsed = urlparse(self.path)
        if parsed.path == "/api/contact":
            return self._contact(raw, parse_qs(parsed.query))
        if parsed.path == "/api/check-payment":
            return self._json(ZAHLUNG[Harness.zahlung])
        if parsed.path == "/api/cancel-booking":
            bezahlt = Harness.zahlung == "bezahlt"
            return self._json({"cancelled": not bezahlt, "reason": "paid" if bezahlt else ""})
        if parsed.path.startswith("/api/zahlung/"):
            return self._zahlung_drin(parsed.path[len("/api/zahlung/"):], raw)
        if parsed.path != "/api/bookings":
            return self._json({"error": "unbekannter Pfad"}, 404)
        return self._booking(raw)

    # Mock fuer POST /api/contact (K8). fail=502 und fail=429 kommen aus dem
    # fetch-Wrapper des Stubs; ohne fail wird der Body gedruckt, damit sich der
    # Payload nach K3 im Terminal pruefen laesst. Schreibt nichts auf die Platte.
    def _contact(self, raw, query):
        fail = (query.get("fail") or [""])[0]
        if fail == "502":
            return self._json({"error": "Mailversand fehlgeschlagen"}, 502)
        if fail == "429":
            return self._json({"error": "Zu viele Anfragen"}, 429)
        print("CONTACT-BODY " + raw, flush=True)
        return self._json({"ok": True})

    def _booking(self, raw):
        print("BOOKING-BODY " + raw, flush=True)
        try:
            property_id = json.loads(raw).get("propertyId", "")
        except ValueError:
            property_id = ""
        return self._json({
            "success": True,
            "confirmationId": "TEST-0001",
            "reservationId": "TEST-0001-1",
            "propertyId": property_id,
            "paymentRequired": True,
            "paymentLink": "https://eu.adyen.link/PLTESTMOCK",
        })


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    print("Harness auf http://localhost:%d (Repo %s)" % (port, ROOT), flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), Harness).serve_forever()
