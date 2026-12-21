import { runChain, selectProviders } from './chain';
import { createOpenAiProvider } from './openai';
import type { Provider } from './types';

const working = (name: string, pl: string): Provider => ({
  name,
  translate: async () => ({ pl, kind: 'word' }),
});

const broken = (name: string, reason: string): Provider => ({
  name,
  translate: async () => {
    throw new Error(reason);
  },
});

test('spada na kolejnego dostawce gdy pierwszy rzuci blad', async () => {
  const result = await runChain([broken('boom', 'down'), working('ok', 'kula')], 'bullet');
  expect(result.pl).toBe('kula');
  expect(result.provider).toBe('ok');
});

test('pierwszy sukces wygrywa i nie pyta dalszych dostawcow', async () => {
  const second = vi.fn(async () => ({ pl: 'nigdy', kind: 'word' as const }));
  const result = await runChain([working('first', 'kula'), { name: 'second', translate: second }], 'bullet');
  expect(result.provider).toBe('first');
  expect(second).not.toHaveBeenCalled();
});

test('timeout dostawcy powoduje fallback', async () => {
  const timingOut: Provider = {
    name: 'slow',
    translate: async () => {
      throw new DOMException('signal timed out', 'TimeoutError');
    },
  };
  const result = await runChain([timingOut, working('ok', 'kula')], 'bullet');
  expect(result.provider).toBe('ok');
});

test('rzuca gdy wszyscy dostawcy padli i podaje nazwy oraz przyczyny', async () => {
  const promise = runChain([broken('anthropic', 'bad key'), broken('mymemory', 'quota')], 'x');
  await expect(promise).rejects.toThrow(/anthropic.*bad key/s);
  await expect(runChain([broken('anthropic', 'bad key'), broken('mymemory', 'quota')], 'x')).rejects.toThrow(
    /mymemory.*quota/s,
  );
});

test('mierzy czas odpowiedzi w ms', async () => {
  const result = await runChain([working('ok', 'x')], 'x');
  expect(typeof result.ms).toBe('number');
  expect(result.ms).toBeGreaterThanOrEqual(0);
});

test('przekazuje literal gdy dostawca go zwroci', async () => {
  const provider: Provider = {
    name: 'rich',
    translate: async () => ({ pl: 'zacisnac zeby', literal: 'ugryzc kule', kind: 'idiom' }),
  };
  const result = await runChain([provider], 'to bite the bullet');
  expect(result.literal).toBe('ugryzc kule');
  expect(result.kind).toBe('idiom');
});

test('wymusza mock przez opcje', () => {
  const names = selectProviders({ provider: 'mock' }, { ANTHROPIC_API_KEY: 'sk-test' }).map((p) => p.name);
  expect(names).toEqual(['mock']);
});

test('wymusza mock przez zmienna srodowiskowa', () => {
  const names = selectProviders({}, { TRANSLATE_PROVIDER: 'mock', ANTHROPIC_API_KEY: 'sk-test' }).map((p) => p.name);
  expect(names).toEqual(['mock']);
});

test('uzywa anthropic przed mymemory gdy jest klucz', () => {
  const names = selectProviders({}, { ANTHROPIC_API_KEY: 'sk-test' }).map((p) => p.name);
  expect(names).toEqual(['anthropic', 'mymemory']);
});

test('uzywa tylko mymemory gdy klucza nie ma', () => {
  expect(selectProviders({}, {}).map((p) => p.name)).toEqual(['mymemory']);
  expect(selectProviders({}, { ANTHROPIC_API_KEY: '   ' }).map((p) => p.name)).toEqual(['mymemory']);
});

test('uzywa openai przed mymemory gdy jest klucz openai', () => {
  const names = selectProviders({}, { OPENAI_API_KEY: 'sk-test' }).map((p) => p.name);
  expect(names).toEqual(['openai', 'mymemory']);
});

test('gdy sa oba klucze openai idzie pierwszy, anthropic jest zapasem', () => {
  const names = selectProviders({}, { OPENAI_API_KEY: 'sk-a', ANTHROPIC_API_KEY: 'sk-b' }).map((p) => p.name);
  expect(names).toEqual(['openai', 'anthropic', 'mymemory']);
});

test('pusty klucz openai jest ignorowany', () => {
  expect(selectProviders({}, { OPENAI_API_KEY: '   ' }).map((p) => p.name)).toEqual(['mymemory']);
});

test('mock wygrywa z kluczem openai', () => {
  expect(selectProviders({ provider: 'mock' }, { OPENAI_API_KEY: 'sk-test' }).map((p) => p.name)).toEqual(['mock']);
});

test('model openai da sie ustawic zmienna srodowiskowa', async () => {
  let model = '';
  const fakeFetch = async (_url: string, init: RequestInit) => {
    model = JSON.parse(init.body as string).model;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"pl":"x","kind":"word"}' } }] }));
  };
  const [openai] = selectProviders(
    {},
    { OPENAI_API_KEY: 'sk-test', OPENAI_MODEL: 'gpt-4.1-mini' },
    fakeFetch as unknown as typeof fetch,
  );
  await openai.translate('x');
  expect(model).toBe('gpt-4.1-mini');
});

/* --- kazda awaria dostawcy musi zejsc do nastepnego w lancuchu --- */

const openAiReplying = (body: string, init?: ResponseInit) =>
  createOpenAiProvider('sk-test', (async () => new Response(body, init)) as unknown as typeof fetch);

const openAiAnswering = (content: unknown) =>
  openAiReplying(JSON.stringify({ choices: [{ message: { content } }] }));

