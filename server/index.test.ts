import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createServer } from './index';
import { MOCK_SHOT_EN } from './providers/vision';

const mockServer = () => createServer({ provider: 'mock' });

test('odrzuca puste wejscie z 400', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: '   ' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('empty text');
});

test('odrzuca brak pola text z 400', async () => {
  const res = await request(mockServer()).post('/api/translate').send({});
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('empty text');
});

test('odrzuca text ktory nie jest stringiem z 400', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: 42 });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('empty text');
});

test('tlumaczy fraze i zwraca pelny kontrakt', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: '  to bite the bullet  ' });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ en: 'to bite the bullet', provider: 'mock' });
  expect(typeof res.body.pl).toBe('string');
  expect(res.body.pl.length).toBeGreaterThan(0);
  expect(['word', 'idiom', 'phrase']).toContain(res.body.kind);
  expect(typeof res.body.ms).toBe('number');
});

test('odrzuca tekst dluzszy niz 500 znakow z 413', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: 'a'.repeat(501) });
  expect(res.status).toBe(413);
  expect(res.body.error).toBe('text too long');
});

test('przyjmuje tekst dokladnie 500 znakow', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: 'a'.repeat(500) });
  expect(res.status).toBe(200);
  expect(res.body.en).toHaveLength(500);
});

test('health zwraca aktywnego dostawce', async () => {
  const res = await request(mockServer()).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ ok: true, provider: 'mock' });
});

test('health zwraca mymemory gdy nie ma klucza anthropic', async () => {
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const res = await request(createServer()).get('/api/health');
  expect(res.body).toMatchObject({ ok: true, provider: 'mymemory' });
});

test('zamienia upadek wszystkich dostawcow na 502', async () => {
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('network down');
  }) as typeof fetch;
  try {
    const res = await request(createServer()).post('/api/translate').send({ text: 'bullet' });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/mymemory/);
    expect(res.body.error).toMatch(/network down/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const tempVault = () => mkdtempSync(join(tmpdir(), 'fiszki-serwer-'));

const vaultServer = (dataDir: string) => createServer({ provider: 'mock', dataDir });

const sampleLibrary = {
  version: 1,
  decks: [
    {
      id: 'd1',
      index: 1,
      name: 'zestaw 1',
      createdAt: '2026-11-04T10:00:00.000Z',
      cards: [
        {
          id: 'c1',
          en: 'to bite the bullet',
          pl: 'zacisnac zeby',
          kind: 'idiom',
          createdAt: '2026-11-04T10:00:00.000Z',
          starred: false,
        },
      ],
    },
  ],
};

test('pusty skarbiec odpowiada 204 bez tresci', async () => {
  const res = await request(vaultServer(tempVault())).get('/api/library');
  expect(res.status).toBe(204);
});

test('zapis biblioteki wraca tym samym GET-em', async () => {
  const dir = tempVault();
  const app = vaultServer(dir);

  const put = await request(app)
    .put('/api/library')
    .send({ savedAt: '2026-11-04T12:00:00.000Z', library: sampleLibrary });
  expect(put.status).toBe(200);
  expect(put.body.savedAt).toBe('2026-11-04T12:00:00.000Z');

  const get = await request(app).get('/api/library');
  expect(get.status).toBe(200);
  expect(get.body.savedAt).toBe('2026-11-04T12:00:00.000Z');
  expect(get.body.library.decks[0].cards[0].en).toBe('to bite the bullet');
});

test('zapis odklada plik w katalogu uzytkownika', async () => {
  const dir = tempVault();
  await request(vaultServer(dir))
    .put('/api/library')
    .send({ savedAt: '2026-11-04T12:00:00.000Z', library: sampleLibrary });

  const onDisk = JSON.parse(readFileSync(join(dir, 'fiszki.json'), 'utf8'));
  expect(onDisk.library.decks[0].cards[0].pl).toBe('zacisnac zeby');
  expect(existsSync(join(dir, 'kopie', 'fiszki-2026-11-04.json'))).toBe(true);
});

test('brak savedAt podstawia czas serwera', async () => {
  const res = await request(vaultServer(tempVault()))
    .put('/api/library')
    .send({ library: sampleLibrary });
  expect(res.status).toBe(200);
  expect(Number.isNaN(Date.parse(res.body.savedAt))).toBe(false);
});

test('odrzuca zapis bez biblioteki z 400', async () => {
  const res = await request(vaultServer(tempVault())).put('/api/library').send({});
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('zly format biblioteki');
});

test('odrzuca zapis z biblioteka w zlym formacie z 400', async () => {
  const res = await request(vaultServer(tempVault()))
    .put('/api/library')
    .send({ library: { version: 9, decks: [] } });
  expect(res.status).toBe(400);
});

test('pusta biblioteka jest poprawnym zapisem', async () => {
  const dir = tempVault();
  const res = await request(vaultServer(dir))
    .put('/api/library')
    .send({ savedAt: '2026-11-04T12:00:00.000Z', library: { version: 1, decks: [] } });
  expect(res.status).toBe(200);

  const get = await request(vaultServer(dir)).get('/api/library');
  expect(get.status).toBe(200);
  expect(get.body.library.decks).toEqual([]);
});

test('duza biblioteka przechodzi przez limit tresci', async () => {
  const cards = Array.from({ length: 100 }, (_, i) => ({
    id: `c${i}`,
    en: `phrase number ${i}`,
    pl: `fraza numer ${i}`,
    kind: 'phrase',
    createdAt: '2026-11-04T10:00:00.000Z',
    starred: false,
  }));
  const res = await request(vaultServer(tempVault()))
    .put('/api/library')
    .send({ library: { version: 1, decks: [{ ...sampleLibrary.decks[0], cards }] } });

  expect(res.status).toBe(200);
});

test('tlumaczenie przepuszcza czesc mowy do klienta', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: 'dog' });
  expect(res.body.pos).toBe('noun');
});

