import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AddBar } from './AddBar';
import type { Translation } from '../types';

const dog: Translation = {
  en: 'dog',
  pl: 'pies',
  kind: 'word',
  pos: 'noun',
  provider: 'mock',
  ms: 42,
};

const dag: Translation = {
  ...dog,
  en: 'dag',
  pl: '[PL] dag',
  suggestion: { en: 'dog', pl: 'pies', kind: 'word', pos: 'noun' },
};

const added = { duplicate: false, deckIndex: 1 };

const mount = (translation: Translation | Error = dog) => {
  const onTranslate =
    translation instanceof Error
      ? vi.fn().mockRejectedValue(translation)
      : vi.fn().mockResolvedValue(translation);
  const onAdd = vi.fn().mockReturnValue(added);
  render(<AddBar onTranslate={onTranslate} onAdd={onAdd} />);
  return { onTranslate, onAdd };
};

test('enter wysyla fraze do tlumaczenia i czysci pole', async () => {
  const { onTranslate } = mount();

  await userEvent.type(screen.getByTestId('input-en'), 'spill the beans{Enter}');

  expect(onTranslate).toHaveBeenCalledWith('spill the beans');
  await waitFor(() => expect(screen.getByTestId('input-en')).toHaveValue(''));
});

test('przycisk btn-translate tez wysyla fraze', async () => {
  const { onTranslate } = mount();

  await userEvent.type(screen.getByTestId('input-en'), 'cumbersome');
  await userEvent.click(screen.getByTestId('btn-translate'));

  expect(onTranslate).toHaveBeenCalledWith('cumbersome');
});

test('puste wejscie nic nie tlumaczy', async () => {
  const { onTranslate } = mount();

  await userEvent.type(screen.getByTestId('input-en'), '{Enter}');
  await userEvent.click(screen.getByTestId('btn-translate'));

  expect(onTranslate).not.toHaveBeenCalled();
});

test('same spacje nic nie tlumacza', async () => {
  const { onTranslate } = mount();

  await userEvent.type(screen.getByTestId('input-en'), '   {Enter}');

  expect(onTranslate).not.toHaveBeenCalled();
});

test('samo tlumaczenie nie tworzy jeszcze fiszki', async () => {
  const { onAdd } = mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');
  await screen.findByTestId('translation-preview');

  expect(onAdd).not.toHaveBeenCalled();
});

test('dopiero przycisk dodaj oddaje tlumaczenie do zestawu', async () => {
  const { onAdd } = mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');
  await userEvent.click(await screen.findByTestId('btn-add'));

  expect(onAdd).toHaveBeenCalledWith(dog);
});

test('bez tlumaczenia nie ma czego dodawac, wiec nie ma przycisku dodaj', () => {
  mount();

  expect(screen.queryByTestId('btn-add')).toBeNull();
});

test('dodana fiszka chowa przycisk, zeby nie dodac jej drugi raz', async () => {
  mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');
  await userEvent.click(await screen.findByTestId('btn-add'));

  await waitFor(() => expect(screen.queryByTestId('btn-add')).toBeNull());
  expect(screen.getByTestId('translation-preview')).toHaveTextContent('pies');
});

test('kolejne tlumaczenie znowu pozwala dodac fiszke', async () => {
  const { onAdd } = mount();
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dog{Enter}');
  await userEvent.click(await screen.findByTestId('btn-add'));
  await userEvent.type(input, 'dog{Enter}');

  await userEvent.click(await screen.findByTestId('btn-add'));
  expect(onAdd).toHaveBeenCalledTimes(2);
});

test('status po tlumaczeniu pokazuje czas i dostawce', async () => {
  mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/przetlumaczono/i));
  expect(screen.getByTestId('status')).toHaveTextContent('42');
  expect(screen.getByTestId('status')).toHaveTextContent('mock');
});

test('status po dodaniu mowi o numerze zestawu', async () => {
  mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');
  await userEvent.click(await screen.findByTestId('btn-add'));

  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/dodano/i));
  expect(screen.getByTestId('status')).toHaveTextContent('1');
});

test('duplikat pokazuje komunikat z numerem zestawu', async () => {
  const onTranslate = vi.fn().mockResolvedValue(dog);
  const onAdd = vi.fn().mockReturnValue({ duplicate: true, deckIndex: 3 });
  render(<AddBar onTranslate={onTranslate} onAdd={onAdd} />);

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');
  await userEvent.click(await screen.findByTestId('btn-add'));

  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/duplikat/i));
  expect(screen.getByTestId('status')).toHaveTextContent('3');
});

