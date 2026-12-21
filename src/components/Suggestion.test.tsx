import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suggestion } from './Suggestion';

const dog = { en: 'dog', pl: 'pies', kind: 'word', pos: 'noun' } as const;

test('pyta krotko o poprawione slowo razem z tlumaczeniem', async () => {
  render(<Suggestion suggestion={dog} onAccept={vi.fn()} onReject={vi.fn()} />);

  const text = screen.getByTestId('suggestion-text');
  expect(text).toHaveTextContent(/czy chodzi ci o/i);
  expect(text).toHaveTextContent('dog');
  expect(text).toHaveTextContent('pies');
});

test('pokazuje czesc mowy skrotem z POS_LABEL', async () => {
  render(
    <Suggestion
      suggestion={{ en: 'beautiful', pl: 'piekny', pos: 'adjective' }}
      onAccept={vi.fn()}
      onReject={vi.fn()}
    />,
  );

  expect(screen.getByTestId('suggestion-text')).toHaveTextContent('adj');
});

test('brak czesci mowy nie dodaje pustego nawiasu', async () => {
  render(<Suggestion suggestion={{ en: 'dog', pl: 'pies' }} onAccept={vi.fn()} onReject={vi.fn()} />);

  expect(screen.getByTestId('suggestion-text').textContent).not.toMatch(/\(\s*\)/);
});

test('przycisk tak zatwierdza poprawke', async () => {
  const onAccept = vi.fn();
  render(<Suggestion suggestion={dog} onAccept={onAccept} onReject={vi.fn()} />);

  await userEvent.click(screen.getByTestId('btn-suggestion-accept'));

  expect(onAccept).toHaveBeenCalledTimes(1);
});

test('przycisk nie odrzuca poprawke', async () => {
  const onReject = vi.fn();
  render(<Suggestion suggestion={dog} onAccept={vi.fn()} onReject={onReject} />);

  await userEvent.click(screen.getByTestId('btn-suggestion-reject'));

  expect(onReject).toHaveBeenCalledTimes(1);
});

test('oba przyciski dzialaja z klawiatury i nie wysylaja formularza', async () => {
  const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
  const onAccept = vi.fn();
  const onReject = vi.fn();
  render(
    <form onSubmit={onSubmit}>
      <Suggestion suggestion={dog} onAccept={onAccept} onReject={onReject} />
    </form>,
  );

  await userEvent.tab();
  expect(screen.getByTestId('btn-suggestion-accept')).toHaveFocus();
  await userEvent.keyboard('{Enter}');

  await userEvent.tab();
  expect(screen.getByTestId('btn-suggestion-reject')).toHaveFocus();
  await userEvent.keyboard('{Enter}');

  expect(onAccept).toHaveBeenCalledTimes(1);
  expect(onReject).toHaveBeenCalledTimes(1);
  expect(onSubmit).not.toHaveBeenCalled();
});

test('znaki specjalne w propozycji sa pokazane jako zwykly tekst', async () => {
  render(
    <Suggestion
      suggestion={{ en: '<b>dog</b>', pl: 'pies & wilk' }}
      onAccept={vi.fn()}
      onReject={vi.fn()}
    />,
  );

  const text = screen.getByTestId('suggestion-text');
  expect(text).toHaveTextContent('<b>dog</b>');
  expect(text).toHaveTextContent('pies & wilk');
  expect(text.querySelector('b')).toBeNull();
});

test('polskie znaki w propozycji zostaja nietkniete', async () => {
  render(
    <Suggestion suggestion={{ en: 'hedgehog', pl: 'jeż' }} onAccept={vi.fn()} onReject={vi.fn()} />,
  );

  expect(screen.getByTestId('suggestion-text')).toHaveTextContent('jeż');
});
