import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Review } from './Review';
import { NEW_MASTERY, type Card, type Deck } from '../types';

const makeCard = (en: string, pl: string, extra: Partial<Card> = {}): Card => ({
  id: `card-${en}`,
  en,
  pl,
  kind: 'word',
  createdAt: '2026-11-04T10:00:00.000Z',
  starred: false,
  mastery: NEW_MASTERY,
  ...extra,
});

const deckWith = (pairs: [string, string][], index = 1): Deck => ({
  id: `deck-${index}`,
  index,
  name: `Zestaw ${index}`,
  createdAt: '2026-11-04T10:00:00.000Z',
  cards: pairs.map(([en, pl]) => makeCard(en, pl)),
});

const noop = () => {};
const pair: [string, string][] = [
  ['cat', 'kot'],
  ['dog', 'pies'],
];

const swipe = (from: number, to: number) => {
  const card = screen.getByTestId('card');
  fireEvent.pointerDown(card, { clientX: from, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: to, pointerId: 1 });
  fireEvent.pointerUp(card, { clientX: to, pointerId: 1 });
};

test('poczatkowo widac angielski, nie polski', () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('klik odwraca fiszke na polski', async () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));

  expect(screen.getByTestId('card-back')).toHaveTextContent('kot');
});

test('btn-flip odwraca fiszke', async () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-flip'));
  expect(screen.getByTestId('card-back')).toHaveTextContent('kot');

  await userEvent.click(screen.getByTestId('btn-flip'));
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('spacja odwraca fiszke', async () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  await userEvent.keyboard(' ');

  expect(screen.getByTestId('card-back')).toHaveTextContent('kot');
});

test('odwrot pokazuje literal i kind gdy sa', async () => {
  const deck = deckWith([['to bite the bullet', 'zacisnac zeby']]);
  deck.cards[0] = makeCard('to bite the bullet', 'zacisnac zeby', {
    literal: 'ugryzc kule',
    kind: 'idiom',
  });
  render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));

  const back = screen.getByTestId('card-back');
  expect(back).toHaveTextContent('zacisnac zeby');
  expect(back).toHaveTextContent('ugryzc kule');
  expect(back).toHaveTextContent('idiom');
});

test('nastepna fiszka wraca do strony angielskiej', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));
  await userEvent.click(screen.getByTestId('btn-next'));

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('strzalki klawiatury przechodza po fiszkach', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  await userEvent.keyboard('{ArrowRight}');
  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');

  await userEvent.keyboard('{ArrowLeft}');
  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
});

test('btn-prev wraca do poprzedniej fiszki', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-next'));
  await userEvent.click(screen.getByTestId('btn-prev'));

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
});

test('na ostatniej fiszce next nie wychodzi za zakres', async () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-next'));
  await userEvent.click(screen.getByTestId('btn-next'));

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 1');
});

test('na pierwszej fiszce prev nie wychodzi za zakres', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-prev'));

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 2');
});

test('licznik pokazuje pozycje i rozmiar zestawu', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 2');
  await userEvent.click(screen.getByTestId('btn-next'));
  expect(screen.getByTestId('card-counter')).toHaveTextContent('2 / 2');
});

test('pusty zestaw pokazuje empty-state bez crasha', () => {
  render(<Review deck={deckWith([])} onDelete={noop} onStar={noop} />);

  expect(screen.getByTestId('review-root')).toBeInTheDocument();
  expect(screen.getByTestId('empty-state')).toBeInTheDocument();
  expect(screen.queryByTestId('card')).toBeNull();
});

test('brak zestawu pokazuje empty-state', () => {
  render(<Review deck={undefined} onDelete={noop} onStar={noop} />);

  expect(screen.getByTestId('empty-state')).toBeInTheDocument();
});

test('delete wola callback z id widocznej fiszki', async () => {
  const onDelete = vi.fn();
  const deck = deckWith(pair);
  render(<Review deck={deck} onDelete={onDelete} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-next'));
  await userEvent.click(screen.getByTestId('btn-delete'));

  expect(onDelete).toHaveBeenCalledWith(deck.cards[1].id);
});

test('po usunieciu ostatniej w kolejnosci indeks sie cofa', async () => {
  const deck = deckWith(pair);
  const { rerender } = render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-next'));
  rerender(
    <Review deck={{ ...deck, cards: [deck.cards[0]] }} onDelete={noop} onStar={noop} />,
  );

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 1');
});

test('star wola callback i pokazuje stan gwiazdki', async () => {
  const onStar = vi.fn();
  const deck = deckWith([['cat', 'kot']]);
  const { rerender } = render(<Review deck={deck} onDelete={noop} onStar={onStar} />);

  expect(screen.getByTestId('btn-star')).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(screen.getByTestId('btn-star'));
  expect(onStar).toHaveBeenCalledWith(deck.cards[0].id);

  const starred = { ...deck, cards: [{ ...deck.cards[0], starred: true }] };
  rerender(<Review deck={starred} onDelete={noop} onStar={onStar} />);
  expect(screen.getByTestId('btn-star')).toHaveAttribute('aria-pressed', 'true');
});

test('swipe w lewo przechodzi do nastepnej fiszki', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  swipe(300, 120);

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
});

