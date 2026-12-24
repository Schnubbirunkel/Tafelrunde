Der Spieltisch läuft jetzt viel flüssiger und lässt sich mit dem Trackpad so bedienen, wie man es erwartet.

![Spielleitung](https://github.com/Schnubbirunkel/Tafelrunde/raw/main/docs/tisch-spielleitung.png)

- Zoomen und Verschieben ruckeln nicht mehr: Licht, Schatten und Nebel werden nur noch berechnet, wenn sich auf der Karte etwas ändert
- Trackpad: Wischen mit zwei Fingern verschiebt die Karte, Pinch zoomt. Das Mausrad zoomt weiterhin, jetzt mit weichem Übergang
- Unter „Einstellungen“, „Nur für mich“ lässt sich festlegen, ob Mausrad und Trackpad verschieben oder zoomen
- Die Karte kann nicht mehr aus dem Bild rutschen
- Auf langsamen Geräten sinkt die Auflösung, solange sich die Karte bewegt, im Stand ist sie wieder voll
- Die Knöpfe „Geräusch“ und „Verborgenes erkennen“ sind weg, auch aus schon angelegten Demo-Runden

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** Zooming and panning the table is much smoother, because light, shadows and fog are only recalculated when something on the map changes. On a trackpad, two fingers pan and pinch zooms; the mouse wheel still zooms, and you can change this in your settings. The “Noise” and “Spot Hidden” buttons are gone, including from existing demo games.
