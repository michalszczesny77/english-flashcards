# english-flashcards

A local web app for building English-Polish flashcards with LLM help: paste a word, phrase or idiom, review a contextual translation with notes and examples, add it to a deck, and study it in focused review sessions. The library is stored locally as JSON with automatic daily backups.

## Why this exists

Most flashcard apps are subscription products tied to a cloud account. This one is a fast local workflow for the way I actually study English:

- paste a word, idiom or a screenshot from a class exercise (OCR), and get a contextual translation, literal meaning, usage note and example sentence;
- keep everything in a plain local JSON file with automatic daily backups;
- run it on localhost with no account, no subscription and no cloud sync.

The app interface currently uses Polish labels because it is built for Polish learners of English. Public documentation is in English; code identifiers are English, while source comments and test descriptions are mostly Polish.

## Requirements and API keys

- Node.js 22 or newer and npm.
- **An OpenAI (GPT) API key is required for the full experience**: contextual LLM translations (translation, part of speech, literal meaning, usage note, example sentence, spelling suggestions) and screenshot OCR from the clipboard.
- **An Anthropic API key is optional** as a second LLM translation provider, used after OpenAI in the provider chain. Anthropic is not used for screenshot OCR.
- **Without any API key the app still works** using the free MyMemory translation API (no signup required). This fallback provides basic translation only: no LLM usage notes, no contextual metadata, no spelling suggestions and no screenshot OCR.

API keys live only on the local server in `.env` and are never sent to the browser. Copy `.env.example` to `.env` and fill in the keys you want to use.

## Quick Start

```bash
git clone https://github.com/michalszczesny77/english-flashcards.git
cd english-flashcards
npm install
cp .env.example .env
# Optional but recommended for full features: add OPENAI_API_KEY=... (and/or ANTHROPIC_API_KEY=...) to .env
npm run dev
```

Open http://localhost:5173.

Without an API key the app falls back to MyMemory and works for basic translation. To enable contextual LLM translations and screenshot OCR, add `OPENAI_API_KEY` to `.env` and restart the server.

### Environment variables

All variables are optional. Defaults work out of the box with the free MyMemory fallback.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | empty | Enables OpenAI LLM translations and screenshot OCR (vision). |
| `OPENAI_MODEL` | API default | Optional OpenAI model override for translations and OCR. |
| `ANTHROPIC_API_KEY` | empty | Optional Anthropic translation provider, used after OpenAI. |
| `TRANSLATE_PROVIDER` | empty | Set to `mock` for deterministic offline translations used in tests. |
| `PORT` | `8791` | Express API server port. |
| `WWW_PORT` | `5173` | Vite dev server port. |
| `FISZKI_DATA_DIR` | `~/Documents/angielski-fiszki` | Directory for the local JSON vault and backups. |

The default data directory name is kept for compatibility with existing local vaults.

### Local vault and backups

The app keeps the library in two places:

- browser `localStorage` for fast startup;
- a JSON vault on disk (`fiszki.json` in `FISZKI_DATA_DIR`), written atomically through a temporary file and rename;
- a daily copy in `kopie/` next to the vault, plus a rescue copy before an empty library can overwrite a non-empty one.

A non-empty library is never replaced by an empty one. The UI imports backup JSON files through the same validation used for `localStorage`.

## Features

- Translate a word, phrase or idiom from English to Polish through the provider chain: OpenAI, then Anthropic, then free MyMemory.
- Rich cards: translation, part of speech, card kind (word, idiom, phrase), literal meaning, usage note, example sentence in context and spelling suggestions.
- Manual cards when you already know both sides.
- Screenshot OCR: paste a screenshot from the clipboard to read and translate a longer exercise. The result is read-only and never becomes a flashcard by accident.
- Decks of up to 100 cards with renaming, starring, deletion and duplicate detection across decks.
- Study mode with "know / don't know" grading, streaks, known/learning states, hard-card tracking, shuffled rounds, keyboard shortcuts and swipe navigation.
- Local persistence with automatic daily backups and JSON backup import.
- Responsive single-page layout with a light theme.

