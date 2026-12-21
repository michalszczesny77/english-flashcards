import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ManualAdd } from './ManualAdd';
import { PARTS_OF_SPEECH } from '../types';

const saved = { duplicate: false, deckIndex: 1 };

const openForm = async () => {
  await userEvent.click(screen.getByTestId('btn-manual-add'));
};

test('formularz wlasnej fiszki jest schowany, dopoki nie kliknie sie przycisku', () => {
  render(<ManualAdd onSave={() => saved} />);

  expect(screen.getByTestId('btn-manual-add')).toBeInTheDocument();
  expect(screen.queryByTestId('manual-form')).toBeNull();
});

test('jeden klik otwiera formularz z oboma polami', async () => {
  render(<ManualAdd onSave={() => saved} />);

  await openForm();

  expect(screen.getByTestId('manual-form')).toBeInTheDocument();
  expect(screen.getByTestId('input-manual-en')).toBeInTheDocument();
  expect(screen.getByTestId('input-manual-pl')).toBeInTheDocument();
  expect(screen.getByTestId('select-manual-pos')).toBeInTheDocument();
});

test('zapis oddaje fiszke z providerem manual i zerowym czasem', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ en: 'dog', pl: 'pies', provider: 'manual', ms: 0 }),
  );
});

test('Enter w polu tlumaczenia tez zapisuje fiszke', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'cat');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'kot{Enter}');

  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ en: 'cat', pl: 'kot' }));
});

test('biale znaki wokol slowa i tlumaczenia sa obcinane', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), '  dog  ');
  await userEvent.type(screen.getByTestId('input-manual-pl'), '  pies  ');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ en: 'dog', pl: 'pies' }));
});

test('brak angielskiego slowa nie tworzy fiszki', async () => {
  const onSave = vi.fn();
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByTestId('manual-form')).toHaveTextContent(/podaj/i);
});

test('brak tlumaczenia nie tworzy fiszki', async () => {
  const onSave = vi.fn();
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByTestId('manual-form')).toHaveTextContent(/podaj/i);
});

test('same biale znaki nie tworza fiszki', async () => {
  const onSave = vi.fn();
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), '   ');
  await userEvent.type(screen.getByTestId('input-manual-pl'), '   ');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).not.toHaveBeenCalled();
});

test('czesc mowy ma sensowna wartosc domyslna, bez przymusu wybierania', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  expect(screen.getByTestId('select-manual-pos')).toHaveValue('noun');

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ pos: 'noun' }));
});

test('select ma wszystkie czesci mowy z kontraktu', async () => {
  render(<ManualAdd onSave={() => saved} />);
  await openForm();

  const select = screen.getByTestId('select-manual-pos') as HTMLSelectElement;
  expect([...select.options].map((option) => option.value)).toEqual([...PARTS_OF_SPEECH]);
});

test('wybrana czesc mowy trafia do fiszki', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'run');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'biegac');
  await userEvent.selectOptions(screen.getByTestId('select-manual-pos'), 'verb');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ pos: 'verb' }));
});

test('pojedyncze slowo daje fiszke typu word, kilka slow typu phrase', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'word' }));

  await userEvent.type(screen.getByTestId('input-manual-en'), 'spill the beans');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'wygadac sie');
  await userEvent.click(screen.getByTestId('btn-manual-save'));
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'phrase' }));
});

test('po zapisie widac potwierdzenie, pola sa czyste a fokus wraca do pola angielskiego', async () => {
  render(<ManualAdd onSave={() => ({ duplicate: false, deckIndex: 3 })} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(screen.getByTestId('manual-form')).toHaveTextContent(/dodano/i);
  expect(screen.getByTestId('manual-form')).toHaveTextContent('3');
  expect(screen.getByTestId('input-manual-en')).toHaveValue('');
  expect(screen.getByTestId('input-manual-pl')).toHaveValue('');
  expect(screen.getByTestId('input-manual-en')).toHaveFocus();
});

test('duplikat mowi o tym wprost i zostawia wpisane slowa', async () => {
  render(<ManualAdd onSave={() => ({ duplicate: true, deckIndex: 2 })} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(screen.getByTestId('manual-form')).toHaveTextContent(/duplikat/i);
  expect(screen.getByTestId('manual-form')).toHaveTextContent('2');
  expect(screen.getByTestId('input-manual-en')).toHaveValue('dog');
  expect(screen.getByTestId('input-manual-pl')).toHaveValue('pies');
});

test('anulowanie zamyka formularz i czysci pola', async () => {
  render(<ManualAdd onSave={() => saved} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.click(screen.getByTestId('btn-manual-cancel'));

  expect(screen.queryByTestId('manual-form')).toBeNull();

  await openForm();
  expect(screen.getByTestId('input-manual-en')).toHaveValue('');
});

test('wpisana fraza z kilku slow sama ustawia czesc mowy na fraze', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'to wrap up');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'podsumowac');

  expect(screen.getByTestId('select-manual-pos')).toHaveValue('phrase');

  await userEvent.click(screen.getByTestId('btn-manual-save'));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ pos: 'phrase', kind: 'phrase' }));
});