test('tlumaczenie przepuszcza propozycje poprawki literowki', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: 'dag' });
  expect(res.status).toBe(200);
  expect(res.body.suggestion).toEqual({ en: 'dog', pl: '[PL] dog', kind: 'word', pos: 'noun' });
});

test('poprawne slowo nie dostaje propozycji poprawki', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: 'dog' });
  expect(res.body.suggestion).toBeUndefined();
});

test('tlumaczenie przepuszcza zdanie z kontekstem do klienta', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: 'dog' });
  expect(res.status).toBe(200);
  expect(res.body.note).toBe('[NOTE] dog');
});

/* --- tlumaczenie tekstu ze zrzutu ekranu --- */

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUg==';
const pngDataUrl = (data = PNG_BASE64) => `data:image/png;base64,${data}`;

test('odczytuje zrzut z data urla i zwraca pelny kontrakt', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: pngDataUrl() });

  expect(res.status).toBe(200);
  expect(res.body.en).toBe(MOCK_SHOT_EN);
  expect(res.body.pl).toBe(`[PL] ${MOCK_SHOT_EN}`);
  expect(res.body.provider).toBe('mock');
  expect(typeof res.body.ms).toBe('number');
});

test('przyjmuje zrzut jako samo base64 z osobnym mime', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: PNG_BASE64, mime: 'image/jpeg' });
  expect(res.status).toBe(200);
  expect(res.body.en).toBe(MOCK_SHOT_EN);
});

test('odrzuca brak obrazka z 400', async () => {
  const res = await request(mockServer()).post('/api/translate-image').send({});
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('brak obrazka');
});

test('odrzuca pusty obrazek z 400', async () => {
  const res = await request(mockServer()).post('/api/translate-image').send({ image: '   ' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('brak obrazka');
});

test('odrzuca obrazek ktory nie jest stringiem z 400', async () => {
  const res = await request(mockServer()).post('/api/translate-image').send({ image: 42 });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('brak obrazka');
});

test('odrzuca nieobslugiwany format obrazka z 415', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: `data:image/gif;base64,${PNG_BASE64}` });
  expect(res.status).toBe(415);
  expect(res.body.error).toMatch(/format/);
});

test('odrzuca base64 bez mime z 415', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: PNG_BASE64 });
  expect(res.status).toBe(415);
});

test('odrzuca za duzy zrzut z 413', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: pngDataUrl('A'.repeat(7_000_000)) });
  expect(res.status).toBe(413);
  expect(res.body.error).toMatch(/duzy/);
});

