Verbessert: Die KI findet in deinen Regelbüchern die Seite, auf der die Regel erklärt wird.

- **Bessere Suche:** „Stabilitätswurf“ findet jetzt auch „Stabilitätswürfe“, und Abkürzungen wie „STA“ treffen nicht mehr „Stadt“ oder „Start“. Jedes Buch wird nur mit Begriffen seiner eigenen Sprache durchsucht. Seltene Fachwörter bringen immer ihre beste Seite mit, und die Folgeseite der besten Treffer ist dabei
- **Inhaltsverzeichnis:** Die KI liest das Inhaltsverzeichnis mit und sucht nach den Überschriften, die wirklich im Buch stehen
- **Zweiter Versuch:** Reichen die gefundenen Seiten nicht, sucht sie noch einmal mit Wörtern aus dem Buch. Eine solche Antwort dauert etwas länger
- **Ehrlichere Antwort:** Fehlt etwas, sagt sie, dass sie die Seite nicht gefunden hat, statt so zu klingen, als fehle das Kapitel im Buch
- **Keine chinesischen Wörter mehr** mitten im deutschen Text. Manche Modelle streuen sie ein, sie werden jetzt übersetzt oder entfernt

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** The AI now finds the page of your rulebook that explains the rule. The search handles word endings and umlauts, abbreviations no longer match parts of other words, and each book is searched in its own language. The AI reads the table of contents too, and if the pages found are not enough, it searches again with words from the book. If something is not found, it says so instead of sounding as if the book lacked a chapter. Stray Chinese words in answers are translated or removed.