test('wlasny wybor czesci mowy wygrywa z podpowiedzia dla frazy', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.selectOptions(screen.getByTestId('select-manual-pos'), 'verb');
  await userEvent.type(screen.getByTestId('input-manual-en'), 'to wrap up');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'podsumowac');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ pos: 'verb' }));
});

test('jedno slowo nadal domyslnie jest rzeczownikiem', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');

  expect(screen.getByTestId('select-manual-pos')).toHaveValue('noun');

  await userEvent.click(screen.getByTestId('btn-manual-save'));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ pos: 'noun', kind: 'word' }));
});

test('wlasna fiszka nie dokleja niczego poza wpisanymi polami', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith({
    en: 'dog',
    pl: 'pies',
    kind: 'word',
    pos: 'noun',
    provider: 'manual',
    ms: 0,
  });
});

test('polskie znaki w tlumaczeniu zostaja nietkniete', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'hedgehog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'jeż zwinął się w kłębek');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ pl: 'jeż zwinął się w kłębek' }),
  );
});

test('znaki specjalne i html ida do fiszki jako zwykly tekst', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), '<script>alert(1)</script>');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'a & b <b>c</b>');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(
    expect.objectContaining({ en: '<script>alert(1)</script>', pl: 'a & b <b>c</b>' }),
  );
  expect(document.querySelector('script')).toBeNull();
  expect(screen.getByTestId('manual-form')).toHaveTextContent('<script>alert(1)</script>');
});

test('bardzo dlugie wejscie nie jest obcinane ani nie wywraca formularza', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  const long = 'a'.repeat(600);
  await userEvent.click(screen.getByTestId('input-manual-en'));
  await userEvent.paste(long);
  await userEvent.click(screen.getByTestId('input-manual-pl'));
  await userEvent.paste(long);
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ en: long, pl: long }));
  expect(screen.getByTestId('manual-form')).toHaveTextContent(/dodano/i);
});

test('duplikat z innego zestawu podaje numer tego zestawu', async () => {
  render(<ManualAdd onSave={() => ({ duplicate: true, deckIndex: 1 })} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog.');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(screen.getByTestId('manual-form')).toHaveTextContent(/duplikat/i);
  expect(screen.getByTestId('manual-form')).toHaveTextContent('zestawie 1');
});

test('po duplikacie poprawione slowo zapisuje sie normalnie', async () => {
  const onSave = vi
    .fn()
    .mockReturnValueOnce({ duplicate: true, deckIndex: 1 })
    .mockReturnValueOnce({ duplicate: false, deckIndex: 1 });
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'dog');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'pies');
  await userEvent.click(screen.getByTestId('btn-manual-save'));
  expect(screen.getByTestId('manual-form')).toHaveTextContent(/duplikat/i);

  await userEvent.clear(screen.getByTestId('input-manual-en'));
  await userEvent.type(screen.getByTestId('input-manual-en'), 'cat');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(screen.getByTestId('manual-form')).toHaveTextContent(/dodano/i);
  expect(screen.getByTestId('input-manual-en')).toHaveValue('');
});

test('po zapisie podpowiedz czesci mowy znow dziala dla nastepnej fiszki', async () => {
  const onSave = vi.fn().mockReturnValue(saved);
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.selectOptions(screen.getByTestId('select-manual-pos'), 'verb');
  await userEvent.type(screen.getByTestId('input-manual-en'), 'run');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'biegac');
  await userEvent.click(screen.getByTestId('btn-manual-save'));
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ pos: 'verb' }));

  await userEvent.type(screen.getByTestId('input-manual-en'), 'spill the beans');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'wygadac sie');

  expect(screen.getByTestId('select-manual-pos')).toHaveValue('phrase');

  await userEvent.click(screen.getByTestId('btn-manual-save'));
  expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ pos: 'phrase', kind: 'phrase' }));
});

test('duplikat nie gubi wybranej czesci mowy', async () => {
  const onSave = vi.fn().mockReturnValue({ duplicate: true, deckIndex: 2 });
  render(<ManualAdd onSave={onSave} />);
  await openForm();

  await userEvent.type(screen.getByTestId('input-manual-en'), 'run');
  await userEvent.type(screen.getByTestId('input-manual-pl'), 'biegac');
  await userEvent.selectOptions(screen.getByTestId('select-manual-pos'), 'verb');
  await userEvent.click(screen.getByTestId('btn-manual-save'));

  expect(screen.getByTestId('select-manual-pos')).toHaveValue('verb');
});
