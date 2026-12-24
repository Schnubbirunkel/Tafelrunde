# Tafelrunde: notes for working on this repo

- Interface strings are written in place as `t('Deutsch|English')`; always give both.
- The server decides what a player may see: `view()` and `allowed()` in `server/room.js`.
- New sheet fields and systems: `shared/systems.js`. Dice syntax: `shared/dice.js`, with tests.

## Releases (same scheme as Splitterwelten)

Every change goes straight to `main`, without a pull request, and is a new version:
1. Raise `version` in `package.json` (and the lockfile): fix = patch, feature = minor.
2. Update `RELEASE_NOTES.md` (German first, then English) and `release_notes` in `appstore/Apps/Tafelrunde/docker-compose.yml`.
3. Interface changed: renew the screenshots in `docs/`.
4. `npm test`, commit, push. `.github/workflows/release.yml` builds the image and the ZimaOS store and publishes the release.
