import express, { type NextFunction, type Request, type Response } from 'express';
import { pathToFileURL } from 'node:url';
import { parseLibrary } from '../src/domain/storage';
import { SHOT_MIME_TYPES, type Translation } from '../src/types';
import { runChain, selectProviders } from './providers/chain';
import { selectVisionProvider } from './providers/vision';
import type { ProviderName, ShotImage } from './providers/types';
import { readVault, vaultPaths, writeVault, type VaultSnapshot } from './vault';

const MAX_TEXT_LENGTH = 500;
const DEFAULT_PORT = 8791;
// Pelna biblioteka to kilkaset fiszek, wiec domyslne 100 kB expressa jest za male.
const MAX_BODY = '8mb';
// Zrzut ekranu z retiny to zwykle ulamek megabajta; 4 MB zostawia zapas i nie
// wychodzi poza limit tresci razem z narzutem base64.
const MAX_SHOT_BYTES = 4 * 1024 * 1024;
const DATA_URL = /^data:([a-z0-9.+/-]+);base64,([\s\S]+)$/i;
/**
 * Tekst wklejony ze strony ciagnie za soba znaki zerowej szerokosci: spacje bez
 * szerokosci, znacznik kolejnosci bajtow, miekki lacznik. Dla tlumaczenia nic nie
 * znacza, a `trim` ich nie usuwa, wiec bez tego wejscie z samych takich znakow
 * wygladalo jak zapytanie i szlo do dostawcy jak zwykly tekst.
 */
const INVISIBLE_CHARS = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;

/** Tekst do tlumaczenia: bez niewidocznych znakow i bez bialych znakow na brzegach. */
const readRequestText = (raw: unknown): string =>
  typeof raw === 'string' ? raw.replace(INVISIBLE_CHARS, '').trim() : '';

/** Klient wysyla data url, ale samo base64 z osobnym mime tez jest poprawnym wejsciem. */
function readShotImage(body: { image?: unknown; mime?: unknown }): ShotImage | null {
  const raw = typeof body.image === 'string' ? body.image.trim() : '';
  if (!raw) return null;

  const match = DATA_URL.exec(raw);
  const data = (match ? match[2] : raw).replace(/\s+/g, '');
  if (!data) return null;

  const declared = typeof body.mime === 'string' ? body.mime : '';
  const mime = (match ? match[1] : declared).trim().toLowerCase();
  return { data, mime };
}

const base64Bytes = (data: string): number => Math.floor((data.length * 3) / 4);

export function createServer(opts: { provider?: ProviderName; dataDir?: string } = {}) {
  const providers = selectProviders(opts);
  const activeProvider = providers[0].name;
  const vision = selectVisionProvider(opts);

  const app = express();
  app.locals.provider = activeProvider;
  app.locals.dataDir = vaultPaths(opts.dataDir).dir;
  app.use(express.json({ limit: MAX_BODY }));

  // Dwa zapisy naraz pisza ten sam plik tymczasowy skarbca, wiec drugi `rename` nie
  // mial juz czego przeniesc i konczyl sie 500 przy poprawnym zadaniu. Zapisy ida
  // wiec jeden za drugim i wygrywa ostatni, tak jak przy zapisie po kolei.
  let writes: Promise<unknown> = Promise.resolve();
  const queueWrite = (snapshot: VaultSnapshot) => {
    const write = writes.then(() => writeVault(snapshot, opts.dataDir));
    writes = write.catch(() => undefined);
    return write;
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, provider: activeProvider, dataDir: app.locals.dataDir });
  });

  app.get('/api/library', async (_req, res) => {
    const snapshot = await readVault(opts.dataDir);
    if (!snapshot) {
      res.status(204).end();
      return;
    }
    res.json(snapshot);
  });

  app.put('/api/library', async (req, res) => {
    const body = (req.body ?? {}) as { savedAt?: unknown; library?: unknown };
    const library = parseLibrary(body.library);
    if (!library) {
      res.status(400).json({ error: 'zly format biblioteki' });
      return;
    }

    const savedAt =
      typeof body.savedAt === 'string' && !Number.isNaN(Date.parse(body.savedAt))
        ? body.savedAt
        : new Date().toISOString();

    try {
      const written = await queueWrite({ savedAt, library });
      res.json({ savedAt, ...written });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'zapis nieudany' });
    }
  });

  app.post('/api/translate', async (req, res) => {
    const text = readRequestText((req.body as { text?: unknown } | undefined)?.text);

    if (!text) {
      res.status(400).json({ error: 'empty text' });
      return;
    }
    if (text.length > MAX_TEXT_LENGTH) {
      res.status(413).json({ error: 'text too long' });
      return;
    }

    try {
      const result = await runChain(providers, text);
      const body: Translation = {
        en: text,
        pl: result.pl,
        kind: result.kind,
        provider: result.provider,
        ms: result.ms,
      };
      if (result.literal) body.literal = result.literal;
      if (result.note) body.note = result.note;
      if (result.pos) body.pos = result.pos;
      if (result.suggestion) body.suggestion = result.suggestion;
      res.json(body);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'translation failed' });
    }
  });

  // Zrzut ekranu sluzy tylko do szybkiego odczytania dluzszego polecenia, wiec ta trasa
  // nic nie zapisuje: nie dotyka skarbca i nie zwraca niczego, z czego powstaje fiszka.
  app.post('/api/translate-image', async (req, res) => {
    const image = readShotImage((req.body ?? {}) as { image?: unknown; mime?: unknown });

    if (!image) {
      res.status(400).json({ error: 'brak obrazka' });
      return;
    }
    if (!SHOT_MIME_TYPES.includes(image.mime)) {
      res.status(415).json({ error: 'nieobslugiwany format obrazka' });
      return;
    }
    if (base64Bytes(image.data) > MAX_SHOT_BYTES) {
      res.status(413).json({ error: 'zrzut jest za duzy' });
      return;
    }
    if (!vision) {
      res.status(503).json({ error: 'odczyt zrzutu wymaga klucza OPENAI_API_KEY' });
      return;
    }

    const startedAt = Date.now();
    try {
      const shot = await vision.read(image);
      res.json({ en: shot.en, pl: shot.pl, provider: vision.name, ms: Date.now() - startedAt });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'odczyt zrzutu nieudany' });
    }
  });

  /**
   * Na zle cialo zadania express odpowiada domyslnie strona HTML ze sladem stosu i
   * sciezkami z dysku serwera. Klient czeka na JSON z polem `error`, a sladu stosu
   * nie ma po co widziec, wiec zamieniamy to na krotki komunikat.
   */
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
    const type = (err as { type?: unknown })?.type;

    if (type === 'entity.too.large') {
      res.status(413).json({ error: 'cialo zadania jest za duze' });
      return;
    }
    if (type === 'entity.parse.failed' || type === 'charset.unsupported' || type === 'encoding.unsupported') {
      res.status(400).json({ error: 'cialo zadania nie jest poprawnym JSON-em' });
      return;
    }

    res.status(status >= 400 && status < 600 ? status : 500).json({ error: 'blad serwera' });
  });

  return app;
}

function loadLocalEnvFile() {
  try {
    process.loadEnvFile();
  } catch {
    // a missing .env is normal: without a key the chain falls back to MyMemory
  }
}

const startedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (startedDirectly) {
  loadLocalEnvFile();
  const port = Number(process.env.PORT ?? DEFAULT_PORT);
  const app = createServer();
  app.listen(port, () => {
    console.log(`translate server on http://localhost:${port} (provider: ${app.locals.provider})`);
  });
}
