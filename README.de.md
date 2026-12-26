# Tafelrunde

[English](README.md)

Virtual Tabletop für Pen-and-Paper-Runden, läuft als ein Docker-Container auf dem eigenen Server. Neue Konten sind Spieler und kommen per Einladungslink dazu; wer eigene Runden leiten darf, legt die Verwaltung fest. Kein Video- und kein Sprachchat.

![Der Tisch aus Sicht der Spielleitung](docs/tisch-spielleitung.png)

| Spielerin: nur, was ihre Figur sieht | Charakterbogen |
|---|---|
| ![Sicht der Spielerin](docs/tisch-spielerin.png) | ![Charakterbogen](docs/charakterbogen.png) |

| Karten selbst zeichnen | Mit einem Klick im Raum |
|---|---|
| ![Karten-Editor](docs/karten-zeichnen.png) | ![Gezeichnete Karte als Szene](docs/karte-im-raum.png) |

| Monster anlegen | Monster auf der Karte |
| --- | --- |
| ![Monster anlegen](docs/monster.png) | ![Monster auf der Karte](docs/monster-karte.png) |

![Eigene Würfel bauen](docs/wuerfel.png)

![Aussehen der 3D-Würfel](docs/wuerfel-aussehen.png)

![Regelwerke und Blade-Runner-Bogen](docs/regelwerke.png)

![NSC mit der KI-Hilfe entwerfen](docs/ki-hilfe.png)

![Klangszenen](docs/klangszenen.png)

![Klangszene mit der KI-Hilfe zusammenstellen](docs/ki-klangszene.png)

![Handouts hochladen](docs/handouts.png)

![Verlinkte Handouts](docs/handout-links.png)

![Startseite](docs/startseite.png)

![Profilbild zuschneiden](docs/profilbild.png)

## Starten

```sh
git clone https://github.com/Schnubbirunkel/Tafelrunde.git
cd Tafelrunde
docker compose up -d
```

Das lädt das fertige Image für x86 und ARM. Ist es nicht erreichbar, baut Docker es selbst aus dem Ordner. Danach `http://<server>:8420` öffnen. Das erste Konto, das du anlegst, verwaltet den Server. Leg es an, bevor du die Adresse öffentlich machst. Auf der Startseite gibt es eine Demo-Runde zum Ausprobieren.

### ZimaOS und CasaOS: App-Store mit Updates

1. Im App-Store eine neue App-Quelle hinzufügen:
   `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json`
2. **Tafelrunde** aus dem neuen Store installieren.
3. `http://<zima-ip>:8420` öffnen und das erste Konto anlegen. Es verwaltet den Server.

Neue Versionen erscheinen als Update im App-Store. Die Daten liegen in `/DATA/AppData/tafelrunde/data` und bleiben erhalten.

**HTTPS im Heimnetz** geht ohne Einrichtung: `https://<server-ip>:8420` öffnen, derselbe Port nimmt HTTP und HTTPS an. Das Zertifikat ist selbst ausgestellt, deshalb warnt der Browser. „Erweitert“ und „Weiter“ wählen; Chrome und Brave merken sich das etwa eine Woche. In ZimaOS lässt sich in den App-Einstellungen dafür `https` statt `http` wählen.

**Von außen erreichbar:** Im Cloudflare Tunnel einen Public Hostname mit dem Dienst `http://<server-ip>:8420` anlegen. WebSockets laufen dort ohne weitere Einstellung. Uploads gehen in 8-MB-Stücken raus und stoßen daher nicht an Cloudflares 100-MB-Grenze. Bei einem anderen Reverse Proxy müssen WebSockets erlaubt und die Kopfzeilen `Host` und `X-Forwarded-Proto` durchgereicht werden.

## Was drin ist

**Karte:** Szenen mit Bildern oder animierten Karten (MP4, WebM), Quadrat- und Hexraster, Raster auf der Karte aufziehen, vier Ebenen, Zeichnen, Text, Messen mit Wegpunkten, Schablonen für Wirkungsbereiche, Ping und Zeigespur, Wetter, Notiznadeln. Auf dem Trackpad verschieben zwei Finger die Karte und Pinch zoomt, das Mausrad zoomt. Spielende lassen sich einzeln auf verschiedene Szenen verteilen.