test('kod bledu http u pierwszego dostawcy schodzi do nastepnego', async () => {
  for (const status of [401, 429, 500, 502, 503]) {
    const result = await runChain(
      [openAiReplying('{"error":{"message":"nope"}}', { status }), working('zapas', 'kula')],
      'bullet',
    );
    expect(result.provider).toBe('zapas');
  }
});

test('poprawny http z nie-JSON w ciele schodzi do nastepnego', async () => {
  const result = await runChain([openAiReplying('<html>awaria</html>'), working('zapas', 'kula')], 'bullet');
  expect(result.provider).toBe('zapas');
});

test('pusta odpowiedz modelu schodzi do nastepnego', async () => {
  for (const content of ['', '   ', undefined, null]) {
    const result = await runChain([openAiAnswering(content), working('zapas', 'kula')], 'bullet');
    expect(result.provider).toBe('zapas');
  }
});

test('odpowiedz modelu bez JSON schodzi do nastepnego', async () => {
  const result = await runChain([openAiAnswering('zacisnac zeby, bez zadnego JSON-a'), working('zapas', 'kula')], 'x');
  expect(result.provider).toBe('zapas');
});

test('JSON bez pola pl schodzi do nastepnego', async () => {
  const result = await runChain([openAiAnswering('{"kind":"word","note":"cos"}'), working('zapas', 'kula')], 'x');
  expect(result.provider).toBe('zapas');
});

test('JSON z pl jako liczba albo obiekt schodzi do nastepnego', async () => {
  for (const pl of ['42', '{"a":1}', 'null', 'true', '[]']) {
    const result = await runChain([openAiAnswering(`{"pl":${pl},"kind":"word"}`), working('zapas', 'kula')], 'x');
    expect(result.provider).toBe('zapas');
  }
});

test('JSON z pustym pl schodzi do nastepnego', async () => {
  const result = await runChain([openAiAnswering('{"pl":"   ","kind":"word"}'), working('zapas', 'kula')], 'x');
  expect(result.provider).toBe('zapas');
});

test('nieznany kind nie psuje tlumaczenia, rodzaj bierze sie z liczby slow', async () => {
  const single = await runChain([openAiAnswering('{"pl":"kula","kind":"rzeczownik"}')], 'bullet');
  expect(single.provider).toBe('openai');
  expect(single.kind).toBe('word');

  const long = await runChain([openAiAnswering('{"pl":"zacisnac zeby","kind":"zdanie"}')], 'to bite the bullet');
  expect(long.kind).toBe('idiom');
});

test('nieznana czesc mowy jest pomijana, a nie przewraca tlumaczenia', async () => {
  const result = await runChain([openAiAnswering('{"pl":"kula","kind":"word","pos":"rzeczownik"}')], 'bullet');
  expect(result.provider).toBe('openai');
  expect(result.pos).toBeUndefined();
  expect(result.pl).toBe('kula');
});

test('odrzucenie bez obiektu Error tez schodzi do nastepnego', async () => {
  const rude: Provider = {
    name: 'rude',
    translate: async () => {
      throw 'samo stringiem';
    },
  };
  const result = await runChain([rude, working('zapas', 'kula')], 'x');
  expect(result.provider).toBe('zapas');
});

test('lancuch probuje po kolei wszystkich dostawcow zanim sie poddaje', async () => {
  const calls: string[] = [];
  const counting = (name: string): Provider => ({
    name,
    translate: async () => {
      calls.push(name);
      throw new Error('down');
    },
  });
  await expect(
    runChain([counting('openai'), counting('anthropic'), counting('mymemory')], 'x'),
  ).rejects.toThrow(/openai.*anthropic.*mymemory/s);
  expect(calls).toEqual(['openai', 'anthropic', 'mymemory']);
});

test('pusta lista dostawcow daje czytelny blad, a nie zawieszenie', async () => {
  await expect(runChain([], 'x')).rejects.toThrow(/all providers failed/);
});

test('czas ms liczy sie od poczatku lancucha, razem z nieudanymi probami', async () => {
  const slowBroken: Provider = {
    name: 'slow',
    translate: async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      throw new Error('down');
    },
  };
  const result = await runChain([slowBroken, working('zapas', 'kula')], 'x');
  expect(result.provider).toBe('zapas');
  // Celowo: `ms` to czas, ktory czekal uzytkownik, nie czas udanej proby.
  expect(result.ms).toBeGreaterThanOrEqual(25);
});

test('kazdy dostawca http ma wlasny limit czasu, wiec jeden wolny nie wiesza lancucha', async () => {
  const signals: Array<AbortSignal | null | undefined> = [];
  const spyFetch = (async (_url: string, init: RequestInit) => {
    signals.push(init.signal);
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"pl":"kula","kind":"word"}' } }] }));
  }) as unknown as typeof fetch;

  const [openai, , mymemory] = selectProviders(
    {},
    { OPENAI_API_KEY: 'sk-a', ANTHROPIC_API_KEY: 'sk-b' },
    spyFetch,
  );
  await openai.translate('bullet');
  await mymemory.translate('bullet').catch(() => undefined);

  expect(signals).toHaveLength(2);
  for (const signal of signals) {
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal!.aborted).toBe(false);
  }
});

test('przerwane polaczenie dostawcy schodzi do nastepnego', async () => {
  const aborting = createOpenAiProvider(
    'sk-test',
    (async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }) as unknown as typeof fetch,
  );
  const result = await runChain([aborting, working('zapas', 'kula')], 'bullet');
  expect(result.provider).toBe('zapas');
});
