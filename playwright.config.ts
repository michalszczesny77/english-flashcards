import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { apiPort, wwwPort } from './read-ports';

const baseURL = `http://localhost:${wwwPort}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    // Zawsze swiezy serwer z dostawca mock: ponowne uzycie recznie odpalonego
    // dev servera dawaloby prawdziwe tlumaczenia i niedeterministyczne asercje.
    reuseExistingServer: false,
    timeout: 60_000,
    // Kopia fiszek na dysku ma w testach trafiac do katalogu testowego,
    // nigdy do prawdziwych Dokumentow uzytkownika.
    env: {
      TRANSLATE_PROVIDER: 'mock',
      FISZKI_DATA_DIR: join(process.cwd(), 'test-results', 'skarbiec'),
      WWW_PORT: String(wwwPort),
      PORT: String(apiPort),
    },
  },
});
