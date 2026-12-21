import { SYSTEM_PROMPT, parseTranslation } from './model-json';

test('prompt zabrania doslownego tlumaczenia idiomow', () => {
  expect(SYSTEM_PROMPT).toMatch(/never a word-for-word/i);
});

test('prompt wymaga pola literal po polsku, bo trafia na polska fiszke', () => {
  expect(SYSTEM_PROMPT).toMatch(/literal Polish|literal.{0,40}in Polish/i);
});

test('parsuje pelna odpowiedz', () => {
  expect(parseTranslation('{"pl":"naciagac kogos","literal":"ciagnac kogos za noge","kind":"idiom"}')).toEqual({
    pl: 'naciagac kogos',
    literal: 'ciagnac kogos za noge',
    kind: 'idiom',
  });
});

test('odrzuca odpowiedz bez pola pl', () => {
  expect(() => parseTranslation('{"kind":"word"}')).toThrow(/pl/);
});

test('odrzuca tekst bez JSON', () => {
  expect(() => parseTranslation('nie ma tu nawiasow')).toThrow(/JSON/);
});

test('prompt wymaga czesci mowy', () => {
  expect(SYSTEM_PROMPT).toMatch(/\bpos\b/);
  expect(SYSTEM_PROMPT).toMatch(/noun/);
  expect(SYSTEM_PROMPT).toMatch(/adverb/);
});

test('prompt wymaga propozycji poprawki przy literowce', () => {
  expect(SYSTEM_PROMPT).toMatch(/misspell/i);
  expect(SYSTEM_PROMPT).toMatch(/suggestion/);
});

test('prompt zabrania proponowania poprawki dla poprawnego slowa', () => {
  expect(SYSTEM_PROMPT).toMatch(/omit the field|only.{0,60}misspell/i);
});

test('parsuje czesc mowy', () => {
  expect(parseTranslation('{"pl":"pies","kind":"word","pos":"noun"}')).toEqual({
    pl: 'pies',
    kind: 'word',
    pos: 'noun',
  });
});

test('nieznana czesc mowy jest pomijana, nie wywala odpowiedzi', () => {
  expect(parseTranslation('{"pl":"pies","kind":"word","pos":"rzeczownik"}')).toEqual({
    pl: 'pies',
    kind: 'word',
  });
});

test('parsuje propozycje poprawki literowki', () => {
  const result = parseTranslation(
    '{"pl":"dag","kind":"word","suggestion":{"en":"dog","pl":"pies","kind":"word","pos":"noun"}}',
  );
  expect(result.suggestion).toEqual({ en: 'dog', pl: 'pies', kind: 'word', pos: 'noun' });
});

test('propozycja bez polskiego tlumaczenia jest bezuzyteczna i leci do kosza', () => {
  const result = parseTranslation('{"pl":"dag","kind":"word","suggestion":{"en":"dog"}}');
  expect(result.suggestion).toBeUndefined();
});

test('propozycja identyczna z wejsciem nie jest zadna poprawka', () => {
  const result = parseTranslation(
    '{"pl":"pies","kind":"word","suggestion":{"en":"dog","pl":"pies"}}',
  );
  expect(parseTranslation('{"pl":"pies","kind":"word"}').suggestion).toBeUndefined();
  expect(result.suggestion?.en).toBe('dog');
});

test('propozycja bez czesci mowy nadal jest wazna', () => {
  const result = parseTranslation('{"pl":"dag","kind":"word","suggestion":{"en":"dog","pl":"pies"}}');
  expect(result.suggestion).toEqual({ en: 'dog', pl: 'pies' });
});

test('prompt wymaga pola pl takze dla literowki, bo inaczej odpowiedz jest nie do uzycia', () => {
  expect(SYSTEM_PROMPT).toMatch(/always.{0,80}"pl"|"pl".{0,80}always/i);
});

test('odpowiedz z sama propozycja poprawki nie jest odrzucana', () => {
  const result = parseTranslation(
    '{"suggestion":{"en":"beautiful","pl":"piekny","kind":"word","pos":"adjective"}}',
  );
  expect(result.pl).toBe('piekny');
  expect(result.kind).toBe('word');
  expect(result.pos).toBe('adjective');
  expect(result.suggestion).toEqual({ en: 'beautiful', pl: 'piekny', kind: 'word', pos: 'adjective' });
});

test('propozycja poprawki nie przeslania wlasnego tlumaczenia wejscia', () => {
  const result = parseTranslation(
    '{"pl":"dag","kind":"word","suggestion":{"en":"dog","pl":"pies","kind":"word"}}',
  );
  expect(result.pl).toBe('dag');
});

