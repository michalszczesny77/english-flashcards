# AGENTS.md

Handoff notes for coding agents working on `english-flashcards`.

## Project context

Local English-Polish flashcards web app with LLM translations, screenshot OCR and a study mode. The public repository is a clean single-commit export. The UI labels, test names and most source comments are Polish by design; code identifiers and documentation are English.

Status: working application with unit, component and end-to-end tests. Main features are translation preview, manual cards, screenshot OCR preview, deck management, study sessions, localStorage persistence and a JSON vault on disk with daily backups.

## Architecture

- Frontend: React 19 + TypeScript + Vite 8 (`src/`).
- Backend: Express 5 + TypeScript (`server/`), run through `tsx`.
- Translation chain: OpenAI -> Anthropic -> MyMemory. `TRANSLATE_PROVIDER=mock` forces a deterministic mock provider for tests.
- Screenshot OCR: OpenAI vision only (`POST /api/translate-image`), read-only and never saved as a card.
- Storage: browser `localStorage` plus a server-side JSON vault (`fiszki.json` with daily `kopie/` copies and a rescue copy before empty overwrites).
- Validation and domain logic live in `src/domain/` and are shared with the server.

Key files:

- `server/index.ts`: API routes, request validation, serialized vault writes, JSON error handler.
- `server/vault.ts`: atomic vault writes, daily copies, rescue copies.
- `server/providers/`: provider interfaces, chain, OpenAI, Anthropic, MyMemory, vision and mock.
- `src/domain/study.ts`: mastery streaks, shuffled rounds, session reconciliation.
- `src/domain/storage.ts`: strict library parsing for localStorage and backup import.
- `src/domain/sync.ts`: local vs vault conflict rules; non-empty library always wins over empty.
- `src/hooks/useLibrary.ts`: state, persistence and vault sync.

## Commands

```bash
npm install
npm run dev        # API on PORT (8791) + Vite on WWW_PORT (5173)
npm run typecheck
npm run build
npm test           # Vitest
npx playwright install chromium
npm run test:e2e   # Playwright with mock provider and isolated vault
```

macOS helpers: `npm start`, `npm stop`, `npm run install:app`.

## Conventions

- Keep domain invariants: a non-empty library must never be replaced by an empty one; all imported or loaded data goes through `parseLibrary`; vault writes are atomic.
- Keep API keys server-side only. Never expose them in browser code, logs, errors or test fixtures.
- Add tests for behavior changes, especially persistence, race conditions and study session edge cases.
- UI copy is Polish; code, identifiers and documentation are English.
- Use ASCII hyphen-minus instead of em dashes or en dashes in docs and code.

## Security rules

- Never commit `.env`, real API keys, tokens or personal study data (`fiszki.json`, `kopie/`).
- `.env.example` documents variables with empty values only.
- Do not add local data paths or personal identifiers to source files or docs.
- Validate request bodies and image types on the server; keep error responses free of stack traces.
- Run the test suite and a secret scan before publishing changes.