test('bez dostawcy wizji odpowiada czytelnym 503', async () => {
  vi.stubEnv('OPENAI_API_KEY', '');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const res = await request(createServer()).post('/api/translate-image').send({ image: pngDataUrl() });
  expect(res.status).toBe(503);
  expect(typeof res.body.error).toBe('string');
  expect(res.body.error).toMatch(/zrzut/);
});

test('zamienia upadek dostawcy wizji na 502', async () => {
  vi.stubEnv('OPENAI_API_KEY', 'sk-test');
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('network down');
  }) as typeof fetch;
  try {
    const res = await request(createServer()).post('/api/translate-image').send({ image: pngDataUrl() });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/network down/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('odczyt zrzutu niczego nie zapisuje w skarbcu', async () => {
  const dir = tempVault();
  const res = await request(createServer({ provider: 'mock', dataDir: dir }))
    .post('/api/translate-image')
    .send({ image: pngDataUrl() });
  expect(res.status).toBe(200);
  expect(existsSync(join(dir, 'fiszki.json'))).toBe(false);
});

test('nieudany odczyt zrzutu tez niczego nie zapisuje w skarbcu', async () => {
  const dir = tempVault();
  vi.stubEnv('OPENAI_API_KEY', 'sk-test');
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{}', { status: 500 })) as typeof fetch;
  try {
    const res = await request(createServer({ dataDir: dir }))
      .post('/api/translate-image')
      .send({ image: pngDataUrl() });
    expect(res.status).toBe(502);
  } finally {
    globalThis.fetch = originalFetch;
  }
  expect(existsSync(join(dir, 'fiszki.json'))).toBe(false);
});

test('odrzucony zrzut nie dotyka zapisanej biblioteki', async () => {
  const dir = tempVault();
  const app = vaultServer(dir);
  await request(app)
    .put('/api/library')
    .send({ savedAt: '2026-11-04T12:00:00.000Z', library: sampleLibrary });

  const before = readFileSync(join(dir, 'fiszki.json'), 'utf8');
  for (const body of [{}, { image: `data:image/gif;base64,${PNG_BASE64}` }, { image: pngDataUrl() }]) {
    await request(app).post('/api/translate-image').send(body);
  }

  expect(readFileSync(join(dir, 'fiszki.json'), 'utf8')).toBe(before);
});

test('zrzut ponad limit tresci dostaje kod bledu, a nie wysypke serwera', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: pngDataUrl('A'.repeat(9 * 1024 * 1024)) });
  expect(res.status).toBe(413);
});

test('odpowiedz z bledem odczytu nie wynosi klucza API', async () => {
  const key = 'sk-tajny-klucz-serwera';
  vi.stubEnv('OPENAI_API_KEY', key);
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{}', { status: 401 })) as typeof fetch;
  try {
    const res = await request(createServer()).post('/api/translate-image').send({ image: pngDataUrl() });
    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toContain(key);
    expect(res.text).not.toContain('sk-');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

/* --- odpornosc trasy tlumaczenia na dziwne wejscie --- */

test('odrzuca text jako null, obiekt i tablice z 400', async () => {
  for (const text of [null, { a: 1 }, [1, 2], true]) {
    const res = await request(mockServer()).post('/api/translate').send({ text });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('empty text');
  }
});

test('odrzuca tekst z samych znakow niewidocznych z 400', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: '\u200b\u200c\ufeff\u00ad' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('empty text');
});

test('obcina znaki zerowej szerokosci zanim pyta dostawce', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: '\ufeffdo\u200bg\u200b' });
  expect(res.status).toBe(200);
  expect(res.body.en).toBe('dog');
});

test('twarda spacja sama w sobie jest pustym wejsciem', async () => {
  const res = await request(mockServer()).post('/api/translate').send({ text: '\u00a0\u00a0' });
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('empty text');
});

test('cialo nie-JSON jest traktowane jak brak tekstu', async () => {
  const res = await request(mockServer())
    .post('/api/translate')
    .set('content-type', 'text/plain')
    .send('{"text":"dog"}');
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('empty text');
});

test('niepoprawny JSON w ciele dostaje czytelny blad w JSON', async () => {
  const res = await request(mockServer())
    .post('/api/translate')
    .set('content-type', 'application/json')
    .send('{"text":');
  expect(res.status).toBe(400);
  expect(res.type).toBe('application/json');
  expect(typeof res.body.error).toBe('string');
});