test('blad tlumaczenia pokazuje sie w status i nie czysci pola', async () => {
  mount(new Error('serwer tlumaczenia nie odpowiada'));

  await userEvent.type(screen.getByTestId('input-en'), 'x{Enter}');

  await waitFor(() =>
    expect(screen.getByTestId('status')).toHaveTextContent(/serwer tlumaczenia nie odpowiada/i),
  );
  expect(screen.getByTestId('input-en')).toHaveValue('x');
  expect(screen.queryByTestId('btn-add')).toBeNull();
});

test('pole nie jest disabled w trakcie tlumaczenia i mozna pisac dalej', async () => {
  let release: (value: Translation) => void = () => {};
  const onTranslate = vi.fn(
    () =>
      new Promise<Translation>((resolve) => {
        release = resolve;
      }),
  );
  render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'cat{Enter}');

  expect(input).not.toBeDisabled();
  expect(screen.getByTestId('status')).toHaveTextContent(/tlumacz/i);

  await userEvent.type(input, 'dog');
  expect(input).toHaveValue('catdog');

  await act(async () => {
    release(dog);
  });
  expect(input).toHaveValue('catdog');
});

test('po tlumaczeniu focus wraca do pola', async () => {
  mount();

  await userEvent.type(screen.getByTestId('input-en'), 'cat');
  await userEvent.click(screen.getByTestId('btn-translate'));

  await waitFor(() => expect(screen.getByTestId('input-en')).toHaveFocus());
});

test('tlumaczenie widac od razu po wyslaniu slowa', async () => {
  mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  const preview = await screen.findByTestId('translation-preview');
  expect(preview).toHaveTextContent('dog');
  expect(preview).toHaveTextContent('pies');
});

test('podglad tlumaczenia pokazuje czesc mowy skrotem', async () => {
  mount({ ...dog, en: 'quickly', pl: 'szybko', pos: 'adverb' });

  await userEvent.type(screen.getByTestId('input-en'), 'quickly{Enter}');

  expect(await screen.findByTestId('translation-preview')).toHaveTextContent('adv');
});

test('brak czesci mowy nie dodaje pustego nawiasu do podgladu', async () => {
  mount({ ...dog, pos: undefined });

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  const preview = await screen.findByTestId('translation-preview');
  expect(preview).toHaveTextContent('pies');
  expect(preview.textContent).not.toMatch(/\(\s*\)/);
});

test('podglad tlumaczenia pokazuje zdanie z kontekstem', async () => {
  mount({ ...dog, note: 'zwierze domowe, czworonozny towarzysz czlowieka' });

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  expect(await screen.findByTestId('preview-note')).toHaveTextContent(
    'zwierze domowe, czworonozny towarzysz czlowieka',
  );
  expect(screen.getByTestId('translation-preview')).toHaveTextContent('pies');
});

test('brak zdania z kontekstem nie renderuje pustej linii podgladu', async () => {
  mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  await screen.findByTestId('translation-preview');
  expect(screen.queryByTestId('preview-note')).toBeNull();
});

test('poprawnie napisane slowo nie pokazuje pytania o literowke', async () => {
  mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  await screen.findByTestId('translation-preview');
  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
});

test('literowka pyta o poprawke razem z tlumaczeniem', async () => {
  mount(dag);

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');

  const text = await screen.findByTestId('suggestion-text');
  expect(text).toHaveTextContent('dog');
  expect(text).toHaveTextContent('pies');
});

test('potwierdzenie poprawki podmienia podglad, ale nadal nic nie dodaje', async () => {
  const { onAdd } = mount(dag);

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-accept'));

  await waitFor(() => expect(screen.queryByTestId('suggestion-prompt')).toBeNull());
  expect(screen.getByTestId('translation-preview')).toHaveTextContent('dog');
  expect(screen.getByTestId('translation-preview')).toHaveTextContent('pies');
  expect(onAdd).not.toHaveBeenCalled();
});

test('po poprawce przycisk dodaj oddaje poprawione slowo', async () => {
  const { onAdd } = mount(dag);

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-accept'));
  await userEvent.click(screen.getByTestId('btn-add'));

  expect(onAdd).toHaveBeenCalledWith({
    en: 'dog',
    pl: 'pies',
    kind: 'word',
    pos: 'noun',
    provider: 'mock',
    ms: 42,
  });
});