## Tech stack

- Frontend: React 19, TypeScript, Vite 8.
- Backend: Node.js, Express 5, TypeScript run with `tsx`.
- Translation providers: OpenAI chat completions, Anthropic Messages API, MyMemory REST API, plus a deterministic mock provider for tests.
- Image understanding: OpenAI vision via chat completions.
- Tests: Vitest, Testing Library, Supertest and Playwright.

## Project structure

```text
server/
  index.ts              Express app, API routes, validation and error handling
  vault.ts              Atomic JSON vault, daily copies and rescue copies
  providers/
    chain.ts            Provider selection and fallback chain
    openai.ts           OpenAI translation provider
    anthropic.ts        Anthropic translation provider
    mymemory.ts         Free MyMemory fallback provider
    vision.ts           OpenAI screenshot OCR and translation
    mock.ts             Deterministic mock provider for tests
src/
  App.tsx               Main screen and study screen switch
  components/           AddBar, ManualAdd, ShotTranslate, DeckTabs, Review, Study, BackupBar
  domain/               Decks, storage validation, sync rules, study algorithm, session store
  hooks/                useLibrary: localStorage, vault sync and state updates
  api/                  Browser fetch wrappers for the Express API
  styles/               Design tokens and layout styles
e2e/                    Playwright end-to-end specs
scripts/                macOS convenience launchers
```

### Data flow

1. The browser sends text to `POST /api/translate` or an image to `POST /api/translate-image`.
2. The server tries configured providers in order: OpenAI, Anthropic, then MyMemory. Screenshot OCR uses OpenAI only.
3. A translation is previewed in the browser and becomes a card only after the user confirms it.
4. Library changes are saved to `localStorage` and pushed to `PUT /api/library`, which writes the vault and daily backup.
5. On startup, `useLibrary` compares local and disk copies and keeps the non-empty side.

## API endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check with active provider and data directory. |
| `GET` | `/api/library` | Read the vault snapshot, or `204` when no vault exists. |
| `PUT` | `/api/library` | Validate and save a library snapshot with serialized writes. |
| `POST` | `/api/translate` | Translate English text (max 500 characters). |
| `POST` | `/api/translate-image` | Read a screenshot (PNG, JPEG, WebP, max 4 MB) with OpenAI vision. |

## Development and testing

```bash
npm run dev        # API server + Vite dev server
npm run typecheck  # TypeScript check
npm run build      # Type check and production build
npm test           # Vitest unit and component tests
npm run test:e2e   # Playwright end-to-end tests
```

Before running end-to-end tests for the first time, install Chromium:

```bash
npx playwright install chromium
```

Playwright starts a fresh dev server with `TRANSLATE_PROVIDER=mock` and writes its test vault to `test-results/skarbiec`, so tests never touch real study data.

### macOS convenience scripts

On macOS you can use `npm start`, `npm stop` and `npm run install:app`. These wrap `scripts/start.sh`, `scripts/stop.sh` and `scripts/install-app.sh`, keep logs in `~/Library/Logs/angielski-fiszki` and can install a Spotlight app in `~/Applications`. On Linux or Windows use `npm run dev`.

## Privacy and security

- The app runs locally and has no accounts, telemetry or external database.
- API keys stay in the server process from `.env`; the browser only talks to the local API.
- Text and screenshots are sent only to the translation provider handling the request.
- `.env` and local vault files are ignored by git. Do not commit real study data or keys.
- Error responses return short JSON messages instead of stack traces or server paths.

## Limitations

- The UI labels are in Polish; the app teaches English to Polish speakers.
- Single-user local app without authentication; keep it bound to localhost.
- Study scheduling uses a lightweight mastery streak model, not SM-2 or FSRS.
- Backup import accepts JSON files; there is no export button in the current UI.
- Screenshot OCR requires an OpenAI key and is intentionally read-only.

## License

MIT. See [LICENSE](LICENSE).
