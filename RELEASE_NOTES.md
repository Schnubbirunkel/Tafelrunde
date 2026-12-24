Die 3D-Würfel rollen jetzt flüssig.

- Die Bewegung wird zwischen den berechneten Schritten geglättet, statt zu springen
- Würfel werden schon beim Öffnen des Tisches vorbereitet, der erste Wurf startet ohne Hänger
- Die Schatten der Würfel kosten kaum noch Rechenzeit, und viele Würfel auf einmal sind schneller berechnet
- Auf langsamen Geräten sinkt die Auflösung, solange die Würfel rollen. Liegen sie, sind sie wieder scharf
- Flackerndes Licht auf der Karte pausiert während des Wurfs

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** The 3D dice now roll smoothly: motion is interpolated, dice are prepared before the first throw, shadows are far cheaper, and slow devices lower the resolution only while the dice are moving.
