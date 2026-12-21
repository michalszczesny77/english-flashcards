import type { CardKind } from '../../src/types';

export function classifyByWordCount(text: string): CardKind {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words <= 1) return 'word';
  if (words <= 3) return 'phrase';
  return 'idiom';
}
