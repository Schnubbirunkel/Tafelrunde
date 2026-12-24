Neu ist eine KI-Hilfe für die Spielleitung. Sie ist freiwillig: Ohne API-Key von OpenAI ändert sich nichts.

- **Regelfragen:** Im Reiter „Regelwerke“ eine Frage stellen, etwa „Wie funktioniert Ringen?“. Die Antwort kommt aus euren eigenen PDFs, mit Buch und Seite zum Anklicken, und lässt sich in den Chat stellen
- **NSCs entwerfen:** Im Reiter „Figuren“ einen Satz schreiben, etwa „Zwielichtiger Hafenmeister, Arkham 1925“. Daraus wird eine Figur mit ausgefülltem Bogen, Marotte, Ziel und Geheimnis, auf Wunsch gleich verborgen auf der Karte
- **Einschalten:** Auf der Startseite unter „Server“ den API-Key eintragen. Dort stellst du auch das Modell ein und wer die Hilfe nutzen darf. Ein ChatGPT-Abo reicht nicht, der Key wird nach Verbrauch abgerechnet
- Der Key bleibt auf dem Server. Bei Regelfragen gehen nur die passenden Textstellen an OpenAI, nie ganze Bücher

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** New optional AI helper for the GM; without an OpenAI API key nothing changes. Ask rules questions in the “Rulebooks” tab and get an answer from your own PDFs with book and page. Draft NPCs from one sentence in the “Characters” tab, with a filled-in sheet, quirk, goal and secret. Enter the API key under “Server” on the start page, where you also choose the model and who may use the helper. The key stays on the server, and only matching passages are sent to OpenAI, never whole books.