**Karten zeichnen:** Räume, Gänge, Höhlen, Wände und Türen im Browser zeichnen, dazu Gelände, 108 Gegenstände, eigene Bilder, Text, Lichter und Ebenen, in 12 Stilen und mit Quadrat- oder Hexraster. Verliese, Höhlen und Häuser lassen sich auch auswürfeln. Ein Klick macht daraus eine Szene mit Wänden, Türen und Lichtern, Geheimes sieht nur die Spielleitung. Nach dem Weiterzeichnen lässt sich die Szene erneuern, Figuren und offene Türen bleiben. Sichern als Bild oder Kartendatei.

**Licht und Nebel:** Dynamisches Licht mit Wänden, Türen, Geheimtüren, Fenstern und Vorhängen, Dunkelsicht, farbige und flackernde Lichtquellen, Entdecktes bleibt sichtbar. Dazu Nebel zum Aufdecken von Hand. Die Spielleitung kann sich die Ansicht der Spielenden zeigen lassen.

**Monster:** Mit dem Totenkopf-Werkzeug (Taste G) Aussehen, Name, Beschreibung, Lebenspunkte und Größe festlegen und beliebig viele davon auf die Karte klicken. 46 gezeichnete Symbole oder eigene Bilder. Spielende sehen vom Leben nichts, nur den Balken oder auch die Zahlen, das bestimmst du pro Figur.

**Figuren:** Bis zu drei Balken, mit dem Bogen verbunden, 28 Zustände, Auren, Licht, Höhe, Drehung, Größe. Über 60 fertige Spielsteine ohne Upload.

**Würfel:** 3D-Würfel mit Physik für alle sichtbar, in 18 Aussehen, davon eines passend zu jedem Regelwerk, über Knöpfe oder Chat. Gewürfelt wird auf dem Server. Behalten, streichen, explodieren, neu würfeln, Erfolge zählen, verdeckte und blinde Würfe, Proben für Cthulhu, Delta Green, DSA, Blade Runner und Cyberpunk. Eigene Würfel als Knöpfe in der Leiste: W66 mit fester Zehner- und Einerstelle, Pools, Seiten mit eigenen Symbolen, Texte zum Ergebnis. `/help` im Chat zeigt alles.

**Charakterbögen:** D&D 5e, Call of Cthulhu 7, Delta Green, DSA 5, Blade Runner, Cyberpunk 2020 und ein freier Bogen. Eigene Bögen als PDF oder Bild hochladen, PDF-Formularfelder direkt ausfüllen und ausgefüllt herunterladen. Baukasten für ganz eigene Bögen mit Formeln und Würfen.

**Regelwerke:** Eigene Regelwerke als PDF laden, im Browser lesen und alle zusammen im Volltext durchsuchen. Spielende sehen ein Buch erst, wenn die Spielleitung es freigibt. Wer den Server verwaltet, kann Bücher für alle Spielleitungen hinterlegen. Dazu ein Nachschlagewerk in eigenen Worten für alle sechs Systeme: Zauber, Waffen, Berufe, Gegner und Tabellen. Einträge lassen sich auf den Bogen übernehmen, in den Chat stellen oder als Gegner anlegen.

**KI-Hilfe (freiwillig):** Regelfragen in normaler Sprache stellen und eine kurze Antwort bekommen: mit eigenem Regelbuch als PDF daraus, mit Buch und Seite zum Anklicken, sonst aus dem eingebauten Nachschlagewerk und dem Allgemeinwissen der KI, als solches gekennzeichnet. Deutsche und englische Bücher lassen sich mischen, die Antwort kommt in der Sprache der Frage. NSCs aus einem Satz entwerfen, mit Werten für das Regelsystem, Marotte, Ziel und Geheimnis. Eine Szene beschreiben („Tropfsteinhöhle, dunkle Musik, Wind“) und einen Vorschlag für die Klangszene bekommen, zum Reinhören, Tauschen und Speichern. Nur für die Spielleitung.

**Musik und Geräusche:** Hintergrundmusik (Soundza, YouTube, eigene MP3s), Ambience in Schleife und Effekte auf Knopfdruck laufen unabhängig voneinander und gleichzeitig. Ein kleines Menü neben den Würfeln startet Klangszenen und regelt die Lautstärken. Klangszenen fassen alles für einen Ort zusammen und starten mit einem Klick. Mit einem kostenlosen Schlüssel durchsuchst du die große Bibliothek von Soundza auf Deutsch oder Englisch, 78 Geräusche sind schon dabei. Playlists, Überblendung, alle hören dasselbe, jeder regelt die eigene Lautstärke.

