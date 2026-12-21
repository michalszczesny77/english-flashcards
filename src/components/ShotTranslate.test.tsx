import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShotTranslate } from './ShotTranslate';
import type { ShotTranslation } from '../types';

const shot: ShotTranslation = {
  en: 'Read the text and answer the questions below.',
  pl: 'Przeczytaj tekst i odpowiedz na pytania ponizej.',
  provider: 'mock',
  ms: 123,
};

const imageItem = (type = 'image/png') => ({
  kind: 'file',
  type,
  getAsFile: () => new File(['zrzut'], 'zrzut.png', { type }),
});

const textItem = () => ({
  kind: 'string',
  type: 'text/plain',
  getAsFile: () => null,
});

const mount = (result: ShotTranslation | Error = shot) => {
  const onRead =
    result instanceof Error ? vi.fn().mockRejectedValue(result) : vi.fn().mockResolvedValue(result);
  render(<ShotTranslate onRead={onRead} />);
  return { onRead };
};

const paste = (items: unknown[]) =>
  fireEvent.paste(screen.getByTestId('shot-paste'), { clipboardData: { items } });

test('pole do wklejenia stoi gotowe z podpowiedzia', () => {
  mount();
  expect(screen.getByTestId('shot-paste')).toBeInTheDocument();
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/wklej/i);
});

test('wklejony zrzut idzie do odczytu jako data url', async () => {
  const { onRead } = mount();

  paste([imageItem()]);

  await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));
  expect(onRead.mock.calls[0][0]).toMatch(/^data:image\/png;base64,/);
});

test('pokazuje odczytany tekst angielski i polskie tlumaczenie', async () => {
  mount();

  paste([imageItem()]);

  await waitFor(() => expect(screen.getByTestId('shot-en')).toHaveTextContent(shot.en));
  expect(screen.getByTestId('shot-pl')).toHaveTextContent(shot.pl);
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/123 ms/);
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/mock/);
});

test('przyjmuje jpeg i webp ze schowka', async () => {
  const { onRead } = mount();

  paste([imageItem('image/jpeg')]);
  await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));

  paste([imageItem('image/webp')]);
  await waitFor(() => expect(onRead).toHaveBeenCalledTimes(2));
});

test('w czasie wysylania mowi, ze odczytuje zrzut', async () => {
  let release: (value: ShotTranslation) => void = () => {};
  const onRead = vi.fn(
    () =>
      new Promise<ShotTranslation>((resolve) => {
        release = resolve;
      }),
  );
  render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);

  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveClass('status-pending'));
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/odczytuje zrzut/);

  await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));
  release(shot);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toBeInTheDocument());
});

test('wklejenie czegos innego niz obrazek nic nie wysyla', async () => {
  const { onRead } = mount();

  paste([textItem()]);

  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveTextContent(/nie jest obrazek/i));
  expect(onRead).not.toHaveBeenCalled();
  expect(screen.queryByTestId('shot-en')).not.toBeInTheDocument();
});

test('pusty schowek nic nie wysyla', async () => {
  const { onRead } = mount();

  paste([]);

  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveClass('status-error'));
  expect(onRead).not.toHaveBeenCalled();
});

test('blad serwera widac po ludzku', async () => {
  mount(new Error('serwer tlumaczenia nie odpowiada'));

  paste([imageItem()]);

  await waitFor(() =>
    expect(screen.getByTestId('shot-status')).toHaveTextContent(/serwer tlumaczenia nie odpowiada/),
  );
  expect(screen.getByTestId('shot-status')).toHaveClass('status-error');
  expect(screen.queryByTestId('shot-en')).not.toBeInTheDocument();
});

test('wyczysc zdejmuje wynik i wraca do podpowiedzi', async () => {
  mount();

  paste([imageItem()]);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toBeInTheDocument());

  await userEvent.click(screen.getByTestId('btn-shot-clear'));

  expect(screen.queryByTestId('shot-en')).not.toBeInTheDocument();
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/wklej/i);
});

test('nastepny zrzut zastepuje poprzedni wynik', async () => {
  const second: ShotTranslation = { ...shot, en: 'Match the words.', pl: 'Dopasuj slowa.' };
  const onRead = vi.fn().mockResolvedValueOnce(shot).mockResolvedValueOnce(second);
  render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toHaveTextContent(shot.en));

  paste([imageItem()]);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toHaveTextContent(second.en));
  expect(screen.getByTestId('shot-pl')).toHaveTextContent(second.pl);
});

test('ze zrzutu nigdy nie powstaje fiszka: nie ma przycisku dodawania', async () => {
  mount();

  paste([imageItem()]);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toBeInTheDocument());

  expect(screen.queryByTestId('btn-add')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /dodaj/i })).not.toBeInTheDocument();
});

/* --- wyscigi, odmontowanie i nieobslugiwane formaty --- */

const pending = () => {
  const releases: Array<(value: ShotTranslation) => void> = [];
  const rejects: Array<(reason: unknown) => void> = [];
  const onRead = vi.fn(
    () =>
      new Promise<ShotTranslation>((resolve, reject) => {
        releases.push(resolve);
        rejects.push(reject);
      }),
  );
  return { onRead, releases, rejects };
};

