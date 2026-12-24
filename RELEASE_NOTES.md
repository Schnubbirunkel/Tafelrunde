Tabletop Audio lässt sich jetzt auch mit gespeicherten Dateien nutzen, falls deren Server das direkte Abspielen verweigert.

- Stücke auf tabletopaudio.com mit „Save“ speichern und im Tabletop-Audio-Fenster hochladen, auch mehrere auf einmal. Tafelrunde erkennt sie am Dateinamen und stellt vorhandene Stücke in der Runde auf die Datei um, auch die der Demo-Runde.
- Verweigerte Stücke zeigen eine verständliche Meldung mit Knopf zum Hochladen. Die Sekundenanzeige läuft dabei nicht mehr weiter.
- Beim Beenden einer Vorschau erscheint keine falsche Fehlermeldung mehr.

![Tabletop Audio](https://github.com/Schnubbirunkel/Tafelrunde/raw/main/docs/tabletop-audio.png)

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** Tabletop Audio now also works with saved files, in case their server refuses direct playback. Save tracks on tabletopaudio.com and upload them in the Tabletop Audio window, several at once if you like; Tafelrunde matches them by file name and switches existing tracks over. Refused tracks show a clear message with an upload button, and their clock no longer keeps running. Stopping a preview no longer shows a false error.