test('odrzuca odpowiedz bez pl i bez uzytecznej propozycji', () => {
  expect(() => parseTranslation('{"suggestion":{"en":"dog"}}')).toThrow(/pl/);
  expect(() => parseTranslation('{"kind":"word"}')).toThrow(/pl/);
});

test('czesc mowy bierze sie z poprawki, gdy literowka sama jej nie ma', () => {
  const result = parseTranslation(
    '{"pl":"otrzymac","kind":"word","suggestion":{"en":"receive","pl":"otrzymac","kind":"word","pos":"verb"}}',
  );
  expect(result.pos).toBe('verb');
});

test('prompt wymaga zdania z kontekstem po polsku', () => {
  expect(SYSTEM_PROMPT).toMatch(/"note"/);
  expect(SYSTEM_PROMPT).toMatch(/Polish/);
  expect(SYSTEM_PROMPT).toMatch(/piece of cake/i);
  expect(SYSTEM_PROMPT).toMatch(/\bdog\b/);
});

test('prompt zabrania gubienia pozostalych pol razem z note', () => {
  expect(SYSTEM_PROMPT).toMatch(/never omit/i);
});

test('parsuje zdanie z kontekstem', () => {
  expect(parseTranslation('{"pl":"pies","note":"zwierze domowe, czworonozny towarzysz czlowieka","kind":"word","pos":"noun"}')).toEqual({
    pl: 'pies',
    note: 'zwierze domowe, czworonozny towarzysz czlowieka',
    kind: 'word',
    pos: 'noun',
  });
});

test('puste note nie trafia na fiszke', () => {
  expect(parseTranslation('{"pl":"pies","note":"   ","kind":"word"}').note).toBeUndefined();
});

test('note powtarzajace tlumaczenie nic nie wnosi i leci do kosza', () => {
  expect(parseTranslation('{"pl":"bulka z maslem","note":"bulka z maslem","kind":"idiom"}').note).toBeUndefined();
});

test('wielolinijkowe note scala sie do jednej linii', () => {
  expect(parseTranslation('{"pl":"pies","note":"zwierze domowe,\\nczworonozny\\ttowarzysz","kind":"word"}').note).toBe(
    'zwierze domowe, czworonozny towarzysz',
  );
});

test('odpowiedz bez note nadal parsuje sie poprawnie', () => {
  const result = parseTranslation('{"pl":"pies","kind":"word","pos":"noun"}');
  expect(result).toEqual({ pl: 'pies', kind: 'word', pos: 'noun' });
  expect('note' in result).toBe(false);
});

test('note bez czesci mowy nie wybucha i bierze pos z poprawki', () => {
  const result = parseTranslation(
    '{"pl":"otrzymac","note":"mowi sie, gdy ktos dostaje cos od kogos","kind":"word","suggestion":{"en":"receive","pl":"otrzymac","kind":"word","pos":"verb"}}',
  );
  expect(result.note).toBe('mowi sie, gdy ktos dostaje cos od kogos');
  expect(result.pos).toBe('verb');
});

test('note bez pos i bez poprawki zostaje bez pos, ale z note', () => {
  const result = parseTranslation('{"pl":"bulka z maslem","note":"mowi sie, gdy cos jest bardzo latwe","kind":"idiom"}');
  expect(result.pos).toBeUndefined();
  expect(result.note).toBe('mowi sie, gdy cos jest bardzo latwe');
  expect(result.kind).toBe('idiom');
});

test('prompt pilnuje doslownego tlumaczenia idiomu takze obok note', () => {
  expect(SYSTEM_PROMPT).toMatch(/idiom add "literal"/i);
});

test('nierozpoznany rodzaj bierze sie z liczby slow w zapytaniu', () => {
  // Model lubi odpowiedziec na przyslowek "kind":"adverb", co nie jest zadnym z trzech
  // dozwolonych rodzajow. Sztywne "phrase" podpisywaloby wtedy jedno slowo jako fraze.
  expect(parseTranslation('{"pl":"szybko","kind":"adverb","pos":"adverb"}', 'quickly').kind).toBe(
    'word',
  );
  expect(parseTranslation('{"pl":"podsumowac","pos":"verb"}', 'to wrap up').kind).toBe('phrase');
});

test('bez zapytania nierozpoznany rodzaj zostaje fraza', () => {
  expect(parseTranslation('{"pl":"szybko","kind":"adverb"}').kind).toBe('phrase');
});