test('swipe w prawo wraca do poprzedniej fiszki', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  swipe(300, 120);
  swipe(120, 300);

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
});

test('swipe o 20 px nie zmienia fiszki', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  swipe(300, 280);

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 2');
});

test('kartka podaza za palcem w trakcie przesuwania', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: 250, pointerId: 1 });

  expect(card.style.transform).toContain('-50');

  fireEvent.pointerUp(card, { clientX: 250, pointerId: 1 });
  expect(card.style.transform).not.toContain('-50');
});

test('zmiana zestawu resetuje indeks i strone', async () => {
  const first = deckWith(pair);
  const { rerender } = render(<Review deck={first} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-next'));
  await userEvent.click(screen.getByTestId('card'));
  expect(screen.getByTestId('card-back')).toBeInTheDocument();

  rerender(
    <Review
      deck={deckWith([['bird', 'ptak'], ['fish', 'ryba']], 2)}
      onDelete={noop}
      onStar={noop}
    />,
  );

  expect(screen.getByTestId('card-front')).toHaveTextContent('bird');
  expect(screen.queryByTestId('card-back')).toBeNull();
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 2');
});

test('focus przeskakuje na wskazana fiszke i pokazuje strone angielska', async () => {
  const deck = deckWith([
    ['cat', 'kot'],
    ['dog', 'pies'],
    ['bird', 'ptak'],
  ]);
  const { rerender } = render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));
  rerender(
    <Review
      deck={deck}
      focus={{ cardId: deck.cards[2].id, token: 1 }}
      onDelete={noop}
      onStar={noop}
    />,
  );

  expect(screen.getByTestId('card-front')).toHaveTextContent('bird');
  expect(screen.queryByTestId('card-back')).toBeNull();
  expect(screen.getByTestId('card-counter')).toHaveTextContent('3 / 3');
});

test('odwrot fiszki pokazuje czesc mowy', async () => {
  const deck: Deck = {
    id: 'deck-1',
    index: 1,
    name: 'Zestaw 1',
    createdAt: '2026-11-04T10:00:00.000Z',
    cards: [makeCard('run', 'biegac', { pos: 'verb' })],
  };
  render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));

  expect(screen.getByTestId('card-pos')).toHaveTextContent('verb');
});

test('fiszka bez czesci mowy nie pokazuje pustej etykiety', async () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));

  expect(screen.queryByTestId('card-pos')).toBeNull();
});

test('zdanie z kontekstem widac na odwroconej fiszce', async () => {
  const deck = deckWith([['a piece of cake', 'bulka z maslem']]);
  deck.cards[0] = makeCard('a piece of cake', 'bulka z maslem', {
    kind: 'idiom',
    literal: 'kawalek ciasta',
    note: 'mowi sie, gdy cos jest bardzo latwe',
  });
  render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  expect(screen.queryByTestId('card-note')).toBeNull();
  await userEvent.click(screen.getByTestId('btn-flip'));

  expect(screen.getByTestId('card-note')).toHaveTextContent('mowi sie, gdy cos jest bardzo latwe');
  expect(screen.getByTestId('card-back')).toHaveTextContent('kawalek ciasta');
});

test('fiszka bez note nie renderuje pustego elementu', async () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-flip'));

  expect(screen.getByTestId('card-back')).toHaveTextContent('kot');
  expect(screen.queryByTestId('card-note')).toBeNull();
});