/** Pozwala dobiec mikrozadaniom obietnicy, gdy test sprawdza, ze nic sie NIE zmienilo. */
const settle = () => act(async () => {});

test('spozniony odczyt pierwszego zrzutu nie nadpisuje wyniku drugiego', async () => {
  const { onRead, releases } = pending();
  render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);
  await waitFor(() => expect(releases).toHaveLength(1));
  paste([imageItem()]);
  await waitFor(() => expect(releases).toHaveLength(2));

  const second: ShotTranslation = { ...shot, en: 'Match the words.', pl: 'Dopasuj slowa.' };
  releases[1](second);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toHaveTextContent(second.en));

  releases[0]({ ...shot, en: 'Stary zrzut', pl: 'Stare tlumaczenie' });
  await settle();

  expect(screen.getByTestId('shot-en')).toHaveTextContent(second.en);
  expect(screen.getByTestId('shot-pl')).toHaveTextContent(second.pl);
});

test('spozniony blad pierwszego odczytu nie psuje wyniku drugiego', async () => {
  const { onRead, releases, rejects } = pending();
  render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);
  await waitFor(() => expect(releases).toHaveLength(1));
  paste([imageItem()]);
  await waitFor(() => expect(releases).toHaveLength(2));

  releases[1](shot);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toHaveTextContent(shot.en));

  rejects[0](new Error('zrzut jest za duzy'));
  await settle();

  expect(screen.getByTestId('shot-status')).not.toHaveClass('status-error');
  expect(screen.getByTestId('shot-en')).toHaveTextContent(shot.en);
});

test('wyczysc dziala takze w trakcie odczytu i nie wpuszcza spoznionego wyniku', async () => {
  const { onRead, releases } = pending();
  render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);
  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveClass('status-pending'));

  await userEvent.click(screen.getByTestId('btn-shot-clear'));
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/wklej/i);

  releases[0](shot);
  await settle();

  expect(screen.queryByTestId('shot-en')).not.toBeInTheDocument();
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/wklej/i);
});

test('odmontowanie w trakcie odczytu nie wywoluje ostrzezen Reacta', async () => {
  const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { onRead, releases } = pending();
  const view = render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);
  await waitFor(() => expect(releases).toHaveLength(1));
  view.unmount();

  releases[0](shot);
  await settle();

  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('nieobslugiwany format obrazka mowi o formacie, a nie ze to nie obrazek', async () => {
  const { onRead } = mount();

  paste([imageItem('image/gif')]);

  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveClass('status-error'));
  expect(screen.getByTestId('shot-status')).toHaveTextContent(/format/i);
  expect(onRead).not.toHaveBeenCalled();
});

test('svg i heic tez odpadaja z komunikatem o formacie', async () => {
  const { onRead } = mount();

  paste([imageItem('image/svg+xml')]);
  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveTextContent(/format/i));

  paste([imageItem('image/heic')]);
  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveTextContent(/format/i));

  expect(onRead).not.toHaveBeenCalled();
});

test('kilka obrazkow naraz czyta pierwszy obslugiwany', async () => {
  const { onRead } = mount();

  paste([textItem(), imageItem('image/gif'), imageItem('image/png'), imageItem('image/webp')]);

  await waitFor(() => expect(onRead).toHaveBeenCalledTimes(1));
  expect(onRead.mock.calls[0][0]).toMatch(/^data:image\/png;base64,/);
});

test('odczytany tekst nie renderuje sie jako HTML', async () => {
  const groomy: ShotTranslation = {
    ...shot,
    en: '<script>window.zlo = 1</script><b>Answer the questions.</b>',
    pl: '<img src=x onerror="window.zlo = 2">Odpowiedz na pytania.',
  };
  mount(groomy);

  paste([imageItem()]);

  await waitFor(() => expect(screen.getByTestId('shot-en')).toHaveTextContent('<script>'));
  const result = screen.getByTestId('shot-result');
  expect(result.querySelector('script')).toBeNull();
  expect(result.querySelector('img')).toBeNull();
  expect(result.querySelector('b')).toBeNull();
  expect(screen.getByTestId('shot-pl')).toHaveTextContent('<img src=x');
});

test('blad znika po udanym kolejnym odczycie', async () => {
  const onRead = vi
    .fn()
    .mockRejectedValueOnce(new Error('serwer tlumaczenia nie odpowiada'))
    .mockResolvedValueOnce(shot);
  render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);
  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveClass('status-error'));

  paste([imageItem()]);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toHaveTextContent(shot.en));
  expect(screen.getByTestId('shot-status')).toHaveClass('status-done');
  expect(screen.getByTestId('shot-status')).not.toHaveTextContent(/nie odpowiada/);
});

test('wynik poprzedniego zrzutu znika juz w trakcie odczytu nastepnego', async () => {
  const { onRead, releases } = pending();
  render(<ShotTranslate onRead={onRead} />);

  paste([imageItem()]);
  await waitFor(() => expect(releases).toHaveLength(1));
  releases[0](shot);
  await waitFor(() => expect(screen.getByTestId('shot-en')).toBeInTheDocument());

  paste([imageItem()]);

  await waitFor(() => expect(screen.getByTestId('shot-status')).toHaveClass('status-pending'));
  expect(screen.queryByTestId('shot-en')).not.toBeInTheDocument();
});
