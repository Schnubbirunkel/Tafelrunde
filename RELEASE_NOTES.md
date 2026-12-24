ZimaOS kann neue Versionen von Tafelrunde jetzt als Update finden. Dafür ist einmalig ein Schritt nötig.

ZimaOS sucht Updates für installierte Apps nur in App-Quellen im älteren ZIP-Format. Tafelrunde hat bisher nur das neue Format angeboten. Ab jetzt gibt es beide.

**Einmalig im Terminal von ZimaOS ausführen:**

```sh
casaos-cli app-management register app-store https://raw.githubusercontent.com/Schnubbirunkel/Tafelrunde/gh-pages/store/main.zip
```

Danach erscheinen neue Versionen als Update. Deine Daten in `/DATA/AppData/tafelrunde/data` bleiben erhalten. Am Spieltisch selbst ändert sich mit dieser Version nichts.

**Neu installieren unter ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen, Tafelrunde installieren und den Schritt oben ausführen.
**Docker:** `docker compose pull && docker compose up -d`. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** ZimaOS can now find new versions of Tafelrunde. It looks for updates of installed apps only in app sources of the older zip format, which Tafelrunde now offers as well. Run the command above once in the ZimaOS terminal. Your data is kept, and nothing changes at the table itself.