test('usuniecie odwroconej fiszki nie odslania odpowiedzi nastepnej', async () => {
  const deck = deckWith(pair);
  const { rerender } = render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));
  expect(screen.getByTestId('card-back')).toHaveTextContent('kot');

  rerender(
    <Review deck={{ ...deck, cards: [deck.cards[1]] }} onDelete={noop} onStar={noop} />,
  );

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('usuniecie odwroconej ostatniej fiszki wraca na strone angielska', async () => {
  const deck = deckWith(pair);
  const { rerender } = render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-next'));
  await userEvent.click(screen.getByTestId('card'));
  expect(screen.getByTestId('card-back')).toHaveTextContent('pies');

  rerender(
    <Review deck={{ ...deck, cards: [deck.cards[0]] }} onDelete={noop} onStar={noop} />,
  );

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('fiszka dodana po usunieciu wszystkich nie jest odwrocona', async () => {
  const deck = deckWith([['cat', 'kot']]);
  const { rerender } = render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));
  rerender(<Review deck={{ ...deck, cards: [] }} onDelete={noop} onStar={noop} />);
  expect(screen.getByTestId('empty-state')).toBeInTheDocument();

  rerender(
    <Review deck={{ ...deck, cards: [makeCard('dog', 'pies')] }} onDelete={noop} onStar={noop} />,
  );

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('drugi palec nie przestawia fiszki w trakcie przesuwania', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  await userEvent.click(screen.getByTestId('btn-next'));
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerDown(card, { clientX: 100, pointerId: 2 });
  fireEvent.pointerMove(card, { clientX: 250, pointerId: 1 });
  fireEvent.pointerUp(card, { clientX: 250, pointerId: 1 });

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('2 / 2');
});

test('puszczenie drugiego palca nie przerywa gestu pierwszego', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerDown(card, { clientX: 100, pointerId: 2 });
  fireEvent.pointerUp(card, { clientX: 100, pointerId: 2 });
  fireEvent.pointerMove(card, { clientX: 200, pointerId: 1 });
  fireEvent.pointerUp(card, { clientX: 200, pointerId: 1 });

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
});

test('przesuniecie i powrot do punktu startu nie odwraca fiszki', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: 200, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerUp(card, { clientX: 300, pointerId: 1 });
  fireEvent.click(card);

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('przesuniecie o 20 px nie odwraca fiszki', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: 280, pointerId: 1 });
  fireEvent.pointerUp(card, { clientX: 280, pointerId: 1 });
  fireEvent.click(card);

  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('drgniecie palca o 3 px nadal odwraca fiszke', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: 297, pointerId: 1 });
  fireEvent.pointerUp(card, { clientX: 297, pointerId: 1 });
  fireEvent.click(card);

  expect(screen.getByTestId('card-back')).toHaveTextContent('kot');
});

test('spacja w polu wyboru nie odwraca fiszki', () => {
  render(
    <>
      <select data-testid="obce-pole">
        <option value="a">a</option>
      </select>
      <Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />
    </>,
  );
  const select = screen.getByTestId('obce-pole');

  expect(fireEvent.keyDown(select, { key: ' ' })).toBe(true);

  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('strzalki w polu wyboru nie przechodza po fiszkach', () => {
  render(
    <>
      <select data-testid="obce-pole">
        <option value="a">a</option>
      </select>
      <Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />
    </>,
  );

  fireEvent.keyDown(screen.getByTestId('obce-pole'), { key: 'ArrowRight' });

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 2');
});

test('znaczniki html w tresci fiszki zostaja tekstem', async () => {
  const wstrzyk = '<script>window.zepsute = 1</script><img src=x onerror="window.zepsute = 1">';
  const deck = deckWith([['cat', 'kot']]);
  deck.cards[0] = makeCard(wstrzyk, `pl ${wstrzyk}`, { note: `nota ${wstrzyk}` });
  render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  const front = screen.getByTestId('card-front');
  expect(front).toHaveTextContent(wstrzyk);
  expect(front.querySelector('script')).toBeNull();
  expect(front.querySelector('img')).toBeNull();

  await userEvent.click(screen.getByTestId('btn-flip'));
  const back = screen.getByTestId('card-back');
  expect(back.querySelector('script')).toBeNull();
  expect(back.querySelector('img')).toBeNull();
});

test('przesuniecie w pionie nie zmienia fiszki', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, clientY: 100, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: 300, clientY: 400, pointerId: 1 });
  fireEvent.pointerUp(card, { clientX: 300, clientY: 400, pointerId: 1 });

  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 2');
});

test('przerwany gest nie zostawia karty przesunietej', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerMove(card, { clientX: 200, pointerId: 1 });
  fireEvent.pointerCancel(card, { clientX: 200, pointerId: 1 });

  expect(card.style.transform).toContain('translateX(0px)');
});

test('przerwany gest nie blokuje nastepnego przesuniecia', () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  fireEvent.pointerDown(card, { clientX: 300, pointerId: 1 });
  fireEvent.pointerCancel(card, { clientX: 300, pointerId: 1 });
  swipe(300, 120);

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
});

