# Tafelrunde: notes for working on this repo

- Interface strings are written in place as `t('Deutsch|English')`; always give both.
- The server decides what a player may see: `view()` and `allowed()` in `server/room.js`.
- New sheet fields and systems: `shared/systems.js`. Dice syntax: `shared/dice.js`, with tests. Custom dice are `macro` docs with a `die` config; `shared/dicekit.js` turns it into the chat command, `client/src/dice/DiceKit.jsx` is the editor.
- Sound: a `track` doc has a `kind` (`music`, `amb`, `sfx`), see `shared/audio.js`. A sound scene is a `mood` doc `{ name, items: [{ id: trackId, vol }] }`; several music items play in a row. Client: `addTrack(kind, { name, src, dur, credit })` returns the id, `addMood(name, items)`, `act('mood', id)` starts it (`panels/SoundPick.jsx`). Server: `room.create(c, doc)`, `room.playMood(mood)`.
- Playback (`client/src/audio.js`): Safari only plays audio elements that were started inside a click, but our playback starts after the server answers. Get elements with `take()` and return them with `giveBack()`, never `new Audio()`, for anything not started directly in a click.
- Sound search (`server/sounds.js`): `searchSounds(q, 'music'|'amb'|'sfx')` returns `{ own, online, more }`. With a Soundza key only Soundza answers, without one the bundled selection. A Soundza hit has `src: 'sz:<id>'` and a preview in `hear`; it must go through `fetchSound(kind, hit)` (client) or `importSound()` (server) before `addTrack`, which downloads it once and turns it into an MP3 asset (`server/soundfile.js`; `seam` marks loops). Soundza rules: download only when a sound is added, show “Powered by soundza”, never bundle their files. German search words: `server/soundwords.js`. `searchYoutube(q)` returns a list that can go straight into a track. Bundled names are `Deutsch|English`, files must be CC0 and listed in `server/sounds.json`. HTTP: `/api/sounds?kind=&q=&page=`, `/api/sounds/import`, `/api/youtube?q=`, `/api/sources`.
- Links in notes: `linker()` in `shared/autolink.js` finds names of handouts and characters; `<Rich self={docId}>` / `<Md self>` turns it on. It only gets documents the client has, so players never see links to hidden ones.
- Built-in reference: `shared/ref/<system>.json`, used by `panels/Rules.jsx` and, for AI rules questions, `server/reference.js`.
- Uploads: `server/storage.js` finds files in use by searching all docs, games, chat and account settings for asset ids (`a_…`), so new doc types count automatically. An asset id stored anywhere else must be added to `usage()`.
- Shared rulebooks (`server/library.js`, `client/src/Library.jsx`): the `library` table lists PDFs offered to all GMs. A game's `book` doc points to the same asset (`lib: true`), nothing is copied; `syncBooks(room)` adds the books of the game's system by itself (`auto: true`), `data.libOff` lists those a GM removed; `bookSystem()` (`shared/rulebooks.js`) says which system a book belongs to, the AI uses no others; only admins change the library or its text.
- Look: `client/src/glass.css` sits on top of `styles.css`; its header lists the rules for blur, menus and fading. Anything large that changes every frame calls `busy(key, on)` from `glass.js`, which turns the blur off meanwhile. No decorative animation inside `.table` (the playing field stays still); the sidebar, windows and start page may move.
- Monsters: a `monster` doc (GM only) is a template, `placeMonster()` in `board/board.js` copies it into a token; form and tool in `board/Monster.jsx`, faces in `client/src/monsters.js` (`mon:<key>:#colour`). `bars[].vis` ('' | 'pct' | 'all') decides what players get. Anything players may not know must be cut in `view()` and must not come back through chat (`@{selected|…}`) or initiative.
- Map editor (`client/src/draw/`): a `map` doc (GM only) holds the drawing; `geom.js` computes rooms and walls, `paint.js` draws, `gen.js` rolls maps, `place.js` turns it into a scene. All symbols and textures are drawn in code, no foreign graphics.

## Releases (same scheme as Splitterwelten)

Every change goes straight to `main`, without a pull request, and is a new version:
1. Raise `version` in `package.json` (and the lockfile): fix = patch, feature = minor.
2. Update `RELEASE_NOTES.md` (German first, then English) and `release_notes` in `appstore/Apps/Tafelrunde/docker-compose.yml`.
3. Interface changed: renew the screenshots in `docs/`.
4. `npm test`, commit, push. `.github/workflows/release.yml` builds the image and the ZimaOS store and publishes the release.
