Neu: HTTPS im Heimnetz ohne Einrichtung.

- `https://<server-ip>:8420` funktioniert jetzt direkt. Derselbe Port nimmt HTTP und HTTPS an, ein Cloudflare-Tunnel auf `http://…:8420` läuft unverändert weiter
- Das Zertifikat ist selbst ausgestellt, deshalb warnt der Browser. „Erweitert“ und „Weiter“ wählen; Chrome und Brave merken sich das etwa eine Woche
- Wer Tafelrunde über HTTP öffnet, kommt mit „Zu HTTPS wechseln“ auf der Startseite oder bei der Anmeldung direkt auf die sichere Adresse
- In ZimaOS lässt sich in den App-Einstellungen `https` statt `http` wählen, dann öffnet die Kachel gleich die sichere Adresse

**ZimaOS / CasaOS:** `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` als App-Quelle hinzufügen und Tafelrunde installieren.
**Docker:** Repository klonen, `docker compose up -d`, dann `http://<server>:8420` öffnen. Mehr in der [Anleitung](https://github.com/Schnubbirunkel/Tafelrunde/blob/main/README.de.md).

---

**English:** New: HTTPS in your home network without setup. `https://<server-ip>:8420` now works directly. The same port accepts HTTP and HTTPS, and a Cloudflare tunnel to `http://…:8420` keeps working unchanged. The certificate is self-signed, so the browser shows a warning: choose “Advanced” and “Proceed”; Chrome and Brave remember this for about a week. If you open Tafelrunde over HTTP, “Switch to HTTPS” on the start page or the sign-in form takes you to the secure address. In ZimaOS you can select `https` instead of `http` in the app settings.
