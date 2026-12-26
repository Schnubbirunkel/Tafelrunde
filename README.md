# Tafelrunde

[Deutsch](README.de.md)

A virtual tabletop for pen & paper games that runs as a single Docker container on your own server. New accounts are players and join by invite link; the server admin decides who may run games as GM. No video or voice chat.

![The table as the GM sees it](docs/tisch-spielleitung.png)

| Player: only what their token sees | Character sheet |
|---|---|
| ![Player view](docs/tisch-spielerin.png) | ![Character sheet](docs/charakterbogen.png) |

| Draw your own maps | On the table with one click |
|---|---|
| ![Map editor](docs/karten-zeichnen.png) | ![Drawn map as a scene](docs/karte-im-raum.png) |

| Creating a monster | Monsters on the map |
| --- | --- |
| ![Creating a monster](docs/monster.png) | ![Monsters on the map](docs/monster-karte.png) |

![Building your own dice](docs/wuerfel.png)

![Looks for the 3D dice](docs/wuerfel-aussehen.png)

![Rulebooks and Blade Runner sheet](docs/regelwerke.png)

![Drafting an NPC with the AI helper](docs/ki-hilfe.png)

![Sound scenes](docs/klangszenen.png)

![Putting a sound scene together with the AI helper](docs/ki-klangszene.png)

![Uploading handouts](docs/handouts.png)

![Linked handouts](docs/handout-links.png)

![Start page](docs/startseite.png)

![Cutting out a profile picture](docs/profilbild.png)

## Getting started

```sh
git clone https://github.com/Schnubbirunkel/Tafelrunde.git
cd Tafelrunde
docker compose up -d
```

This pulls the ready-made image for x86 and ARM. If it cannot be pulled, Docker builds it from the folder. Then open `http://<server>:8420`. The first account you create manages the server, so create it before you make the address public. The start page offers a demo game to try everything.

**ZimaOS / CasaOS app store:** add the source `https://cdn.jsdelivr.net/gh/Schnubbirunkel/Tafelrunde@gh-pages/store.json` and install Tafelrunde; updates arrive through the store. Data lives in `/DATA/AppData/tafelrunde/data`.

**HTTPS in your home network** works without any setup: open `https://<server-ip>:8420`, the same port accepts HTTP and HTTPS. The certificate is self-signed, so the browser shows a warning. Choose “Advanced” and “Proceed”; Chrome and Brave remember this for about a week. In ZimaOS you can select `https` instead of `http` in the app settings.

**Reachable from outside:** create a public hostname in Cloudflare Tunnel with the service `http://<server-ip>:8420`. Uploads are sent in 8 MB pieces and stay below Cloudflare's 100 MB limit. Any other reverse proxy must allow WebSockets and pass on the `Host` and `X-Forwarded-Proto` headers.

## Features

- **Map:** scenes with images or animated maps (MP4, WebM), square and hex grids, grid matching, four layers, drawing, text, ruler with waypoints, area templates, pings, weather, map pins, split parties, trackpad gestures (two fingers pan, pinch zooms)
- **Draw maps:** rooms, corridors, caves, walls and doors in the browser, plus terrain, 108 objects, your own images, text, lights and layers, in 12 styles, on squares or hexes; roll random dungeons, caves and houses; one click makes a scene with walls, doors and lights, secrets stay with the GM; keep drawing and renew the scene without losing tokens
- **Light and fog:** dynamic lighting with walls, doors, secret doors, windows and curtains, darkvision, coloured and flickering lights, explored areas, manual fog, player preview
- **Monsters:** pick looks, name, description, hit points and size, then click as many as you like onto the map; 46 drawn symbols or your own images; per token, players see no life, only the bar, or the numbers
- **Tokens:** three bars linked to the sheet, 28 conditions, auras, light, elevation, over 60 built-in tokens
- **Dice:** physical 3D dice for everyone, in 18 looks, one made for each game system, via buttons or chat, rolled on the server; keep, drop, explode, reroll, successes, secret and blind rolls; build your own dice as buttons, such as d66 with fixed tens and ones, pools or custom symbols. `/help` lists all commands
- **Character sheets:** D&D 5e, Call of Cthulhu 7, Delta Green, DSA 5, Blade Runner, Cyberpunk 2020 and a freeform sheet; upload your own PDF or image, fill in PDF forms in place, or build your own sheet with formulas and rolls
- **Rulebooks:** add your own PDFs, read them in the browser and search all of them at once; players see a book only once the GM shares it. The server admin can offer books to all GMs. A built-in reference in our own words covers all six systems, and entries go to the sheet, into chat or become enemies
- **AI helper (optional):** ask rules questions in plain language and get a short answer: from your own rulebooks with book and page if you uploaded them, otherwise from the built-in reference and the AI's general knowledge, marked as such; German and English books can be mixed, the answer comes in the language of the question; draft NPCs from one sentence, with stats for the game system, quirk, goal and secret; describe a scene and get a suggested sound scene to preview, swap and save. GM only
- **Music and sounds:** background music (Soundza, YouTube, your MP3s), looping ambience and effects at the press of a button, all independent and at the same time; a small menu next to the dice starts scenes and sets volumes; sound scenes bundle everything for a location and start with one click; a large library from Soundza with a free key, searchable in German and English, plus 78 bundled sounds; playlists, in sync for everyone
- **More:** handouts (text, uploaded images and PDFs, by button or drag and drop, names in notes become links), initiative tracker with timed effects, macros, random tables, card decks, library, whispers, ZIP backup, co-GMs, guests, profile pictures, mobile layout, German and English

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `REGISTRATION` | `invite` | `open`: anyone, `invite`: invite link only, `closed`: only you create accounts |
| `MAX_UPLOAD_MB` | `500` | largest file |
| `QUOTA_MB` | `0` | storage per account, 0 is unlimited |
| `SOUNDZA_API_KEY`, `YOUTUBE_API_KEY` | empty | keys for searching music and sounds; can also be set in the interface under “Server” |
| `PORT`, `DATA_DIR` | `8080`, `/data` | inside the container |