test('zaakceptowana poprawka nie pokazuje linii z kontekstem starego slowa', async () => {
  mount({ ...dag, note: '[NOTE] dag' });

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');
  expect(await screen.findByTestId('preview-note')).toHaveTextContent('[NOTE] dag');

  await userEvent.click(screen.getByTestId('btn-suggestion-accept'));

  await waitFor(() => expect(screen.getByTestId('translation-preview')).toHaveTextContent('dog'));
  expect(screen.queryByTestId('preview-note')).toBeNull();
});

test('odrzucenie zostawia tlumaczenie tego, co wpisano', async () => {
  const { onAdd } = mount(dag);

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-reject'));

  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
  expect(screen.getByTestId('translation-preview')).toHaveTextContent('dag');

  await userEvent.click(screen.getByTestId('btn-add'));
  expect(onAdd).toHaveBeenCalledWith(dag);
});

test('po odrzuceniu to samo slowo nie pyta drugi raz', async () => {
  const { onTranslate } = mount(dag);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-reject'));

  await userEvent.type(input, 'DAG {Enter}');

  await waitFor(() => expect(onTranslate).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
});

test('odrzucenie jednego slowa nie blokuje pytania o inne', async () => {
  const onTranslate = vi
    .fn()
    .mockResolvedValueOnce(dag)
    .mockResolvedValueOnce({
      ...dag,
      en: 'recieve',
      suggestion: { en: 'receive', pl: 'otrzymac', kind: 'word' as const },
    });
  render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-reject'));

  await userEvent.type(input, 'recieve{Enter}');

  expect(await screen.findByTestId('suggestion-text')).toHaveTextContent('receive');
});

test('escape odrzuca pytanie bez myszki', async () => {
  mount(dag);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await screen.findByTestId('suggestion-prompt');
  await userEvent.type(input, '{Escape}');

  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
  expect(screen.getByTestId('translation-preview')).toHaveTextContent('dag');
});

test('enter na pustym polu zatwierdza poprawke', async () => {
  mount(dag);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await screen.findByTestId('suggestion-prompt');
  await userEvent.type(input, '{Enter}');

  await waitFor(() => expect(screen.queryByTestId('suggestion-prompt')).toBeNull());
  expect(screen.getByTestId('translation-preview')).toHaveTextContent('dog');
});

test('dodanie mimo otwartego pytania bierze slowo tak, jak je wpisano', async () => {
  const { onAdd } = mount(dag);

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');
  await screen.findByTestId('suggestion-prompt');
  await userEvent.click(screen.getByTestId('btn-add'));

  expect(onAdd).toHaveBeenCalledWith(dag);
  await waitFor(() => expect(screen.queryByTestId('suggestion-prompt')).toBeNull());
});

test('pytanie nie blokuje tlumaczenia kolejnych slow', async () => {
  const onTranslate = vi.fn().mockResolvedValueOnce(dag).mockResolvedValueOnce(dog);
  render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await screen.findByTestId('suggestion-prompt');
  expect(input).not.toBeDisabled();

  await userEvent.type(input, 'dog{Enter}');

  expect(onTranslate).toHaveBeenLastCalledWith('dog');
  await waitFor(() => expect(screen.queryByTestId('suggestion-prompt')).toBeNull());
});

test('propozycja powtarzajaca wpisane slowo nie pyta o nic', async () => {
  mount({ ...dog, suggestion: { en: 'dog', pl: 'pies', kind: 'word', pos: 'noun' } });

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  await screen.findByTestId('translation-preview');
  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
});

test('propozycja rozna tylko wielkoscia liter i kropka nie pyta o nic', async () => {
  mount({ ...dog, en: 'dog.', suggestion: { en: 'Dog', pl: 'pies', kind: 'word' } });

  await userEvent.type(screen.getByTestId('input-en'), 'dog.{Enter}');

  await screen.findByTestId('translation-preview');
  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
});

test('propozycja bez polskiego tlumaczenia nie pyta o nic', async () => {
  mount({ ...dag, suggestion: { en: 'dog', pl: '   ', kind: 'word' } });

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');

  await screen.findByTestId('translation-preview');
  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
});

test('propozycja bez angielskiego slowa nie pyta o nic', async () => {
  mount({ ...dag, suggestion: { en: '  ', pl: 'pies', kind: 'word' } });

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');

  await screen.findByTestId('translation-preview');
  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
});

test('spoznione tlumaczenie nie wpycha pytania o literowke nad nowszy wynik', async () => {
  let releaseDag: (value: Translation) => void = () => {};
  const onTranslate = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Translation>((resolve) => {
          releaseDag = resolve;
        }),
    )
    .mockResolvedValueOnce(dog);
  render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await userEvent.clear(input);
  await userEvent.type(input, 'dog{Enter}');
  await waitFor(() => expect(screen.getByTestId('translation-preview')).toHaveTextContent('pies'));

  await act(async () => {
    releaseDag(dag);
  });

  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
  expect(screen.getByTestId('translation-preview').textContent).not.toMatch(/\[PL\] dag/);
  expect(screen.getByTestId('status').textContent).not.toMatch(/dag/);
});

