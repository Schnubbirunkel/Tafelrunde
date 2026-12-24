Die KI-Hilfe stellt jetzt auch Klangszenen zusammen.

![Klangszene mit KI](https://github.com/Schnubbirunkel/Tafelrunde/raw/main/docs/ki-klangszene.png)

- **Beschreiben:** Im Musikbereich unter „Szenen“ auf „Mit KI zusammenstellen“ klicken und schreiben, was man hören soll, etwa „Tropfsteinhöhle, dunkle Musik, Wind im Hintergrund“
- **Anpassen:** Der Vorschlag enthält Musik, Ambience und Effekte. Du hörst jede Spur nur für dich an, tauschst sie gegen einen anderen Treffer, stellst die Lautstärke ein oder lässt sie weg
- **Bereithalten:** Gespeichert ist es eine normale Klangszene, die du am Spielabend mit einem Klick startest, ganz ohne KI
- **Quellen:** Eigene Audiodateien und die mitgelieferten Geräusche gehen immer. Mit den Schlüsseln für YouTube und Freesound sucht die KI auch dort
- Braucht wie die übrige KI-Hilfe einen API-Key von OpenAI unter „Server“
- YouTube-Titel mit einem senkrechten Strich werden in der Suche wieder vollständig angezeigt

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** The AI helper now puts sound scenes together. Describe what should be heard and get a suggestion with music, ambience and effects. Preview each track just for yourself, swap it, set its volume or leave it out, then save it as a normal sound scene that starts with one click and needs no AI. It uses your own files and the bundled sounds, plus YouTube and Freesound if their keys are set. Needs an OpenAI API key under “Server”. YouTube titles containing a vertical bar are shown in full again.
