import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Porty czytamy z `.env` recznie, a nie przez `process.loadEnvFile()`. Ladowanie
 * calego pliku wstrzykiwaloby prawdziwy klucz API do procesu vitest, a wtedy testy
 * lancucha dostawcow wybieralyby OpenAI zamiast zaslepki i przestawaly byc
 * deterministyczne. Zmienna ustawiona w shellu ma pierwszenstwo nad plikiem.
 */
function port(key: string, fallback: number): number {
  const fromShell = process.env[key];
  if (fromShell) return Number(fromShell);
  try {
    const file = readFileSync(join(import.meta.dirname, '.env'), 'utf8');
    const line = file.split('\n').find((row) => row.startsWith(`${key}=`));
    if (line) {
      const value = Number(line.slice(key.length + 1).trim());
      if (Number.isInteger(value) && value > 0) return value;
    }
  } catch {
    // brak .env jest normalny
  }
  return fallback;
}

export const wwwPort = port('WWW_PORT', 5173);
export const apiPort = port('PORT', 8791);
