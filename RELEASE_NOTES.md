Neu: Die KI-Hilfe lässt sich richtig einrichten, mit eigener Base-URL und eigenem Modell.

![KI einrichten](https://github.com/Schnubbirunkel/Tafelrunde/raw/main/docs/ki-einrichten.png)

- **Base-URL, API-Key und Modell** stehen jetzt immer unter „Server“. Damit geht neben OpenAI auch jeder Dienst mit derselben Schnittstelle
- Das Modell kannst du frei eintippen oder aus der Liste des Dienstes wählen
- **„Speichern und Verbindung testen“** stellt dem Modell eine echte Frage und sagt, was nicht stimmt. Deine Eingaben bleiben dabei stehen
- **Die KI-Knöpfe sind immer zu sehen**, auch bevor etwas eingerichtet ist: „Regelfrage an die KI“ bei den Regelwerken, „NSC mit KI entwerfen“ bei den Figuren und „Mit KI zusammenstellen“ bei den Klangszenen. Fehlt noch etwas, geht dort die Einrichtung auf
- Dienste, die nicht alle Optionen von OpenAI kennen, funktionieren jetzt auch

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** The AI helper can now be set up properly. Base URL, API key and model are always visible under “Server”, so any service with an OpenAI-compatible interface works. Type any model name or choose from the service's list. “Save and test connection” asks a real question and says what is wrong. The AI buttons are always visible to the GM and open the setup if something is missing.