test('blad parsowania ciala nie zdradza sladu stosu ani sciezek serwera', async () => {
  const res = await request(mockServer())
    .post('/api/translate')
    .set('content-type', 'application/json')
    .send('{');
  expect(res.text).not.toMatch(/node_modules|body-parser|at JSON\.parse/);
});

test('cialo ponad limit tresci dostaje 413 w JSON', async () => {
  const res = await request(mockServer())
    .put('/api/library')
    .send({ library: { version: 1, decks: [] }, padding: 'x'.repeat(9 * 1024 * 1024) });
  expect(res.status).toBe(413);
  expect(res.type).toBe('application/json');
  expect(typeof res.body.error).toBe('string');
  expect(res.text).not.toMatch(/node_modules|raw-body/);
});

test('zrzut ponad limit tresci dostaje 413 w JSON', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: `data:image/png;base64,${'A'.repeat(9 * 1024 * 1024)}` });
  expect(res.status).toBe(413);
  expect(res.type).toBe('application/json');
  expect(typeof res.body.error).toBe('string');
});

test('nieistniejaca trasa odpowiada 404', async () => {
  const res = await request(mockServer()).get('/api/nie-ma-takiej');
  expect(res.status).toBe(404);
});

test('zla metoda na trasie tlumaczenia odpowiada 404', async () => {
  const app = mockServer();
  expect((await request(app).delete('/api/translate')).status).toBe(404);
  expect((await request(app).get('/api/translate')).status).toBe(404);
  expect((await request(app).post('/api/library')).status).toBe(404);
});

/* --- skarbiec: zapis rownoczesny i zle metadane --- */

test('rownoczesne zapisy biblioteki wszystkie koncza sie sukcesem', async () => {
  const dir = tempVault();
  const app = vaultServer(dir);
  const library = (name: string) => ({
    version: 1,
    decks: [{ id: 'd1', index: 1, name, createdAt: '2026-11-04T10:00:00.000Z', cards: [] }],
  });

  const responses = await Promise.all(
    ['a', 'b', 'c', 'd'].map((name) =>
      request(app)
        .put('/api/library')
        .send({ savedAt: '2026-11-04T12:00:00.000Z', library: library(name) }),
    ),
  );

  expect(responses.map((res) => res.status)).toEqual([200, 200, 200, 200]);

  const onDisk = JSON.parse(readFileSync(join(dir, 'fiszki.json'), 'utf8'));
  expect(onDisk.library.decks).toHaveLength(1);
  expect(['a', 'b', 'c', 'd']).toContain(onDisk.library.decks[0].name);
});

test('savedAt jako liczba albo bzdura podstawia czas serwera', async () => {
  for (const savedAt of [12345, 'wczoraj', null, {}]) {
    const res = await request(vaultServer(tempVault()))
      .put('/api/library')
      .send({ savedAt, library: { version: 1, decks: [] } });
    expect(res.status).toBe(200);
    expect(Number.isNaN(Date.parse(res.body.savedAt))).toBe(false);
  }
});

test('nieudany zapis skarbca konczy sie 500 z czytelnym bledem', async () => {
  const res = await request(createServer({ provider: 'mock', dataDir: '/dev/null/nie-ma-katalogu' }))
    .put('/api/library')
    .send({ library: { version: 1, decks: [] } });
  expect(res.status).toBe(500);
  expect(typeof res.body.error).toBe('string');
});

/* --- klucz api nigdy nie wychodzi na zewnatrz --- */

const SECRET_OPENAI = 'sk-tajny-klucz-openai-12345';
const SECRET_ANTHROPIC = 'sk-ant-tajny-klucz-67890';

test('health nie zdradza klucza api', async () => {
  vi.stubEnv('OPENAI_API_KEY', SECRET_OPENAI);
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const res = await request(createServer()).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.text).not.toContain(SECRET_OPENAI);
  expect(res.body.provider).toBe('openai');
});