**Außerdem:** Handouts (Text, hochgeladene Bilder und PDFs, per Knopf oder Hineinziehen, Namen in Notizen werden zu Links), Initiative mit Rundenzähler und ablaufenden Effekten, Makros, Zufallstabellen, Kartendecks mit Handkarten, Dateibibliothek, Flüstern, Sprechen als Figur, Sicherung als ZIP, Duplizieren, mehrere Spielleitungen, Gäste ohne Konto, Profilbilder, Handyansicht, Deutsch und Englisch.

## Einstellungen

| Variable | Standard | Bedeutung |
|---|---|---|
| `REGISTRATION` | `invite` | `open`: alle, `invite`: nur mit Einladungslink, `closed`: nur du legst Konten an |
| `MAX_UPLOAD_MB` | `500` | größte Datei |
| `QUOTA_MB` | `0` | Speicher je Konto, 0 ist unbegrenzt |
| `SOUNDZA_API_KEY`, `YOUTUBE_API_KEY` | leer | Schlüssel für die Suche nach Musik und Geräuschen, geht auch in der Oberfläche unter „Server“ |
| `PORT`, `DATA_DIR` | `8080`, `/data` | im Container |

Alles liegt im Volume `tafelrunde-data`: Datenbank und Uploads. Für eine vollständige Sicherung den Container stoppen und das Volume kopieren. Einzelne Runden sicherst du in der Oberfläche als ZIP.

Aktualisieren: neuen Stand holen, dann `docker compose pull && docker compose up -d`. Wer selbst baut: `docker compose up -d --build`.

## Regelwerke einspielen

Tafelrunde liefert keine Regelbücher mit. Deine eigenen PDFs kommen auf diesen Wegen in die Runde:

- im Reiter „Regelwerke“ über das Plus hochladen,
- aus den gemeinsamen Regelwerken des Servers übernehmen (siehe unten), oder
- in den Ordner `regelwerke` im Datenordner kopieren (ZimaOS: `/DATA/AppData/tafelrunde/data/regelwerke`) und dort über das Plus auswählen. Das kann nur, wer den Server verwaltet.

**Einmal hinterlegen, in allen Runden nutzen:** Unter „Server“, „Gemeinsame Regelwerke“ legt die Verwaltung PDFs ab, als Upload oder aus dem Server-Ordner. Sie sind dann in jeder Runde mit passendem Regelsystem von selbst da, auch in bestehenden: zum Lesen, für die Suche und für die KI. Das System erkennt Tafelrunde am Namen, im Menü des Buchs lässt es sich ändern. Bücher ohne erkennbares System erscheinen in allen Runden, die übrigen holst du über das Plus. Die KI benutzt nur Bücher zum Regelsystem der Runde und fragt nach, wenn ein Buch noch keinem zugeordnet ist. Lesen und Durchsuchen geht mit allen. Mitspielende sehen ein Buch erst, wenn die Spielleitung es freigibt. Nur die Verwaltung kann Bücher ablegen, umbenennen oder herausnehmen. Herausgenommene bleiben nur dort, wo sie selbst hinzugefügt oder freigegeben wurden.

![Gemeinsame Regelwerke](docs/gemeinsame-regelwerke.png)

Beim Hinzufügen liest der Browser den Text für die Suche aus. Eingescannte Bücher ohne Textebene lassen sich lesen, aber nicht durchsuchen. Die Bücher bleiben auf deinem Server und fehlen deshalb in der ZIP-Sicherung einer Runde.

## KI-Hilfe einschalten

Auf der Startseite „Server“ öffnen und unter „KI-Hilfe für die Spielleitung“ eintragen:

![KI einrichten](docs/ki-einrichten.png)

