import { DECK_CAPACITY, DECK_NAME_MAX, NEW_MASTERY } from '../types';
import type { Card, Deck, Library, Mastery, Translation } from '../types';

export function createLibrary(): Library {
  return { version: 1, decks: [] };
}

export function normalizeEn(text: string): string {
  const tidy = text.trim().replace(/\s+/g, ' ');
  // Interpunkcja na koncu nie rozroznia fraz, ale fraza zlozona z samej interpunkcji
  // zostalaby pustym kluczem i kazda nastepna taka fraza bylaby jej duplikatem.
  const core = tidy.replace(/[.,!?;:]+$/, '').trim();
  return (core || tidy).toLowerCase();
}

function newId(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') return webCrypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function dayStamp(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function activeDeck(lib: Library): Deck | undefined {
  return lib.decks[lib.decks.length - 1];
}

export function totalCards(lib: Library): number {
  return lib.decks.reduce((sum, deck) => sum + deck.cards.length, 0);
}

export function findCardByEn(lib: Library, en: string): { card: Card; deck: Deck } | undefined {
  const target = normalizeEn(en);
  for (const deck of lib.decks) {
    const card = deck.cards.find((c) => normalizeEn(c.en) === target);
    if (card) return { card, deck };
  }
  return undefined;
}

export function addCard(
  lib: Library,
  t: Translation,
  now: Date = new Date(),
): { library: Library; card: Card; deck: Deck; duplicate: boolean } {
  const existing = findCardByEn(lib, t.en);
  if (existing) {
    return { library: lib, card: existing.card, deck: existing.deck, duplicate: true };
  }

  const card: Card = {
    id: newId(),
    en: t.en.trim(),
    pl: t.pl,
    ...(t.literal !== undefined ? { literal: t.literal } : {}),
    ...(t.note !== undefined ? { note: t.note } : {}),
    kind: t.kind,
    ...(t.pos !== undefined ? { pos: t.pos } : {}),
    createdAt: now.toISOString(),
    starred: false,
    mastery: { ...NEW_MASTERY },
    source: t.provider === 'manual' ? 'manual' : 'translated',
  };

  const last = activeDeck(lib);
  if (!last || last.cards.length >= DECK_CAPACITY) {
    const index = (last?.index ?? 0) + 1;
    const deck: Deck = {
      id: newId(),
      index,
      name: `Zestaw ${index} (${dayStamp(now)})`,
      createdAt: now.toISOString(),
      cards: [card],
    };
    return { library: { ...lib, decks: [...lib.decks, deck] }, card, deck, duplicate: false };
  }

  const deck: Deck = { ...last, cards: [...last.cards, card] };
  return {
    library: { ...lib, decks: [...lib.decks.slice(0, -1), deck] },
    card,
    deck,
    duplicate: false,
  };
}

function mapCard(lib: Library, cardId: string, change: (card: Card) => Card | null): Library {
  const owner = lib.decks.find((deck) => deck.cards.some((c) => c.id === cardId));
  if (!owner) return lib;
  const decks = lib.decks.map((deck) => {
    if (deck !== owner) return deck;
    const cards = deck.cards.flatMap((card) => {
      if (card.id !== cardId) return [card];
      const next = change(card);
      return next ? [next] : [];
    });
    return { ...deck, cards };
  });
  return { ...lib, decks };
}

export function removeCard(lib: Library, cardId: string): Library {
  return mapCard(lib, cardId, () => null);
}

export function toggleStar(lib: Library, cardId: string): Library {
  return mapCard(lib, cardId, (card) => ({ ...card, starred: !card.starred }));
}

export function setMastery(lib: Library, cardId: string, mastery: Mastery): Library {
  return mapCard(lib, cardId, (card) => ({ ...card, mastery }));
}

export function renameDeck(lib: Library, deckId: string, name: string): Library {
  // Obciecie do limitu moze trafic w spacje, wiec biale znaki schodza dwa razy.
  const clean = name.trim().slice(0, DECK_NAME_MAX).trim();
  if (!clean) return lib;
  if (!lib.decks.some((deck) => deck.id === deckId)) return lib;
  return {
    ...lib,
    decks: lib.decks.map((deck) => (deck.id === deckId ? { ...deck, name: clean } : deck)),
  };
}
