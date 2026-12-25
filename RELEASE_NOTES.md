Behoben: Lange Klänge aus der Bibliothek ließen sich nicht laden („Fehler 502“).

- **Lange Aufnahmen** wie „Fireplace Ambience 1“ sind als Studiodatei sehr groß. Sie laden jetzt ohne Zeitlimit im Hintergrund. Von Ambience werden höchstens fünf Minuten behalten, die ohne hörbare Naht in Schleife laufen. Sehr lange Musikstücke werden gekürzt und am Ende ausgeblendet
- **Verständliche Meldungen:** Klappt ein Klang nicht, steht dabei, welcher es war und warum, statt nur einer Fehlernummer. Kurze Störungen überbrückt der Server mit einem zweiten Versuch

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** Fixed: long sounds from the library could not be loaded (“error 502”). They now load in the background without a time limit; ambience is kept up to five minutes and loops, very long music is shortened with a fade-out. If a sound fails, the message says which one and why, and the server tries a second time on short disruptions.
