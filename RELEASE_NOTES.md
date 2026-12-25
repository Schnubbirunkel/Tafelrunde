Behoben: rund 30 Fehler aus einer Durchsicht der ganzen App.

- **Abstürze:** Der Server stürzte ab, wenn eine Runde oder ein Konto gelöscht wurde, während noch jemand am Tisch saß, und bei bestimmten kaputten Anfragen aus dem Netz
- **Erkundete Karte:** Was Spielende schon erkundet hatten, ging beim Neuladen der Seite verloren
- **Negative Werte:** Ein Klick in ein Feld mit −1 machte daraus −2
- **Langsame Verbindung:** Schnelle Änderungen, zum Beispiel an Lebenspunkten, springen nicht mehr kurz zurück. Nach Standby oder Netzwechsel verbindet sich die App neu und reicht Änderungen nach
- **Karte:** Tasten wie Entf wirken nicht mehr auf Figuren, solange ein Dialog offen ist. Eine geöffnete Geheimtür gibt auch für Spielende den Blick frei. „Szene auf dieses Bild zuschneiden“ verschiebt Figuren, Wände und Nebel mit. Kopierte Szenen sind auch bei langsamer Verbindung vollständig. Wird eine Szene gelöscht, landen alle auf einer anderen
- **Außerdem:** Kartendecks, aus denen Karten entfernt wurden, Zufallstabellen mit Kommagewichten, Pause bei Musik, Dateiauswahl für PDFs und die Ansicht als Spielende

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** Fixed: about 30 bugs found in a review of the whole app. The server no longer crashes when a game or account is deleted while someone is at the table, or on certain malformed requests. Explored areas survive reloading the page. Clicking into a field showing −1 no longer turns it into −2. Quick changes no longer jump back on slow connections, and changes made while offline are sent later. Keys such as Delete no longer affect tokens while a dialog is open, opened secret doors can be looked through, and fitting a scene to an image moves everything along.