1. **Base-URL:** Voreingestellt ist OpenAI. Jeder andere Dienst mit derselben Schnittstelle (`/chat/completions`) geht auch, meist endet die Adresse auf `/v1`. Läuft er auf demselben Server, gehört die IP-Adresse des Servers hinein, nicht `localhost`.
2. **API-Key:** bei OpenAI von [platform.openai.com](https://platform.openai.com/api-keys). Er wird nach Verbrauch abgerechnet, ein ChatGPT-Abo reicht dafür nicht. Dienste im eigenen Netz brauchen oft keinen.
3. **Modell:** frei eintippen oder aus der Liste des Dienstes wählen. Leer sucht Tafelrunde ein günstiges aus.
4. **Wer darf sie nutzen:** niemand, nur wer den Server verwaltet oder alle Spielleitungen.

„Speichern und Verbindung testen“ stellt dem Modell eine kurze Frage und zeigt, was nicht stimmt. Danach geht es in der Runde weiter: „KI fragen“ unter „Regelwerke“, „NSC mit KI entwerfen“ unter „Figuren“, „Mit KI zusammenstellen“ bei den Klangszenen.

- Der Key liegt in der Datenbank im Datenordner und wird nie an einen Browser geschickt. Er ist dort nicht verschlüsselt, behandle Sicherungen des Datenordners entsprechend.
- An den Dienst gehen deine Eingabe, Name und System der Runde und die Buchtitel, bei Regelfragen dazu höchstens acht passende Textstellen aus deinen Büchern, bei Klangszenen die Titel deiner Audiodateien. Ganze Bücher, Chat und Figuren bleiben auf dem Server.
- Die Seitenzahl ist die Seite im PDF, wie in der Suche. Findet die erste Suche die Regel nicht, sucht die KI ein zweites Mal mit Wörtern, die wirklich im Buch stehen. Auch mit Quellenangabe kann eine Antwort falsch sein, im Zweifel gilt das Buch.
- Klangszenen entstehen aus deinen eigenen Dateien, und, mit den Schlüsseln dafür, aus Soundza und YouTube, ohne Soundza-Schlüssel aus den mitgelieferten Geräuschen. Die KI kennt nur die Titel und hört nichts. Je Vorschlag geht eine der 100 kostenlosen YouTube-Suchen am Tag drauf.
- Die Umgebungsvariable `OPENAI_BASE_URL` ändert die voreingestellte Base-URL. Nötig ist sie nicht.

## Speicher aufräumen

Wer den Server verwaltet, findet auf der Startseite unter „Server“ den Knopf „Speicher aufräumen“. Dort stehen alle hochgeladenen Dateien mit Größe, Konto, Datum und der Runde, in der sie vorkommen, filterbar nach Verwendung, Konto und Alter. Gelöscht wird nur, was du auswählst und bestätigst. Gemeinsame Regelwerke und die Regelbücher der Verwaltung tauchen dort nicht auf, sie bleiben fest auf dem Server.

## Gut zu wissen

- Die laufende Version steht unten auf der Startseite, unter „Server“ und in der Runde ganz unten in den Einstellungen.
- Verborgene Figuren, die SL-Ebene, Geheimtüren und SL-Notizen schickt der Server nicht an Spielende. Was nur im Dunkeln oder unter Nebel liegt, blendet der Browser aus. Wer die Entwicklerwerkzeuge bemüht, könnte es dort finden. Überraschungen deshalb auf „verborgen“ stellen.
- YouTube-Links funktionieren ohne Schlüssel, nur die Suche braucht einen YouTube-API-Schlüssel (kostenlos 100 Suchen am Tag). YouTube spielt jeder Browser direkt von dort ab. Klänge von [Soundza](https://soundza.com) lädt der Server beim Hinzufügen einmal herunter (kostenlos 250 pro Stunde, 500 pro Woche), danach kommen sie wie die mitgelieferten Geräusche und eigene Dateien von deinem Server.
- Tafelrunde steht in keiner Verbindung zu den Verlagen der genannten Regelwerke. Bögen und Nachschlagewerk enthalten Wertenamen, Zahlen, Rechenwege und Kurzbeschreibungen in eigenen Worten, keine Texte aus den Büchern.

## Entwickeln

```sh
npm install
npm run build && npm start    # http://localhost:8080
npm run dev                   # Oberfläche mit Neuladen, Server muss laufen
npm test
```

Neue Version: `version` in `package.json` erhöhen, `RELEASE_NOTES.md` und die `release_notes` in `appstore/Apps/Tafelrunde/docker-compose.yml` anpassen, direkt auf `main` pushen. GitHub Actions testet, baut Image und App-Store und legt das Release an.

Node 22.13 oder neuer. Server: Express, ws, SQLite aus Node. Oberfläche: Preact, Canvas, three.js, cannon-es, pdf.js. Symbole: Lucide. Lizenz: MIT.

Die mitgelieferten Geräusche (`client/public/sounds`) stammen von [Freesound](https://freesound.org) und stehen unter CC0. Urheber und Quelle jeder Datei stehen in `server/sounds.json`. Die Würfelgeräusche (`client/public/dice`) sind [Dice Sound](https://freesound.org/s/519419/) von AbdrTar (CC0) und [Shake And Roll Dice](https://soundbible.com/182-Shake-And-Roll-Dice.html) von Mike Koenig ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), unverändert).