test('zestaw z jedna fiszka wylacza oba przyciski krawedziowe', () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  expect(screen.getByTestId('btn-prev')).toBeDisabled();
  expect(screen.getByTestId('btn-next')).toBeDisabled();
  expect(screen.getByTestId('btn-flip')).toBeEnabled();
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 1');
});

test('swipe w zestawie jednej fiszki nie rusza licznika', () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  swipe(300, 120);
  swipe(120, 300);

  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 1');
  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
});

test('szybkie wielokrotne odwracanie konczy na stronie angielskiej', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);
  const card = screen.getByTestId('card');

  for (let i = 0; i < 6; i++) await userEvent.click(card);

  expect(screen.queryByTestId('card-back')).toBeNull();
  expect(screen.getByTestId('card-front')).toHaveTextContent('cat');
});

test('usuniecie pierwszej z kilku pokazuje nowa pierwsza', () => {
  const deck = deckWith([
    ['cat', 'kot'],
    ['dog', 'pies'],
    ['bird', 'ptak'],
  ]);
  const { rerender } = render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  rerender(
    <Review deck={{ ...deck, cards: deck.cards.slice(1) }} onDelete={noop} onStar={noop} />,
  );

  expect(screen.getByTestId('card-front')).toHaveTextContent('dog');
  expect(screen.getByTestId('card-counter')).toHaveTextContent('1 / 2');
  expect(screen.getByTestId('btn-prev')).toBeDisabled();
});

test('wielokrotne przelaczanie gwiazdki wola callback za kazdym razem', async () => {
  const onStar = vi.fn();
  const deck = deckWith([['cat', 'kot']]);
  render(<Review deck={deck} onDelete={noop} onStar={onStar} />);

  const star = screen.getByTestId('btn-star');
  await userEvent.click(star);
  await userEvent.click(star);
  await userEvent.click(star);

  expect(onStar).toHaveBeenCalledTimes(3);
  expect(onStar).toHaveBeenNthCalledWith(3, deck.cards[0].id);
});

test('gwiazdka nie odwraca fiszki', async () => {
  render(<Review deck={deckWith([['cat', 'kot']])} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('btn-star'));

  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('pusty zestaw nie ma przyciskow przegladania', () => {
  render(<Review deck={deckWith([])} onDelete={noop} onStar={noop} />);

  expect(screen.queryByTestId('btn-prev')).toBeNull();
  expect(screen.queryByTestId('btn-next')).toBeNull();
  expect(screen.queryByTestId('btn-flip')).toBeNull();
  expect(screen.queryByTestId('btn-delete')).toBeNull();
  expect(screen.queryByTestId('card-counter')).toBeNull();
});

test('karta i przyciski maja etykiety i dzialaja z klawiatury', async () => {
  render(<Review deck={deckWith(pair)} onDelete={noop} onStar={noop} />);

  const card = screen.getByTestId('card');
  expect(card).toHaveAttribute('role', 'button');
  expect(card).toHaveAttribute('tabindex', '0');
  expect(card).toHaveAccessibleName();
  expect(screen.getByTestId('btn-star')).toHaveAccessibleName();

  card.focus();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByTestId('card-back')).toHaveTextContent('kot');
});

test('enter na przycisku usuwania nie odwraca fiszki', async () => {
  const onDelete = vi.fn();
  const deck = deckWith(pair);
  render(<Review deck={deck} onDelete={onDelete} onStar={noop} />);

  screen.getByTestId('btn-delete').focus();
  await userEvent.keyboard('{Enter}');

  expect(onDelete).toHaveBeenCalledWith(deck.cards[0].id);
  expect(screen.queryByTestId('card-back')).toBeNull();
});

test('fraza nie dostaje dwoch takich samych znacznikow', async () => {
  const deck: Deck = {
    ...deckWith([['spill the beans', 'wygadac sie']]),
    cards: [makeCard('spill the beans', 'wygadac sie', { kind: 'phrase', pos: 'phrase' })],
  };
  render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));

  expect(screen.getByTestId('card-pos')).toHaveTextContent('phrase');
  expect(screen.queryByTestId('card-kind')).toBeNull();
});

test('rodzaj inny od czesci mowy zostaje na fiszce', async () => {
  const deck: Deck = {
    ...deckWith([['break a leg', 'powodzenia']]),
    cards: [makeCard('break a leg', 'powodzenia', { kind: 'idiom', pos: 'phrase' })],
  };
  render(<Review deck={deck} onDelete={noop} onStar={noop} />);

  await userEvent.click(screen.getByTestId('card'));

  expect(screen.getByTestId('card-pos')).toHaveTextContent('phrase');
  expect(screen.getByTestId('card-kind')).toHaveTextContent('idiom');
});
