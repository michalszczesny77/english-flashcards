import '@testing-library/jest-dom/vitest';
import { beforeEach } from 'vitest';

/**
 * Node 25 wystawia wlasne globalThis.localStorage, ktore przyslania to z jsdom
 * i dociera do testow jako pusty obiekt bez metod. Bez tego polyfilla testy
 * persystencji fiszek nie sprawdzalyby niczego. Swieza instancja przed kazdym
 * testem daje tez izolacje miedzy testami.
 */
class MemoryStorage implements Storage {
  private data = new Map<string, string>();

  get length() {
    return this.data.size;
  }

  key(index: number) {
    return Array.from(this.data.keys())[index] ?? null;
  }

  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null;
  }

  setItem(key: string, value: string) {
    this.data.set(String(key), String(value));
  }

  removeItem(key: string) {
    this.data.delete(key);
  }

  clear() {
    this.data.clear();
  }
}

const install = () => {
  const storage = new MemoryStorage();
  for (const target of [globalThis, globalThis.window].filter(Boolean)) {
    Object.defineProperty(target, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true,
    });
  }
};

install();
beforeEach(install);