test('upadek wszystkich dostawcow nie zdradza klucza w odpowiedzi ani w logach', async () => {
  vi.stubEnv('OPENAI_API_KEY', SECRET_OPENAI);
  vi.stubEnv('ANTHROPIC_API_KEY', SECRET_ANTHROPIC);
  vi.stubEnv('TRANSLATE_PROVIDER', '');

  const originalFetch = globalThis.fetch;
  // Dostawcy potrafia odbic klucz w tresci bledu, wiec odpowiedz celowo go zawiera.
  globalThis.fetch = (async () =>
    new Response(`{"error":{"message":"Incorrect API key provided: ${SECRET_OPENAI}"}}`, {
      status: 401,
    })) as unknown as typeof fetch;

  const logs: string[] = [];
  const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    }),
  );

  try {
    const res = await request(createServer()).post('/api/translate').send({ text: 'dog' });
    expect(res.status).toBe(502);
    expect(res.text).not.toContain(SECRET_OPENAI);
    expect(res.text).not.toContain(SECRET_ANTHROPIC);
    expect(logs.join('\n')).not.toContain(SECRET_OPENAI);
    expect(logs.join('\n')).not.toContain(SECRET_ANTHROPIC);
  } finally {
    spies.forEach((spy) => spy.mockRestore());
    globalThis.fetch = originalFetch;
  }
});

test('zrzut ekranu przy padnietym dostawcy nie zdradza klucza', async () => {
  vi.stubEnv('OPENAI_API_KEY', SECRET_OPENAI);
  vi.stubEnv('TRANSLATE_PROVIDER', '');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(`{"error":{"message":"bad key ${SECRET_OPENAI}"}}`, { status: 401 })) as unknown as typeof fetch;
  try {
    const res = await request(createServer()).post('/api/translate-image').send({ image: pngDataUrl() });
    expect(res.status).toBe(502);
    expect(res.text).not.toContain(SECRET_OPENAI);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('health nie wystawia klucza API', async () => {
  const key = 'sk-tajny-klucz-health';
  vi.stubEnv('OPENAI_API_KEY', key);
  const res = await request(createServer()).get('/api/health');
  expect(res.text).not.toContain(key);
  expect(res.text).not.toContain('sk-');
});

test('odczyt zrzutu nie zwraca niczego, z czego powstaje fiszka', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: pngDataUrl() });
  expect(res.status).toBe(200);
  expect(Object.keys(res.body).sort()).toEqual(['en', 'ms', 'pl', 'provider']);
  expect(res.body.id).toBeUndefined();
  expect(res.body.kind).toBeUndefined();
  expect(res.body.suggestion).toBeUndefined();
});

test('mime zrzutu rozpoznaje sie bez wzgledu na wielkosc liter', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: `data:IMAGE/PNG;base64,${PNG_BASE64}` });
  expect(res.status).toBe(200);
});

test('zrzut dokladnie na granicy limitu przechodzi do dostawcy', async () => {
  const res = await request(mockServer())
    .post('/api/translate-image')
    .send({ image: pngDataUrl('A'.repeat(4 * 1024 * 1024)) });
  expect(res.status).toBe(200);
});

test('health mowi prawde o katalogu danych', async () => {
  const dir = tempVault();
  const res = await request(vaultServer(dir)).get('/api/health');
  expect(res.body.dataDir).toBe(dir);
});

test('uszkodzony plik skarbca nie przewraca GET-a, tylko wyglada jak brak kopii', async () => {
  const dir = tempVault();
  writeFileSync(join(dir, 'fiszki.json'), 'to nie jest JSON', 'utf8');
  const res = await request(vaultServer(dir)).get('/api/library');
  expect(res.status).toBe(204);
});

test('skarbiec bez savedAt wyglada jak brak kopii', async () => {
  const dir = tempVault();
  writeFileSync(join(dir, 'fiszki.json'), JSON.stringify({ library: { version: 1, decks: [] } }), 'utf8');
  const res = await request(vaultServer(dir)).get('/api/library');
  expect(res.status).toBe(204);
});

test('skarbiec z biblioteka w zlym formacie wyglada jak brak kopii', async () => {
  const dir = tempVault();
  writeFileSync(join(dir, 'fiszki.json'), JSON.stringify({ savedAt: '2026-11-04T12:00:00.000Z', library: 7 }), 'utf8');
  const res = await request(vaultServer(dir)).get('/api/library');
  expect(res.status).toBe(204);
});