test('spozniony blad nie nadpisuje wyniku nowszego tlumaczenia', async () => {
  let failFirst: (error: Error) => void = () => {};
  const onTranslate = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Translation>((_resolve, reject) => {
          failFirst = reject;
        }),
    )
    .mockResolvedValueOnce(dog);
  render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'slow{Enter}');
  await userEvent.clear(input);
  await userEvent.type(input, 'dog{Enter}');
  await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent(/przetlumaczono/i));

  await act(async () => {
    failFirst(new Error('serwer tlumaczenia nie odpowiada'));
  });

  expect(screen.getByTestId('status')).toHaveTextContent(/przetlumaczono/i);
  expect(screen.getByTestId('status').textContent).not.toMatch(/blad/);
});

test('odrzucenie pamieta slowo takze z inna interpunkcja', async () => {
  const { onTranslate } = mount(dag);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-reject'));

  await userEvent.type(input, 'dag.{Enter}');

  await waitFor(() => expect(onTranslate).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
});

test('zaakceptowana poprawka nie zamyka pytania na przyszlosc', async () => {
  const { onTranslate } = mount(dag);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-accept'));
  await waitFor(() => expect(screen.queryByTestId('suggestion-prompt')).toBeNull());

  await userEvent.type(input, 'dag{Enter}');

  await waitFor(() => expect(onTranslate).toHaveBeenCalledTimes(2));
  expect(await screen.findByTestId('suggestion-prompt')).toBeInTheDocument();
});

test('dodanie poprawionego slowa nie zostawia otwartego pytania', async () => {
  const { onAdd } = mount(dag);

  await userEvent.type(screen.getByTestId('input-en'), 'dag{Enter}');
  await userEvent.click(await screen.findByTestId('btn-suggestion-accept'));
  await userEvent.click(screen.getByTestId('btn-add'));

  expect(screen.queryByTestId('suggestion-prompt')).toBeNull();
  expect(screen.queryByTestId('btn-add')).toBeNull();
  expect(onAdd).toHaveBeenCalledTimes(1);
});
test('spozniony wynik starszego tlumaczenia nie nadpisuje nowszego', async () => {
  const release: Record<string, (value: Translation) => void> = {};
  const onTranslate = vi.fn(
    (text: string) =>
      new Promise<Translation>((resolve) => {
        release[text] = resolve;
      }),
  );
  render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'cat{Enter}');
  await userEvent.clear(input);
  await userEvent.type(input, 'dog{Enter}');

  await act(async () => {
    release.dog(dog);
  });
  await act(async () => {
    release.cat({ ...dog, en: 'cat', pl: 'kot' });
  });

  expect(screen.getByTestId('translation-preview')).toHaveTextContent('dog');
  expect(screen.getByTestId('translation-preview')).not.toHaveTextContent('kot');
  expect(screen.getByTestId('status')).toHaveTextContent('dog');
});

test('spozniony blad starszego tlumaczenia nie kasuje gotowego wyniku', async () => {
  const pending: Record<string, { resolve: (v: Translation) => void; reject: (e: Error) => void }> =
    {};
  const onTranslate = vi.fn(
    (text: string) =>
      new Promise<Translation>((resolve, reject) => {
        pending[text] = { resolve, reject };
      }),
  );
  render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);
  const input = screen.getByTestId('input-en');

  await userEvent.type(input, 'cat{Enter}');
  await userEvent.clear(input);
  await userEvent.type(input, 'dog{Enter}');

  await act(async () => {
    pending.dog.resolve(dog);
  });
  await act(async () => {
    pending.cat.reject(new Error('serwer tlumaczenia nie odpowiada'));
  });

  expect(screen.getByTestId('status')).toHaveTextContent(/przetlumaczono/i);
  expect(screen.getByTestId('btn-add')).toBeInTheDocument();
});