Database and uploads live in the volume `tafelrunde-data`. For a full backup, stop the container and copy the volume.

## Adding rulebooks

Tafelrunde ships no rulebooks. Upload your own PDFs with the plus in the “Rulebooks” tab, or copy them to the `regelwerke` folder inside the data folder (ZimaOS: `/DATA/AppData/tafelrunde/data/regelwerke`) and pick them there, which only the server admin can do. Scanned books without a text layer can be read but not searched. Books stay on your server and are left out of a game's ZIP backup.

**Add once, use in every game:** under “Server”, “Shared rulebooks”, the admin places PDFs by upload or from the server folder. They then appear by themselves in every game with a matching system, existing games included: for reading, searching and the AI. Tafelrunde recognises the system by the name; change it in the book's menu. Books without a recognisable system appear in all games, add the others with the plus. The AI only uses books for the game's system and asks if a book has not been assigned yet. Reading and searching work with all of them. Players only see a book once the GM shares it. Only admins can add, rename or take out shared books. A book taken out only stays where it was added by hand or shared.

## Turning on the AI helper

Open “Server” on the start page and fill in “AI helper for the GM”:

1. **Base URL:** OpenAI by default. Any other service with the same interface (`/chat/completions`) works too; the address usually ends in `/v1`. If it runs on the same server, enter the server's IP address, not `localhost`.
2. **API key:** for OpenAI from [platform.openai.com](https://platform.openai.com/api-keys). It is billed by usage; a ChatGPT subscription does not cover it. Services on your own network often need none.
3. **Model:** type any name or choose from the service's list. If empty, Tafelrunde picks a low-cost one.
4. **Who may use it:** nobody, only server administrators, or all GMs.

“Save and test connection” asks the model a short question and shows what is wrong. Then, inside a game: rules questions under “Rulebooks”, “Draft an NPC with AI” under characters, “Put together with AI” in the sound scenes.

- The key is stored in the database in the data folder and is never sent to a browser. It is not encrypted there, so treat backups of the data folder accordingly.
- The service receives your input, the game's name and system and the book titles, plus at most eight matching passages for rules questions and the titles of your audio files for sound scenes. Whole books, chat and characters stay on the server.
- The page number is the page of the PDF, as in the search. If the first search misses the rule, the AI searches a second time with words that are really in the book. An answer can be wrong even with a source; when in doubt, the book decides.
- Sound scenes are built from your own files, and, with their keys, Soundza and YouTube; without a Soundza key from the bundled sounds. The AI only knows titles and hears nothing. Each suggestion uses one of the 100 free YouTube searches a day.
- The environment variable `OPENAI_BASE_URL` changes the default base URL. You do not need it.

## Clearing out storage

Server administrators find “Clear out storage” under “Server” on the start page. It lists all uploads with size, account, date and the game they appear in, and filters by usage, account and age. Only what you select and confirm is deleted. Shared rulebooks and the rulebooks of administrators are not listed, they stay on the server.

## Good to know

- The running version is shown at the bottom of the start page, under “Server” and at the end of the settings inside a game.
- Hidden tokens, the GM layer, secret doors and GM notes are never sent to players. Things that are merely in the dark or under fog are hidden by the browser and could be found with developer tools. Mark surprises as hidden.
- YouTube links work without a key, only searching needs a YouTube API key (100 searches a day are free). YouTube plays directly from there in each browser. Sounds from [Soundza](https://soundza.com) are downloaded once when you add them (free: 250 an hour, 500 a week) and then come from your server, like bundled sounds and your own files.
- Tafelrunde is not affiliated with the publishers of the game systems mentioned. Sheets and reference contain stat names, numbers, arithmetic and short descriptions in our own words, no text from the books.

## Development

```sh
npm install
npm run build && npm start    # http://localhost:8080
npm run dev                   # client with hot reload, server must be running
npm test
```

Node 22.13 or newer. Server: Express, ws, Node's built-in SQLite. Client: Preact, Canvas, three.js, cannon-es, pdf.js. Icons: Lucide. Licence: MIT.

The bundled sounds (`client/public/sounds`) come from [Freesound](https://freesound.org) and are CC0. Author and source of every file are in `server/sounds.json`. The dice sounds (`client/public/dice`) are [Dice Sound](https://freesound.org/s/519419/) by AbdrTar (CC0) and [Shake And Roll Dice](https://soundbible.com/182-Shake-And-Roll-Dice.html) by Mike Koenig ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), unchanged).
