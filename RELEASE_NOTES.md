Verbessert: Regelantworten der KI sind immer gleich gegliedert, egal mit welchem Modell.

![Regelfragen an die KI](https://github.com/Schnubbirunkel/Tafelrunde/raw/main/docs/ki-regelfrage.png)

- Oben steht fett die kurze Antwort, darunter Stichpunkte mit Überschrift, zum Beispiel „Wurf“, „Erfolg“ und „Misslingen“
- Bisher entschied das Modell selbst über die Form. Manche schrieben alles in einen langen Absatz. Jetzt liefert das Modell nur die Teile, und Tafelrunde setzt sie zusammen
- Hält sich ein Modell nicht daran, teilt Tafelrunde den Absatz in seine Sätze auf

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** The AI's rules answers now always have the same layout, whatever the model: the short answer in bold, then points with a heading each. If a model still returns one long paragraph, it is split into its sentences.