test('fraza dluzsza niz limit serwera nie leci na serwer i mowi o limicie po polsku', async () => {
  const { onTranslate } = mount();
  const input = screen.getByTestId('input-en');

  fireEvent.change(input, { target: { value: 'a'.repeat(501) } });
  await userEvent.click(screen.getByTestId('btn-translate'));

  expect(onTranslate).not.toHaveBeenCalled();
  const status = screen.getByTestId('status');
  expect(status).toHaveTextContent(/za dluga/i);
  expect(status).toHaveTextContent('500');
  expect(status.textContent?.length ?? 0).toBeLessThan(120);
  expect(input).toHaveValue('a'.repeat(501));
});

test('fraza dokladnie na limicie jeszcze idzie do tlumaczenia', async () => {
  const { onTranslate } = mount();
  const input = screen.getByTestId('input-en');

  fireEvent.change(input, { target: { value: `  ${'a'.repeat(500)}  ` } });
  await userEvent.click(screen.getByTestId('btn-translate'));

  expect(onTranslate).toHaveBeenCalledWith('a'.repeat(500));
});

test('znaczniki html w tlumaczeniu zostaja tekstem', async () => {
  mount({ ...dog, en: '<script>alert(1)</script>', pl: '<b>pies</b> & "cudzyslow"' });

  await userEvent.type(screen.getByTestId('input-en'), 'x{Enter}');

  const preview = await screen.findByTestId('translation-preview');
  expect(preview.querySelector('script')).toBeNull();
  expect(preview.querySelector('b')).toBeNull();
  expect(preview).toHaveTextContent('<script>alert(1)</script>');
  expect(preview).toHaveTextContent('<b>pies</b> & "cudzyslow"');
});

test('nieznana czesc mowy nie pokazuje nawiasu z undefined', async () => {
  mount({ ...dog, pos: 'gerund' as Translation['pos'] });

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');

  const preview = await screen.findByTestId('translation-preview');
  expect(preview.textContent).not.toMatch(/undefined/);
  expect(preview).toHaveTextContent('pies');
});

test('emoji, polskie znaki i cudzyslowy ida do dodania bez zmian', async () => {
  const dziwne: Translation = { ...dog, en: 'can’t stop 🚀', pl: 'nie moge przestac żółw' };
  const onTranslate = vi.fn().mockResolvedValue(dziwne);
  const onAdd = vi.fn().mockReturnValue(added);
  render(<AddBar onTranslate={onTranslate} onAdd={onAdd} />);

  await userEvent.type(screen.getByTestId('input-en'), 'x{Enter}');
  await userEvent.click(await screen.findByTestId('btn-add'));

  expect(onAdd).toHaveBeenCalledWith(dziwne);
});

test('dwa bardzo szybkie klikniecia dodaj robia jedna fiszke', async () => {
  const { onAdd } = mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');
  const button = await screen.findByTestId('btn-add');

  await act(async () => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

  expect(onAdd).toHaveBeenCalledTimes(1);
});

test('odmontowanie w trakcie tlumaczenia nie krzyczy w konsoli', async () => {
  const problems: unknown[] = [];
  const spy = vi.spyOn(console, 'error').mockImplementation((...args) => problems.push(args));
  let release: (value: Translation) => void = () => {};
  const onTranslate = vi.fn(
    () =>
      new Promise<Translation>((resolve) => {
        release = resolve;
      }),
  );
  const view = render(<AddBar onTranslate={onTranslate} onAdd={vi.fn().mockReturnValue(added)} />);

  await userEvent.type(screen.getByTestId('input-en'), 'cat{Enter}');
  view.unmount();
  await act(async () => {
    release(dog);
  });

  expect(problems).toEqual([]);
  spy.mockRestore();
});

test('po dodaniu fiszki mozna od razu pisac dalej w polu', async () => {
  const { onTranslate } = mount();

  await userEvent.type(screen.getByTestId('input-en'), 'dog{Enter}');
  await userEvent.click(await screen.findByTestId('btn-add'));

  const input = screen.getByTestId('input-en');
  await waitFor(() => expect(input).toHaveFocus());
  await userEvent.keyboard('cat');
  expect(input).toHaveValue('cat');

  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(onTranslate).toHaveBeenLastCalledWith('cat'));
});
