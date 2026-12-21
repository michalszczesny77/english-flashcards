import {
  MOCK_SHOT_EN,
  createMockVisionProvider,
  createOpenAiVisionProvider,
  selectVisionProvider,
} from './vision';

const shot = { data: 'AAAA', mime: 'image/png' };

const chatResponse = (text: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content: text } }] }));

const fetchReturning = (text: string) =>
  (async () => chatResponse(text)) as unknown as typeof fetch;

test('wysyla zrzut jako data url, klucz w naglowku i wymusza odpowiedz JSON', async () => {
  let sentUrl = '';
  let sentInit: RequestInit = {};
  const fakeFetch = async (url: string, init: RequestInit) => {
    sentUrl = url;
    sentInit = init;
    return chatResponse('{"en":"Answer the questions.","pl":"Odpowiedz na pytania."}');
  };
  const provider = createOpenAiVisionProvider('sk-test', fakeFetch as unknown as typeof fetch);
  const out = await provider.read(shot);

  const body = JSON.parse(sentInit.body as string);
  const headers = sentInit.headers as Record<string, string>;
  expect(sentUrl).toBe('https://api.openai.com/v1/chat/completions');
  expect(body.model).toBe('gpt-4o-mini');
  expect(body.response_format).toEqual({ type: 'json_object' });
  expect(body.messages[0].role).toBe('system');
  const parts = body.messages[1].content;
  expect(parts[parts.length - 1]).toEqual({
    type: 'image_url',
    image_url: { url: 'data:image/png;base64,AAAA' },
  });
  expect(headers.authorization).toBe('Bearer sk-test');
  expect(headers['content-type']).toBe('application/json');
  expect(out).toEqual({ en: 'Answer the questions.', pl: 'Odpowiedz na pytania.' });
});

test('nazywa sie openai', () => {
  expect(createOpenAiVisionProvider('sk-test', fetchReturning('{}')).name).toBe('openai');
});

test('pozwala nadpisac model', async () => {
  let body: { model?: string } = {};
  const fakeFetch = async (_url: string, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    return chatResponse('{"en":"a","pl":"b"}');
  };
  const provider = createOpenAiVisionProvider(
    'sk-test',
    fakeFetch as unknown as typeof fetch,
    'gpt-4.1-mini',
  );
  await provider.read(shot);
  expect(body.model).toBe('gpt-4.1-mini');
});

test('prompt mowi, ze to polecenia, a nie pojedyncze slowa', async () => {
  let body: { messages?: Array<{ content: string }> } = {};
  const fakeFetch = async (_url: string, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    return chatResponse('{"en":"a","pl":"b"}');
  };
  await createOpenAiVisionProvider('sk-test', fakeFetch as unknown as typeof fetch).read(shot);
  expect(body.messages![0].content).toMatch(/instruction/i);
});

test('parsuje JSON owiniety w fence', async () => {
  const provider = createOpenAiVisionProvider(
    'sk-test',
    fetchReturning('```json\n{"en":"Read it","pl":"Przeczytaj to"}\n```'),
  );
  expect(await provider.read(shot)).toEqual({ en: 'Read it', pl: 'Przeczytaj to' });
});

test('rzuca gdy brakuje polskiego tlumaczenia', async () => {
  const provider = createOpenAiVisionProvider('sk-test', fetchReturning('{"en":"Read it"}'));
  await expect(provider.read(shot)).rejects.toThrow();
});

test('rzuca gdy brakuje odczytanego tekstu', async () => {
  const provider = createOpenAiVisionProvider('sk-test', fetchReturning('{"pl":"Przeczytaj"}'));
  await expect(provider.read(shot)).rejects.toThrow();
});

test('rzuca gdy model zwroci nie-JSON', async () => {
  const provider = createOpenAiVisionProvider('sk-test', fetchReturning('nonsens'));
  await expect(provider.read(shot)).rejects.toThrow();
});

test('rzuca gdy odpowiedz nie ma choices', async () => {
  const provider = createOpenAiVisionProvider(
    'sk-test',
    (async () => new Response('{}')) as unknown as typeof fetch,
  );
  await expect(provider.read(shot)).rejects.toThrow();
});

test('rzuca gdy http odpowiedz nie jest ok', async () => {
  const provider = createOpenAiVisionProvider(
    'sk-test',
    (async () => new Response('{"error":{"message":"invalid key"}}', { status: 401 })) as unknown as typeof fetch,
  );
  await expect(provider.read(shot)).rejects.toThrow(/401/);
});

test('mock odczytuje zrzut deterministycznie i bez sieci', async () => {
  const provider = createMockVisionProvider();
  expect(provider.name).toBe('mock');
  const first = await provider.read(shot);
  const second = await provider.read({ data: 'BBBB', mime: 'image/jpeg' });
  expect(first).toEqual(second);
  expect(first.en).toBe(MOCK_SHOT_EN);
  expect(first.pl).toBe(`[PL] ${MOCK_SHOT_EN}`);
});

test('wybiera mock gdy tak kaze opcja', () => {
  const chosen = selectVisionProvider({ provider: 'mock' }, { OPENAI_API_KEY: 'sk-real' });
  expect(chosen?.name).toBe('mock');
});

test('wybiera mock gdy tak kaze zmienna srodowiskowa', () => {
  const chosen = selectVisionProvider({}, { TRANSLATE_PROVIDER: 'mock', OPENAI_API_KEY: 'sk-real' });
  expect(chosen?.name).toBe('mock');
});

test('wybiera openai gdy jest klucz', () => {
  expect(selectVisionProvider({}, { OPENAI_API_KEY: 'sk-real' })?.name).toBe('openai');
});

test('bez klucza nie ma dostawcy wizji', () => {
  expect(selectVisionProvider({}, {})).toBeNull();
  expect(selectVisionProvider({}, { OPENAI_API_KEY: '   ' })).toBeNull();
});

/* --- co uzytkownik czyta, gdy model albo siec zawiedzie --- */

const failingFetch = (status: number) =>
  (async () => new Response('{"error":{"message":"boom"}}', { status })) as unknown as typeof fetch;

const throwingFetch = (error: unknown) =>
  (async () => {
    throw error;
  }) as unknown as typeof fetch;

test('zrzut bez tekstu mowi wprost, ze nie ma czego czytac', async () => {
  const provider = createOpenAiVisionProvider('sk-test', fetchReturning('{"en":"","pl":""}'));
  await expect(provider.read(shot)).rejects.toThrow(/nie ma tekstu/i);
});

test('zrzut bez tekstu nie udaje bledu technicznego', async () => {
  const provider = createOpenAiVisionProvider('sk-test', fetchReturning('{"en":"   ","pl":"   "}'));
  await expect(provider.read(shot)).rejects.not.toThrow(/field|JSON/i);
});

test('niepoprawny JSON modelu tlumaczy sie na komunikat po polsku', async () => {
  const provider = createOpenAiVisionProvider('sk-test', fetchReturning('zupelny nonsens'));
  await expect(provider.read(shot)).rejects.toThrow(/nie udalo sie odczytac/i);
});

test('brak polskiego tlumaczenia tlumaczy sie na komunikat po polsku', async () => {
  const provider = createOpenAiVisionProvider('sk-test', fetchReturning('{"en":"Read it"}'));
  await expect(provider.read(shot)).rejects.toThrow(/nie udalo sie odczytac/i);
});

test('429 mowi o przeciazeniu i prosi o ponowne wklejenie', async () => {
  const provider = createOpenAiVisionProvider('sk-test', failingFetch(429));
  await expect(provider.read(shot)).rejects.toThrow(/przeciazony/i);
});

test('500 mowi o awarii modelu, a nie samym kodem http', async () => {
  const provider = createOpenAiVisionProvider('sk-test', failingFetch(500));
  await expect(provider.read(shot)).rejects.toThrow(/awari/i);
});

test('401 mowi o kluczu, bo to jedyna rzecz do naprawienia', async () => {
  const provider = createOpenAiVisionProvider('sk-test', failingFetch(401));
  await expect(provider.read(shot)).rejects.toThrow(/klucz/i);
});

test('timeout dostawcy mowi, ze odczyt trwal za dlugo', async () => {
  const provider = createOpenAiVisionProvider(
    'sk-test',
    throwingFetch(new DOMException('The operation was aborted due to timeout', 'TimeoutError')),
  );
  await expect(provider.read(shot)).rejects.toThrow(/za dlugo/i);
});

test('przerwany odczyt tez mowi, ze trwal za dlugo', async () => {
  const provider = createOpenAiVisionProvider(
    'sk-test',
    throwingFetch(new DOMException('This operation was aborted', 'AbortError')),
  );
  await expect(provider.read(shot)).rejects.toThrow(/za dlugo/i);
});

test('zaden komunikat bledu nie wynosi klucza API', async () => {
  const key = 'sk-tajny-klucz-do-nieujawniania';
  const cases = [
    failingFetch(401),
    failingFetch(429),
    failingFetch(500),
    fetchReturning('nonsens'),
    fetchReturning('{"en":"","pl":""}'),
    throwingFetch(new DOMException('aborted', 'TimeoutError')),
  ];

  for (const impl of cases) {
    const error = await createOpenAiVisionProvider(key, impl)
      .read(shot)
      .then(() => null)
      .catch((err: unknown) => err);
    expect(String(error)).not.toContain(key);
    expect(JSON.stringify((error as Error).message)).not.toContain('sk-');
  }
});

test('prompt mowi, jak odczytac tabelke z cwiczenia', async () => {
  let body: { messages?: Array<{ content: string }> } = {};
  const fakeFetch = async (_url: string, init: RequestInit) => {
    body = JSON.parse(init.body as string);
    return chatResponse('{"en":"a","pl":"b"}');
  };
  await createOpenAiVisionProvider('sk-test', fakeFetch as unknown as typeof fetch).read(shot);
  expect(body.messages![0].content).toMatch(/table/i);
});
